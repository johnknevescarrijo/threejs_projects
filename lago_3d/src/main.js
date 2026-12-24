import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import {
  WATER_LEVEL,
  CAMERA_PRESETS,
  QUALITY_LEVELS,
  INITIAL_STATE,
  TIME_PRESETS,
  HEIGHTMAP_RESOLUTION,
  HEIGHTMAP_WORLD_SPAN,
} from './core/config.js';
import { bakeLakeHeightFieldData, getTerrainHeight } from './core/terrainField.js';
import { createAtmosphere } from './world/atmosphere.js';
import { createTerrain } from './world/terrain.js';
import { createWater } from './world/water.js';
import { createFlora } from './world/flora.js';
import { createProps } from './world/props.js';
import { createAmbience } from './audio/ambience.js';
import { createHud } from './ui/hud.js';

const canvas = document.getElementById('scene-canvas');
const loadingEl = document.getElementById('loading-screen');
const loadingStatusEl = document.getElementById('loading-status');

const state = { ...INITIAL_STATE };
const qualityCfg = () => QUALITY_LEVELS[state.quality] || QUALITY_LEVELS.high;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityCfg().pixelRatioCap));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = TIME_PRESETS[state.timePreset].exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.localClippingEnabled = false;

const scene = new THREE.Scene();

const defaultCam = CAMERA_PRESETS[0];
const camera = new THREE.PerspectiveCamera(defaultCam.fov, window.innerWidth / window.innerHeight, 0.15, 1600);
camera.position.set(...defaultCam.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.target.set(...defaultCam.target);
controls.minDistance = 2.0;
controls.maxDistance = 145.0;
controls.maxPolarAngle = Math.PI * 0.96; // permite mergulhar abaixo da água
controls.update();

// Transição suave entre presets de câmera.
let cameraTransition = null;
function goToCameraPreset(id, immediate = false) {
  const preset = CAMERA_PRESETS.find((p) => p.id === id) || CAMERA_PRESETS[0];
  state.cameraPreset = preset.id;
  if (immediate) {
    cameraTransition = null;
    camera.position.set(...preset.position);
    controls.target.set(...preset.target);
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
    controls.update();
    return;
  }
  cameraTransition = {
    startPos: camera.position.clone(),
    endPos: new THREE.Vector3(...preset.position),
    startTarget: controls.target.clone(),
    endTarget: new THREE.Vector3(...preset.target),
    startFov: camera.fov,
    endFov: preset.fov,
    elapsed: 0,
    duration: 1.35,
  };
}

// Cancela transição automática se o usuário assumir o controle.
controls.addEventListener('start', () => {
  cameraTransition = null;
});

function updateLoading(text) {
  if (loadingStatusEl) loadingStatusEl.textContent = text;
}

// Gera heightfield exato compartilhado com terreno e água.
updateLoading('Gerando topografia e batimetria do lago…');
const heightField = bakeLakeHeightFieldData(HEIGHTMAP_RESOLUTION, HEIGHTMAP_WORLD_SPAN);

updateLoading('Preparando céu físico e iluminação alpina…');
const atmosphere = createAtmosphere({
  renderer,
  scene,
  camera,
  quality: state.quality,
  initialPreset: state.timePreset,
});

const initialAtmo = atmosphere.getState();

updateLoading('Esculpindo terreno, rochas e picos nevados…');
const terrain = createTerrain({
  renderer,
  waterLevel: WATER_LEVEL,
  sunDirection: initialAtmo.sunDirection,
  windStrength: state.windStrength,
  heightField,
});
scene.add(terrain.group);

updateLoading('Configurando óptica da água, reflexos e cáusticas…');
const water = createWater({
  renderer,
  scene,
  camera,
  heightField,
  quality: state.quality,
  sunDirection: initialAtmo.sunDirection,
  timePreset: initialAtmo.activePreset,
});
scene.add(water.mesh);

updateLoading('Plantando pinheiros, flora marginal e seixos…');
const flora = createFlora({
  quality: state.quality,
  sunDirection: initialAtmo.sunDirection,
});
scene.add(flora.group);

updateLoading('Construindo píer, barco, cabana e cachoeira…');
const props = createProps({
  waterLevel: WATER_LEVEL,
  onWaterSplash: (x, z, strength = 0.65, radius = 0.35) => {
    water.addRipple(x, z, strength, radius);
  },
});
scene.add(props.group);

const ambience = createAmbience();

// Interação de clique/arraste na superfície da água para gerar ondulações reais.
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const waterPlaneMath = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);
const hitPoint = new THREE.Vector3();
let pointerDown = false;
let pointerMoved = false;
let lastRippleTime = 0;

function tryInjectRipple(clientX, clientY, strength = 0.95) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  if (raycaster.ray.intersectPlane(waterPlaneMath, hitPoint)) {
    if (getTerrainHeight(hitPoint.x, hitPoint.z) < WATER_LEVEL - 0.08) {
      water.addRipple(hitPoint.x, hitPoint.z, strength, 0.28);
    }
  }
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointerDown = true;
  pointerMoved = false;
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!pointerDown) return;
  pointerMoved = true;
  const now = performance.now();
  if (now - lastRippleTime > 120) {
    lastRippleTime = now;
    tryInjectRipple(e.clientX, e.clientY, 0.45);
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!pointerMoved && e.button === 0) {
    tryInjectRipple(e.clientX, e.clientY, 1.15);
  }
  pointerDown = false;
});

const hud = createHud({
  initialState: state,
  callbacks: {
    onCameraPreset: (id) => goToCameraPreset(id),
    onTimePreset: (id) => {
      state.timePreset = id;
      state.solarHour = TIME_PRESETS[id].solarHour;
      atmosphere.applyPreset(id);
    },
    onSolarHour: (hour) => {
      state.solarHour = hour;
      atmosphere.setSolarHour(hour);
    },
    onWindChange: (val) => {
      state.windStrength = val;
    },
    onClarityChange: (val) => {
      state.waterClarity = val;
    },
    onMistChange: (val) => {
      state.mistLevel = val;
      atmosphere.setMistLevel(val);
    },
    onQualityChange: (q) => {
      state.quality = q;
      const cfg = QUALITY_LEVELS[q] || QUALITY_LEVELS.high;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap));
      atmosphere.setQuality(q);
      water.setQuality(q);
      terrain.setQuality?.(q);
      flora.setQuality?.(q);
    },
    onToggleAudio: async () => {
      state.audioEnabled = !state.audioEnabled;
      const ok = await ambience.setEnabled(state.audioEnabled);
      state.audioEnabled = ok;
      return ok;
    },
    onDemoRipple: () => {
      water.addRipple(2.5 + (Math.random() - 0.5) * 14, 10 + (Math.random() - 0.5) * 10, 1.3, 0.35);
    },
  },
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  atmosphere.onResize?.(w, h);
  water.onResize?.(w, h);
});

const timer = new THREE.Timer();
let elapsed = 0;
let fpsAccum = 0;
let fpsFrames = 0;
let currentFps = 60;
let firstFrameDone = false;
let autoLoop = true;

function stepFrame(delta) {
  const dt = Math.min(delta, 0.05);
  elapsed += dt;

  // Transição cúbica suave entre câmeras.
  if (cameraTransition) {
    cameraTransition.elapsed += dt;
    const t = Math.min(cameraTransition.elapsed / cameraTransition.duration, 1);
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    camera.position.lerpVectors(cameraTransition.startPos, cameraTransition.endPos, ease);
    controls.target.lerpVectors(cameraTransition.startTarget, cameraTransition.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(cameraTransition.startFov, cameraTransition.endFov, ease);
    camera.updateProjectionMatrix();
    if (t >= 1) cameraTransition = null;
  }

  controls.update();

  // Impede câmera de atravessar o terreno acima d'água (permite submergir na água).
  const camGround = getTerrainHeight(camera.position.x, camera.position.z);
  const minCamY = camGround + 0.48;
  if (camera.position.y < minCamY) {
    camera.position.y = minCamY;
  }

  const isUnderwater = camera.position.y < WATER_LEVEL - 0.03;

  atmosphere.update({
    elapsed,
    delta: dt,
    windStrength: state.windStrength,
    camera,
    mistLevel: state.mistLevel,
    isUnderwater,
  });

  const atmo = atmosphere.getState();

  terrain.update({
    elapsed,
    sunDirection: atmo.sunDirection,
    sunColor: atmo.sunColor,
    sunIntensity: atmo.activePreset.sunIntensity,
    nightFactor: atmo.nightFactor,
    waterClarity: state.waterClarity,
    mistLevel: state.mistLevel,
  });

  flora.update({
    elapsed,
    windStrength: state.windStrength,
    sunDirection: atmo.sunDirection,
    sunColor: atmo.sunColor,
    nightFactor: atmo.nightFactor,
  });

  props.update({
    elapsed,
    delta: dt,
    windStrength: state.windStrength,
    nightFactor: atmo.nightFactor,
    sunDirection: atmo.sunDirection,
    sunColor: atmo.sunColor,
    mistLevel: state.mistLevel,
  });

  water.update({
    elapsed,
    delta: dt,
    camera,
    sunDirection: atmo.sunDirection,
    sunColor: atmo.sunColor,
    skyZenith: atmo.skyZenith,
    skyHorizon: atmo.skyHorizon,
    timePreset: atmo.activePreset,
    windStrength: state.windStrength,
    waterClarity: state.waterClarity,
    fogColor: atmo.fogColor,
    fogDensity: atmo.fogDensity,
    nightFactor: atmo.nightFactor,
  });

  ambience.update({
    windStrength: state.windStrength,
    nightFactor: atmo.nightFactor,
  });

  // Renderização multipasse explícita: reflexão planar + refração + quadro principal/pós-processamento.
  water.renderPasses(renderer, scene, camera, [atmosphere.mistGroup].filter(Boolean));
  atmosphere.render(renderer, scene, camera, isUnderwater);
}

let rafId = 0;
function animate() {
  if (!autoLoop) return;
  rafId = requestAnimationFrame(animate);
  timer.update();
  const dt = timer.getDelta();
  stepFrame(dt);

  fpsAccum += dt;
  fpsFrames += 1;
  if (fpsAccum >= 0.5) {
    currentFps = fpsFrames / fpsAccum;
    hud.setFps(currentFps);
    fpsAccum = 0;
    fpsFrames = 0;
  }

  if (!firstFrameDone) {
    firstFrameDone = true;
    loadingEl?.classList.add('is-hidden');
  }
}

// Hook leve para inspeção automatizada / screenshots de QA sem alterar o visual.
window.__LAKE_DEBUG__ = {
  get ready() {
    return firstFrameDone;
  },
  get info() {
    const r = renderer.info;
    return {
      fps: currentFps,
      drawCalls: r.render.calls,
      triangles: r.render.triangles,
      geometries: r.memory.geometries,
      textures: r.memory.textures,
      camera: camera.position.toArray(),
      target: controls.target.toArray(),
      preset: state.timePreset,
      cameraPreset: state.cameraPreset,
      quality: state.quality,
      webgl: renderer.getContext().getParameter(renderer.getContext().RENDERER),
    };
  },
  setCameraPreset(id) {
    hud.setActiveCamera(id);
    goToCameraPreset(id, true);
    stepFrame(0.016);
  },
  setCamera(pos, target, fov) {
    cameraTransition = null;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(target[0], target[1], target[2]);
    if (fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    controls.update();
    stepFrame(0.016);
  },
  setTimePreset(id) {
    if (!TIME_PRESETS[id]) return;
    state.timePreset = id;
    state.solarHour = TIME_PRESETS[id].solarHour;
    hud.setActiveTimePreset(id, state.solarHour);
    atmosphere.applyPreset(id, { immediate: true });
    stepFrame(0.016);
  },
  setQuality(q) {
    state.quality = q;
    const cfg = QUALITY_LEVELS[q] || QUALITY_LEVELS.high;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap));
    atmosphere.setQuality(q);
    water.setQuality(q);
    terrain.setQuality?.(q);
    flora.setQuality?.(q);
    stepFrame(0.016);
  },
  setHudVisible(visible) {
    hud.setVisible(visible);
  },
  addRipple(x, z, strength = 1.2) {
    water.addRipple(x, z, strength, 0.35);
    stepFrame(0.016);
  },
  step(frames = 4, dt = 0.05) {
    for (let i = 0; i < frames; i++) stepFrame(dt);
  },
  setAutoLoop(enabled) {
    autoLoop = Boolean(enabled);
    if (!autoLoop && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (autoLoop && !rafId) {
      animate();
    }
  },
  sceneStats() {
    let meshes = 0;
    let instanced = 0;
    let instances = 0;
    scene.traverse((obj) => {
      if (obj.isInstancedMesh) {
        instanced++;
        instances += obj.count;
      } else if (obj.isMesh) {
        meshes++;
      }
    });
    return { meshes, instanced, instances };
  },
};

animate();

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  hud.dispose();
  ambience.dispose();
  props.dispose?.();
  flora.dispose?.();
  water.dispose?.();
  terrain.dispose?.();
  atmosphere.dispose?.();
  controls.dispose();
  renderer.dispose();
});
