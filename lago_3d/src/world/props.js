// Props heróicos e storytelling do Lago Alpino:
// píer de cedro envelhecido com lanternas, barco a remo entalhado amarrado com cabo catenário vivo,
// cabana alpina com lareira/fumaça e janelas quentes, além de integrar cachoeira e vida selvagem.

import * as THREE from 'three';
import {
  WATER_LEVEL,
  DOCK_CONFIG,
  BOAT_CONFIG,
  CABIN_CONFIG,
  getDockBasis,
} from '../core/config.js';
import { createRng, periodicFbm2D, fbm2D, clamp, lerp, smoothstep } from '../core/noise.js';
import { getTerrainHeight } from '../core/terrainField.js';
import { sampleWaveHeight } from '../core/waveField.js';
import { createWaterfall } from './waterfall.js';
import { createWildlife } from './wildlife.js';

// ================= Geradores de Texturas PBR Procedurais =================

function registerTex(canvas, { isColor = false, repeatX = 1, repeatY = 1, disposables }) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  disposables.push(tex);
  return tex;
}

function createWoodTextures(disposables, opts = {}) {
  const {
    w = 512,
    h = 256,
    baseRGB = [118, 96, 74],
    grainContrast = 28,
    planks = 1,
    mossAmount = 0.0,
    roughBase = 0.72,
    roughVar = 0.2,
    seed = 101,
    repeatX = 1,
    repeatY = 1,
  } = opts;

  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = rCanvas.width = w;
  aCanvas.height = bCanvas.height = rCanvas.height = h;

  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');
  const aImg = aCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);

  const rng = createRng(seed);
  const plankOffsets = Array.from({ length: planks }, () => ({
    uOff: rng() * 10,
    vOff: rng() * 10,
    tint: 0.88 + rng() * 0.24,
  }));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const pIdx = Math.min(planks - 1, Math.floor(v * planks));
    const localV = (v * planks) % 1;
    const po = plankOffsets[pIdx];
    const seam = planks > 1 ? Math.min(localV, 1 - localV) * planks : 1.0;
    const seamMask = planks > 1 ? smoothstep(0.012, 0.048, seam) : 1.0;

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const fiber = periodicFbm2D(u + po.uOff, (localV + po.vOff) * 4.5, 6, 4, seed + pIdx * 17);
      const ring = Math.sin(((localV - 0.5) * 26.0 + fiber * 6.5) * 0.72) * 0.5 + 0.5;
      const fine = periodicFbm2D(u * 2.0, localV * 14.0, 8, 3, seed + 211);
      const weather = periodicFbm2D(u, v, 3, 3, seed + 307);

      const grain = (ring * 0.52 + fiber * 0.32 + fine * 0.16 - 0.5) * grainContrast;
      const plankScale = po.tint * (0.42 + 0.58 * seamMask);
      const moss =
        mossAmount > 0
          ? clamp((weather - 0.54) * 2.8 + (1 - seamMask) * 0.45, 0, 1) * mossAmount
          : 0;

      // Leve prateamento de cedro envelhecido pelo sol/chuva.
      let r = baseRGB[0] * plankScale + grain;
      let g = baseRGB[1] * plankScale + grain * 0.92;
      let b = baseRGB[2] * plankScale + grain * 0.82;
      if (moss > 0.01) {
        r = lerp(r, 64, moss * 0.65);
        g = lerp(g, 88, moss * 0.65);
        b = lerp(b, 50, moss * 0.58);
      }

      const i = (y * w + x) * 4;
      aImg.data[i] = clamp(Math.round(r), 0, 255);
      aImg.data[i + 1] = clamp(Math.round(g), 0, 255);
      aImg.data[i + 2] = clamp(Math.round(b), 0, 255);
      aImg.data[i + 3] = 255;

      const bh = clamp(Math.round((0.35 + ring * 0.32 + fine * 0.25) * seamMask * 255), 0, 255);
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bh;
      bImg.data[i + 3] = 255;

      const rough = clamp(roughBase + (0.5 - ring) * roughVar + moss * 0.14 + (1 - seamMask) * 0.2, 0.08, 0.98);
      const rv = Math.round(rough * 255);
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Pequenos nós sutis de madeira.
  for (let k = 0; k < Math.max(3, planks * 2); k++) {
    const kx = rng() * w;
    const ky = ((Math.floor(rng() * planks) + 0.2 + rng() * 0.6) / planks) * h;
    const rx = 4 + rng() * 8;
    const ry = 2 + rng() * 4;
    aCtx.save();
    aCtx.globalAlpha = 0.28;
    aCtx.fillStyle = '#2d2118';
    aCtx.beginPath();
    aCtx.ellipse(kx, ky, rx, ry, (rng() - 0.5) * 0.16, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();
    bCtx.save();
    bCtx.globalAlpha = 0.4;
    bCtx.fillStyle = '#333';
    bCtx.beginPath();
    bCtx.ellipse(kx, ky, rx, ry, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  return {
    map: registerTex(aCanvas, { isColor: true, repeatX, repeatY, disposables }),
    bumpMap: registerTex(bCanvas, { isColor: false, repeatX, repeatY, disposables }),
    roughnessMap: registerTex(rCanvas, { isColor: false, repeatX, repeatY, disposables }),
  };
}

function createSlateRoofTextures(disposables) {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = rCanvas.width = size;
  aCanvas.height = bCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');
  const rng = createRng(9123);

  aCtx.fillStyle = '#1f252c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 10;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offX = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offX + 1.5;
      const y = r * rowH + 1.5;
      const shade = 40 + Math.floor(rng() * 24);
      const blue = shade + 6 + Math.floor(rng() * 8);
      const lichen = rng() < 0.14;
      aCtx.fillStyle = lichen
        ? `rgb(${shade + 6}, ${shade + 16}, ${shade + 4})`
        : `rgb(${shade}, ${shade + 3}, ${blue})`;
      aCtx.fillRect(x, y, colW - 3, rowH - 2.5);
      // Borda inferior sombreada.
      aCtx.fillStyle = 'rgba(0,0,0,0.42)';
      aCtx.fillRect(x, y + rowH - 5, colW - 3, 2.5);

      const bv = 135 + Math.floor(rng() * 80);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, colW - 3, rowH - 2.5);
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(x, y + rowH - 4.5, colW - 3, 2.5);

      const rv = 115 + Math.floor(rng() * 55);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, colW - 3, rowH - 2.5);
    }
  }

  return {
    map: registerTex(aCanvas, { isColor: true, repeatX: 2.2, repeatY: 1.8, disposables }),
    bumpMap: registerTex(bCanvas, { isColor: false, repeatX: 2.2, repeatY: 1.8, disposables }),
    roughnessMap: registerTex(rCanvas, { isColor: false, repeatX: 2.2, repeatY: 1.8, disposables }),
  };
}

function createStoneMasonryTextures(disposables, opts = {}) {
  const { seed = 6241, repeatX = 2.5, repeatY = 1.4, irregular = false } = opts;
  const size = 512;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = rCanvas.width = size;
  aCanvas.height = bCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');
  const rng = createRng(seed);

  aCtx.fillStyle = '#43413d';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  if (irregular) {
    // Alvenaria rústica irregular para chaminé alpina (sem aparência de tijolinho uniforme!).
    for (let i = 0; i < 165; i++) {
      const cx = rng() * size;
      const cy = rng() * size;
      const sw = 38 + rng() * 76;
      const sh = 24 + rng() * 44;
      const tone = 82 + Math.floor(rng() * 68);
      const warm = Math.floor((rng() - 0.38) * 32);
      const moss = rng() < 0.16;
      const col = moss
        ? `rgb(${clamp(tone - 8, 52, 160)}, ${clamp(tone + 12, 62, 175)}, ${clamp(tone - 14, 48, 150)})`
        : `rgb(${clamp(tone + warm, 56, 195)}, ${clamp(tone + Math.floor(warm * 0.48), 54, 190)}, ${clamp(tone - warm * 0.45, 50, 185)})`;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          aCtx.fillStyle = col;
          aCtx.beginPath();
          aCtx.roundRect(cx + ox - sw * 0.5, cy + oy - sh * 0.5, sw, sh, 10 + rng() * 6);
          aCtx.fill();

          const bv = 140 + Math.floor(rng() * 90);
          bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
          bCtx.beginPath();
          bCtx.roundRect(cx + ox - sw * 0.5, cy + oy - sh * 0.5, sw, sh, 10 + rng() * 6);
          bCtx.fill();

          const rv = 185 + Math.floor(rng() * 52);
          rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
          rCtx.beginPath();
          rCtx.roundRect(cx + ox - sw * 0.5, cy + oy - sh * 0.5, sw, sh, 10 + rng() * 6);
          rCtx.fill();
        }
      }
    }
  } else {
    const courses = 9;
    const courseH = size / courses;
    for (let row = 0; row < courses; row++) {
      let x = -rng() * 28;
      const y = row * courseH;
      while (x < size) {
        const sw = 48 + rng() * 68;
        const sh = courseH - 6 - rng() * 3;
        const sy = y + 3 + (rng() - 0.5) * 2;
        const tone = 104 + Math.floor(rng() * 52);
        const warm = Math.floor((rng() - 0.45) * 18);
        aCtx.fillStyle = `rgb(${clamp(tone + warm, 60, 200)}, ${clamp(tone + Math.floor(warm * 0.5), 60, 200)}, ${clamp(tone - warm * 0.4, 60, 200)})`;
        aCtx.beginPath();
        aCtx.roundRect(x + 3, sy, sw - 6, sh, 8);
        aCtx.fill();

        const bv = 155 + Math.floor(rng() * 80);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.beginPath();
        bCtx.roundRect(x + 3, sy, sw - 6, sh, 8);
        bCtx.fill();

        const rv = 175 + Math.floor(rng() * 55);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.beginPath();
        rCtx.roundRect(x + 3, sy, sw - 6, sh, 8);
        rCtx.fill();

        x += sw;
      }
    }
  }

  return {
    map: registerTex(aCanvas, { isColor: true, repeatX, repeatY, disposables }),
    bumpMap: registerTex(bCanvas, { isColor: false, repeatX, repeatY, disposables }),
    roughnessMap: registerTex(rCanvas, { isColor: false, repeatX, repeatY, disposables }),
  };
}

function createDarkWindowTexture(disposables, panesX = 2, panesY = 2) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Vidro escuro refletivo para luz do dia (não alaranjado às 9h50 da manhã!).
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#2b3e50');
  grad.addColorStop(0.55, '#1a2633');
  grad.addColorStop(1.0, '#121922');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#241812';
  for (let i = 1; i < panesX; i++) {
    ctx.fillRect((size / panesX) * i - 4, 0, 8, size);
  }
  for (let j = 1; j < panesY; j++) {
    ctx.fillRect(0, (size / panesY) * j - 4, size, 8);
  }
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#241812';
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

function createWoolBlanketTexture(disposables) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#7e352e';
  ctx.fillRect(0, 0, size, size);
  // Listras tecidas alpinas discretas em creme e bordô escuro.
  ctx.fillStyle = 'rgba(225, 206, 178, 0.42)';
  ctx.fillRect(0, 34, size, 12);
  ctx.fillRect(0, size - 46, size, 12);
  ctx.fillStyle = 'rgba(54, 18, 16, 0.45)';
  ctx.fillRect(0, 52, size, 6);
  ctx.fillRect(0, size - 58, size, 6);
  // Trama de lã sutil.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

function createRopeTextures(disposables) {
  const w = 256;
  const h = 64;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = w;
  aCanvas.height = bCanvas.height = h;
  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const aImg = aCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const twist = Math.sin((u * 26 + v * 3) * Math.PI * 2) * 0.5 + 0.5;
      const fiber = Math.sin((u * 90 - v * 12) * Math.PI * 2) * 0.5 + 0.5;
      const shade = 0.6 + twist * 0.34 + fiber * 0.1;
      const i = (y * w + x) * 4;
      aImg.data[i] = clamp(Math.round(168 * shade), 0, 255);
      aImg.data[i + 1] = clamp(Math.round(138 * shade), 0, 255);
      aImg.data[i + 2] = clamp(Math.round(92 * shade), 0, 255);
      aImg.data[i + 3] = 255;
      const bv = clamp(Math.round((twist * 0.78 + fiber * 0.22) * 255), 0, 255);
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
      bImg.data[i + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: registerTex(aCanvas, { isColor: true, repeatX: 5, repeatY: 1, disposables }),
    bumpMap: registerTex(bCanvas, { isColor: false, repeatX: 5, repeatY: 1, disposables }),
  };
}

function createWindowGlowTexture(disposables, panesX = 2, panesY = 2) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Interior quente âmbar-dourado mais brilhante no centro (efeito lareira/abajur).
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.62, size * 0.08, size * 0.5, size * 0.5, size * 0.72);
  grad.addColorStop(0.0, '#fff0c2');
  grad.addColorStop(0.45, '#ffaa44');
  grad.addColorStop(0.85, '#b84b14');
  grad.addColorStop(1.0, '#5a1e08');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Cortinas sutis nas laterais para realismo aconchegante.
  ctx.fillStyle = 'rgba(72, 30, 12, 0.36)';
  ctx.fillRect(0, 0, size * 0.14, size);
  ctx.fillRect(size * 0.86, 0, size * 0.14, size);

  // Montantes finos de madeira escura.
  ctx.fillStyle = '#241812';
  for (let i = 1; i < panesX; i++) {
    ctx.fillRect((size / panesX) * i - 4, 0, 8, size);
  }
  for (let j = 1; j < panesY; j++) {
    ctx.fillRect(0, (size / panesY) * j - 4, size, 8);
  }
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#241812';
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

function createSoftRadialTexture(disposables, innerColor = 'rgba(255,215,140,1)', midColor = 'rgba(255,155,60,0.45)', outerColor = 'rgba(255,120,30,0)') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.32, midColor);
  grad.addColorStop(1.0, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

function createSmokeTexture(disposables) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const d = Math.hypot(nx, ny);
      const rad = Math.pow(clamp(1.0 - d, 0, 1), 1.6);
      const wisp = 0.65 + 0.35 * fbm2D(nx * 2.5 + 3.2, ny * 2.5 - 2.1, 3, 2.0, 0.5, 811);
      const a = clamp(rad * wisp, 0, 1);
      const i = (y * size + x) * 4;
      img.data[i] = 220;
      img.data[i + 1] = 224;
      img.data[i + 2] = 232;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);
  return tex;
}

// Injeta faixa úmida brilhante + musgo na linha d'água (usado nas estacas do píer, escada e casco).
function applyWaterlineShader(mat, waterLevel, wetTop = 0.42, mossStrength = 0.65) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterLevel = { value: waterLevel };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vWlWorldY;
        varying vec3 vWlWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wlWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wlWp = instanceMatrix * wlWp;
        #endif
        wlWp = modelMatrix * wlWp;
        vWlWorldY = wlWp.y;
        vWlWorldPos = wlWp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterLevel;
        varying float vWlWorldY;
        varying vec3 vWlWorldPos;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float wlNoise = 0.5 + 0.5 * sin(vWlWorldPos.x * 5.2 + vWlWorldPos.z * 4.7);
        float wlBand = smoothstep(uWaterLevel + ${wetTop.toFixed(2)} + wlNoise * 0.14, uWaterLevel + 0.04, vWlWorldY);
        diffuseColor.rgb *= mix(1.0, 0.46, wlBand);
        float algaeMask = smoothstep(uWaterLevel + 0.28 + wlNoise * 0.08, uWaterLevel + 0.02, vWlWorldY)
                        * smoothstep(uWaterLevel - 1.15, uWaterLevel - 0.12, vWlWorldY);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.065, 0.115, 0.045), algaeMask * ${mossStrength.toFixed(2)});`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wlWetR = smoothstep(uWaterLevel + ${(wetTop + 0.06).toFixed(2)}, uWaterLevel + 0.05, vWlWorldY);
        roughnessFactor = mix(roughnessFactor, 0.14, wlWetR);`
      );
  };
}

// Geometria de corda tubular reutilizável cujo buffer é atualizado in-place (zero GC no frame loop).
function createDynamicRopeMesh(material, pathSegs = 20, radialSegs = 7, radius = 0.026, disposables) {
  const ringVerts = radialSegs + 1;
  const vertCount = (pathSegs + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let i = 0; i <= pathSegs; i++) {
    const u = i / pathSegs;
    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const idx = i * ringVerts + j;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }
  for (let i = 0; i < pathSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = a + 1;
      const c = a + ringVerts;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  disposables.push(geo);

  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  function updateRope(start, end, sag, swayX, swayZ) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    for (let i = 0; i <= pathSegs; i++) {
      const s = i / pathSegs;
      const arch = 4 * s * (1 - s); // 0 nas pontas, 1 no meio
      _p.set(
        start.x + dx * s + swayX * arch,
        start.y + dy * s - sag * arch,
        start.z + dz * s + swayZ * arch
      );
      _t.set(
        dx + swayX * (4 - 8 * s),
        dy - sag * (4 - 8 * s),
        dz + swayZ * (4 - 8 * s)
      ).normalize();
      _n.crossVectors(_t, _up);
      if (_n.lengthSq() < 1e-4) _n.set(1, 0, 0);
      else _n.normalize();
      _b.crossVectors(_n, _t).normalize();

      for (let j = 0; j <= radialSegs; j++) {
        const ang = (j / radialSegs) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = _n.x * ca + _b.x * sa;
        const ny = _n.y * ca + _b.y * sa;
        const nz = _n.z * ca + _b.z * sa;
        const idx = (i * ringVerts + j) * 3;
        positions[idx] = _p.x + nx * radius;
        positions[idx + 1] = _p.y + ny * radius;
        positions[idx + 2] = _p.z + nz * radius;
        normals[idx] = nx;
        normals[idx + 1] = ny;
        normals[idx + 2] = nz;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }

  return { mesh, updateRope };
}

function createCoiledRopeMesh(material, disposables, loops = 3.6, baseRadius = 0.085, tubeRadius = 0.022) {
  const pts = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * loops * Math.PI * 2;
    const r = baseRadius + t * 0.16;
    const y = tubeRadius + Math.floor(t * 1.9) * tubeRadius * 1.25 + Math.sin(ang * 2) * 0.003;
    pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 52, tubeRadius, 7, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  disposables.push(geo);
  return mesh;
}

function createBrassLantern(brassMat, glassMat, filamentMat, haloTex, disposables, lightIntensity = 2.6, lightDist = 14) {
  const pivot = new THREE.Group();

  // Corrente/haste de suspensão.
  const hookGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6);
  const hook = new THREE.Mesh(hookGeo, brassMat);
  hook.position.y = -0.08;
  pivot.add(hook);

  const capGeo = new THREE.ConeGeometry(0.145, 0.11, 6);
  const cap = new THREE.Mesh(capGeo, brassMat);
  cap.position.y = -0.19;
  cap.castShadow = true;
  pivot.add(cap);

  const topRingGeo = new THREE.TorusGeometry(0.088, 0.012, 6, 12);
  topRingGeo.rotateX(Math.PI / 2);
  const topRing = new THREE.Mesh(topRingGeo, brassMat);
  topRing.position.y = -0.245;
  pivot.add(topRing);

  const glassGeo = new THREE.CylinderGeometry(0.075, 0.068, 0.22, 8);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.y = -0.355;
  pivot.add(glass);

  const coreGeo = new THREE.SphereGeometry(0.036, 8, 8);
  const core = new THREE.Mesh(coreGeo, filamentMat);
  core.position.y = -0.355;
  pivot.add(core);

  const baseGeo = new THREE.CylinderGeometry(0.092, 0.115, 0.048, 6);
  const base = new THREE.Mesh(baseGeo, brassMat);
  base.position.y = -0.48;
  pivot.add(base);

  // Hastes laterais da gaiola de latão.
  const barGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.23, 5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bar = new THREE.Mesh(barGeo, brassMat);
    bar.position.set(Math.cos(a) * 0.084, -0.355, Math.sin(a) * 0.084);
    pivot.add(bar);
  }

  // Halo suave aditivo para brilho cinematográfico ao entardecer/noite.
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: new THREE.Color('#ffaa44'),
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = -0.355;
  halo.scale.set(1.15, 1.15, 1);
  pivot.add(halo);

  const light = new THREE.PointLight('#ffaa4a', lightIntensity, lightDist, 1.85);
  light.position.y = -0.36;
  pivot.add(light);

  disposables.push(hookGeo, capGeo, topRingGeo, glassGeo, coreGeo, baseGeo, barGeo, haloMat);
  return { pivot, light, haloMat };
}

// ================= Construção do Casco Esculpido do Barco a Remo =================

function boatHalfBeam(u, beam) {
  const uu = clamp(u, -1, 1);
  const base = Math.pow(Math.max(0, 1 - uu * uu), 0.62);
  // Popa levemente mais cheia (-Z), proa esguia (+Z).
  const asym = 1.0 - 0.06 * uu;
  return beam * 0.5 * base * asym;
}

function boatSheerY(u) {
  const uu = clamp(u, -1, 1);
  return 0.34 + 0.19 * Math.pow(Math.abs(uu), 2.05) + 0.035 * smoothstep(0.0, 1.0, uu);
}

function boatKeelY(u) {
  const uu = clamp(u, -1, 1);
  return -0.22 + 0.15 * Math.pow(Math.abs(uu), 2.65);
}

function buildHullShellGeometry(length, beam, wallOffset = 0, flipNormals = false, disposables) {
  const segU = 28;
  const segT = 16; // -1 (bombordo) -> 0 (quilha) -> +1 (boreste)
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let iu = 0; iu <= segU; iu++) {
    const vNorm = iu / segU;
    const u = vNorm * 2 - 1;
    const z = u * length * 0.5;
    const wMax = Math.max(0.01, boatHalfBeam(u, beam) - wallOffset);
    const yTop = boatSheerY(u);
    const yKeel = boatKeelY(u) + (wallOffset > 0 ? wallOffset * 0.7 : 0);

    for (let it = 0; it <= segT; it++) {
      const sNorm = it / segT;
      const s = sNorm * 2 - 1; // [-1, 1]
      const absS = Math.abs(s);
      const x = Math.sign(s) * wMax * Math.pow(Math.sin(absS * Math.PI * 0.5), 0.74);
      const y = lerp(yKeel, yTop, Math.pow(absS, 1.42));
      verts.push(x, y, z);
      uvs.push(vNorm * 1.4, sNorm);
    }
  }

  const stride = segT + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let it = 0; it < segT; it++) {
      const a = iu * stride + it;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (flipNormals) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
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

function buildGunwaleRimGeometry(length, beam, sideSign, disposables) {
  const pts = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const u = (i / segs) * 2 - 1;
    const z = u * length * 0.5;
    const x = sideSign * boatHalfBeam(u, beam);
    const y = boatSheerY(u);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 36, 0.036, 7, false);
  disposables.push(geo);
  return geo;
}

function buildRibGeometry(u, length, beam, disposables) {
  const pts = [];
  const z = u * length * 0.5;
  const wMax = Math.max(0.03, boatHalfBeam(u, beam) - 0.042);
  const yTop = boatSheerY(u) - 0.01;
  const yKeel = boatKeelY(u) + 0.032;
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * 2 - 1;
    const absS = Math.abs(s);
    const x = Math.sign(s) * wMax * Math.pow(Math.sin(absS * Math.PI * 0.5), 0.74);
    const y = lerp(yKeel, yTop, Math.pow(absS, 1.42));
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 18, 0.016, 5, false);
  disposables.push(geo);
  return geo;
}

function buildOar(woodMat, leatherMat, disposables) {
  const oar = new THREE.Group();
  // Cabo cilíndrico torneado.
  const shaftGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.95, 8);
  shaftGeo.rotateX(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, woodMat);
  shaft.castShadow = true;
  oar.add(shaft);

  // Empunhadura mais fina.
  const gripGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.24, 8);
  gripGeo.rotateX(Math.PI / 2);
  const grip = new THREE.Mesh(gripGeo, woodMat);
  grip.position.z = 1.04;
  oar.add(grip);

  // Colar de couro na altura do forquete.
  const collarGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.14, 8);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, leatherMat);
  collar.position.z = 0.42;
  oar.add(collar);

  // Pá achatada esculpida.
  const bladeGeo = new THREE.BoxGeometry(0.135, 0.016, 0.62);
  const pos = bladeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = clamp((z + 0.31) / 0.62, 0, 1); // 0 = ponta externa, 1 = encaixe no cabo
    const widthScale = lerp(1.0, 0.36, Math.pow(t, 1.8));
    pos.setX(i, pos.getX(i) * widthScale);
  }
  bladeGeo.computeVertexNormals();
  const blade = new THREE.Mesh(bladeGeo, woodMat);
  blade.position.z = -1.16;
  blade.castShadow = true;
  oar.add(blade);

  disposables.push(shaftGeo, gripGeo, collarGeo, bladeGeo);
  return oar;
}

// ================= Fábrica Principal de Props =================

export function createProps({ waterLevel = WATER_LEVEL, onWaterSplash } = {}) {
  const group = new THREE.Group();
  group.name = 'hero-props';
  const disposables = [];
  const interactiveTargets = [];
  const rng = createRng(40499);

  // ---------- Texturas compartilhadas ----------
  const weatheredCedar = createWoodTextures(disposables, {
    w: 512,
    h: 256,
    baseRGB: [126, 112, 96],
    grainContrast: 30,
    planks: 1,
    mossAmount: 0.28,
    roughBase: 0.9,
    roughVar: 0.1,
    seed: 131,
  });
  const pilingWood = createWoodTextures(disposables, {
    w: 256,
    h: 512,
    baseRGB: [128, 108, 88],
    grainContrast: 28,
    planks: 1,
    mossAmount: 0.34,
    roughBase: 0.86,
    roughVar: 0.14,
    seed: 229,
  });
  const boatCedar = createWoodTextures(disposables, {
    w: 512,
    h: 256,
    baseRGB: [152, 90, 48],
    grainContrast: 32,
    planks: 7,
    mossAmount: 0.0,
    roughBase: 0.36,
    roughVar: 0.12,
    seed: 337,
  });
  const cabinLogs = createWoodTextures(disposables, {
    w: 512,
    h: 256,
    baseRGB: [150, 112, 76],
    grainContrast: 30,
    planks: 6,
    mossAmount: 0.06,
    roughBase: 0.84,
    roughVar: 0.14,
    seed: 443,
    repeatX: 1.5,
    repeatY: 1.0,
  });
  const slateTex = createSlateRoofTextures(disposables);
  const stoneTex = createStoneMasonryTextures(disposables);
  const chimneyStoneTex = createStoneMasonryTextures(disposables, { seed: 7717, repeatX: 1.2, repeatY: 2.2, irregular: true });
  const ropeTex = createRopeTextures(disposables);
  const windowGlowTex = createWindowGlowTexture(disposables, 2, 2);
  const tallWindowGlowTex = createWindowGlowTexture(disposables, 3, 2);
  const windowDarkTex = createDarkWindowTexture(disposables, 2, 2);
  const tallWindowDarkTex = createDarkWindowTexture(disposables, 3, 2);
  const woolBlanketTex = createWoolBlanketTexture(disposables);
  const haloTex = createSoftRadialTexture(disposables);
  const smokeTex = createSmokeTexture(disposables);

  // ---------- Materiais ----------
  const deckPlankMat = new THREE.MeshStandardMaterial({
    map: weatheredCedar.map,
    bumpMap: weatheredCedar.bumpMap,
    bumpScale: 0.04,
    roughnessMap: weatheredCedar.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  const pilingMat = new THREE.MeshStandardMaterial({
    map: pilingWood.map,
    bumpMap: pilingWood.bumpMap,
    bumpScale: 0.06,
    roughnessMap: pilingWood.roughnessMap,
    roughness: 0.88,
    metalness: 0.01,
  });
  applyWaterlineShader(pilingMat, waterLevel, 0.44, 0.72);

  // Nunca multiplicar cor escura sobre textura já escura (evita madeira preta esmagada!).
  const beamMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8b6a0'),
    map: pilingWood.map,
    bumpMap: pilingWood.bumpMap,
    bumpScale: 0.045,
    roughness: 0.88,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    map: ropeTex.map,
    bumpMap: ropeTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.94,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4046'),
    roughness: 0.56,
    metalness: 0.68,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9c7b3f'),
    roughness: 0.34,
    metalness: 0.88,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffd38a'),
    emissive: new THREE.Color('#ff9d3b'),
    emissiveIntensity: 0.6,
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.92,
  });
  const filamentMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fff0bd'),
  });
  const windowMat = new THREE.MeshStandardMaterial({
    map: windowDarkTex,
    emissiveMap: windowGlowTex,
    emissive: new THREE.Color('#ffa23c'),
    emissiveIntensity: 0.02,
    roughness: 0.1,
    metalness: 0.48,
  });
  const tallWindowMat = new THREE.MeshStandardMaterial({
    map: tallWindowDarkTex,
    emissiveMap: tallWindowGlowTex,
    emissive: new THREE.Color('#ffa23c'),
    emissiveIntensity: 0.02,
    roughness: 0.1,
    metalness: 0.48,
  });

  disposables.push(
    deckPlankMat,
    pilingMat,
    beamMat,
    ropeMat,
    ironMat,
    brassMat,
    lanternGlassMat,
    filamentMat,
    windowMat,
    tallWindowMat
  );

  // ================= 1. PÍER DE CEDRO ENVELHECIDO =================
  const dockGroup = new THREE.Group();
  dockGroup.name = 'cedar-pier';
  const { fx, fz, rx, rz } = getDockBasis();
  const dockYaw = Math.atan2(fx, fz);
  dockGroup.position.set(DOCK_CONFIG.anchorX, 0, DOCK_CONFIG.anchorZ);
  dockGroup.rotation.y = dockYaw;
  group.add(dockGroup);
  interactiveTargets.push(dockGroup);

  const dockLen = DOCK_CONFIG.length;
  const dockW = DOCK_CONFIG.width;
  const deckY = DOCK_CONFIG.deckY;

  const dockLocalToWorldXZ = (lx, lz) => ({
    x: DOCK_CONFIG.anchorX - lx * rx + lz * fx,
    z: DOCK_CONFIG.anchorZ - lx * rz + lz * fz,
  });

  // Laje e rampa de transição na margem sudeste ligando a praia de seixos ao deck.
  const shoreMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.88,
  });
  disposables.push(shoreMat);
  const abutmentGeo = new THREE.BoxGeometry(dockW + 0.55, 0.72, 1.35);
  const abutment = new THREE.Mesh(abutmentGeo, shoreMat);
  abutment.position.set(0, deckY - 0.39, -0.45);
  abutment.castShadow = true;
  abutment.receiveShadow = true;
  dockGroup.add(abutment);
  disposables.push(abutmentGeo);

  // Vigas longitudinais (stringers) sob as tábuas.
  const stringerGeo = new THREE.BoxGeometry(0.13, 0.19, dockLen + 0.3);
  for (const sx of [-dockW * 0.44, -dockW * 0.15, dockW * 0.15, dockW * 0.44]) {
    const beam = new THREE.Mesh(stringerGeo, beamMat);
    beam.position.set(sx, deckY - 0.135, dockLen * 0.5 - 0.1);
    beam.castShadow = true;
    beam.receiveShadow = true;
    dockGroup.add(beam);
  }
  disposables.push(stringerGeo);

  // Tábuas individuais com pequenas frestas e leve variação orgânica (InstancedMesh).
  const plankPitch = 0.192;
  const plankCount = Math.floor(dockLen / plankPitch);
  const plankGeo = new THREE.BoxGeometry(dockW, 0.044, 0.172);
  const plankMesh = new THREE.InstancedMesh(plankGeo, deckPlankMat, plankCount);
  plankMesh.castShadow = true;
  plankMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const pCol = new THREE.Color();
  for (let i = 0; i < plankCount; i++) {
    const z = i * plankPitch + 0.1;
    const jY = (rng() - 0.5) * 0.011;
    const jW = 0.985 + rng() * 0.036;
    dummy.position.set((rng() - 0.5) * 0.025, deckY - 0.02 + jY, z);
    dummy.rotation.set((rng() - 0.5) * 0.012, (rng() - 0.5) * 0.008, (rng() - 0.5) * 0.01);
    dummy.scale.set(jW, 1, 0.97 + rng() * 0.05);
    dummy.updateMatrix();
    plankMesh.setMatrixAt(i, dummy.matrix);

    const tone = 0.78 + rng() * 0.34;
    const warm = rng() * 0.06;
    pCol.setRGB(tone + warm, tone + warm * 0.4, tone - warm * 0.5);
    plankMesh.setColorAt(i, pCol);
  }
  plankMesh.instanceMatrix.needsUpdate = true;
  plankMesh.instanceColor.needsUpdate = true;
  dockGroup.add(plankMesh);
  disposables.push(plankGeo);

  // Estacas cilíndricas até o fundo real do lago + travessas inferiores + parafusos.
  const bents = [0.65, 3.35, 6.05, 8.75, 11.45, 13.85];
  const crossGeo = new THREE.BoxGeometry(dockW + 0.42, 0.14, 0.16);
  const boltGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.04, 6);
  boltGeo.rotateZ(Math.PI / 2);

  for (let bi = 0; bi < bents.length; bi++) {
    const bz = bents[bi];
    const cross = new THREE.Mesh(crossGeo, beamMat);
    cross.position.set(0, deckY - 0.28, bz);
    cross.castShadow = true;
    cross.receiveShadow = true;
    dockGroup.add(cross);

    for (const sideSign of [-1, 1]) {
      const px = sideSign * (dockW * 0.5 + 0.04);
      const wXZ = dockLocalToWorldXZ(px, bz);
      // Enterra firmemente 1.2m abaixo do leito para zero pontas visíveis na ladeira subaquática.
      const bedY = getTerrainHeight(wXZ.x, wXZ.z) - 1.2;
      let topY = deckY + 0.46;
      if (bi === bents.length - 1 && sideSign === -1) {
        topY = deckY + 2.12; // poste da lanterna na ponta direita
      } else if (bi === bents.length - 1 && sideSign === 1) {
        topY = deckY + 0.58; // cabeço robusto de amarração na ponta esquerda (livre p/ barco!)
      } else if (bi === 0 && sideSign === 1) {
        topY = deckY + 0.62;
      }

      const h = Math.max(1.2, topY - bedY);
      const pilingGeo = new THREE.CylinderGeometry(0.115, 0.132, h, 10);
      const piling = new THREE.Mesh(pilingGeo, pilingMat);
      piling.position.set(px, bedY + h * 0.5, bz);
      piling.rotation.set((rng() - 0.5) * 0.025, rng() * Math.PI, (rng() - 0.5) * 0.025);
      piling.castShadow = true;
      piling.receiveShadow = true;
      dockGroup.add(piling);
      disposables.push(pilingGeo);

      // Parafuso de ferro fixando travessa.
      const bolt = new THREE.Mesh(boltGeo, ironMat);
      bolt.position.set(px + sideSign * 0.125, deckY - 0.28, bz);
      dockGroup.add(bolt);
    }
  }
  disposables.push(crossGeo, boltGeo);

  // Dois postes extras de lanterna (em z=2.6 direita e z=8.4 esquerda) para ritmo fotográfico em zigue-zague.
  const postPositions = [
    { lx: -(dockW * 0.5 + 0.04), lz: 2.6, topY: deckY + 2.08, armDir: 1 },
    { lx: dockW * 0.5 + 0.04, lz: 8.4, topY: deckY + 2.08, armDir: -1 },
    { lx: -(dockW * 0.5 + 0.04), lz: 13.85, topY: deckY + 2.12, armDir: 1 },
  ];
  const armGeo = new THREE.BoxGeometry(0.46, 0.065, 0.065);
  const braceGeo = new THREE.BoxGeometry(0.32, 0.05, 0.05);
  const dockLanterns = [];

  for (let i = 0; i < postPositions.length; i++) {
    const pp = postPositions[i];
    if (i < 2) {
      const wXZ = dockLocalToWorldXZ(pp.lx, pp.lz);
      const bedY = getTerrainHeight(wXZ.x, wXZ.z) - 0.65;
      const h = Math.max(1.8, pp.topY - bedY);
      const pGeo = new THREE.CylinderGeometry(0.095, 0.115, h, 10);
      const pMesh = new THREE.Mesh(pGeo, pilingMat);
      pMesh.position.set(pp.lx, bedY + h * 0.5, pp.lz);
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      dockGroup.add(pMesh);
      disposables.push(pGeo);
    }
    const arm = new THREE.Mesh(armGeo, beamMat);
    arm.position.set(pp.lx + pp.armDir * 0.22, pp.topY - 0.08, pp.lz);
    arm.castShadow = true;
    dockGroup.add(arm);

    const brace = new THREE.Mesh(braceGeo, ironMat);
    brace.position.set(pp.lx + pp.armDir * 0.14, pp.topY - 0.21, pp.lz);
    brace.rotation.z = pp.armDir * Math.PI * 0.24;
    dockGroup.add(brace);

    const lantern = createBrassLantern(brassMat, lanternGlassMat, filamentMat, haloTex, disposables, 2.8, 15);
    lantern.pivot.position.set(pp.lx + pp.armDir * 0.41, pp.topY - 0.11, pp.lz);
    dockGroup.add(lantern.pivot);
    dockLanterns.push({ ...lantern, phase: i * 2.1 });
  }
  disposables.push(armGeo, braceGeo);

  // Corrimão baixo de corda cânhamo somente na borda direita/leste (lado esquerdo livre para o barco!).
  const ropePostZ = [0.65, 3.35, 6.05, 8.75, 11.45];
  for (let i = 0; i < ropePostZ.length - 1; i++) {
    const z0 = ropePostZ[i];
    const z1 = ropePostZ[i + 1];
    const rxLocal = -(dockW * 0.5 + 0.04);
    const pts = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const sag = Math.sin(t * Math.PI) * 0.15;
      pts.push(new THREE.Vector3(rxLocal, deckY + 0.38 - sag, lerp(z0, z1, t)));
    }
    const rCurve = new THREE.CatmullRomCurve3(pts);
    const rGeo = new THREE.TubeGeometry(rCurve, 16, 0.025, 6, false);
    const rMesh = new THREE.Mesh(rGeo, ropeMat);
    rMesh.castShadow = true;
    dockGroup.add(rMesh);
    disposables.push(rGeo);
  }

  // Cabeço de amarração (deck edge) + corda enrolada na ponta esquerda do píer.
  const bollardLocal = new THREE.Vector3(dockW * 0.5 - 0.18, deckY + 0.32, dockLen - 0.34);
  const bollardGeo = new THREE.CylinderGeometry(0.088, 0.105, 0.42, 10);
  const bollardCapGeo = new THREE.CylinderGeometry(0.115, 0.095, 0.05, 10);
  const bollard = new THREE.Mesh(bollardGeo, pilingMat);
  bollard.position.set(bollardLocal.x, deckY + 0.2, bollardLocal.z);
  bollard.castShadow = true;
  dockGroup.add(bollard);
  const bollardCap = new THREE.Mesh(bollardCapGeo, ironMat);
  bollardCap.position.set(bollardLocal.x, deckY + 0.41, bollardLocal.z);
  dockGroup.add(bollardCap);
  // Duas voltas de corda no cabeço.
  const wrapGeo = new THREE.TorusGeometry(0.108, 0.02, 7, 16);
  wrapGeo.rotateX(Math.PI / 2);
  for (let w = 0; w < 2; w++) {
    const wrap = new THREE.Mesh(wrapGeo, ropeMat);
    wrap.position.set(bollardLocal.x, deckY + 0.24 + w * 0.042, bollardLocal.z);
    dockGroup.add(wrap);
  }
  const deckCoil = createCoiledRopeMesh(ropeMat, disposables, 3.8, 0.075, 0.021);
  deckCoil.position.set(bollardLocal.x - 0.34, deckY, bollardLocal.z - 0.24);
  dockGroup.add(deckCoil);
  disposables.push(bollardGeo, bollardCapGeo, wrapGeo);

  // Banco rústico de cedro perto da ponta direita voltado para o lago e o barco.
  const bench = new THREE.Group();
  bench.position.set(-dockW * 0.5 + 0.44, deckY, 9.9);
  const legGeo = new THREE.BoxGeometry(0.38, 0.42, 0.11);
  for (const lz of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(legGeo, beamMat);
    leg.position.set(0, 0.21, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    bench.add(leg);
  }
  const slatGeo = new THREE.BoxGeometry(0.12, 0.045, 1.56);
  for (const sx of [-0.145, 0, 0.145]) {
    const slat = new THREE.Mesh(slatGeo, deckPlankMat);
    slat.position.set(sx, 0.44, 0);
    slat.castShadow = true;
    slat.receiveShadow = true;
    bench.add(slat);
  }
  dockGroup.add(bench);
  disposables.push(legGeo, slatGeo);

  // Pequena caixa de madeira com charme artesanal ao lado do banco.
  const crateGeo = new THREE.BoxGeometry(0.46, 0.3, 0.34);
  const crate = new THREE.Mesh(crateGeo, beamMat);
  crate.position.set(-dockW * 0.5 + 0.48, deckY + 0.15, 8.65);
  crate.rotation.y = 0.22;
  crate.castShadow = true;
  crate.receiveShadow = true;
  dockGroup.add(crate);
  disposables.push(crateGeo);

  // Escada de banho de madeira mergulhando na água cristalina (borda direita perto da ponta).
  const ladder = new THREE.Group();
  ladder.position.set(-dockW * 0.5 - 0.1, deckY, 12.6);
  const railGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.35, 8);
  const rungGeo = new THREE.BoxGeometry(0.06, 0.034, 0.52);
  for (const rzOff of [-0.26, 0.26]) {
    const rail = new THREE.Mesh(railGeo, pilingMat);
    rail.position.set(-0.08, -0.74, rzOff);
    rail.castShadow = true;
    ladder.add(rail);
    // Alça superior curva em latão.
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.42, rzOff),
      new THREE.Vector3(0.02, 0.58, rzOff),
      new THREE.Vector3(0.24, 0.52, rzOff),
      new THREE.Vector3(0.28, 0.0, rzOff),
    ]);
    const hGeo = new THREE.TubeGeometry(handleCurve, 14, 0.02, 6, false);
    const hMesh = new THREE.Mesh(hGeo, brassMat);
    ladder.add(hMesh);
    disposables.push(hGeo);
  }
  for (let ri = 0; ri < 7; ri++) {
    const rung = new THREE.Mesh(rungGeo, pilingMat);
    rung.position.set(-0.08, -0.18 - ri * 0.27, 0);
    ladder.add(rung);
  }
  dockGroup.add(ladder);
  disposables.push(railGeo, rungGeo);

  // Coordenada mundial fixa presa diretamente às voltas de corda no cabeço (face oeste).
  const bollardWorldPos = new THREE.Vector3(
    DOCK_CONFIG.anchorX - (bollardLocal.x + 0.095) * rx + bollardLocal.z * fx,
    deckY + 0.255,
    DOCK_CONFIG.anchorZ - (bollardLocal.x + 0.095) * rz + bollardLocal.z * fz
  );

  // ================= 2. BARCO A REMO DE CEDRO ENVERNIZADO =================
  const boatGroup = new THREE.Group();
  boatGroup.name = 'wooden-rowboat';
  boatGroup.position.set(BOAT_CONFIG.x, waterLevel, BOAT_CONFIG.z);
  boatGroup.rotation.y = BOAT_CONFIG.yaw;
  group.add(boatGroup);
  interactiveTargets.push(boatGroup);

  const boatOuterMat = new THREE.MeshPhysicalMaterial({
    map: boatCedar.map,
    bumpMap: boatCedar.bumpMap,
    bumpScale: 0.025,
    roughnessMap: boatCedar.roughnessMap,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.26,
  });
  applyWaterlineShader(boatOuterMat, waterLevel, 0.16, 0.28);

  const boatInnerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b5885c'),
    map: weatheredCedar.map,
    bumpMap: weatheredCedar.bumpMap,
    bumpScale: 0.02,
    roughness: 0.64,
  });
  const oakTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a3922'),
    roughness: 0.44,
    metalness: 0.04,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a2c18'),
    roughness: 0.72,
  });
  const blanketMat = new THREE.MeshStandardMaterial({
    map: woolBlanketTex,
    roughness: 0.96,
  });
  disposables.push(boatOuterMat, boatInnerMat, oakTrimMat, leatherMat, blanketMat);

  const bLen = BOAT_CONFIG.length;
  const bBeam = BOAT_CONFIG.beam;

  const outerHull = new THREE.Mesh(buildHullShellGeometry(bLen, bBeam, 0, true, disposables), boatOuterMat);
  outerHull.castShadow = true;
  outerHull.receiveShadow = true;
  boatGroup.add(outerHull);

  // Margem interna um pouco maior para evitar z-fighting visto de baixo d'água.
  const innerHull = new THREE.Mesh(buildHullShellGeometry(bLen - 0.14, bBeam, 0.056, false, disposables), boatInnerMat);
  innerHull.receiveShadow = true;
  boatGroup.add(innerHull);

  // Bordas curvas (gunwales) e quilha externa.
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(buildGunwaleRimGeometry(bLen, bBeam, s, disposables), oakTrimMat);
    rim.castShadow = true;
    boatGroup.add(rim);
  }
  const keelPts = [];
  for (let i = 0; i <= 18; i++) {
    const u = (i / 18) * 2 - 1;
    keelPts.push(new THREE.Vector3(0, boatKeelY(u) - 0.015, u * bLen * 0.495));
  }
  const keelGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(keelPts), 24, 0.026, 6, false);
  const keel = new THREE.Mesh(keelGeo, oakTrimMat);
  boatGroup.add(keel);
  disposables.push(keelGeo);

  // 11 cavernas curvas internas recolhidas do casco externo.
  for (let i = -5; i <= 5; i++) {
    const u = i * 0.14;
    const rib = new THREE.Mesh(buildRibGeometry(u, bLen - 0.16, bBeam - 0.06, disposables), oakTrimMat);
    boatGroup.add(rib);
  }

  // Estrado ripado do fundo (duckboards) encurtado e erguido para nunca vazar sob o casco.
  const dbGeo = new THREE.BoxGeometry(0.095, 0.02, 1.68);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(dbGeo, boatInnerMat);
    slat.position.set(i * 0.115, -0.075, -0.04);
    slat.receiveShadow = true;
    boatGroup.add(slat);
  }
  disposables.push(dbGeo);

  // Bancos transversais calculados pelo menor raio interno nas extremidades (nunca atravessam o casco!).
  const thwartSpecs = [
    { u: 0.56, depth: 0.42, y: 0.23 },
    { u: -0.04, depth: 0.34, y: 0.19 },
    { u: -0.58, depth: 0.42, y: 0.23 },
  ];
  thwartSpecs.forEach((tw) => {
    const du = tw.depth / bLen;
    const wMin = Math.min(boatHalfBeam(tw.u - du, bBeam), boatHalfBeam(tw.u + du, bBeam));
    const w = Math.max(0.32, wMin * 1.56);
    const g = new THREE.BoxGeometry(w, 0.036, tw.depth);
    const m = new THREE.Mesh(g, boatInnerMat);
    m.position.set(0, tw.y, tw.u * bLen * 0.5);
    m.castShadow = true;
    m.receiveShadow = true;
    boatGroup.add(m);
    disposables.push(g);
  });

  // Cobertor de lã macio dobrado com listras alpinas no banco da popa.
  const blanketGeo = new THREE.BoxGeometry(0.54, 0.088, 0.32, 8, 3, 6);
  const bPos = blanketGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    let bx = bPos.getX(i);
    let by = bPos.getY(i);
    let bz = bPos.getZ(i);
    const nx = bx / 0.27;
    const nz = bz / 0.16;
    const roundMask = Math.pow(Math.max(0, 1 - (nx * nx * 0.45 + nz * nz * 0.45)), 0.35);
    const fold = Math.sin(nx * 4.5 + nz * 1.8) * 0.008;
    by = by * (0.48 + 0.58 * roundMask) + (by > 0 ? fold : 0);
    bPos.setXYZ(i, bx, by, bz);
  }
  blanketGeo.computeVertexNormals();
  const blanket = new THREE.Mesh(blanketGeo, blanketMat);
  blanket.position.set(-0.08, 0.278, -0.58 * bLen * 0.5);
  blanket.rotation.y = 0.18;
  blanket.castShadow = true;
  boatGroup.add(blanket);
  disposables.push(blanketGeo);

  // Forquetes em latão.
  const oarlockGeo = new THREE.TorusGeometry(0.036, 0.008, 6, 12, Math.PI * 1.25);
  for (const s of [-1, 1]) {
    const u = -0.06;
    const x = s * boatHalfBeam(u, bBeam);
    const y = boatSheerY(u);
    const lock = new THREE.Mesh(oarlockGeo, brassMat);
    lock.position.set(x, y + 0.048, u * bLen * 0.5);
    lock.rotation.set(0, 0, Math.PI * 0.875);
    boatGroup.add(lock);
  }
  disposables.push(oarlockGeo);

  // Par de remos descansando no interior do barco.
  const oarLeft = buildOar(boatInnerMat, leatherMat, disposables);
  oarLeft.position.set(-0.34, 0.26, -0.18);
  oarLeft.rotation.set(0.05, 0.11, -0.08);
  boatGroup.add(oarLeft);
  const oarRight = buildOar(boatInnerMat, leatherMat, disposables);
  oarRight.position.set(0.32, 0.265, -0.12);
  oarRight.rotation.set(0.045, -0.13, 0.08);
  boatGroup.add(oarRight);

  // Corda enrolada na proa + anel de amarração em latão.
  const bowCoil = createCoiledRopeMesh(ropeMat, disposables, 3.0, 0.055, 0.018);
  bowCoil.position.set(0.02, 0.25, 0.56 * bLen * 0.5);
  boatGroup.add(bowCoil);

  const bowRingLocal = new THREE.Vector3(0, boatSheerY(0.95) - 0.04, 0.94 * bLen * 0.5);
  const ringGeo = new THREE.TorusGeometry(0.045, 0.01, 7, 14);
  const bowRing = new THREE.Mesh(ringGeo, brassMat);
  bowRing.position.copy(bowRingLocal);
  bowRing.rotation.y = Math.PI * 0.5;
  boatGroup.add(bowRing);
  disposables.push(ringGeo);

  // Cabo catenário vivo ligando o anel da proa ao cabeço do píer!
  const mooringRope = createDynamicRopeMesh(ropeMat, 22, 7, 0.024, disposables);
  group.add(mooringRope.mesh);

  // ================= 3. CABANA ALPINA NA PENÍNSULA NORDESTE =================
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'alpine-cabin';
  const cabinGroundY = getTerrainHeight(CABIN_CONFIG.x, CABIN_CONFIG.z);
  cabinGroup.position.set(CABIN_CONFIG.x, cabinGroundY, CABIN_CONFIG.z);
  cabinGroup.rotation.y = CABIN_CONFIG.yaw; // +X local aponta diretamente para o lago/píer!
  group.add(cabinGroup);
  interactiveTargets.push(cabinGroup);

  const foundationMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.14,
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.9,
  });
  const logWallMat = new THREE.MeshStandardMaterial({
    map: cabinLogs.map,
    bumpMap: cabinLogs.bumpMap,
    bumpScale: 0.075,
    roughnessMap: cabinLogs.roughnessMap,
    roughness: 0.85,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a48262'),
    map: pilingWood.map,
    roughness: 0.86,
  });
  const chimneyStoneMat = new THREE.MeshStandardMaterial({
    map: chimneyStoneTex.map,
    bumpMap: chimneyStoneTex.bumpMap,
    bumpScale: 0.16,
    roughnessMap: chimneyStoneTex.roughnessMap,
    roughness: 0.92,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    map: slateTex.map,
    bumpMap: slateTex.bumpMap,
    bumpScale: 0.09,
    roughnessMap: slateTex.roughnessMap,
    roughness: 0.68,
    metalness: 0.08,
  });
  disposables.push(foundationMat, logWallMat, darkTimberMat, chimneyStoneMat, slateMat);

  // Fundação maciça em pedra estendida 1.6m abaixo do solo para zero quinas flutuantes.
  const foundGeo = new THREE.BoxGeometry(6.8, 2.15, 5.4);
  const foundation = new THREE.Mesh(foundGeo, foundationMat);
  foundation.position.set(-0.2, -0.52, 0);
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  cabinGroup.add(foundation);
  disposables.push(foundGeo);

  // Corpo principal em toras empilhadas (6.2m x 4.9m, altura eave = 2.95m).
  const bodyGeo = new THREE.BoxGeometry(6.2, 2.48, 4.9);
  const body = new THREE.Mesh(bodyGeo, logWallMat);
  body.position.set(-0.2, 1.78, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  cabinGroup.add(body);
  disposables.push(bodyGeo);

  // Pontas de toras encaixadas nas 4 quinas (sela alpina clássica).
  const notchGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.72, 8);
  const notchZGeo = notchGeo.clone();
  notchZGeo.rotateX(Math.PI / 2);
  const notchXGeo = notchGeo.clone();
  notchXGeo.rotateZ(Math.PI / 2);
  for (const cx of [-3.3, 2.9]) {
    for (const cz of [-2.45, 2.45]) {
      for (let row = 0; row < 10; row++) {
        const y = 0.66 + row * 0.245;
        const nX = new THREE.Mesh(notchXGeo, darkTimberMat);
        nX.position.set(cx + (cx > 0 ? 0.12 : -0.12), y, cz);
        cabinGroup.add(nX);
        const nZ = new THREE.Mesh(notchZGeo, darkTimberMat);
        nZ.position.set(cx, y + 0.12, cz + (cz > 0 ? 0.12 : -0.12));
        cabinGroup.add(nZ);
      }
    }
  }
  disposables.push(notchGeo, notchZGeo, notchXGeo);

  // Frontões triangulares (gables em X = -3.3 e +2.9).
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.48, 0);
  gableShape.lineTo(2.48, 0);
  gableShape.lineTo(0, 2.42);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 6.2, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  const gables = new THREE.Mesh(gableGeo, logWallMat);
  gables.position.set(-3.3, 3.01, 0);
  gables.castShadow = true;
  gables.receiveShadow = true;
  cabinGroup.add(gables);
  disposables.push(gableGeo);

  // Telhado inclinado em ardósia escura com beirais amplos protegendo o alpendre frontal.
  const slopeAngle = Math.atan2(2.58, 3.15);
  const slopeLen = Math.hypot(2.58, 3.15) + 0.45;
  const roofPanelGeo = new THREE.BoxGeometry(9.45, 0.2, slopeLen);
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(roofPanelGeo, slateMat);
    panel.position.set(0.42, 4.24, s * 1.66);
    panel.rotation.x = s * slopeAngle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    cabinGroup.add(panel);
  }
  const ridgeGeo = new THREE.BoxGeometry(9.55, 0.22, 0.26);
  const ridge = new THREE.Mesh(ridgeGeo, ironMat);
  ridge.position.set(0.42, 5.56, 0);
  cabinGroup.add(ridge);

  // Vigas e terças aparentes sob os beirais.
  const purlinGeo = new THREE.BoxGeometry(9.55, 0.16, 0.16);
  for (const pz of [-2.45, -1.25, 0, 1.25, 2.45]) {
    const py = 5.42 - Math.abs(pz) * (2.58 / 3.15);
    const purlin = new THREE.Mesh(purlinGeo, darkTimberMat);
    purlin.position.set(0.42, py, pz);
    cabinGroup.add(purlin);
  }
  disposables.push(roofPanelGeo, ridgeGeo, purlinGeo);

  // Deck frontal coberto (alpendre voltado para o lago em +X!).
  const porchGeo = new THREE.BoxGeometry(2.15, 0.18, 5.4);
  const porch = new THREE.Mesh(porchGeo, deckPlankMat);
  porch.position.set(3.98, 0.56, 0);
  porch.castShadow = true;
  porch.receiveShadow = true;
  cabinGroup.add(porch);
  disposables.push(porchGeo);

  // Pilares de pedra sob o alpendre frontal.
  const pierGeo = new THREE.BoxGeometry(0.55, 1.85, 0.55);
  for (const pz of [-2.3, 0, 2.3]) {
    const pier = new THREE.Mesh(pierGeo, foundationMat);
    pier.position.set(4.72, -0.45, pz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    cabinGroup.add(pier);
  }
  disposables.push(pierGeo);

  // Pilares de madeira e mãos-francesas sustentando o telhado do alpendre.
  const pPostGeo = new THREE.BoxGeometry(0.18, 2.42, 0.18);
  const pBraceGeo = new THREE.BoxGeometry(0.11, 0.65, 0.11);
  for (const pz of [-2.35, -0.82, 0.82, 2.35]) {
    const post = new THREE.Mesh(pPostGeo, darkTimberMat);
    post.position.set(4.65, 1.82, pz);
    post.castShadow = true;
    cabinGroup.add(post);
  }
  for (const pz of [-2.35, 2.35]) {
    const br = new THREE.Mesh(pBraceGeo, darkTimberMat);
    br.position.set(4.65, 2.75, pz + (pz > 0 ? -0.25 : 0.25));
    br.rotation.x = pz > 0 ? 0.65 : -0.65;
    cabinGroup.add(br);
  }
  const frontBeamGeo = new THREE.BoxGeometry(0.22, 0.22, 5.2);
  const frontBeam = new THREE.Mesh(frontBeamGeo, darkTimberMat);
  frontBeam.position.set(4.65, 3.04, 0);
  cabinGroup.add(frontBeam);
  // Corrimão lateral e frontal parcial (vão aberto no centro para a escada).
  const porchRailGeo = new THREE.BoxGeometry(0.09, 0.08, 1.65);
  for (const rzSign of [-1, 1]) {
    const topR = new THREE.Mesh(porchRailGeo, darkTimberMat);
    topR.position.set(4.65, 1.48, rzSign * 1.62);
    cabinGroup.add(topR);
    const midR = new THREE.Mesh(porchRailGeo, darkTimberMat);
    midR.position.set(4.65, 1.08, rzSign * 1.62);
    cabinGroup.add(midR);
  }
  const sideRailGeo = new THREE.BoxGeometry(1.75, 0.08, 0.09);
  for (const rzSign of [-1, 1]) {
    const topS = new THREE.Mesh(sideRailGeo, darkTimberMat);
    topS.position.set(3.78, 1.48, rzSign * 2.38);
    cabinGroup.add(topS);
  }
  // Degraus frontais descendo para o terreno.
  const stepGeo = new THREE.BoxGeometry(0.38, 0.14, 1.72);
  for (let si = 0; si < 3; si++) {
    const step = new THREE.Mesh(stepGeo, deckPlankMat);
    step.position.set(5.22 + si * 0.34, 0.38 - si * 0.16, 0);
    step.castShadow = true;
    step.receiveShadow = true;
    cabinGroup.add(step);
  }
  disposables.push(pPostGeo, pBraceGeo, frontBeamGeo, porchRailGeo, sideRailGeo, stepGeo);

  // Porta frontal de madeira + maçaneta em ferro.
  const doorGeo = new THREE.BoxGeometry(0.12, 2.02, 0.96);
  const door = new THREE.Mesh(doorGeo, darkTimberMat);
  door.position.set(2.92, 1.65, 0.48);
  cabinGroup.add(door);
  const knobGeo = new THREE.SphereGeometry(0.036, 8, 8);
  const knob = new THREE.Mesh(knobGeo, brassMat);
  knob.position.set(3.01, 1.56, 0.12);
  cabinGroup.add(knob);
  disposables.push(doorGeo, knobGeo);

  // Helper para janelas iluminadas multi-vidraças com moldura e peitoril.
  const addWindow = (x, y, z, rotY, width, height, useTall = false) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    const glassG = new THREE.PlaneGeometry(width, height);
    const glass = new THREE.Mesh(glassG, useTall ? tallWindowMat : windowMat);
    glass.position.z = 0.025;
    wg.add(glass);

    const frameTopG = new THREE.BoxGeometry(width + 0.16, 0.09, 0.08);
    const sillG = new THREE.BoxGeometry(width + 0.24, 0.1, 0.18);
    const frameSideG = new THREE.BoxGeometry(0.08, height + 0.08, 0.08);
    const fTop = new THREE.Mesh(frameTopG, darkTimberMat);
    fTop.position.set(0, height * 0.5 + 0.03, 0.03);
    const fBot = new THREE.Mesh(sillG, darkTimberMat);
    fBot.position.set(0, -height * 0.5 - 0.04, 0.06);
    const fL = new THREE.Mesh(frameSideG, darkTimberMat);
    fL.position.set(-width * 0.5 - 0.03, 0, 0.03);
    const fR = new THREE.Mesh(frameSideG, darkTimberMat);
    fR.position.set(width * 0.5 + 0.03, 0, 0.03);
    wg.add(fTop, fBot, fL, fR);
    cabinGroup.add(wg);
    disposables.push(glassG, frameTopG, sillG, frameSideG);
  };

  // Janela panorâmica frontal, janela alta no frontão, laterais e fundos.
  addWindow(2.92, 1.85, -1.05, Math.PI / 2, 1.48, 1.18, true);
  addWindow(2.92, 3.85, 0, Math.PI / 2, 1.32, 1.04, false);
  addWindow(-0.2, 1.86, 2.47, 0, 1.56, 1.08, true); // lado noroeste (visível do lago)
  addWindow(-0.2, 1.86, -2.47, Math.PI, 1.24, 1.0, false); // lado sudeste
  addWindow(-3.32, 1.86, 0, -Math.PI / 2, 1.2, 0.96, false); // fundos

  // Pequena pilha de lenha ao lado da cabana sob o alpendre.
  const logUnitGeo = new THREE.CylinderGeometry(0.065, 0.072, 0.56, 6);
  logUnitGeo.rotateZ(Math.PI / 2);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5 - (row % 2); col++) {
      const l = new THREE.Mesh(logUnitGeo, pilingMat);
      l.position.set(3.26, 0.72 + row * 0.115, -1.9 + col * 0.13 + (row % 2) * 0.06);
      l.castShadow = true;
      cabinGroup.add(l);
    }
  }
  disposables.push(logUnitGeo);

  // Lanterna do alpendre frontal da cabana.
  const cabinLantern = createBrassLantern(brassMat, lanternGlassMat, filamentMat, haloTex, disposables, 3.4, 14);
  cabinLantern.pivot.position.set(4.32, 2.94, 0.0);
  cabinGroup.add(cabinLantern.pivot);

  // Chaminé de pedra irregular cônica + chapéu de granito apoiado em pilares + fumaça animada.
  const chimneyGeo = new THREE.CylinderGeometry(0.46, 0.68, 4.95, 4);
  chimneyGeo.rotateY(Math.PI * 0.25);
  const chimney = new THREE.Mesh(chimneyGeo, chimneyStoneMat);
  chimney.position.set(-1.55, 4.12, 1.15);
  chimney.castShadow = true;
  chimney.receiveShadow = true;
  cabinGroup.add(chimney);
  const chimPillarGeo = new THREE.BoxGeometry(0.13, 0.22, 0.13);
  for (const ox of [-0.26, 0.26]) {
    for (const oz of [-0.26, 0.26]) {
      const cp = new THREE.Mesh(chimPillarGeo, chimneyStoneMat);
      cp.position.set(-1.55 + ox, 6.66, 1.15 + oz);
      cabinGroup.add(cp);
    }
  }
  const chimCapGeo = new THREE.BoxGeometry(0.96, 0.11, 0.96);
  const chimCap = new THREE.Mesh(chimCapGeo, slateMat);
  chimCap.position.set(-1.55, 6.81, 1.15);
  cabinGroup.add(chimCap);
  disposables.push(chimneyGeo, chimPillarGeo, chimCapGeo);

  const smokeTopLocal = new THREE.Vector3(-1.55, 6.88, 1.15);
  const smokePuffs = [];
  for (let i = 0; i < 18; i++) {
    const sMat = new THREE.SpriteMaterial({
      map: smokeTex,
      color: new THREE.Color('#dce2ea'),
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sMat);
    sp.renderOrder = 5;
    cabinGroup.add(sp);
    smokePuffs.push({
      sprite: sp,
      mat: sMat,
      phase: i / 18,
      speed: 0.085 + rng() * 0.035,
      seed: rng() * 20,
    });
    disposables.push(sMat);
  }

  // ================= 4. INTEGRAÇÃO DA CACHOEIRA E VIDA SELVAGEM =================
  const waterfall = createWaterfall({ waterLevel, onWaterSplash });
  const wildlife = createWildlife({ waterLevel, onWaterSplash });
  group.add(waterfall.group);
  group.add(wildlife.group);

  // ================= 5. LOOP DE ATUALIZAÇÃO (FÍSICA, LUZES, CABO, FUMAÇA) =================
  const _bowWorld = new THREE.Vector3();
  const _smokeTint = new THREE.Color();
  const _boatAnchor = new THREE.Vector3(BOAT_CONFIG.x, waterLevel, BOAT_CONFIG.z);
  let boatWakeTimer = 1.1;

  // Atualiza posição inicial do barco e cabo catenário imediatamente.
  const syncBoat = (elapsed, windStrength) => {
    const yaw = BOAT_CONFIG.yaw + Math.sin(elapsed * 0.36) * (0.025 + windStrength * 0.025);
    const driftX = Math.sin(elapsed * 0.27) * (0.07 + windStrength * 0.06);
    const driftZ = Math.cos(elapsed * 0.23) * (0.06 + windStrength * 0.05);
    const bx = _boatAnchor.x + driftX;
    const bz = _boatAnchor.z + driftZ;

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const halfL = BOAT_CONFIG.length * 0.36;
    const halfB = BOAT_CONFIG.beam * 0.42;

    const hBow = sampleWaveHeight(bx + sy * halfL, bz + cy * halfL, elapsed, windStrength);
    const hStern = sampleWaveHeight(bx - sy * halfL, bz - cy * halfL, elapsed, windStrength);
    const hPort = sampleWaveHeight(bx + cy * halfB, bz - sy * halfB, elapsed, windStrength);
    const hStbd = sampleWaveHeight(bx - cy * halfB, bz + sy * halfB, elapsed, windStrength);

    const avgH = (hBow + hStern + hPort + hStbd) * 0.25;
    const pitch = Math.atan2(hStern - hBow, halfL * 2.0) * 0.92;
    const roll = Math.atan2(hPort - hStbd, halfB * 2.0) * 0.92;

    boatGroup.position.set(bx, waterLevel + avgH - 0.022, bz);
    boatGroup.rotation.set(pitch, yaw, roll, 'YXZ');
    boatGroup.updateMatrixWorld();

    _bowWorld.copy(bowRingLocal).applyMatrix4(boatGroup.matrixWorld);
    const sway = Math.sin(elapsed * 1.4) * (0.02 + windStrength * 0.04);
    mooringRope.updateRope(_bowWorld, bollardWorldPos, 0.36, sway, sway * 0.65);

    return { bx, bz };
  };

  syncBoat(0, 0.48);

  function update({
    elapsed = 0,
    delta = 0.016,
    windStrength = 0.48,
    nightFactor = 0,
    sunDirection,
    sunColor,
    mistLevel = 0.55,
  } = {}) {
    const { bx, bz } = syncBoat(elapsed, windStrength);

    // Pequenas marolas suaves irradiando do casco do barco.
    if (typeof onWaterSplash === 'function') {
      boatWakeTimer -= delta;
      if (boatWakeTimer <= 0) {
        boatWakeTimer = 1.65 + rng() * 0.7;
        onWaterSplash(bx, bz, 0.22 + windStrength * 0.14, 0.62);
      }
    }

    // Oscilação sutil das lanternas ao vento e intensificação mágica ao entardecer/noite.
    const glowFactor = smoothstep(0.1, 0.85, nightFactor);
    const lanternLight = lerp(0.12, 6.2, glowFactor);
    const lanternEmissive = lerp(0.18, 3.2, glowFactor);
    const lanternHalo = lerp(0.05, 0.84, glowFactor);

    lanternGlassMat.emissiveIntensity = lanternEmissive;
    for (let i = 0; i < dockLanterns.length; i++) {
      const l = dockLanterns[i];
      const flicker = 0.94 + Math.sin(elapsed * 7.2 + l.phase) * 0.04 + Math.sin(elapsed * 13.7 + l.phase * 1.9) * 0.025;
      l.pivot.rotation.z = Math.sin(elapsed * 1.7 + l.phase) * (0.02 + windStrength * 0.07);
      l.pivot.rotation.x = Math.cos(elapsed * 1.3 + l.phase) * (0.015 + windStrength * 0.045);
      l.light.intensity = lanternLight * flicker;
      l.haloMat.opacity = lanternHalo * flicker;
    }

    const cFlicker = 0.95 + Math.sin(elapsed * 6.5) * 0.05;
    cabinLantern.pivot.rotation.z = Math.sin(elapsed * 1.45) * (0.015 + windStrength * 0.05);
    cabinLantern.light.intensity = lerp(0.15, 7.2, glowFactor) * cFlicker;
    cabinLantern.haloMat.opacity = lerp(0.06, 0.88, glowFactor) * cFlicker;

    // De manhã ficam escuras e refletivas; acendem quentes no amanhecer, pôr do sol e noite!
    const winCurve = Math.pow(smoothstep(0.06, 0.72, nightFactor), 0.78);
    const winIntensity = lerp(0.02, 2.35, winCurve);
    windowMat.emissiveIntensity = winIntensity;
    tallWindowMat.emissiveIntensity = winIntensity * 1.06;

    // Fumaça gentil subindo da chaminé da cabana.
    _smokeTint.set('#dce4ee');
    if (sunColor) _smokeTint.lerp(sunColor, 0.22);
    _smokeTint.multiplyScalar(lerp(0.92, 0.28, nightFactor));
    const windLen = 0.55 + windStrength * 1.9;
    for (let i = 0; i < smokePuffs.length; i++) {
      const p = smokePuffs[i];
      const life = (p.phase + elapsed * p.speed) % 1.0;
      const sx = smokeTopLocal.x - life * windLen * 1.15 + Math.sin(elapsed * 0.5 + p.seed) * life * 0.45;
      const sy = smokeTopLocal.y + life * 4.4;
      const sz = smokeTopLocal.z + life * windLen * 0.75 + Math.cos(elapsed * 0.42 + p.seed) * life * 0.35;
      p.sprite.position.set(sx, sy, sz);
      const sc = 0.45 + life * 1.85;
      p.sprite.scale.set(sc, sc, 1);
      const env = smoothstep(0.0, 0.16, life) * smoothstep(1.0, 0.22, life);
      p.mat.opacity = env * lerp(0.22, 0.14, nightFactor);
      p.mat.color.copy(_smokeTint);
    }

    waterfall.update({ elapsed, delta, windStrength, nightFactor, sunDirection, sunColor, mistLevel });
    wildlife.update({ elapsed, delta, windStrength, nightFactor, sunColor });
  }

  function getInteractiveTargets() {
    return interactiveTargets.slice();
  }

  function dispose() {
    waterfall.dispose();
    wildlife.dispose();
    for (const d of disposables) {
      d?.dispose?.();
    }
  }

  return {
    group,
    getInteractiveTargets,
    update,
    dispose,
  };
}
