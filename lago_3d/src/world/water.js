import * as THREE from 'three';
import {
  WATER_LEVEL,
  HEIGHTMAP_WORLD_SPAN,
  QUALITY_LEVELS,
  WATERFALL_CONFIG,
  ISLET_CONFIG,
} from '../core/config.js';
import { WAVE_COMPONENTS } from '../core/waveField.js';
import {
  MAX_RIPPLES,
  WATER_VERTEX_SHADER,
  WATER_FRAGMENT_SHADER,
} from './waterShaders.js';

function getRenderTargetType(renderer) {
  const gl = renderer.getContext();
  if (renderer.capabilities.isWebGL2) {
    const supported = gl.getSupportedExtensions?.() || [];
    if (
      supported.includes('EXT_color_buffer_float') ||
      supported.includes('EXT_color_buffer_half_float')
    ) {
      return THREE.HalfFloatType;
    }
    return THREE.UnsignedByteType;
  }
  const hasHalf = Boolean(gl.getExtension?.('OES_texture_half_float') && gl.getExtension?.('EXT_color_buffer_half_float'));
  return hasHalf ? THREE.HalfFloatType : THREE.UnsignedByteType;
}

function canUseDepthTexture(renderer) {
  if (renderer.capabilities.isWebGL2) return true;
  const gl = renderer.getContext();
  return Boolean(gl.getExtension?.('WEBGL_depth_texture'));
}

function computeTargetDimensions(baseSize, width, height) {
  const aspect = THREE.MathUtils.clamp((width || 1280) / Math.max(height || 720, 1), 0.75, 2.35);
  const w = Math.max(192, Math.min(1280, Math.round(baseSize * Math.sqrt(aspect))));
  const h = Math.max(144, Math.min(1024, Math.round(baseSize / Math.sqrt(aspect))));
  return { w, h };
}

function createHeightMapTexture(heightField) {
  const { data, resolution } = heightField;
  const tex = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat, THREE.FloatType);
  // NearestFilter + interpolação bilinear manual no GLSL evita dependência de OES_texture_float_linear.
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function buildWaterGeometry(segments) {
  const geo = new THREE.PlaneGeometry(HEIGHTMAP_WORLD_SPAN, HEIGHTMAP_WORLD_SPAN, segments, segments);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildWaveUniforms() {
  const waveDirAmp = [];
  const waveParams = [];
  for (let i = 0; i < 4; i++) {
    const w = WAVE_COMPONENTS[i] || WAVE_COMPONENTS[0];
    const k = (Math.PI * 2) / w.wavelength;
    waveDirAmp.push(new THREE.Vector4(w.dirX, w.dirZ, w.amplitude, w.steepness));
    waveParams.push(new THREE.Vector4(k, w.speed, w.wavelength, 0));
  }
  return { waveDirAmp, waveParams };
}

export function createWater({
  renderer,
  scene: _scene,
  camera,
  heightField,
  quality = 'high',
  sunDirection,
  timePreset,
}) {
  let activeQuality = QUALITY_LEVELS[quality] ? quality : 'high';
  let viewportWidth = renderer.domElement?.clientWidth || window.innerWidth || 1280;
  let viewportHeight = renderer.domElement?.clientHeight || window.innerHeight || 720;

  const rtType = getRenderTargetType(renderer);
  const hasDepthTex = canUseDepthTexture(renderer);

  const heightMapTexture = createHeightMapTexture(heightField);
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);
  // Corta geometria mais de 8 cm abaixo do nível da água no passe de reflexão para não abrir frestas nas margens.
  const reflectionClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL + 0.08);

  let reflSize = computeTargetDimensions(QUALITY_LEVELS[activeQuality].reflectionSize, viewportWidth, viewportHeight);
  let refrSize = computeTargetDimensions(QUALITY_LEVELS[activeQuality].refractionSize, viewportWidth, viewportHeight);

  const reflectionRT = new THREE.WebGLRenderTarget(reflSize.w, reflSize.h, {
    type: rtType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  reflectionRT.texture.colorSpace = THREE.NoColorSpace;

  function createRefractionTarget(w, h) {
    const depthTex = hasDepthTex
      ? new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
      : null;
    if (depthTex) {
      depthTex.format = THREE.DepthFormat;
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      depthTex.generateMipmaps = false;
    }
    const target = new THREE.WebGLRenderTarget(w, h, {
      type: rtType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
      depthTexture: depthTex || undefined,
    });
    target.texture.colorSpace = THREE.NoColorSpace;
    return { target, depthTex };
  }

  let { target: refractionRT, depthTex: refractionDepthTex } = createRefractionTarget(refrSize.w, refrSize.h);

  // Buffer circular para até 16 ondas concêntricas interativas.
  const rippleUniforms = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  const rippleRadii = new Array(MAX_RIPPLES).fill(0.25);
  let rippleCursor = 0;
  let lastElapsed = 0;

  const { waveDirAmp, waveParams } = buildWaveUniforms();
  const textureMatrix = new THREE.Matrix4();
  const mirrorCamera = new THREE.PerspectiveCamera();

  const initSunDir = sunDirection ? sunDirection.clone().normalize() : new THREE.Vector3(0.4, 0.45, 0.78).normalize();
  const initPreset = timePreset || {};

  const material = new THREE.ShaderMaterial({
    name: 'AlpineLakeWaterMaterial',
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uWorldSpan: { value: heightField.worldSpan || HEIGHTMAP_WORLD_SPAN },
      uHeightMapSize: { value: heightField.resolution },
      uWindStrength: { value: 0.48 },
      uWaterClarity: { value: 0.72 },
      uWaterGlint: { value: initPreset.waterGlint ?? 1.15 },
      uNightFactor: { value: initPreset.nightFactor ?? 0.0 },
      uFogDensity: { value: initPreset.fogDensity ?? 0.0029 },
      uCameraNear: { value: camera?.near ?? 0.15 },
      uCameraFar: { value: camera?.far ?? 1600 },
      uHasDepthTexture: { value: hasDepthTex ? 1.0 : 0.0 },
      uIsletCenter: { value: new THREE.Vector2(ISLET_CONFIG.x, ISLET_CONFIG.z) },
      uWaterfallPlunge: { value: new THREE.Vector2(WATERFALL_CONFIG.plunge.x, WATERFALL_CONFIG.plunge.z) },
      uCameraPos: { value: new THREE.Vector3() },
      uSunDirection: { value: initSunDir },
      uSunColor: { value: new THREE.Color(initPreset.sunColor || '#fff1d9') },
      uSkyZenith: { value: new THREE.Color(initPreset.skyZenith || '#1e5ba6') },
      uSkyHorizon: { value: new THREE.Color(initPreset.skyHorizon || '#b8d7eb') },
      uWaterShallow: { value: new THREE.Color(initPreset.waterShallow || '#2da59e') },
      uWaterDeep: { value: new THREE.Color(initPreset.waterDeep || '#0a334a') },
      uFogColor: { value: new THREE.Color(initPreset.fogColor || '#bdd2e0') },
      uTextureMatrix: { value: textureMatrix },
      uHeightMap: { value: heightMapTexture },
      uReflectionMap: { value: reflectionRT.texture },
      uRefractionMap: { value: refractionRT.texture },
      uRefractionDepth: { value: refractionDepthTex || heightMapTexture },
      uWaveDirAmp: { value: waveDirAmp },
      uWaveParams: { value: waveParams },
      uRipples: { value: rippleUniforms },
      uRippleRadii: { value: rippleRadii },
    },
  });

  const mesh = new THREE.Mesh(buildWaterGeometry(QUALITY_LEVELS[activeQuality].waterSegments), material);
  mesh.name = 'AlpineLakeWater';
  mesh.position.set(0, WATER_LEVEL, 0);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;

  // Vetores temporários reutilizados a cada quadro (sem alocações por frame).
  const mirrorWorldPos = new THREE.Vector3(0, WATER_LEVEL, 0);
  const mirrorNormal = new THREE.Vector3(0, 1, 0);
  const camWorldPos = new THREE.Vector3();
  const rotMatrix = new THREE.Matrix4();
  const viewVec = new THREE.Vector3();
  const lookAtPos = new THREE.Vector3();
  const targetVec = new THREE.Vector3();

  function updateMirrorCamera(activeCamera) {
    activeCamera.updateMatrixWorld();
    mirrorWorldPos.set(0, WATER_LEVEL, 0);
    camWorldPos.setFromMatrixPosition(activeCamera.matrixWorld);
    rotMatrix.extractRotation(activeCamera.matrixWorld);

    // Espelhamento exato de posição, alvo e vetor up (estilo Three.js Water.js, det=+1, culling preservado).
    viewVec.subVectors(mirrorWorldPos, camWorldPos).reflect(mirrorNormal).negate().add(mirrorWorldPos);

    lookAtPos.set(0, 0, -1).applyMatrix4(rotMatrix).add(camWorldPos);
    targetVec.subVectors(mirrorWorldPos, lookAtPos).reflect(mirrorNormal).negate().add(mirrorWorldPos);

    mirrorCamera.position.copy(viewVec);
    mirrorCamera.up.set(0, 1, 0).applyMatrix4(rotMatrix).reflect(mirrorNormal);
    mirrorCamera.lookAt(targetVec);

    mirrorCamera.fov = activeCamera.fov;
    mirrorCamera.aspect = activeCamera.aspect;
    mirrorCamera.near = activeCamera.near;
    mirrorCamera.far = activeCamera.far;
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(activeCamera.projectionMatrix);

    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(mirrorCamera.projectionMatrix);
    textureMatrix.multiply(mirrorCamera.matrixWorldInverse);
  }

  function addRipple(x, z, strength = 1.0, radius = 0.25) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const idx = rippleCursor;
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    rippleUniforms[idx].set(x, z, lastElapsed, THREE.MathUtils.clamp(strength, 0.05, 2.5));
    rippleRadii[idx] = THREE.MathUtils.clamp(radius, 0.08, 2.0);
  }

  function renderPasses(activeRenderer, activeScene, activeCamera, hideDuringPass = []) {
    const prevTarget = activeRenderer.getRenderTarget();
    const prevClippingPlanes = activeRenderer.clippingPlanes;
    const prevToneMapping = activeRenderer.toneMapping;
    const prevShadowAutoUpdate = activeRenderer.shadowMap.autoUpdate;
    const prevXrEnabled = activeRenderer.xr.enabled;
    const prevWaterVisible = mesh.visible;

    const hiddenStates = [];
    for (let i = 0; i < hideDuringPass.length; i++) {
      const obj = hideDuringPass[i];
      if (obj) {
        hiddenStates.push({ obj, visible: obj.visible });
        obj.visible = false;
      }
    }

    mesh.visible = false;
    activeRenderer.xr.enabled = false;
    activeRenderer.shadowMap.autoUpdate = false;
    activeRenderer.toneMapping = THREE.NoToneMapping;

    try {
      const isUnderwater = activeCamera.position.y < WATER_LEVEL - 0.02;

      // 1. Passe de reflexão planar (ignorado quando a câmera está submersa).
      if (!isUnderwater) {
        updateMirrorCamera(activeCamera);
        activeRenderer.clippingPlanes = [reflectionClipPlane];
        activeRenderer.setRenderTarget(reflectionRT);
        activeRenderer.state.buffers.depth.setMask(true);
        activeRenderer.clear(true, true, false);
        activeRenderer.render(activeScene, mirrorCamera);
      }

      // 2. Passe de refração + profundidade real (submersos, estacas, rochas, casco e janela de Snell).
      activeRenderer.clippingPlanes = prevClippingPlanes;
      activeRenderer.setRenderTarget(refractionRT);
      activeRenderer.state.buffers.depth.setMask(true);
      activeRenderer.clear(true, true, false);
      activeRenderer.render(activeScene, activeCamera);
    } finally {
      activeRenderer.clippingPlanes = prevClippingPlanes;
      activeRenderer.toneMapping = prevToneMapping;
      activeRenderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      activeRenderer.xr.enabled = prevXrEnabled;
      activeRenderer.setRenderTarget(prevTarget);
      mesh.visible = prevWaterVisible;
      for (let i = 0; i < hiddenStates.length; i++) {
        hiddenStates[i].obj.visible = hiddenStates[i].visible;
      }
    }
  }

  function update({
    elapsed = 0,
    delta: _delta,
    camera: activeCamera,
    sunDirection: sDir,
    sunColor: sCol,
    skyZenith,
    skyHorizon,
    timePreset: preset,
    windStrength = 0.48,
    waterClarity = 0.72,
    fogColor,
    fogDensity,
    nightFactor,
  }) {
    lastElapsed = elapsed;
    const u = material.uniforms;
    u.uTime.value = elapsed;
    u.uWindStrength.value = windStrength;
    u.uWaterClarity.value = waterClarity;

    if (activeCamera) {
      u.uCameraPos.value.copy(activeCamera.position);
      u.uCameraNear.value = activeCamera.near;
      u.uCameraFar.value = activeCamera.far;
    }
    if (sDir) u.uSunDirection.value.copy(sDir).normalize();
    if (sCol) u.uSunColor.value.copy(sCol);
    if (skyZenith) u.uSkyZenith.value.copy(skyZenith);
    if (skyHorizon) u.uSkyHorizon.value.copy(skyHorizon);
    if (fogColor) u.uFogColor.value.copy(fogColor);
    if (fogDensity !== undefined) u.uFogDensity.value = fogDensity;
    if (nightFactor !== undefined) u.uNightFactor.value = nightFactor;

    if (preset) {
      if (preset.waterShallow) u.uWaterShallow.value.set(preset.waterShallow);
      if (preset.waterDeep) u.uWaterDeep.value.set(preset.waterDeep);
      if (preset.waterGlint !== undefined) u.uWaterGlint.value = preset.waterGlint;
    }
  }

  function applyRenderTargetSizes() {
    const qCfg = QUALITY_LEVELS[activeQuality];
    const nextRefl = computeTargetDimensions(qCfg.reflectionSize, viewportWidth, viewportHeight);
    const nextRefr = computeTargetDimensions(qCfg.refractionSize, viewportWidth, viewportHeight);

    if (nextRefl.w !== reflSize.w || nextRefl.h !== reflSize.h) {
      reflSize = nextRefl;
      reflectionRT.setSize(reflSize.w, reflSize.h);
    }

    if (nextRefr.w !== refrSize.w || nextRefr.h !== refrSize.h) {
      refrSize = nextRefr;
      // Em Three.js 0.188.0, rt.setSize() não redimensiona depthTexture.image automaticamente;
      // recriamos o par para evitar erro "Attached DepthTexture is initialized to the incorrect size".
      const prevTarget = refractionRT;
      const prevDepth = refractionDepthTex;
      const created = createRefractionTarget(refrSize.w, refrSize.h);
      refractionRT = created.target;
      refractionDepthTex = created.depthTex;
      material.uniforms.uRefractionMap.value = refractionRT.texture;
      material.uniforms.uRefractionDepth.value = refractionDepthTex || heightMapTexture;
      prevDepth?.dispose();
      prevTarget.dispose();
    }
  }

  function setQuality(q) {
    if (!QUALITY_LEVELS[q] || q === activeQuality) return;
    activeQuality = q;
    const nextGeo = buildWaterGeometry(QUALITY_LEVELS[activeQuality].waterSegments);
    mesh.geometry.dispose();
    mesh.geometry = nextGeo;
    applyRenderTargetSizes();
  }

  function onResize(width, height) {
    viewportWidth = width || window.innerWidth || 1280;
    viewportHeight = height || window.innerHeight || 720;
    applyRenderTargetSizes();
  }

  function dispose() {
    mesh.geometry.dispose();
    material.dispose();
    heightMapTexture.dispose();
    reflectionRT.dispose();
    refractionDepthTex?.dispose();
    refractionRT.dispose();
  }

  return {
    mesh,
    waterPlane,
    addRipple,
    renderPasses,
    update,
    setQuality,
    onResize,
    dispose,
  };
}
