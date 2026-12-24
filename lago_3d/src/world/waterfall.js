// Cachoeira alpina orgânica em dois degraus sobre paredões graníticos assimétricos
// e estratificados da Dolomita, com múltiplos véus de espuma HDR e névoa suave.

import * as THREE from 'three';
import { WATER_LEVEL, WATERFALL_CONFIG } from '../core/config.js';
import { createRng, fbm2D, ridgedFbm2D, periodicFbm2D, clamp, lerp, smoothstep } from '../core/noise.js';
import { getTerrainHeight } from '../core/terrainField.js';

function createGraniteTextures(disposables) {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albedoCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  albedoCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Fraturas diagonais/irregulares harmonizadas com o granito das montanhas.
      const warp = (periodicFbm2D(u, v, 3, 3, 311) - 0.5) * 0.35;
      const strata = periodicFbm2D(u * 1.1 + warp, v * 2.4 - warp * 0.6, 4, 4, 409);
      const grain = periodicFbm2D(u * 3.0 - warp, v * 3.0 + warp, 6, 4, 523);
      const diag = Math.abs(periodicFbm2D(u + v * 0.45 + warp, v - u * 0.35, 5, 3, 733) - 0.5) * 2.0;
      const crackMask = smoothstep(0.05, 0.24, diag);
      const shade = (0.44 + strata * 0.24 + grain * 0.14) * (0.72 + 0.28 * crackMask);

      const i = (y * size + x) * 4;
      aImg.data[i] = clamp(Math.round(shade * 224), 0, 255);
      aImg.data[i + 1] = clamp(Math.round(shade * 225), 0, 255);
      aImg.data[i + 2] = clamp(Math.round(shade * 228), 0, 255);
      aImg.data[i + 3] = 255;

      const h = clamp(Math.round((strata * 0.5 + grain * 0.3 + crackMask * 0.2) * 255), 0, 255);
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = h;
      bImg.data[i + 3] = 255;

      const rVal = clamp(Math.round((0.52 + grain * 0.26 + (1.0 - crackMask) * 0.18) * 255), 0, 255);
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rVal;
      rImg.data[i + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const setup = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.2, 1.8);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    disposables.push(tex);
    return tex;
  };

  return {
    map: setup(albedoCanvas, true),
    bumpMap: setup(bumpCanvas, false),
    roughnessMap: setup(roughCanvas, false),
  };
}

function createMistSpriteTexture(disposables) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const dist = Math.hypot(nx, ny);
      const radial = Math.pow(clamp(1.0 - dist, 0, 1), 1.85);
      const puff = 0.62 + 0.38 * fbm2D(nx * 2.4 + 4.1, ny * 2.4 - 1.7, 3, 2.0, 0.5, 421);
      const alpha = clamp(radial * puff, 0, 1);
      const i = (y * size + x) * 4;
      img.data[i] = 242;
      img.data[i + 1] = 248;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

// Constrói afloramentos graníticos angulares, inclinados e integrados à encosta (sem mesas retas ou bolas!).
function createCragLedgeGeometry(widthX, heightY, depthZ, seed, disposables, flattenTop = 0.36) {
  const geo = new THREE.BoxGeometry(widthX, heightY, depthZ, 12, 8, 10);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / (widthX * 0.5 || 1);
    const ny = y / (heightY * 0.5 || 1);
    const nz = z / (depthZ * 0.5 || 1);

    const corner = Math.max(0, Math.abs(nx) * Math.abs(nz) - 0.38);
    // Afunda e afina suavemente em direção às pontas para dissolver a forma de bloco na encosta.
    const edgeDrop = Math.pow(clamp(Math.hypot(nx * 0.85, nz * 0.85), 0, 1.3), 1.9);
    const taperTop = lerp(1.22, 0.72, clamp((ny + 1) * 0.5, 0, 1));
    const ridge = ridgedFbm2D(x * 0.32 + seed * 0.43, z * 0.32 + y * 0.25 - seed * 0.29, 3, 2.05, 0.5, seed);
    const crag = fbm2D(y * 0.62 - seed * 0.19, x * 0.42 + z * 0.39, 4, 2.05, 0.52, seed + 61);
    const strataStep = Math.sin(y * 1.95 + crag * 1.65) * 0.24;

    x = x * taperTop * (1.0 - corner * 0.28) + (ridge - 0.45) * widthX * 0.22 + strataStep * 0.48;
    z = z * taperTop * (1.0 - corner * 0.28) + crag * depthZ * 0.24 + strataStep * 0.42;

    if (ny > 0.45) {
      const peak = ridge * heightY * 0.32 + crag * heightY * 0.16;
      const targetTop = heightY * 0.42 * flattenTop + peak - edgeDrop * heightY * 0.28;
      y = lerp(y, targetTop, 0.68);
    } else if (ny < -0.5) {
      x *= 1.24;
      z *= 1.24;
    } else {
      y += crag * 0.38 - edgeDrop * heightY * 0.12;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  disposables.push(geo);
  return geo;
}

// Constrói uma faixa curva paramétrica ao longo de uma CatmullRomCurve3 com largura variável.
function createRibbonGeometry(curve, segmentsU, segmentsV, widthFn, disposables, offsetFn = null) {
  const verts = [];
  const uvs = [];
  const indices = [];

  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const surfNorm = new THREE.Vector3();

  for (let iv = 0; iv <= segmentsV; iv++) {
    const v = iv / segmentsV;
    curve.getPoint(v, pos);
    curve.getTangent(v, tan).normalize();

    side.crossVectors(tan, up);
    if (side.lengthSq() < 1e-4) {
      side.set(1, 0, 0);
    } else {
      side.normalize();
    }
    surfNorm.crossVectors(side, tan).normalize();
    if (surfNorm.y < 0 && Math.abs(tan.y) < 0.92) {
      surfNorm.negate();
    }

    const halfW = widthFn(v) * 0.5;
    for (let iu = 0; iu <= segmentsU; iu++) {
      const u = iu / segmentsU;
      const lateral = (u - 0.5) * 2.0;
      const bulge = (1.0 - lateral * lateral) * 0.16;
      const extra = offsetFn ? offsetFn(u, v) : 0;

      const px = pos.x + side.x * lateral * halfW + surfNorm.x * (bulge + extra);
      const py = pos.y + side.y * lateral * halfW + surfNorm.y * (bulge + extra);
      const pz = pos.z + side.z * lateral * halfW + surfNorm.z * (bulge + extra);
      verts.push(px, py, pz);
      uvs.push(u, v);
    }
  }

  const row = segmentsU + 1;
  for (let iv = 0; iv < segmentsV; iv++) {
    for (let iu = 0; iu < segmentsU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  disposables.push(geo);
  return geo;
}

const WATERFALL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = viewMatrix * wp;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATERFALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  uniform float uNightFactor;
  uniform float uVeil;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vFogDepth;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(11.3, 5.7);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    float fallBoost = smoothstep(0.28, 0.5, v);
    float speed = mix(0.65, 1.62, fallBoost) * (0.9 + uWind * 0.22);

    float warp = fbm(vec2(u * 4.2, v * 4.8 - uTime * speed * 0.52)) - 0.5;
    vec2 uvA = vec2(u * 12.0 + warp * 0.72, v * 4.8 - uTime * speed * 1.18);
    vec2 uvB = vec2(u * 23.0 - warp * 0.48 + 3.1, v * 8.6 - uTime * speed * 1.82);
    vec2 uvC = vec2(u * 7.2 + 1.4, v * 13.0 - uTime * speed * 2.45);

    float streakA = fbm(uvA);
    float streakB = fbm(uvB);
    float froth = fbm(uvC);

    // Divide a cortina sutilmente em filetes naturais para que a rocha úmida respire por trás.
    float splitNoise = fbm(vec2(u * 5.2 + 2.3, v * 1.4));
    float strandMask = mix(1.0, smoothstep(0.24, 0.52, splitNoise), 0.35 * (1.0 - smoothstep(0.75, 0.96, v)));

    float edgeMask = smoothstep(0.0, 0.14 + 0.09 * warp, u) * smoothstep(1.0, 0.86 - 0.09 * warp, u);
    float endMask = smoothstep(0.0, 0.07, v) * smoothstep(1.0, 0.92, v);

    float crestLip = exp(-pow((v - 0.42) / 0.075, 2.0));
    float crestStep = exp(-pow((v - 0.66) / 0.07, 2.0));
    float crestBase = exp(-pow((v - 0.89) / 0.095, 2.0));
    float extraFoam = clamp(crestLip * 0.58 + crestStep * 0.72 + crestBase * 0.88, 0.0, 1.0);

    float foam = smoothstep(0.28, 0.76, streakA * 0.54 + streakB * 0.46 + extraFoam * 0.5 + froth * 0.2);

    vec3 deepAqua = vec3(0.055, 0.2, 0.26);
    vec3 brightWhite = vec3(0.84, 0.91, 0.97);

    vec3 n = normalize(vWorldNormal);
    vec3 l = normalize(uSunDirection);
    vec3 vDir = normalize(cameraPosition - vWorldPos);
    float ndl = clamp(dot(n, l) * 0.5 + 0.5, 0.26, 1.0);
    float spec = pow(max(dot(n, normalize(l + vDir)), 0.0), 38.0) * (1.0 - uNightFactor * 0.5);

    vec3 sunTint = mix(vec3(0.82, 0.9, 1.0), uSunColor, 0.55);
    vec3 waterCol = mix(deepAqua, brightWhite, foam);
    float lumScale = mix(0.96, 0.34, uNightFactor);
    vec3 color = waterCol * (0.3 + 0.76 * ndl) * sunTint * lumScale;
    color += sunTint * spec * 0.5;

    float backLit = pow(clamp(dot(-vDir, l), 0.0, 1.0), 3.0) * fallBoost;
    color += uSunColor * backLit * (0.24 + 0.2 * foam) * (1.0 - uNightFactor * 0.65);

    float alpha = edgeMask * endMask * strandMask;
    if (uVeil > 0.5) {
      float sprayStreaks = smoothstep(0.42, 0.8, streakB * 0.58 + froth * 0.42 + extraFoam * 0.3);
      alpha *= sprayStreaks * (0.42 + 0.32 * fallBoost);
      color *= 1.06;
    } else {
      alpha *= mix(0.64, 0.96, foam * 0.8 + extraFoam * 0.2);
    }

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

const CHURN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uNightFactor;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying float vFogDepth;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    float ang = atan(c.y, c.x);

    float wave1 = vnoise(vec2(r * 5.2 - uTime * 1.45, ang * 2.2));
    float wave2 = vnoise(vec2(r * 9.5 - uTime * 2.1 + 4.3, ang * 3.8 + uTime * 0.3));
    float foamPattern = smoothstep(0.32, 0.78, wave1 * 0.6 + wave2 * 0.4);

    float core = exp(-r * r * 6.8);
    float rings = smoothstep(0.95, 0.16, r) * foamPattern;
    float alpha = clamp((core * 0.78 + rings * 0.62) * smoothstep(1.0, 0.58, r), 0.0, 0.85);

    float lum = mix(0.88, 0.28, uNightFactor);
    vec3 tint = mix(vec3(0.76, 0.88, 0.96), uSunColor, 0.42);
    vec3 color = mix(vec3(0.36, 0.58, 0.64), vec3(0.82, 0.92, 0.98), clamp(core + foamPattern * 0.6, 0.0, 1.0));
    color *= tint * lum;

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, alpha);
  }
`;

export function createWaterfall({ waterLevel = WATER_LEVEL, onWaterSplash } = {}) {
  const group = new THREE.Group();
  group.name = 'waterfall';
  const disposables = [];
  const rng = createRng(88421);

  const { top, lip, plunge, widthTop, widthBottom } = WATERFALL_CONFIG;
  const rockTex = createGraniteTextures(disposables);
  const mistTex = createMistSpriteTexture(disposables);

  const dirX = plunge.x - lip.x;
  const dirZ = plunge.z - lip.z;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  const fx = dirX / dirLen;
  const fz = dirZ / dirLen;
  const rx = -fz;
  const rz = fx;
  const yaw = Math.atan2(fx, fz);

  const impactX = lip.x + fx * 10.6;
  const impactZ = lip.z + fz * 10.6;

  // Material granítico natural da Dolomita: escurecido/úmido apenas perto da água, musgo nos platôs secos.
  const cliffMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4a8ac'),
    map: rockTex.map,
    bumpMap: rockTex.bumpMap,
    bumpScale: 0.28,
    roughnessMap: rockTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.02,
  });
  cliffMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterLevel = { value: waterLevel };
    shader.uniforms.uStreamCenter = { value: new THREE.Vector2(lip.x + fx * 4.5, lip.z + fz * 4.5) };
    shader.uniforms.uStreamDir = { value: new THREE.Vector2(fx, fz) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWfWorldPos;
        varying vec3 vWfWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWfWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWfWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterLevel;
        uniform vec2 uStreamCenter;
        uniform vec2 uStreamDir;
        varying vec3 vWfWorldPos;
        varying vec3 vWfWorldNorm;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 relStream = vWfWorldPos.xz - uStreamCenter;
        float streamLat = abs(relStream.x * (-uStreamDir.y) + relStream.y * uStreamDir.x);
        float sprayWet = smoothstep(5.8, 2.2, streamLat);
        float wfMossMask = smoothstep(0.56, 0.86, vWfWorldNorm.y) * smoothstep(uWaterLevel + 0.55, uWaterLevel + 2.8, vWfWorldPos.y);
        float wfNoise = 0.5 + 0.5 * sin(vWfWorldPos.x * 0.85 + sin(vWfWorldPos.z * 0.6)) * cos(vWfWorldPos.z * 0.95 + vWfWorldPos.y * 0.32);
        wfMossMask *= smoothstep(0.22, 0.78, wfNoise);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.145, 0.062), wfMossMask * 0.72);
        float wfWaterline = smoothstep(uWaterLevel + 1.05, uWaterLevel + 0.05, vWfWorldPos.y);
        diffuseColor.rgb *= mix(1.0, 0.52, max(wfWaterline, sprayWet * 0.58));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 relS2 = vWfWorldPos.xz - uStreamCenter;
        float sLat2 = abs(relS2.x * (-uStreamDir.y) + relS2.y * uStreamDir.x);
        float wetS = max(smoothstep(uWaterLevel + 1.1, uWaterLevel + 0.05, vWfWorldPos.y), smoothstep(5.2, 2.0, sLat2) * 0.72);
        roughnessFactor = mix(roughnessFactor, 0.24, wetS);`
      );
  };
  disposables.push(cliffMat);

  const placeLedge = (px, py, pz, wx, wy, wz, rotY, seed, tiltX = 0, tiltZ = 0, flat = 0.7) => {
    const geo = createCragLedgeGeometry(wx, wy, wz, seed, disposables, flat);
    const mesh = new THREE.Mesh(geo, cliffMat);
    mesh.position.set(px, py, pz);
    mesh.rotation.set(tiltX, rotY, tiltZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Soleira recuada sob o lip e degrau intermediário 0.65m abaixo do fluxo para nunca cortar a cortina!
  placeLedge(lip.x - fx * 1.55, 2.95, lip.z - fz * 1.55, 13.5, 5.8, 6.8, yaw + 0.08, 107, 0.08, -0.05, 0.52);
  placeLedge(lip.x + fx * 0.65, 1.05, lip.z + fz * 0.65, 11.4, 5.3, 4.9, yaw - 0.12, 213, 0.1, 0.06, 0.44);
  placeLedge(lip.x + fx * 4.05 + rx * 0.75, 0.25, lip.z + fz * 4.05 + rz * 0.75, 9.2, 3.6, 4.4, yaw + 0.18, 319, 0.12, -0.09, 0.36);

  // Afloramentos rochosos inclinados e irregulares dissolvendo na encosta relvada.
  const ledgeSpecs = [
    { s: -12.5, lat: -7.6, wx: 10.8, wy: 7.2, wz: 8.8, rot: 0.28, seed: 401, tiltZ: -0.28, tiltX: 0.16 },
    { s: -6.2, lat: -7.1, wx: 9.8, wy: 5.9, wz: 7.8, rot: -0.22, seed: 431, tiltZ: -0.32, tiltX: 0.12 },
    { s: -0.4, lat: -7.7, wx: 10.4, wy: 5.6, wz: 7.4, rot: 0.18, seed: 467, tiltZ: -0.26, tiltX: 0.18 },
    { s: 5.2, lat: -7.1, wx: 7.6, wy: 3.3, wz: 6.4, rot: -0.28, seed: 491, tiltZ: -0.34, tiltX: 0.15 },
    { s: 8.6, lat: -6.3, wx: 5.2, wy: 2.0, wz: 4.9, rot: 0.36, seed: 521, tiltZ: -0.28, tiltX: 0.14 },
    { s: -10.8, lat: 8.0, wx: 11.4, wy: 6.7, wz: 8.4, rot: -0.26, seed: 557, tiltZ: 0.3, tiltX: 0.14 },
    { s: -3.5, lat: 7.4, wx: 8.8, wy: 5.1, wz: 6.9, rot: 0.32, seed: 587, tiltZ: 0.26, tiltX: 0.16 },
    { s: 2.2, lat: 7.0, wx: 8.1, wy: 3.7, wz: 6.5, rot: -0.19, seed: 617, tiltZ: 0.34, tiltX: 0.12 },
    { s: 7.2, lat: 6.0, wx: 5.9, wy: 2.3, wz: 5.1, rot: 0.24, seed: 643, tiltZ: 0.28, tiltX: 0.18 },
  ];
  ledgeSpecs.forEach((sp) => {
    const px = lip.x + fx * sp.s + rx * sp.lat;
    const pz = lip.z + fz * sp.s + rz * sp.lat;
    const terrY = getTerrainHeight(px, pz);
    const py = terrY + sp.wy * 0.08 - 0.72;
    placeLedge(
      px,
      py,
      pz,
      sp.wx,
      sp.wy,
      sp.wz,
      yaw + sp.rot,
      sp.seed,
      sp.tiltX + (rng() - 0.5) * 0.08,
      sp.tiltZ + (rng() - 0.5) * 0.06,
      0.24
    );
  });

  // Rocha úmida baixa deslocada lateralmente (não atravessa a cortina frontal).
  placeLedge(lip.x + fx * 6.9 - rx * 2.1, 0.55, lip.z + fz * 6.9 - rz * 2.1, 2.7, 2.0, 2.3, yaw + 0.42, 709, 0.16, 0.12, 0.18);

  // Matacões arredondados/chanfrados baixos cercando a bacia (sem blocos de mesa retos!).
  for (let i = 0; i < 8; i++) {
    const ang = lerp(-2.3, 2.3, i / 7);
    if (Math.abs(ang) < 0.85) continue;
    const dist = 5.4 + rng() * 3.0;
    const px = impactX + (fx * Math.cos(ang) + rx * Math.sin(ang)) * dist;
    const pz = impactZ + (fz * Math.cos(ang) + rz * Math.sin(ang)) * dist;
    const sc = 1.35 + rng() * 1.35;
    placeLedge(
      px,
      waterLevel - 0.44 + rng() * 0.22,
      pz,
      sc * 1.5,
      sc * 0.9,
      sc * 1.25,
      rng() * Math.PI * 2,
      740 + i * 29,
      (rng() - 0.5) * 0.24,
      (rng() - 0.5) * 0.24,
      0.12
    );
  }

  // Curva principal empurrada levemente à frente no degrau médio para fluxo contínuo sobre a rocha.
  const midUpper = new THREE.Vector3(
    lerp(top.x, lip.x, 0.52),
    lerp(top.y, lip.y, 0.54) + 0.24,
    lerp(top.z, lip.z, 0.52)
  );
  const preLip = new THREE.Vector3(
    lerp(top.x, lip.x, 0.88),
    lerp(top.y, lip.y, 0.9) + 0.18,
    lerp(top.z, lip.z, 0.88)
  );
  const lipPt = new THREE.Vector3(lip.x + fx * 0.25, lip.y + 0.24, lip.z + fz * 0.25);
  const dropUpper = new THREE.Vector3(lip.x + fx * 2.85, 5.25, lip.z + fz * 2.85);
  const ledgeHit = new THREE.Vector3(lip.x + fx * 5.45, 3.28, lip.z + fz * 5.45);
  const ledgeLip = new THREE.Vector3(lip.x + fx * 7.25, 2.88, lip.z + fz * 7.25);
  const dropLower = new THREE.Vector3(lip.x + fx * 9.55, 1.38, lip.z + fz * 9.55);
  const plungePt = new THREE.Vector3(impactX + fx * 0.2, waterLevel - 0.34, impactZ + fz * 0.2);

  const wfCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(top.x, top.y + 0.25, top.z),
    midUpper,
    preLip,
    lipPt,
    dropUpper,
    ledgeHit,
    ledgeLip,
    dropLower,
    plungePt,
  ]);

  const widthFn = (v) => {
    const base = lerp(widthTop * 1.15, widthBottom * 1.24, smoothstep(0.08, 0.95, v));
    const flare = Math.exp(-Math.pow((v - 0.67) / 0.14, 2.0)) * 1.35;
    return base + flare;
  };

  // Filete secundário lateral escorrendo pelo degrau leste para quebrar a simetria.
  const sideCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(lip.x + rx * 2.35 - fx * 0.4, lip.y + 0.08, lip.z + rz * 2.35 - fz * 0.4),
    new THREE.Vector3(lip.x + rx * 2.75 + fx * 2.4, 4.95, lip.z + rz * 2.75 + fz * 2.4),
    new THREE.Vector3(lip.x + rx * 3.15 + fx * 5.2, 2.85, lip.z + rz * 3.15 + fz * 5.2),
    new THREE.Vector3(lip.x + rx * 3.3 + fx * 8.1, 1.65, lip.z + rz * 3.3 + fz * 8.1),
    new THREE.Vector3(impactX + rx * 3.05, waterLevel - 0.28, impactZ + rz * 3.05),
  ]);

  const mainRibbonGeo = createRibbonGeometry(wfCurve, 24, 58, widthFn, disposables);
  const veilRibbonGeo = createRibbonGeometry(
    wfCurve,
    18,
    46,
    (v) => widthFn(v) * 1.16,
    disposables,
    (u, v) => 0.18 + Math.sin(v * Math.PI) * 0.34 + Math.sin(u * 12.0 + v * 6.0) * 0.06
  );
  const sideRibbonGeo = createRibbonGeometry(sideCurve, 10, 32, (v) => lerp(1.3, 2.25, v), disposables);

  const sharedUniforms = () => ({
    uTime: { value: 0 },
    uWind: { value: 0.48 },
    uNightFactor: { value: 0 },
    uVeil: { value: 0 },
    uSunDirection: { value: new THREE.Vector3(0.4, 0.5, 0.7) },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uFogColor: { value: new THREE.Color('#bdd2e0') },
    uFogDensity: { value: 0.0029 },
  });

  const mainUniforms = sharedUniforms();
  const mainMat = new THREE.ShaderMaterial({
    uniforms: mainUniforms,
    vertexShader: WATERFALL_VERT,
    fragmentShader: WATERFALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mainMesh = new THREE.Mesh(mainRibbonGeo, mainMat);
  mainMesh.renderOrder = 3;
  group.add(mainMesh);

  const sideMesh = new THREE.Mesh(sideRibbonGeo, mainMat);
  sideMesh.renderOrder = 3;
  group.add(sideMesh);

  const veilUniforms = sharedUniforms();
  veilUniforms.uVeil.value = 1.0;
  const veilMat = new THREE.ShaderMaterial({
    uniforms: veilUniforms,
    vertexShader: WATERFALL_VERT,
    fragmentShader: WATERFALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const veilMesh = new THREE.Mesh(veilRibbonGeo, veilMat);
  veilMesh.renderOrder = 4;
  group.add(veilMesh);
  disposables.push(mainMat, veilMat);

  // Anel orgânico de espuma fervente sobre a superfície do lago no ponto de impacto.
  const churnGeo = new THREE.PlaneGeometry(13.6, 11.4, 1, 1);
  churnGeo.rotateX(-Math.PI / 2);
  const churnUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uFogColor: { value: new THREE.Color('#bdd2e0') },
    uFogDensity: { value: 0.0029 },
  };
  const churnMat = new THREE.ShaderMaterial({
    uniforms: churnUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: CHURN_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const churnMesh = new THREE.Mesh(churnGeo, churnMat);
  churnMesh.position.set(impactX + fx * 1.15, waterLevel + 0.048, impactZ + fz * 1.15);
  churnMesh.rotation.y = yaw;
  churnMesh.renderOrder = 4;
  group.add(churnMesh);
  disposables.push(churnGeo, churnMat);

  // Nuvens suaves de spray / névoa subindo do pé da queda e suavizando a junção com as rochas.
  const spraySprites = [];
  const sprayCount = 26;
  for (let i = 0; i < sprayCount; i++) {
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      color: new THREE.Color('#eef6fc'),
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const isUpper = i < 8;
    spraySprites.push({
      sprite: sp,
      mat,
      isUpper,
      phase: rng(),
      speed: 0.13 + rng() * 0.13,
      lateral: (rng() - 0.5) * (isUpper ? 5.8 : 7.8),
      forward: (rng() - 0.35) * (isUpper ? 2.2 : 3.8),
      baseScale: isUpper ? 2.8 + rng() * 2.1 : 3.8 + rng() * 3.4,
      driftSeed: rng() * 10.0,
    });
    sp.renderOrder = 5;
    group.add(sp);
    disposables.push(mat);
  }

  let splashAccum = 0.2;
  const _fogCol = new THREE.Color();

  function update({ elapsed, delta = 0.016, windStrength = 0.48, nightFactor = 0, sunDirection, sunColor, mistLevel = 0.55 } = {}) {
    mainUniforms.uTime.value = elapsed;
    veilUniforms.uTime.value = elapsed;
    churnUniforms.uTime.value = elapsed;

    mainUniforms.uWind.value = windStrength;
    veilUniforms.uWind.value = windStrength;
    mainUniforms.uNightFactor.value = nightFactor;
    veilUniforms.uNightFactor.value = nightFactor;
    churnUniforms.uNightFactor.value = nightFactor;

    if (sunDirection) {
      mainUniforms.uSunDirection.value.copy(sunDirection);
      veilUniforms.uSunDirection.value.copy(sunDirection);
    }
    if (sunColor) {
      mainUniforms.uSunColor.value.copy(sunColor);
      veilUniforms.uSunColor.value.copy(sunColor);
      churnUniforms.uSunColor.value.copy(sunColor);
    }

    const dayFog = _fogCol.set('#bdd2e0');
    if (nightFactor > 0.01) {
      dayFog.lerp(new THREE.Color('#132033'), nightFactor);
    } else if (sunColor) {
      dayFog.lerp(sunColor, 0.14);
    }
    mainUniforms.uFogColor.value.copy(dayFog);
    veilUniforms.uFogColor.value.copy(dayFog);
    churnUniforms.uFogColor.value.copy(dayFog);
    const fogDens = lerp(0.0029, 0.0041, clamp(nightFactor * 0.8 + mistLevel * 0.25, 0, 1));
    mainUniforms.uFogDensity.value = fogDens;
    veilUniforms.uFogDensity.value = fogDens;
    churnUniforms.uFogDensity.value = fogDens;

    const mistAlphaScale = (0.56 + mistLevel * 0.62) * lerp(1.0, 0.42, nightFactor);
    const sprayTint = new THREE.Color('#eef6fc');
    if (sunColor) sprayTint.lerp(sunColor, 0.22);
    sprayTint.multiplyScalar(lerp(1.0, 0.36, nightFactor));

    for (let i = 0; i < spraySprites.length; i++) {
      const s = spraySprites[i];
      const life = (s.phase + elapsed * s.speed) % 1.0;
      const originX = s.isUpper ? ledgeLip.x : impactX;
      const originY = s.isUpper ? ledgeLip.y - 0.15 : waterLevel + 0.35;
      const originZ = s.isUpper ? ledgeLip.z : impactZ;

      const driftX = Math.sin(elapsed * 0.42 + s.driftSeed) * (0.4 + windStrength * 0.7) + life * windStrength * 1.4;
      const driftZ = Math.cos(elapsed * 0.36 + s.driftSeed) * 0.45 + life * 1.35 * fz;
      const rise = life * (s.isUpper ? 2.7 : 4.4);

      s.sprite.position.set(
        originX + rx * s.lateral + fx * s.forward + driftX,
        originY + rise,
        originZ + rz * s.lateral + fz * s.forward + driftZ
      );
      const scale = s.baseScale * (0.76 + life * 1.18);
      s.sprite.scale.set(scale, scale * 0.76, 1);
      const env = smoothstep(0.0, 0.22, life) * smoothstep(1.0, 0.24, life);
      s.mat.opacity = env * (s.isUpper ? 0.22 : 0.3) * mistAlphaScale;
      s.mat.color.copy(sprayTint);
    }

    if (typeof onWaterSplash === 'function') {
      splashAccum -= delta;
      if (splashAccum <= 0) {
        splashAccum = 0.38 + rng() * 0.28;
        const jLat = (rng() - 0.5) * 2.8;
        const jFwd = rng() * 1.6;
        onWaterSplash(
          impactX + rx * jLat + fx * jFwd,
          impactZ + rz * jLat + fz * jFwd,
          0.62 + rng() * 0.38,
          0.85 + rng() * 0.45
        );
      }
    }
  }

  function dispose() {
    for (const d of disposables) {
      d?.dispose?.();
    }
  }

  return {
    group,
    plungePoint: new THREE.Vector3(impactX, waterLevel, impactZ),
    update,
    dispose,
  };
}
