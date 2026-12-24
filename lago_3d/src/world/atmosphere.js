import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  TIME_PRESETS,
  QUALITY_LEVELS,
  WATER_LEVEL,
  getSunDirectionFromAngles,
} from '../core/config.js';
import {
  createSkyMaterial,
  GOD_RAY_VERTEX_SHADER,
  GOD_RAY_FRAGMENT_SHADER,
  BUBBLE_VERTEX_SHADER,
  BUBBLE_FRAGMENT_SHADER,
} from './skyShaders.js';

// Keyframes contínuos para o ciclo solar 0..24h alinhados exatamente aos presets oficiais.
const SOLAR_KEYFRAMES = [
  {
    hour: 0.0,
    ...TIME_PRESETS.night,
    sunElevationDeg: 26.5,
    sunAzimuthDeg: 178,
  },
  {
    hour: 5.05,
    ...TIME_PRESETS.dawn,
    sunElevationDeg: 2.5,
    sunAzimuthDeg: 256,
    sunColor: '#f59876',
    sunIntensity: 1.25,
    hemiSky: '#445e94',
    hemiGround: '#1b1d26',
    hemiIntensity: 0.52,
    ambientColor: '#3a4973',
    ambientIntensity: 0.28,
    fogColor: '#565d78',
    fogDensity: 0.0046,
    exposure: 1.08,
    nightFactor: 0.68,
    mistOpacity: 0.88,
    bloomStrength: 0.30,
    bloomThreshold: 0.84,
    cloudTint: '#c88c99',
    skyZenith: '#0f1f4a',
    skyHorizon: '#7d698c',
    starsIntensity: 0.58,
  },
  { hour: TIME_PRESETS.dawn.solarHour, ...TIME_PRESETS.dawn },
  { hour: TIME_PRESETS.morning.solarHour, ...TIME_PRESETS.morning },
  {
    hour: 12.8,
    ...TIME_PRESETS.morning,
    id: 'noon',
    label: 'Meio-dia',
    sunElevationDeg: 49.0,
    sunAzimuthDeg: 162,
    sunColor: '#fff8ee',
    sunIntensity: 3.65,
    hemiSky: '#91c9ff',
    hemiGround: '#545b4f',
    hemiIntensity: 1.0,
    ambientColor: '#8db4d8',
    ambientIntensity: 0.22,
    fogColor: '#c9dceb',
    fogDensity: 0.0024,
    exposure: 0.96,
    waterShallow: '#28aba5',
    waterDeep: '#093852',
    waterGlint: 1.05,
    nightFactor: 0.0,
    mistOpacity: 0.28,
    bloomStrength: 0.16,
    bloomThreshold: 0.98,
    cloudTint: '#ffffff',
    skyZenith: '#1652a8',
    skyHorizon: '#c5e0f0',
    starsIntensity: 0.0,
  },
  {
    hour: 15.8,
    ...TIME_PRESETS.morning,
    sunElevationDeg: 30.5,
    sunAzimuthDeg: 186,
    sunColor: '#ffe3bf',
    sunIntensity: 3.3,
    fogColor: '#cbcfd9',
    fogDensity: 0.0028,
    exposure: 0.99,
    mistOpacity: 0.40,
    bloomStrength: 0.21,
    bloomThreshold: 0.94,
    cloudTint: '#fff0dc',
    skyZenith: '#1b5099',
    skyHorizon: '#d6d4d2',
    starsIntensity: 0.0,
  },
  { hour: TIME_PRESETS.sunset.solarHour, ...TIME_PRESETS.sunset },
  {
    hour: 19.65,
    ...TIME_PRESETS.night,
    sunElevationDeg: 6.0,
    sunAzimuthDeg: 204,
    sunColor: '#8c9cd6',
    sunIntensity: 1.15,
    hemiSky: '#314473',
    hemiGround: '#1a1b24',
    hemiIntensity: 0.46,
    ambientColor: '#2d3b63',
    ambientIntensity: 0.30,
    fogColor: '#363b57',
    fogDensity: 0.0042,
    exposure: 1.10,
    nightFactor: 0.78,
    mistOpacity: 0.52,
    bloomStrength: 0.35,
    bloomThreshold: 0.78,
    cloudTint: '#75688f',
    skyZenith: '#0a1430',
    skyHorizon: '#4c4669',
    starsIntensity: 0.65,
  },
  { hour: TIME_PRESETS.night.solarHour, ...TIME_PRESETS.night },
  {
    hour: 24.0,
    ...TIME_PRESETS.night,
    sunElevationDeg: 26.5,
    sunAzimuthDeg: 178,
  },
];

function lerpAngleDeg(a, b, t) {
  let diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

function wrapHourDelta(a, b) {
  let diff = Math.abs(((b - a) % 24 + 24) % 24);
  return Math.min(diff, 24 - diff);
}

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clonePresetData(src) {
  return {
    id: src.id || 'custom',
    label: src.label || 'Personalizado',
    solarHour: src.solarHour ?? 9.5,
    sunElevationDeg: src.sunElevationDeg,
    sunAzimuthDeg: src.sunAzimuthDeg,
    sunColor: new THREE.Color(src.sunColor),
    sunIntensity: src.sunIntensity,
    hemiSky: new THREE.Color(src.hemiSky),
    hemiGround: new THREE.Color(src.hemiGround),
    hemiIntensity: src.hemiIntensity,
    ambientColor: new THREE.Color(src.ambientColor),
    ambientIntensity: src.ambientIntensity,
    fogColor: new THREE.Color(src.fogColor),
    fogDensity: src.fogDensity,
    exposure: src.exposure,
    waterShallow: new THREE.Color(src.waterShallow),
    waterDeep: new THREE.Color(src.waterDeep),
    waterGlint: src.waterGlint,
    nightFactor: src.nightFactor,
    mistOpacity: src.mistOpacity,
    bloomStrength: src.bloomStrength,
    bloomThreshold: src.bloomThreshold,
    cloudTint: new THREE.Color(src.cloudTint),
    skyZenith: new THREE.Color(src.skyZenith),
    skyHorizon: new THREE.Color(src.skyHorizon),
    starsIntensity: src.starsIntensity,
  };
}

function lerpPresetData(out, a, b, t) {
  out.id = t < 0.5 ? a.id : b.id;
  out.label = t < 0.5 ? a.label : b.label;
  out.solarHour = THREE.MathUtils.lerp(a.solarHour, b.solarHour, t);
  out.sunElevationDeg = THREE.MathUtils.lerp(a.sunElevationDeg, b.sunElevationDeg, t);
  out.sunAzimuthDeg = lerpAngleDeg(a.sunAzimuthDeg, b.sunAzimuthDeg, t);
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  out.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  out.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
  out.ambientColor.copy(a.ambientColor).lerp(b.ambientColor, t);
  out.ambientIntensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, t);
  out.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
  out.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  out.exposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);
  out.waterShallow.copy(a.waterShallow).lerp(b.waterShallow, t);
  out.waterDeep.copy(a.waterDeep).lerp(b.waterDeep, t);
  out.waterGlint = THREE.MathUtils.lerp(a.waterGlint, b.waterGlint, t);
  out.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, t);
  out.mistOpacity = THREE.MathUtils.lerp(a.mistOpacity, b.mistOpacity, t);
  out.bloomStrength = THREE.MathUtils.lerp(a.bloomStrength, b.bloomStrength, t);
  out.bloomThreshold = THREE.MathUtils.lerp(a.bloomThreshold, b.bloomThreshold, t);
  out.cloudTint.copy(a.cloudTint).lerp(b.cloudTint, t);
  out.skyZenith.copy(a.skyZenith).lerp(b.skyZenith, t);
  out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);
  out.starsIntensity = THREE.MathUtils.lerp(a.starsIntensity, b.starsIntensity, t);
  return out;
}

function sampleSolarCycle(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  let k0 = SOLAR_KEYFRAMES[0];
  let k1 = SOLAR_KEYFRAMES[1];
  for (let i = 0; i < SOLAR_KEYFRAMES.length - 1; i++) {
    if (h >= SOLAR_KEYFRAMES[i].hour && h <= SOLAR_KEYFRAMES[i + 1].hour) {
      k0 = SOLAR_KEYFRAMES[i];
      k1 = SOLAR_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(k1.hour - k0.hour, 1e-4);
  const u = (h - k0.hour) / span;
  const smoothT = u * u * (3 - 2 * u);
  lerpPresetData(out, clonePresetData(k0), clonePresetData(k1), smoothT);
  out.solarHour = h;
  out.id = 'solar';
  return out;
}

// Gera textura FBM suave com bordas completamente transparentes para fitas de neblina.
function createMistTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const rand = createRng(90421);
  const gridW = 16;
  const gridH = 8;
  const grid = new Float32Array(gridW * gridH);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  const sampleGrid = (x, y) => {
    const gx = ((x % gridW) + gridW) % gridW;
    const gy = ((y % gridH) + gridH) % gridH;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % gridW;
    const y1 = (y0 + 1) % gridH;
    const fx = gx - x0;
    const fy = gy - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = grid[y0 * gridW + x0];
    const b = grid[y0 * gridW + x1];
    const c = grid[y1 * gridW + x0];
    const d = grid[y1 * gridW + x1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let py = 0; py < h; py++) {
    const v = py / (h - 1);
    const dy = (v - 0.5) * 2.0;
    for (let px = 0; px < w; px++) {
      const u = px / (w - 1);
      const dx = (u - 0.5) * 2.0;
      const radial = Math.max(0, 1.0 - (dx * dx * 1.04 + dy * dy * 1.32));
      const envelope = radial * radial * (3.0 - 2.0 * radial);

      const n1 = sampleGrid(u * 6.0, v * 3.0);
      const n2 = sampleGrid(u * 12.0 + 3.7, v * 6.0 + 1.4);
      const n3 = sampleGrid(u * 22.0 + 7.1, v * 10.0 + 4.9);
      const fbm = n1 * 0.56 + n2 * 0.30 + n3 * 0.14;

      const alpha = Math.max(0, Math.min(1, envelope * (0.42 + fbm * 0.85)));
      const idx = (py * w + px) * 4;
      const lum = Math.round(238 + fbm * 17);
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = Math.min(255, lum + 4);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Cria fitas leves de neblina ao redor das enseadas, garganta da cachoeira e base das montanhas.
// O corredor central do espelho d'água permanece aberto para preservar o reflexo nítido.
function createMistRibbons() {
  const mistGroup = new THREE.Group();
  mistGroup.name = 'LakeMistRibbons';

  const mistTex = createMistTexture();
  const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);

  const specs = [
    // Garganta e base da cachoeira (enseada noroeste).
    { x: -33, y: 1.9, z: -34, sx: 22, sy: 6.2, rotY: 0.52, baseOpacity: 0.25, speed: 0.65, drift: 5.5, phase: 0.2 },
    { x: -38, y: 4.1, z: -43, sx: 20, sy: 7.4, rotY: 0.45, baseOpacity: 0.22, speed: 0.55, drift: 6.0, phase: 1.4 },
    { x: -24, y: 1.1, z: -27, sx: 24, sy: 4.4, rotY: 0.35, baseOpacity: 0.16, speed: 0.72, drift: 5.2, phase: 2.6 },

    // Margem oeste e trás da ilhota (deixa face leste da água aberta).
    { x: -35, y: 1.25, z: -14, sx: 28, sy: 5.0, rotY: 0.85, baseOpacity: 0.17, speed: 0.48, drift: 7.0, phase: 0.9 },
    { x: -40, y: 1.65, z: 3, sx: 30, sy: 5.6, rotY: 1.12, baseOpacity: 0.15, speed: 0.42, drift: 6.5, phase: 3.1 },
    { x: -28, y: 0.95, z: -4, sx: 20, sy: 3.5, rotY: 0.62, baseOpacity: 0.13, speed: 0.58, drift: 4.8, phase: 4.2 },

    // Enseada nordeste perto da cabana e encosta leste.
    { x: 35, y: 1.4, z: -32, sx: 28, sy: 5.2, rotY: -0.58, baseOpacity: 0.16, speed: 0.46, drift: 6.8, phase: 1.9 },
    { x: 48, y: 2.3, z: -20, sx: 32, sy: 6.4, rotY: -0.92, baseOpacity: 0.17, speed: 0.50, drift: 7.2, phase: 3.8 },
    { x: 26, y: 1.0, z: -38, sx: 24, sy: 4.2, rotY: -0.25, baseOpacity: 0.13, speed: 0.54, drift: 5.6, phase: 5.1 },

    // Véu elevado na base das cristas (abaixo das selas de céu para manter picos e céu nítidos).
    { x: -42, y: 5.2, z: -64, sx: 54, sy: 10.5, rotY: 0.18, baseOpacity: 0.15, speed: 0.34, drift: 10.0, phase: 0.4 },
    { x: -4, y: 5.6, z: -76, sx: 60, sy: 11.2, rotY: 0.02, baseOpacity: 0.14, speed: 0.30, drift: 11.5, phase: 2.2 },
    { x: 38, y: 5.1, z: -66, sx: 52, sy: 10.0, rotY: -0.22, baseOpacity: 0.15, speed: 0.36, drift: 9.5, phase: 4.6 },
    { x: -18, y: 3.9, z: -56, sx: 44, sy: 8.6, rotY: 0.12, baseOpacity: 0.13, speed: 0.40, drift: 8.5, phase: 5.8 },
    { x: 18, y: 3.6, z: -54, sx: 42, sy: 8.2, rotY: -0.14, baseOpacity: 0.12, speed: 0.38, drift: 8.0, phase: 1.1 },

    // Fitas baixas rentes às pontas mais afastadas (fora do eixo principal).
    { x: -29, y: 0.62, z: 16, sx: 20, sy: 2.8, rotY: 0.95, baseOpacity: 0.12, speed: 0.52, drift: 4.5, phase: 2.9 },
    { x: 34, y: 0.68, z: 10, sx: 22, sy: 3.1, rotY: -1.05, baseOpacity: 0.11, speed: 0.45, drift: 5.0, phase: 4.9 },
  ];

  const items = specs.map((spec) => {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: new THREE.Color('#eef4f8'),
      transparent: true,
      opacity: spec.baseOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.scale.set(spec.sx, spec.sy, 1);
    mesh.rotation.y = spec.rotY;
    mesh.renderOrder = 4;
    mistGroup.add(mesh);
    return { mesh, mat, spec };
  });

  return { mistGroup, mistTex, planeGeo, items };
}

function createUnderwaterEffects() {
  const group = new THREE.Group();
  group.name = 'UnderwaterAtmosphere';
  group.visible = false;

  const rand = createRng(41177);

  // Micro-bolhas subindo suavemente ao redor da câmera subaquática.
  const bubbleCount = 260;
  const positions = new Float32Array(bubbleCount * 3);
  const seeds = new Float32Array(bubbleCount);
  const sizes = new Float32Array(bubbleCount);
  for (let i = 0; i < bubbleCount; i++) {
    positions[i * 3] = (rand() - 0.5) * 18;
    positions[i * 3 + 1] = rand() * 4.6;
    positions[i * 3 + 2] = (rand() - 0.5) * 18;
    seeds[i] = rand();
    sizes[i] = 0.55 + Math.pow(rand(), 2.2) * 1.65;
  }

  const bubbleGeo = new THREE.BufferGeometry();
  bubbleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  bubbleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  bubbleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const bubbleMat = new THREE.ShaderMaterial({
    vertexShader: BUBBLE_VERTEX_SHADER,
    fragmentShader: BUBBLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uCenterXZ: { value: new THREE.Vector3(6.5, 0, 16.5) },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color('#b6eff2') },
    },
  });

  const bubbles = new THREE.Points(bubbleGeo, bubbleMat);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 6;
  group.add(bubbles);

  // Feixes volumétricos cônicos de sol/lua atravessando a superfície na zona subaquática do píer/barco.
  const rayGeo = new THREE.CylinderGeometry(0.24, 1.05, 1.0, 18, 1, true);
  const rays = [];
  const rayDefs = [
    // Posicionados diretamente no campo de visão subaquático [7.5..12.5, z 15.5..21.5] + 2 de paralaxe.
    { x: 7.6, z: 16.0, topR: 0.65, h: 4.9, opacity: 0.36 },
    { x: 8.9, z: 17.5, topR: 0.92, h: 5.5, opacity: 0.34 },
    { x: 10.4, z: 16.8, topR: 0.72, h: 4.8, opacity: 0.30 },
    { x: 11.4, z: 18.9, topR: 1.08, h: 5.6, opacity: 0.33 },
    { x: 9.6, z: 19.8, topR: 0.85, h: 5.2, opacity: 0.31 },
    { x: 12.2, z: 20.6, topR: 0.98, h: 5.4, opacity: 0.28 },
    { x: 8.1, z: 20.4, topR: 0.78, h: 4.7, opacity: 0.26 },
    { x: 10.8, z: 21.4, topR: 0.88, h: 5.2, opacity: 0.27 },
    { x: 7.1, z: 18.4, topR: 0.68, h: 4.5, opacity: 0.24 },
  ];

  rayDefs.forEach((def, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GOD_RAY_VERTEX_SHADER,
      fragmentShader: GOD_RAY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color('#9af4f0') },
        uTime: { value: 0 },
        uOpacity: { value: def.opacity },
        uSeed: { value: i * 1.37 + 0.5 },
      },
    });
    const mesh = new THREE.Mesh(rayGeo, mat);
    mesh.scale.set(def.topR, def.h, def.topR);
    mesh.renderOrder = 5;
    group.add(mesh);
    rays.push({ mesh, mat, def });
  });

  return { group, bubbleGeo, bubbleMat, bubbles, rayGeo, rays };
}

function canUseHalfFloatRT(renderer) {
  const gl = renderer.getContext();
  if (!gl) return false;
  if (renderer.capabilities?.isWebGL2) {
    return Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
  }
  return Boolean(gl.getExtension('EXT_color_buffer_half_float'));
}

export function createAtmosphere({
  renderer,
  scene,
  camera,
  quality = 'high',
  initialPreset = 'morning',
}) {
  const safeQuality = QUALITY_LEVELS[quality] ? quality : 'high';
  let currentQuality = safeQuality;

  const basePreset = TIME_PRESETS[initialPreset] || TIME_PRESETS.morning;
  const activeData = clonePresetData(basePreset);
  let transitionStart = null;
  let transitionTarget = null;
  let transitionElapsed = 0;
  const transitionDuration = 1.15;

  // Estado derivado exposto via getState().
  const sunDirection = new THREE.Vector3();
  const moonDirection = new THREE.Vector3();
  const activePresetExport = {};
  const underwaterFogColor = new THREE.Color('#0a3b48');
  const tempColor = new THREE.Color();
  const rayUp = new THREE.Vector3(0, 1, 0);
  const rayDir = new THREE.Vector3();
  const rayQuat = new THREE.Quaternion();
  const raySpin = new THREE.Quaternion();

  function syncActivePresetExport() {
    activePresetExport.id = activeData.id;
    activePresetExport.label = activeData.label;
    activePresetExport.solarHour = activeData.solarHour;
    activePresetExport.sunElevationDeg = activeData.sunElevationDeg;
    activePresetExport.sunAzimuthDeg = activeData.sunAzimuthDeg;
    activePresetExport.sunColor = activeData.sunColor;
    activePresetExport.sunIntensity = activeData.sunIntensity;
    activePresetExport.hemiSky = activeData.hemiSky;
    activePresetExport.hemiGround = activeData.hemiGround;
    activePresetExport.hemiIntensity = activeData.hemiIntensity;
    activePresetExport.ambientColor = activeData.ambientColor;
    activePresetExport.ambientIntensity = activeData.ambientIntensity;
    activePresetExport.fogColor = activeData.fogColor;
    activePresetExport.fogDensity = activeData.fogDensity;
    activePresetExport.exposure = activeData.exposure;
    activePresetExport.waterShallow = activeData.waterShallow;
    activePresetExport.waterDeep = activeData.waterDeep;
    activePresetExport.waterGlint = activeData.waterGlint;
    activePresetExport.nightFactor = activeData.nightFactor;
    activePresetExport.mistOpacity = activeData.mistOpacity;
    activePresetExport.bloomStrength = activeData.bloomStrength;
    activePresetExport.bloomThreshold = activeData.bloomThreshold;
    activePresetExport.cloudTint = activeData.cloudTint;
    activePresetExport.skyZenith = activeData.skyZenith;
    activePresetExport.skyHorizon = activeData.skyHorizon;
    activePresetExport.starsIntensity = activeData.starsIntensity;
  }

  // Abóbada do céu HDR (esfera grande centrada na câmera em XZ).
  const skyGeo = new THREE.SphereGeometry(950, 48, 28);
  const skyMaterial = createSkyMaterial();
  const skyMesh = new THREE.Mesh(skyGeo, skyMaterial);
  skyMesh.name = 'AlpineSkyDome';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // Cena mínima exclusiva para PMREM (raio 40 cabe folgado em near=0.1, far=100).
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileCubemapShader?.();
  const bakeScene = new THREE.Scene();
  const bakeGeo = new THREE.SphereGeometry(40, 28, 18);
  const bakeMaterial = skyMaterial.clone();
  bakeMaterial.uniforms.uIsEnvBake = { value: 1.0 };
  const bakeMesh = new THREE.Mesh(bakeGeo, bakeMaterial);
  bakeScene.add(bakeMesh);
  let envRenderTarget = null;
  let lastBakeHour = -999;
  let lastBakePresetId = null;
  let pmremCooldown = 0;
  let pmremDirty = true;

  // Iluminação principal: sol/lua com sombras calibradas + hemisférica + ambiente + bounce sutil.
  const sunLight = new THREE.DirectionalLight(activeData.sunColor, activeData.sunIntensity);
  sunLight.name = 'SunMoonKeyLight';
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -68;
  sunLight.shadow.camera.right = 68;
  sunLight.shadow.camera.top = 68;
  sunLight.shadow.camera.bottom = -68;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 280;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.045;
  const initShadowSize = QUALITY_LEVELS[currentQuality].shadowMapSize;
  sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
  sunLight.target.position.set(0, 0, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    activeData.hemiSky,
    activeData.hemiGround,
    activeData.hemiIntensity
  );
  hemiLight.name = 'AlpineHemisphereLight';
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(
    activeData.ambientColor,
    activeData.ambientIntensity
  );
  ambientLight.name = 'AlpineAmbientFill';
  scene.add(ambientLight);

  // Rebote suave vindo do lado oposto (lago/neve) para não deixar encostas sombreadas lavadas ou pretas.
  const bounceLight = new THREE.DirectionalLight('#6c94b8', 0.22);
  bounceLight.name = 'LakeSnowBounceFill';
  bounceLight.castShadow = false;
  scene.add(bounceLight);

  const fog = new THREE.FogExp2(activeData.fogColor.getHex(), activeData.fogDensity);
  scene.fog = fog;

  // Fitas de neblina matinal e atmosfera subaquática.
  const mist = createMistRibbons();
  scene.add(mist.mistGroup);

  const underwater = createUnderwaterEffects();
  scene.add(underwater.group);

  let userMistLevel = 0.55;
  let lastUnderwaterState = false;

  // Pós-processamento HDR (EffectComposer + HalfFloatType + UnrealBloomPass + OutputPass).
  const size = renderer.getSize(new THREE.Vector2());
  const pixelRatio = renderer.getPixelRatio();
  const rtType = canUseHalfFloatRT(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const composerRT = new THREE.WebGLRenderTarget(
    Math.max(1, Math.round(size.width * pixelRatio)),
    Math.max(1, Math.round(size.height * pixelRatio)),
    {
      type: rtType,
      colorSpace: THREE.LinearSRGBColorSpace,
    }
  );
  composerRT.texture.name = 'AtmosphereComposerRT';

  const composer = new EffectComposer(renderer, composerRT);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(size.width, size.height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, size.width), Math.max(1, size.height)),
    activeData.bloomStrength,
    0.45,
    activeData.bloomThreshold
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let lastAppliedPixelRatio = pixelRatio;

  function syncSkyUniforms(time = 0, windStrength = 0.48) {
    const dirObj = getSunDirectionFromAngles(activeData.sunElevationDeg, activeData.sunAzimuthDeg);
    sunDirection.set(dirObj.x, dirObj.y, dirObj.z).normalize();

    // À noite (nightFactor >= 0.55), sunDirection representa a lua para alinhar luz, disco e reflexo no lago.
    if (activeData.nightFactor >= 0.55) {
      moonDirection.copy(sunDirection);
    } else {
      moonDirection.set(-sunDirection.x, Math.max(0.28, sunDirection.y * 0.55), -sunDirection.z).normalize();
    }

    const u = skyMaterial.uniforms;
    u.uSunDirection.value.copy(sunDirection);
    u.uMoonDirection.value.copy(moonDirection);
    u.uSunColor.value.copy(activeData.sunColor);
    u.uSkyZenith.value.copy(activeData.skyZenith);
    u.uSkyHorizon.value.copy(activeData.skyHorizon);
    u.uCloudTint.value.copy(activeData.cloudTint);
    u.uFogColor.value.copy(activeData.fogColor);
    u.uTime.value = time;
    u.uWindStrength.value = windStrength;
    u.uNightFactor.value = activeData.nightFactor;
    u.uStarsIntensity.value = activeData.starsIntensity;
    u.uSunIntensity.value = activeData.sunIntensity;

    // Copia os uniforms atualizados para o shader do PMREM.
    const bu = bakeMaterial.uniforms;
    bu.uSunDirection.value.copy(sunDirection);
    bu.uMoonDirection.value.copy(moonDirection);
    bu.uSunColor.value.copy(activeData.sunColor);
    bu.uSkyZenith.value.copy(activeData.skyZenith);
    bu.uSkyHorizon.value.copy(activeData.skyHorizon);
    bu.uCloudTint.value.copy(activeData.cloudTint);
    bu.uFogColor.value.copy(activeData.fogColor);
    bu.uTime.value = time;
    bu.uWindStrength.value = windStrength;
    bu.uNightFactor.value = activeData.nightFactor;
    bu.uStarsIntensity.value = activeData.starsIntensity;
    bu.uSunIntensity.value = activeData.sunIntensity;
    bu.uIsEnvBake.value = 1.0;
  }

  function applyLightingAndPost(isUnderwater) {
    sunLight.position.copy(sunDirection).multiplyScalar(140);
    sunLight.color.copy(activeData.sunColor);
    sunLight.intensity = isUnderwater ? activeData.sunIntensity * 0.68 : activeData.sunIntensity;

    hemiLight.color.copy(activeData.hemiSky);
    hemiLight.groundColor.copy(activeData.hemiGround);
    hemiLight.intensity = isUnderwater ? activeData.hemiIntensity * 0.72 : activeData.hemiIntensity;

    ambientLight.color.copy(activeData.ambientColor);
    ambientLight.intensity = isUnderwater ? Math.max(0.32, activeData.ambientIntensity * 1.2) : activeData.ambientIntensity;

    bounceLight.position.set(-sunDirection.x * 80, 18, -sunDirection.z * 80);
    bounceLight.color.copy(activeData.skyHorizon).lerp(tempColor.set('#6da8c4'), 0.45);
    bounceLight.intensity = THREE.MathUtils.lerp(0.24, 0.16, activeData.nightFactor);

    if (isUnderwater) {
      underwaterFogColor
        .set('#0e4959')
        .lerp(tempColor.set('#061a26'), activeData.nightFactor * 0.80);
      fog.color.copy(underwaterFogColor);
      fog.density = 0.068;
    } else {
      fog.color.copy(activeData.fogColor);
      fog.density = activeData.fogDensity;
    }

    renderer.toneMappingExposure = activeData.exposure;
    bloomPass.strength = isUnderwater ? activeData.bloomStrength * 0.85 : activeData.bloomStrength;
    bloomPass.threshold = activeData.bloomThreshold;
    bloomPass.enabled = QUALITY_LEVELS[currentQuality].bloomEnabled;
    syncActivePresetExport();
  }

  function bakeEnvironment() {
    const pmremSize = currentQuality === 'low' ? 64 : 128;
    const prevEnv = envRenderTarget;
    envRenderTarget = pmremGenerator.fromScene(bakeScene, 0.0, 0.1, 100, { size: pmremSize });
    scene.environment = envRenderTarget.texture;
    if (prevEnv) prevEnv.dispose();
    lastBakeHour = activeData.solarHour;
    lastBakePresetId = activeData.id;
    pmremDirty = false;
    pmremCooldown = 0.18;
  }

  function applyPreset(presetId, { immediate = false } = {}) {
    const targetCfg = TIME_PRESETS[presetId];
    if (!targetCfg) return;
    if (immediate) {
      transitionStart = null;
      transitionTarget = null;
      transitionElapsed = 0;
      Object.assign(activeData, clonePresetData(targetCfg));
      syncSkyUniforms(skyMaterial.uniforms.uTime.value, skyMaterial.uniforms.uWindStrength.value);
      applyLightingAndPost(lastUnderwaterState);
      bakeEnvironment();
      return;
    }
    transitionStart = clonePresetData(activeData);
    transitionTarget = clonePresetData(targetCfg);
    transitionElapsed = 0;
    pmremDirty = true;
  }

  function setSolarHour(hour) {
    transitionStart = null;
    transitionTarget = null;
    sampleSolarCycle(hour, activeData);
    syncSkyUniforms(skyMaterial.uniforms.uTime.value, skyMaterial.uniforms.uWindStrength.value);
    applyLightingAndPost(lastUnderwaterState);
    if (wrapHourDelta(activeData.solarHour, lastBakeHour) >= 0.25) {
      pmremDirty = true;
    }
  }

  function setMistLevel(level) {
    userMistLevel = THREE.MathUtils.clamp(level, 0, 1);
  }

  function setQuality(nextQuality) {
    if (!QUALITY_LEVELS[nextQuality]) return;
    currentQuality = nextQuality;
    const cfg = QUALITY_LEVELS[nextQuality];
    bloomPass.enabled = cfg.bloomEnabled;

    if (sunLight.shadow.mapSize.x !== cfg.shadowMapSize) {
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      sunLight.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);
      sunLight.shadow.needsUpdate = true;
    }

    const s = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    if (pr !== lastAppliedPixelRatio) {
      lastAppliedPixelRatio = pr;
      composer.setPixelRatio(pr);
    }
    composer.setSize(s.width, s.height);
    bakeEnvironment();
  }

  function onResize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const pr = renderer.getPixelRatio();
    if (pr !== lastAppliedPixelRatio) {
      lastAppliedPixelRatio = pr;
      composer.setPixelRatio(pr);
    }
    composer.setSize(w, h);
    bloomPass.resolution.set(w * pr, h * pr);
  }

  function update({
    elapsed = 0,
    delta = 0.016,
    windStrength = 0.48,
    camera: cam = camera,
    mistLevel = userMistLevel,
    isUnderwater = false,
  } = {}) {
    userMistLevel = THREE.MathUtils.clamp(mistLevel, 0, 1);
    lastUnderwaterState = Boolean(isUnderwater);

    // Transição suave entre presets de horário.
    if (transitionStart && transitionTarget) {
      transitionElapsed += Math.max(delta, 0);
      const u = Math.min(transitionElapsed / transitionDuration, 1);
      const ease = u * u * (3 - 2 * u);
      lerpPresetData(activeData, transitionStart, transitionTarget, ease);
      if (wrapHourDelta(activeData.solarHour, lastBakeHour) >= 0.25) {
        pmremDirty = true;
      }
      if (u >= 1) {
        transitionStart = null;
        transitionTarget = null;
        pmremDirty = true;
      }
    }

    syncSkyUniforms(elapsed, windStrength);
    applyLightingAndPost(lastUnderwaterState);

    // Mantém a abóbada centrada na câmera em XZ para nunca alcançar a borda do céu.
    if (cam) {
      skyMesh.position.set(cam.position.x, 0, cam.position.z);
    }

    // Re-bake de PMREM apenas sob demanda e com cooldown leve para nunca engasgar.
    if (pmremCooldown > 0) pmremCooldown -= Math.max(delta, 0);
    if (pmremDirty && pmremCooldown <= 0) {
      bakeEnvironment();
    } else if (
      lastBakePresetId !== activeData.id &&
      !transitionStart &&
      pmremCooldown <= 0
    ) {
      bakeEnvironment();
    }

    // Atualiza fitas de neblina matinal nas enseadas/base dos picos.
    const mistActive = !lastUnderwaterState && userMistLevel * activeData.mistOpacity > 0.005;
    mist.mistGroup.visible = mistActive;
    if (mistActive) {
      tempColor
        .copy(activeData.fogColor)
        .lerp(activeData.skyHorizon, 0.35)
        .lerp(activeData.cloudTint, 0.25);
      const globalMist = userMistLevel * activeData.mistOpacity;
      for (let i = 0; i < mist.items.length; i++) {
        const { mesh, mat, spec } = mist.items[i];
        const driftPhase = Math.sin(elapsed * 0.075 * spec.speed * (0.65 + windStrength * 1.1) + spec.phase);
        const dirX = Math.cos(spec.rotY);
        const dirZ = -Math.sin(spec.rotY);
        mesh.position.x = spec.x + dirX * driftPhase * spec.drift;
        mesh.position.z = spec.z + dirZ * driftPhase * spec.drift;
        mesh.position.y = spec.y + Math.sin(elapsed * 0.16 + spec.phase) * 0.22;
        mat.color.copy(tempColor);
        const breathe = 0.88 + 0.12 * Math.sin(elapsed * 0.19 + spec.phase * 1.7);
        mat.opacity = spec.baseOpacity * globalMist * breathe;
      }
    }

    // Atualiza micro-bolhas e feixes de luz subaquáticos quando submerso.
    underwater.group.visible = lastUnderwaterState;
    if (lastUnderwaterState) {
      const cx = cam ? cam.position.x : 6.5;
      const cz = cam ? cam.position.z : 16.5;
      underwater.bubbleMat.uniforms.uTime.value = elapsed;
      underwater.bubbleMat.uniforms.uCenterXZ.value.set(cx, 0, cz);
      underwater.bubbleMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      underwater.bubbleMat.uniforms.uColor.value
        .set('#b7f3f5')
        .lerp(tempColor.set('#5e8ea8'), activeData.nightFactor * 0.65);

      // Inclinação refratada visível do sol/lua sob a superfície (aponta para cima rumo à luz).
      rayDir.set(sunDirection.x * 0.50, 1.0, sunDirection.z * 0.50).normalize();
      rayQuat.setFromUnitVectors(rayUp, rayDir);
      const rayColor = tempColor
        .set('#96f4ef')
        .lerp(activeData.sunColor, 0.34)
        .multiplyScalar(1.0 - activeData.nightFactor * 0.52);

      // Mantém shafts exatamente sobre o píer/barco quando próximo da vista Subaquático; acompanha se mergulhar longe.
      const anchorX = 9.9;
      const anchorZ = 18.6;
      const distSq = (cx - anchorX) * (cx - anchorX) + (cz - anchorZ) * (cz - anchorZ);
      const shiftX = distSq > 144 ? cx - anchorX : 0;
      const shiftZ = distSq > 144 ? cz - anchorZ : 0;

      for (let i = 0; i < underwater.rays.length; i++) {
        const { mesh, mat, def } = underwater.rays[i];
        const halfLen = def.h * 0.5;
        const topX = def.x + shiftX + Math.sin(elapsed * 0.22 + i * 1.3) * 0.28;
        const topZ = def.z + shiftZ + Math.cos(elapsed * 0.17 + i * 1.7) * 0.28;
        // Ancora o topo do cone logo abaixo de WATER_LEVEL para nunca atravessar a superfície.
        mesh.position.set(
          topX - rayDir.x * halfLen,
          WATER_LEVEL - 0.04 - rayDir.y * halfLen,
          topZ - rayDir.z * halfLen
        );
        mesh.quaternion.copy(rayQuat);
        mat.uniforms.uTime.value = elapsed;
        mat.uniforms.uColor.value.copy(rayColor);
        mat.uniforms.uOpacity.value = def.opacity * (1.0 - activeData.nightFactor * 0.45);
      }
    }
  }

  function render(r = renderer, s = scene, c = camera, _isUnderwater = false) {
    renderPass.scene = s;
    renderPass.camera = c;
    if (currentQuality === 'low' || !QUALITY_LEVELS[currentQuality].bloomEnabled) {
      r.render(s, c);
      return;
    }
    composer.render();
  }

  function getState() {
    syncActivePresetExport();
    return {
      sunDirection,
      sunColor: activeData.sunColor,
      skyZenith: activeData.skyZenith,
      skyHorizon: activeData.skyHorizon,
      fogColor: fog.color,
      fogDensity: fog.density,
      nightFactor: activeData.nightFactor,
      activePreset: activePresetExport,
    };
  }

  function dispose() {
    skyGeo.dispose();
    skyMaterial.dispose();
    bakeGeo.dispose();
    bakeMaterial.dispose();
    envRenderTarget?.dispose();
    pmremGenerator.dispose();

    mist.planeGeo.dispose();
    mist.mistTex.dispose();
    mist.items.forEach(({ mat }) => mat.dispose());

    underwater.bubbleGeo.dispose();
    underwater.bubbleMat.dispose();
    underwater.rayGeo.dispose();
    underwater.rays.forEach(({ mat }) => mat.dispose());

    bloomPass.dispose?.();
    outputPass.dispose?.();
    composer.dispose();

    sunLight.shadow.map?.dispose();
    scene.remove(skyMesh, sunLight, sunLight.target, hemiLight, ambientLight, bounceLight, mist.mistGroup, underwater.group);
  }

  // Inicialização imediata para que getState() e scene.environment já estejam prontos no frame 0.
  syncSkyUniforms(0, 0.48);
  applyLightingAndPost(false);
  bakeEnvironment();

  return {
    skyMesh,
    sunLight,
    mistGroup: mist.mistGroup,
    getState,
    applyPreset,
    setSolarHour,
    setMistLevel,
    setQuality,
    onResize,
    render,
    update,
    dispose,
  };
}
