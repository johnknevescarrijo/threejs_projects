// Flora alpina procedural fotorrealista: coníferas em leques de galhos pendentes (ZERO cones!),
// bétulas prateadas ramificadas, arbustos de zimbro, juncos/taboas, flores silvestres,
// vitórias-régias flutuantes e integração com rochas, seixos e troncos de rocks.js.

import * as THREE from 'three';
import {
  WATER_LEVEL,
  ISLET_CONFIG,
  CABIN_CONFIG,
  DOCK_CONFIG,
  BOAT_CONFIG,
  WATERFALL_CONFIG,
  QUALITY_LEVELS,
  WORLD_SEED,
  getDockBasis,
} from '../core/config.js';
import { createRng, fbm2D, periodicFbm2D, clamp, lerp, smoothstep } from '../core/noise.js';
import { getTerrainHeight, getSlope, getLakeSignedDistance, getMoisture } from '../core/terrainField.js';
import { sampleWaveHeight } from '../core/waveField.js';
import { buildRocksAndPebbles } from './rocks.js';

// ---------------- Utilitários geométricos e de exclusão ----------------

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1e-6;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return { dist: Math.hypot(px - (ax + vx * t), pz - (az + vz * t)), t };
}

function isInDockFootprint(x, z, pad = 2.6) {
  const b = getDockBasis();
  const dx = x - DOCK_CONFIG.anchorX;
  const dz = z - DOCK_CONFIG.anchorZ;
  const along = dx * b.fx + dz * b.fz;
  const across = Math.abs(dx * b.rx + dz * b.rz);
  return along > -2.0 && along < DOCK_CONFIG.length + pad && across < DOCK_CONFIG.width * 0.5 + pad;
}

// Corredor visual da câmera heroica do píer, margem rasa, panorama e cachoeira.
function isCameraCorridor(x, z, scale = 1.0) {
  // Vista do Píer: (-6.5, 33.8) -> (4.5, -16.0)
  const pier = distToSegment2D(x, z, -6.5, 33.8, 4.5, -16.0);
  const pierHalfW = lerp(11.5, 16.5, pier.t) * scale;
  if (pier.dist < pierHalfW && pier.t < 0.72) return true;
  // Cone de enquadramento amplo logo à frente da câmera do píer (preserva pinheiros em x < -15 e x > 20).
  if (z > 14 && z < 44 && x > -15.0 * scale && x < 20.0 * scale) return true;

  // Vista Margem Rasa: (-11.5, 25.4) -> (0.5, -8.0)
  const shore = distToSegment2D(x, z, -11.5, 25.4, 0.5, -8.0);
  if (shore.dist < 6.8 * scale && shore.t < 0.55) return true;

  // Corredor livre para o reflexo da cabana a partir do píer!
  const cabinView = distToSegment2D(x, z, -6.5, 33.8, CABIN_CONFIG.x, CABIN_CONFIG.z);
  if (cabinView.dist < 5.5 * scale && cabinView.t > 0.65 && cabinView.t < 1.0) return true;

  // Clearance do Panorama aéreo (30, 29, 58)
  if (Math.hypot(x - 30.0, z - 58.0) < 9.0 * scale) return true;

  // Clearance da câmera da Cachoeira (-10.5, -10.0) -> (-32.5, -38.5)
  if (Math.hypot(x + 10.5, z + 10.0) < 6.5 * scale) return true;
  const wfCam = distToSegment2D(x, z, -10.5, -10.0, -32.5, -38.5);
  if (wfCam.dist < 5.5 * scale && wfCam.t > 0.35) return true;

  return false;
}

function isTreeExcluded(x, z) {
  if (isCameraCorridor(x, z, 1.0)) return true;
  if (isInDockFootprint(x, z, 3.8)) return true;
  if (Math.hypot(x - BOAT_CONFIG.x, z - BOAT_CONFIG.z) < 5.4) return true;
  if (Math.hypot(x - CABIN_CONFIG.x, z - CABIN_CONFIG.z) < 7.8) return true;

  const wfU = distToSegment2D(
    x,
    z,
    WATERFALL_CONFIG.top.x,
    WATERFALL_CONFIG.top.z,
    WATERFALL_CONFIG.lip.x,
    WATERFALL_CONFIG.lip.z
  );
  if (wfU.dist < 6.2) return true;
  const wfL = distToSegment2D(
    x,
    z,
    WATERFALL_CONFIG.lip.x,
    WATERFALL_CONFIG.lip.z,
    WATERFALL_CONFIG.plunge.x,
    WATERFALL_CONFIG.plunge.z
  );
  if (wfL.dist < 6.4) return true;

  // Mantém a ilhota exclusiva para o grupo curado (sem árvores extras colidindo).
  const idx = x - ISLET_CONFIG.x;
  const idz = z - ISLET_CONFIG.z;
  const cosR = Math.cos(ISLET_CONFIG.rotation);
  const sinR = Math.sin(ISLET_CONFIG.rotation);
  const rx = (idx * cosR - idz * sinR) / (ISLET_CONFIG.rx + 2.0);
  const rz = (idx * sinR + idz * cosR) / (ISLET_CONFIG.rz + 2.0);
  if (rx * rx + rz * rz <= 1.0) return true;

  return false;
}

function shuffleArray(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

// Merge seguro de múltiplas BufferGeometries não-indexadas preservando position, normal, uv e color.
function mergeGeometriesSafe(geos, hasColor = true) {
  const normalized = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of normalized) total += g.attributes.position.count;

  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = hasColor ? new Float32Array(total * 3) : null;

  let offset = 0;
  for (const g of normalized) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, offset * 3);
    norm.set(g.attributes.normal.array, offset * 3);
    if (g.attributes.uv) {
      uv.set(g.attributes.uv.array, offset * 2);
    }
    if (hasColor) {
      if (g.attributes.color) {
        col.set(g.attributes.color.array, offset * 3);
      } else {
        for (let k = 0; k < n * 3; k++) col[offset * 3 + k] = 1.0;
      }
    }
    offset += n;
  }
  for (let i = 0; i < geos.length; i++) {
    if (normalized[i] !== geos[i]) normalized[i].dispose();
    geos[i].dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (hasColor) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// ---------------- Texturas procedurais botânicas ----------------

function createBarkTextures(isBirch = false, size = 256) {
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = size;
  aCanvas.height = bCanvas.height = size;
  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let r, g, b, bump;
      if (isBirch) {
        // Casca creme-acinzentada quente de bétula com lenticelas horizontais escuras marcadas.
        const paper = periodicFbm2D(u, v * 0.6, 6, 4, 211);
        const peel = periodicFbm2D(u * 0.8, v * 2.0, 5, 3, 251);
        const hBand = periodicFbm2D(u * 0.25, v * 5.2, 12, 3, 317);
        const darkLens = smoothstep(0.60, 0.80, hBand) * smoothstep(0.28, 0.72, peel);
        const base = 172 + (paper - 0.5) * 44;
        r = lerp(base + 4, 38, darkLens * 0.90);
        g = lerp(base - 2, 33, darkLens * 0.90);
        b = lerp(base - 15, 29, darkLens * 0.88);
        bump = (paper * 0.6 + (1 - darkLens) * 0.4) * 255;
      } else {
        // Casca sulcada avermelhada-cinza de espruce alpino.
        const warp = periodicFbm2D(u, v, 4, 2, 131) * 0.08;
        const furrow = periodicFbm2D(u * 3.0 + warp, v * 0.45, 10, 4, 157);
        const plates = periodicFbm2D(u * 2.0, v * 1.4, 8, 3, 193);
        const crack = smoothstep(0.24, 0.58, furrow);
        r = lerp(34, 96, crack) * (0.85 + plates * 0.28);
        g = lerp(24, 72, crack) * (0.85 + plates * 0.26);
        b = lerp(20, 58, crack) * (0.85 + plates * 0.24);
        bump = crack * 215 + plates * 40;
      }
      const idx = (y * size + x) * 4;
      aImg.data[idx] = clamp(Math.round(r), 10, 240);
      aImg.data[idx + 1] = clamp(Math.round(g), 10, 236);
      aImg.data[idx + 2] = clamp(Math.round(b), 10, 230);
      aImg.data[idx + 3] = 255;
      const bp = clamp(Math.round(bump), 0, 255);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bp;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  if (isBirch) {
    // Adiciona nós triangulares e marcas horizontais finas de bétula.
    const rng = createRng(WORLD_SEED + 433);
    for (let i = 0; i < 42; i++) {
      const y = rng() * size;
      const x = rng() * size;
      const w = 10 + rng() * 34;
      const h = 1.5 + rng() * 3.5;
      aCtx.fillStyle = `rgba(38, 33, 30, ${0.42 + rng() * 0.35})`;
      aCtx.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 9; i++) {
      const x = rng() * size;
      const y = rng() * size;
      aCtx.fillStyle = 'rgba(40, 34, 30, 0.72)';
      aCtx.beginPath();
      aCtx.moveTo(x - 10, y + 4);
      aCtx.quadraticCurveTo(x, y - 6, x + 12, y + 5);
      aCtx.quadraticCurveTo(x, y + 10, x - 10, y + 4);
      aCtx.fill();
    }
  }

  const setup = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, isBirch ? 2.5 : 3.0);
    t.anisotropy = 4;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: setup(aCanvas, true), bumpMap: setup(bCanvas, false) };
}

// Textura botânica de alta definição de ramo de espruce/pinheiro alpino (recorte alpha recortado!).
function createSpruceFrondTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(WORLD_SEED + 619);

  // Auxiliar: desenha um feixe de agulhas de pinheiro irradiando ao longo de um segmento.
  const drawNeedles = (x0, y0, x1, y1, lenStart, lenEnd, count, tipGlow = 0) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const baseAngle = Math.atan2(dy, dx);
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const px = lerp(x0, x1, t);
      const py = lerp(y0, y1, t);
      const nLen = lerp(lenStart, lenEnd, t) * (0.78 + rng() * 0.44);
      const side = i % 2 === 0 ? 1 : -1;
      // Ângulo agudo voltado para fora como agulhas reais de Picea abies.
      const angle = baseAngle + side * (0.58 + rng() * 0.56);
      const ex = px + Math.cos(angle) * nLen;
      const ey = py + Math.sin(angle) * nLen;

      // Gradiente sutil: pinho profundo na base -> verde-esmeralda rico -> ponta fresca iluminada.
      const g = clamp(t * 0.55 + tipGlow * 0.45 + (rng() - 0.5) * 0.25, 0, 1);
      const r = Math.round(lerp(28, 86, g));
      const gr = Math.round(lerp(56, 128, g));
      const b = Math.round(lerp(34, 58, g));

      ctx.strokeStyle = `rgb(${r},${gr},${b})`;
      ctx.lineWidth = 2.6 + rng() * 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Segunda micro-camada mais clara no centro para volume fotorrealista.
      if (rng() > 0.35) {
        const a2 = baseAngle + side * (0.32 + rng() * 0.35);
        const l2 = nLen * 0.78;
        ctx.strokeStyle = `rgb(${clamp(r + 14, 0, 255)},${clamp(gr + 22, 0, 255)},${clamp(b + 8, 0, 255)})`;
        ctx.lineWidth = 1.9 + rng() * 1.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(a2) * l2, py + Math.sin(a2) * l2);
        ctx.stroke();
      }
    }
  };

  // Ramo lenhoso central (da base embaixo até a ponta em cima -> UV v=0..1).
  const stemX = size * 0.5;
  const stemStartY = size * 0.96;
  const stemEndY = size * 0.05;

  // Raminhos laterais escalonados com silhueta orgânica de galho de espruce.
  const lateralCount = 13;
  const branches = [];
  for (let i = 0; i < lateralCount; i++) {
    const t = i / (lateralCount - 1);
    const py = lerp(stemStartY - size * 0.06, stemEndY + size * 0.08, t);
    const profile = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.88 + 0.14);
    const span = size * (0.14 + profile * 0.31) * (0.85 + rng() * 0.28);
    for (const side of [-1, 1]) {
      const jitterY = (rng() - 0.5) * 18;
      const sx = stemX + side * 4;
      const sy = py + jitterY;
      const ex = stemX + side * span;
      const ey = sy - span * (0.28 + t * 0.32 + (rng() - 0.5) * 0.14);
      branches.push({ sx, sy, ex, ey, t, side, span });
    }
  }

  // Primeiro pinta sombra suave de galhos traseiros.
  for (const br of branches) {
    drawNeedles(br.sx, br.sy + 4, br.ex, br.ey + 4, 24, 13, 18, br.t * 0.3);
  }

  // Haste lenhosa central e laterais.
  ctx.strokeStyle = 'rgb(74, 52, 34)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(stemX, stemStartY);
  ctx.quadraticCurveTo(stemX + 6, size * 0.5, stemX, stemEndY + 26);
  ctx.stroke();

  for (const br of branches) {
    ctx.strokeStyle = 'rgb(78, 56, 36)';
    ctx.lineWidth = lerp(5.5, 2.2, br.t);
    ctx.beginPath();
    ctx.moveTo(br.sx, br.sy);
    ctx.quadraticCurveTo(lerp(br.sx, br.ex, 0.5), lerp(br.sy, br.ey, 0.42), br.ex, br.ey);
    ctx.stroke();

    // Agulhas principais nos ramos laterais + sub-ramo curto para riqueza de recorte.
    drawNeedles(br.sx, br.sy, br.ex, br.ey, 24, 14, 26, br.t * 0.72 + 0.12);
    if (br.span > size * 0.22) {
      const mx = lerp(br.sx, br.ex, 0.48);
      const my = lerp(br.sy, br.ey, 0.48);
      const ang = Math.atan2(br.ey - br.sy, br.ex - br.sx) + br.side * -0.45;
      const sx2 = mx + Math.cos(ang) * br.span * 0.36;
      const sy2 = my + Math.sin(ang) * br.span * 0.36;
      drawNeedles(mx, my, sx2, sy2, 16, 10, 13, br.t * 0.8 + 0.15);
    }
  }

  // Agulhas densas ao longo do eixo central e broto apical vivo.
  drawNeedles(stemX, stemStartY - 8, stemX, stemEndY, 26, 15, 58, 0.65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Textura de ramo de bétula prateada (folhas serrilhadas com toques de dourado alpino).
function createBirchLeafTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = createRng(WORLD_SEED + 727);

  // Galhos finos ramificados saindo da base central.
  const twigs = [
    { pts: [[0.5, 0.96], [0.48, 0.62], [0.51, 0.12]] },
    { pts: [[0.49, 0.78], [0.28, 0.56], [0.14, 0.32]] },
    { pts: [[0.50, 0.74], [0.74, 0.54], [0.87, 0.30]] },
    { pts: [[0.49, 0.52], [0.26, 0.32], [0.22, 0.14]] },
    { pts: [[0.50, 0.48], [0.72, 0.28], [0.78, 0.12]] },
  ];

  ctx.strokeStyle = 'rgb(88, 66, 48)';
  ctx.lineCap = 'round';
  for (const tw of twigs) {
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(tw.pts[0][0] * size, tw.pts[0][1] * size);
    ctx.quadraticCurveTo(
      tw.pts[1][0] * size,
      tw.pts[1][1] * size,
      tw.pts[2][0] * size,
      tw.pts[2][1] * size
    );
    ctx.stroke();
  }

  // Desenha ~90 folhas triangulares/losangulares de bétula com nervuras leves.
  const drawLeaf = (cx, cy, ang, len, wid, autumnHint) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    // Mistura de verde-oliva luminoso e toques quentes de final de verão.
    const r = Math.round(lerp(82, 168, autumnHint) + (rng() - 0.5) * 24);
    const g = Math.round(lerp(122, 152, autumnHint) + (rng() - 0.5) * 22);
    const b = Math.round(lerp(52, 54, autumnHint) + (rng() - 0.5) * 16);
    ctx.fillStyle = `rgb(${clamp(r, 20, 235)},${clamp(g, 30, 230)},${clamp(b, 18, 160)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-wid * 0.8, -len * 0.36, 0, -len);
    ctx.quadraticCurveTo(wid * 0.8, -len * 0.36, 0, 0);
    ctx.fill();

    ctx.strokeStyle = `rgba(${clamp(r + 22, 0, 255)},${clamp(g + 26, 0, 255)},${clamp(b + 12, 0, 255)},0.65)`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, -len * 0.86);
    ctx.stroke();
    ctx.restore();
  };

  for (const tw of twigs) {
    for (let i = 0; i < 18; i++) {
      const t = 0.08 + (i / 17) * 0.92;
      const omt = 1 - t;
      const bx = (omt * omt * tw.pts[0][0] + 2 * omt * t * tw.pts[1][0] + t * t * tw.pts[2][0]) * size;
      const by = (omt * omt * tw.pts[0][1] + 2 * omt * t * tw.pts[1][1] + t * t * tw.pts[2][1]) * size;
      const offX = (rng() - 0.5) * 44;
      const offY = (rng() - 0.5) * 38;
      const len = 30 + rng() * 24;
      const wid = len * (0.58 + rng() * 0.16);
      const ang = (rng() - 0.5) * 2.8;
      const autumnHint = clamp(rng() * 0.72 + t * 0.22 - 0.12, 0, 1);
      drawLeaf(bx + offX, by + offY, ang, len, wid, autumnHint);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLilyPadTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.48;
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
  grad.addColorStop(0, '#5a7f3f');
  grad.addColorStop(0.55, '#3b6431');
  grad.addColorStop(0.88, '#2d502a');
  grad.addColorStop(1, '#4b4528');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Nervuras radiais suaves.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(132, 168, 92, 0.34)';
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------- Shader de vento compartilhado (material + shadow depth!) ----------------

function applyWindSway(material, uniforms, { heightScale = 11.0, swayAmp = 0.24, flutterAmp = 0.06, cacheKey }) {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayPhase = 0.0;
        #ifdef USE_INSTANCING
          swayPhase = instanceMatrix[3].x * 0.17 + instanceMatrix[3].z * 0.23;
        #endif
        float hMask = smoothstep( 0.0, ${heightScale.toFixed(2)}, transformed.y );
        float gust = sin( uTime * 1.18 + swayPhase ) * 0.65 + sin( uTime * 2.41 + swayPhase * 1.73 ) * 0.35;
        float flutter = sin( uTime * 3.8 + swayPhase * 2.3 + transformed.x * 2.1 + transformed.z * 1.9 ) * ${flutterAmp.toFixed(3)};
        float swayDist = ( gust * ${swayAmp.toFixed(3)} + flutter ) * ( 0.18 + uWindStrength * 1.15 ) * hMask;
        transformed.x += swayDist;
        transformed.z += swayDist * 0.58;
        transformed.y -= abs( swayDist ) * 0.08 * hMask;`
      );
  };
}

// ---------------- Construtores geométricos (ZERO cones ou esferas!) ----------------

// Constrói um ramo de conífera arqueado, dobrado em V e inclinado (não é um plano chato!).
function buildCurvedBoughGeometry({ length, width, archY, droopTip, vFold, cBase, cTip, segV = 2 }) {
  const segU = 2; // esquerda, centro, direita -> dobra em V orgânica!
  const verts = [];
  const uvs = [];
  const cols = [];
  const tmp = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const z = v * length;
    // Arco leve no meio e ponta ligeiramente pendente/arrebitada como espruce real.
    const yCenter = Math.sin(v * Math.PI) * archY - Math.pow(v, 1.55) * droopTip + Math.pow(v, 4.0) * (droopTip * 0.22);
    const w = width * (0.68 + 0.32 * Math.sin(Math.pow(v, 0.7) * Math.PI * 0.92));

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const x = (u - 0.5) * w;
      const edgeDrop = Math.abs(u - 0.5) * 2.0 * vFold * (0.35 + 0.65 * v);
      const y = yCenter - edgeDrop;
      // Cor linear interpolada do interior escuro do tronco para a ponta iluminada.
      const colR = lerp(cBase[0], cTip[0], v);
      const colG = lerp(cBase[1], cTip[1], v);
      const colB = lerp(cBase[2], cTip[2], v);
      tmp.push({ x, y, z, u, v, r: colR, g: colG, b: colB });
    }
  }

  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = tmp[iv * row + iu];
      const b = tmp[iv * row + iu + 1];
      const c = tmp[(iv + 1) * row + iu];
      const d = tmp[(iv + 1) * row + iu + 1];
      for (const p of [a, c, b, b, c, d]) {
        verts.push(p.x, p.y, p.z);
        uvs.push(p.u, p.v);
        cols.push(p.r, p.g, p.b);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// Tronco curvado afunilado com raízes salientes na base (para zero flutuação em encostas).
function buildTaperedTrunk(height, radBottom, radTop, bendX, bendZ, radialSegs = 8, heightSegs = 10, seed = 1) {
  const rng = createRng(seed);
  const startY = -0.65; // enterrado bem no solo!
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const y = lerp(startY, height, t);
    const curve = Math.sin(t * Math.PI);
    pts.push(new THREE.Vector3(curve * bendX + (rng() - 0.5) * 0.08 * t, y, curve * bendZ + (rng() - 0.5) * 0.08 * t));
  }
  const c = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(c, heightSegs, 1.0, radialSegs, false);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const u = clamp(uv.getX(i), 0, 1);
    const v = uv.getY(i);
    const center = c.getPointAt(u);
    const dx = pos.getX(i) - center.x;
    const dy = pos.getY(i) - center.y;
    const dz = pos.getZ(i) - center.z;
    const dlen = Math.hypot(dx, dy, dz) || 1;
    // Alargamento de raízes no pé do tronco.
    const rootFlare = 1.0 + Math.pow(clamp(1.0 - u / 0.16, 0, 1), 2.0) * 0.65 * (0.85 + 0.25 * Math.sin(v * Math.PI * 10.0));
    const rad = lerp(radBottom, radTop, Math.pow(u, 0.85)) * rootFlare;
    pos.setXYZ(i, center.x + (dx / dlen) * rad, center.y + (dy / dlen) * rad, center.z + (dz / dlen) * rad);
    const ao = lerp(0.55, 1.0, smoothstep(0.0, 0.45, u));
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geo, curve: c };
}

// Arquétipo completo de conífera alpina (tronco + 13–17 verticilos irregulares de galhos pendentes).
function buildConiferArchetype(spec, seed) {
  const rng = createRng(seed);
  const { geo: trunkGeo, curve: trunkCurve } = buildTaperedTrunk(
    spec.height,
    spec.radBottom,
    spec.radTop,
    spec.bendX,
    spec.bendZ,
    7,
    8,
    seed + 3
  );

  const boughs = [];
  const tmpMat = new THREE.Matrix4();
  const qYaw = new THREE.Quaternion();
  const qPitch = new THREE.Quaternion();
  const qRoll = new THREE.Quaternion();
  const qAll = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3(1, 1, 1);

  for (let w = 0; w < spec.whorls; w++) {
    const wt = w / Math.max(1, spec.whorls - 1); // 0 = baixo, 1 = topo
    const uTrunk = lerp(spec.skirtStart, 0.96, wt);
    const anchor = trunkCurve.getPointAt(uTrunk);

    // Silhueta natural de espruce alpino (copa cheia e plumosa até a ponta esguia!).
    const coneEnvelope = Math.pow(Math.max(0.0, 1.0 - wt * 0.86), spec.crownPower * 0.92);
    const tierLenBase = spec.maxRadius * (0.14 + coneEnvelope * 0.88);
    const count = Math.round(lerp(spec.branchesBottom, spec.branchesTop, wt));
    const phase = w * 2.39996 + rng() * 0.65; // ângulo áureo evita alinhamento artificial!

    for (let b = 0; b < count; b++) {
      // Eventual falha natural de galho apenas na parte média/baixa (mantém copa cheia no topo).
      if (w > 1 && w < spec.whorls - 4 && rng() < 0.06) continue;

      const yaw = phase + (b / count) * Math.PI * 2 + (rng() - 0.5) * 0.42;
      const len = tierLenBase * (0.82 + rng() * 0.36);
      const wid = len * lerp(0.86, 0.94, wt) * (0.92 + rng() * 0.20);
      const droopAngle = lerp(spec.droopBottom, spec.droopTop, wt) + (rng() - 0.5) * 0.10;

      const shadeBase = lerp(0.36, 0.68, wt);
      const shadeTip = lerp(0.76, 1.18, wt);
      const cBase = [shadeBase * 0.85, shadeBase * 0.98, shadeBase * 0.86];
      const cTip = [shadeTip * spec.tint[0], shadeTip * spec.tint[1], shadeTip * spec.tint[2]];

      const g = buildCurvedBoughGeometry({
        length: len,
        width: wid,
        archY: len * 0.08,
        droopTip: len * lerp(0.24, 0.08, wt),
        vFold: wid * 0.14,
        cBase,
        cTip,
      });

      qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), droopAngle);
      qRoll.setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rng() - 0.5) * 0.28);
      qAll.copy(qYaw).multiply(qPitch).multiply(qRoll);
      posV.set(anchor.x, anchor.y + (rng() - 0.5) * 0.24, anchor.z);
      tmpMat.compose(posV, qAll, scaleV);
      g.applyMatrix4(tmpMat);
      boughs.push(g);

      // Aleta cruzada inclinada nos galhos inferiores/médios para volume 3D pleno de todos os ângulos!
      if (wt < 0.64 && b % 3 === 0) {
        const fin = buildCurvedBoughGeometry({
          length: len * 0.9,
          width: wid * 0.62,
          archY: len * 0.06,
          droopTip: len * lerp(0.2, 0.08, wt),
          vFold: wid * 0.08,
          cBase: [cBase[0] * 0.88, cBase[1] * 0.92, cBase[2] * 0.88],
          cTip: [cTip[0] * 0.96, cTip[1] * 0.98, cTip[2] * 0.96],
          segV: 2,
        });
        qRoll.setFromAxisAngle(new THREE.Vector3(0, 0, 1), b % 2 === 0 ? 0.68 : -0.68);
        qAll.copy(qYaw).multiply(qPitch).multiply(qRoll);
        tmpMat.compose(posV, qAll, scaleV);
        fin.applyMatrix4(tmpMat);
        boughs.push(fin);
      }
    }
  }

  // Ponta apical fina e plumosa (3 brotos verticais justos formando espiga alpina cheia).
  const apex = trunkCurve.getPointAt(0.94);
  for (let i = 0; i < 3; i++) {
    const g = buildCurvedBoughGeometry({
      length: spec.height * 0.095,
      width: Math.min(0.62, spec.maxRadius * 0.24),
      archY: 0.015,
      droopTip: 0.0,
      vFold: 0.035,
      cBase: [0.58, 0.66, 0.58],
      cTip: [spec.tint[0] * 1.12, spec.tint[1] * 1.16, spec.tint[2] * 1.04],
      segV: 2,
    });
    qYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i / 3) * Math.PI * 2 + 0.2);
    qPitch.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.46);
    qAll.copy(qYaw).multiply(qPitch);
    posV.set(apex.x, apex.y - 0.16, apex.z);
    tmpMat.compose(posV, qAll, scaleV);
    g.applyMatrix4(tmpMat);
    boughs.push(g);
  }

  return {
    trunkGeo,
    foliageGeo: mergeGeometriesSafe(boughs, true),
  };
}

// Arquétipo de bétula prateada ramificada com galhos curvos e buquês de folhas translúcidos.
function buildBirchArchetype(seed, tall = true) {
  const rng = createRng(seed);
  const h = tall ? 8.2 : 6.4;
  const trunkParts = [];
  const leafCards = [];

  const mainTrunk = buildTaperedTrunk(h * 0.88, tall ? 0.21 : 0.17, 0.045, (rng() - 0.5) * 0.65, (rng() - 0.5) * 0.55, 7, 8, seed);
  // Base da casca mais escura e rugosa como bétula real.
  const mtUv = mainTrunk.geo.attributes.uv;
  const mtCol = mainTrunk.geo.attributes.color;
  for (let i = 0; i < mtCol.count; i++) {
    const u = clamp(mtUv.getX(i), 0, 1);
    const ao = lerp(0.28, 0.88, smoothstep(0.0, 0.44, u));
    mtCol.setXYZ(i, ao, ao * 0.98, ao * 0.95);
  }
  trunkParts.push(mainTrunk.geo);

  const branchCount = tall ? 6 : 5;
  const anchorPts = [];
  for (let b = 0; b < branchCount; b++) {
    const t = lerp(0.30, 0.84, b / (branchCount - 1));
    const root = mainTrunk.curve.getPointAt(t);
    const yaw = b * 2.3 + rng() * 0.8;
    const reach = lerp(2.2, 1.35, (t - 0.35) / 0.5) * (0.85 + rng() * 0.3);
    const lift = lerp(1.9, 2.2, (t - 0.35) / 0.5);
    const mid = new THREE.Vector3(root.x + Math.cos(yaw) * reach * 0.55, root.y + lift * 0.62, root.z + Math.sin(yaw) * reach * 0.55);
    const tip = new THREE.Vector3(root.x + Math.cos(yaw) * reach, root.y + lift, root.z + Math.sin(yaw) * reach);
    const bCurve = new THREE.CatmullRomCurve3([root, mid, tip]);
    const bg = new THREE.TubeGeometry(bCurve, 6, 1.0, 5, false);
    const bp = bg.attributes.position;
    const buv = bg.attributes.uv;
    const bcol = new Float32Array(bp.count * 3);
    for (let i = 0; i < bp.count; i++) {
      const u = clamp(buv.getX(i), 0, 1);
      const center = bCurve.getPointAt(u);
      const dx = bp.getX(i) - center.x;
      const dy = bp.getY(i) - center.y;
      const dz = bp.getZ(i) - center.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      const rad = lerp(0.085, 0.022, u);
      bp.setXYZ(i, center.x + (dx / l) * rad, center.y + (dy / l) * rad, center.z + (dz / l) * rad);
      bcol[i * 3] = bcol[i * 3 + 1] = bcol[i * 3 + 2] = 0.96;
    }
    bg.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
    bg.computeVertexNormals();
    trunkParts.push(bg);
    anchorPts.push({ p: mid, s: 0.92, outer: false });
    anchorPts.push({ p: tip, s: 1.15, outer: true });
  }
  anchorPts.push({ p: mainTrunk.curve.getPointAt(0.98), s: 1.25, outer: true });

  const tmpMat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);

  for (const ap of anchorPts) {
    const cards = ap.outer ? 5 : 4;
    for (let c = 0; c < cards; c++) {
      const len = (1.95 + rng() * 0.95) * ap.s;
      const wid = len * 0.96;
      const shadeIn = ap.outer ? 0.72 : 0.56;
      const shadeOut = ap.outer ? 1.15 : 0.94;
      const g = buildCurvedBoughGeometry({
        length: len,
        width: wid,
        archY: 0.22,
        droopTip: 0.36,
        vFold: 0.24,
        cBase: [shadeIn, shadeIn * 0.98, shadeIn * 0.9],
        cTip: [shadeOut, shadeOut * 0.98, shadeOut * 0.88],
      });
      euler.set(-0.55 + (rng() - 0.5) * 0.9, (c / cards) * Math.PI * 2 + rng() * 0.6, (rng() - 0.5) * 0.75);
      q.setFromEuler(euler);
      tmpMat.compose(
        new THREE.Vector3(ap.p.x + (rng() - 0.5) * 0.55, ap.p.y + (rng() - 0.5) * 0.35, ap.p.z + (rng() - 0.5) * 0.55),
        q,
        one
      );
      g.applyMatrix4(tmpMat);
      leafCards.push(g);
    }
  }

  return {
    trunkGeo: mergeGeometriesSafe(trunkParts, true),
    foliageGeo: mergeGeometriesSafe(leafCards, true),
  };
}

// Arbusto alpino baixo de zimbro (leques de galhos rentes ao solo — zero esferas!).
function buildJuniperShrubGeo(seed = WORLD_SEED + 911) {
  const rng = createRng(seed);
  const parts = [];
  const tmpMat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);

  const count = 9;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const len = 0.68 + rng() * 0.46;
    const pitch = -0.18 - rng() * 0.38;
    const g = buildCurvedBoughGeometry({
      length: len,
      width: len * 0.86,
      archY: 0.16,
      droopTip: 0.12,
      vFold: 0.12,
      cBase: [0.42, 0.48, 0.38],
      cTip: [0.88, 0.98, 0.76],
    });
    q.setFromEuler(new THREE.Euler(pitch, yaw, (rng() - 0.5) * 0.25));
    tmpMat.compose(new THREE.Vector3(0, 0.08 + rng() * 0.12, 0), q, one);
    g.applyMatrix4(tmpMat);
    parts.push(g);
  }
  return mergeGeometriesSafe(parts, true);
}

// Tufo de capim/junco alpino com 12 lâminas curvas 3D afiladas (gradiente de cor raiz->ponta!).
function buildGrassTuftGeo(seed = WORLD_SEED + 1013) {
  const rng = createRng(seed);
  const verts = [];
  const uvs = [];
  const cols = [];
  const bladeCount = 12;

  for (let b = 0; b < bladeCount; b++) {
    const a = (b / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const dist = rng() * 0.16;
    const ox = Math.cos(a) * dist;
    const oz = Math.sin(a) * dist;
    const dirX = Math.cos(a);
    const dirZ = Math.sin(a);
    const perpX = -dirZ;
    const perpZ = dirX;
    const h = 0.36 + rng() * 0.42;
    const bend = 0.18 + rng() * 0.30;
    const baseW = 0.017 + rng() * 0.011;
    const segs = 3;

    // Variação orgânica: base musgosa escura até pontas oliva-palha secas (zero verde plástico!).
    const straw = 0.25 + rng() * 0.55;
    const cRoot = [0.055, 0.068, 0.022];
    const cTip = [0.18 + straw * 0.28, 0.24 + straw * 0.12, 0.07 + straw * 0.04];

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const w0 = baseW * (1.0 - t0 * 0.92);
      const w1 = baseW * (1.0 - t1 * 0.92);
      const cx0 = ox + dirX * bend * t0 * t0;
      const cy0 = h * t0 - bend * 0.18 * t0 * t0 * t0;
      const cz0 = oz + dirZ * bend * t0 * t0;
      const cx1 = ox + dirX * bend * t1 * t1;
      const cy1 = h * t1 - bend * 0.18 * t1 * t1 * t1;
      const cz1 = oz + dirZ * bend * t1 * t1;

      const r0 = lerp(cRoot[0], cTip[0], t0);
      const g0 = lerp(cRoot[1], cTip[1], t0);
      const b0 = lerp(cRoot[2], cTip[2], t0);
      const r1 = lerp(cRoot[0], cTip[0], t1);
      const g1 = lerp(cRoot[1], cTip[1], t1);
      const b1 = lerp(cRoot[2], cTip[2], t1);

      const p0l = [cx0 - perpX * w0, cy0, cz0 - perpZ * w0, r0, g0, b0, 0, t0];
      const p0r = [cx0 + perpX * w0, cy0, cz0 + perpZ * w0, r0, g0, b0, 1, t0];
      const p1l = [cx1 - perpX * w1, cy1, cz1 - perpZ * w1, r1, g1, b1, 0, t1];
      const p1r = [cx1 + perpX * w1, cy1, cz1 + perpZ * w1, r1, g1, b1, 1, t1];
      for (const p of [p0l, p1l, p0r, p0r, p1l, p1r]) {
        verts.push(p[0], p[1], p[2]);
        cols.push(p[3], p[4], p[5]);
        uvs.push(p[6], p[7]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Haste de taboa (cattail): caule verde-oliva + espiga marrom aveludada.
function buildCattailGeo() {
  const stalk = new THREE.CylinderGeometry(0.011, 0.018, 1.48, 6);
  stalk.translate(0, 0.72, 0);
  const sc = new Float32Array(stalk.attributes.position.count * 3);
  for (let i = 0; i < stalk.attributes.position.count; i++) {
    const y = stalk.attributes.position.getY(i);
    const t = clamp(y / 1.48, 0, 1);
    sc[i * 3] = lerp(0.08, 0.22, t);
    sc[i * 3 + 1] = lerp(0.14, 0.30, t);
    sc[i * 3 + 2] = lerp(0.05, 0.09, t);
  }
  stalk.setAttribute('color', new THREE.BufferAttribute(sc, 3));

  // Espiga cilíndrica característica da taboa.
  const head = new THREE.CylinderGeometry(0.036, 0.038, 0.26, 8);
  head.translate(0, 1.24, 0);
  const hc = new Float32Array(head.attributes.position.count * 3);
  for (let i = 0; i < head.attributes.position.count; i++) {
    hc[i * 3] = 0.14;
    hc[i * 3 + 1] = 0.06;
    hc[i * 3 + 2] = 0.025;
  }
  head.setAttribute('color', new THREE.BufferAttribute(hc, 3));

  return mergeGeometriesSafe([stalk, head], true);
}

// Mini buquê de flores silvestres alpinas (pétalas recortadas sobre talo fino).
function buildWildflowerGeo() {
  const parts = [];
  const offsets = [
    [0, 0, 0.26],
    [0.11, 0.06, 0.21],
    [-0.09, 0.08, 0.23],
  ];
  for (const [ox, oz, h] of offsets) {
    // 5 pétalas planas delicadas formando estrela.
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const g = new THREE.PlaneGeometry(0.035, 0.06);
      g.rotateX(-Math.PI * 0.44);
      g.translate(0, 0, 0.032);
      g.rotateY(a);
      g.translate(ox, h, oz);
      const pc = new Float32Array(g.attributes.position.count * 3);
      pc.fill(1.0);
      g.setAttribute('color', new THREE.BufferAttribute(pc, 3));
      parts.push(g);
    }
  }
  return mergeGeometriesSafe(parts, true);
}

// Folha de vitória-régia chanfrada com borda sutilmente erguida.
function buildLilyPadGeo(radius = 0.34) {
  const segR = 24;
  const notch = 0.42; // recorte em V clássico
  const verts = [];
  const uvs = [];
  for (let i = 0; i < segR; i++) {
    const a0 = notch + (i / segR) * (Math.PI * 2 - notch * 2);
    const a1 = notch + ((i + 1) / segR) * (Math.PI * 2 - notch * 2);
    const r0 = radius * (0.94 + Math.sin(a0 * 5.0) * 0.04);
    const r1 = radius * (0.94 + Math.sin(a1 * 5.0) * 0.04);
    const p0x = Math.cos(a0) * r0;
    const p0z = Math.sin(a0) * r0;
    const p1x = Math.cos(a1) * r1;
    const p1z = Math.sin(a1) * r1;
    const rimY = 0.022;
    verts.push(0, 0.008, 0, p0x, rimY, p0z, p1x, rimY, p1z);
    uvs.push(
      0.5,
      0.5,
      0.5 + (Math.cos(a0) * 0.47),
      0.5 + (Math.sin(a0) * 0.47),
      0.5 + (Math.cos(a1) * 0.47),
      0.5 + (Math.sin(a1) * 0.47)
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Flor de nenúfar / lírio d'água em duas coroas de pétalas + centro dourado.
function buildWaterLilyFlowerGeo() {
  const parts = [];
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 7 : 6;
    const len = ring === 0 ? 0.14 : 0.1;
    const wid = ring === 0 ? 0.055 : 0.045;
    const tilt = ring === 0 ? 0.48 : 0.88;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.45;
      const g = new THREE.PlaneGeometry(wid, len, 1, 2);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const py = pos.getY(k);
        if (py > len * 0.3) pos.setX(k, pos.getX(k) * 0.25); // ponta afinada!
        pos.setZ(k, -Math.sin((py / len + 0.5) * Math.PI) * 0.022);
      }
      g.translate(0, len * 0.5, 0);
      g.rotateX(-Math.PI * 0.5 + tilt);
      g.rotateY(a);
      g.translate(0, 0.032, 0);
      g.computeVertexNormals();
      const c = new Float32Array(g.attributes.position.count * 3);
      for (let k = 0; k < g.attributes.position.count; k++) {
        c[k * 3] = ring === 0 ? 1.0 : 0.96;
        c[k * 3 + 1] = ring === 0 ? 0.96 : 0.82;
        c[k * 3 + 2] = ring === 0 ? 0.94 : 0.86;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      parts.push(g);
    }
  }
  const core = new THREE.CylinderGeometry(0.026, 0.032, 0.035, 7);
  core.translate(0, 0.048, 0);
  const cc = new Float32Array(core.attributes.position.count * 3);
  for (let i = 0; i < core.attributes.position.count; i++) {
    cc[i * 3] = 0.95;
    cc[i * 3 + 1] = 0.72;
    cc[i * 3 + 2] = 0.14;
  }
  core.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  parts.push(core);
  return mergeGeometriesSafe(parts, true);
}

// ---------------- Função principal exportada ----------------

export function createFlora({ quality = 'high', sunDirection = { x: 0.6, y: 0.5, z: 0.5 } } = {}) {
  const group = new THREE.Group();
  group.name = 'AlpineFlora';

  const windUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.48 },
  };
  const trunkWindUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.48 },
  };
  const grassWindUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.48 },
  };

  // Texturas procedurais
  const pineBarkTex = createBarkTextures(false, 256);
  const birchBarkTex = createBarkTextures(true, 256);
  const spruceFrondTex = createSpruceFrondTexture(512);
  const birchLeafTex = createBirchLeafTexture(512);
  const lilyPadTex = createLilyPadTexture(256);

  // Materiais PBR com vento e profundidade alphaTest para sombras rendadas!
  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: pineBarkTex.map,
    bumpMap: pineBarkTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(pineTrunkMat, trunkWindUniforms, {
    heightScale: 12.0,
    swayAmp: 0.09,
    flutterAmp: 0.0,
    cacheKey: 'lago-trunk-sway-v1',
  });

  const spruceFoliageMat = new THREE.MeshStandardMaterial({
    map: spruceFrondTex,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(spruceFoliageMat, windUniforms, {
    heightScale: 11.5,
    swayAmp: 0.22,
    flutterAmp: 0.055,
    cacheKey: 'lago-spruce-sway-v1',
  });

  const spruceDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: spruceFrondTex,
    alphaTest: 0.38,
  });
  applyWindSway(spruceDepthMat, windUniforms, {
    heightScale: 11.5,
    swayAmp: 0.22,
    flutterAmp: 0.055,
    cacheKey: 'lago-spruce-depth-sway-v1',
  });

  const birchTrunkMat = new THREE.MeshStandardMaterial({
    map: birchBarkTex.map,
    bumpMap: birchBarkTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.78,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(birchTrunkMat, trunkWindUniforms, {
    heightScale: 8.5,
    swayAmp: 0.11,
    flutterAmp: 0.0,
    cacheKey: 'lago-birch-trunk-sway-v1',
  });

  const birchFoliageMat = new THREE.MeshStandardMaterial({
    map: birchLeafTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(birchFoliageMat, windUniforms, {
    heightScale: 8.5,
    swayAmp: 0.26,
    flutterAmp: 0.08,
    cacheKey: 'lago-birch-sway-v1',
  });

  const birchDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: birchLeafTex,
    alphaTest: 0.36,
  });
  applyWindSway(birchDepthMat, windUniforms, {
    heightScale: 8.5,
    swayAmp: 0.26,
    flutterAmp: 0.08,
    cacheKey: 'lago-birch-depth-sway-v1',
  });

  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(grassMat, grassWindUniforms, {
    heightScale: 0.9,
    swayAmp: 0.18,
    flutterAmp: 0.05,
    cacheKey: 'lago-grass-sway-v1',
  });

  const cattailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(cattailMat, grassWindUniforms, {
    heightScale: 1.5,
    swayAmp: 0.22,
    flutterAmp: 0.04,
    cacheKey: 'lago-cattail-sway-v1',
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0.0,
    vertexColors: true,
  });
  applyWindSway(flowerMat, grassWindUniforms, {
    heightScale: 0.45,
    swayAmp: 0.12,
    flutterAmp: 0.03,
    cacheKey: 'lago-flower-sway-v1',
  });

  const lilyPadMat = new THREE.MeshStandardMaterial({
    map: lilyPadTex,
    side: THREE.DoubleSide,
    roughness: 0.32,
    metalness: 0.04,
  });

  const lilyFlowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.0,
    vertexColors: true,
  });

  // ---------------- Geometrias dos arquétipos ----------------
  const coniferSpecs = [
    {
      // Espruce alpino alto e esguio (icônico para ilhota e linha do horizonte).
      height: 12.6,
      radBottom: 0.28,
      radTop: 0.035,
      bendX: 0.16,
      bendZ: -0.09,
      whorls: 16,
      skirtStart: 0.14,
      maxRadius: 2.55,
      crownPower: 1.18,
      branchesBottom: 7,
      branchesTop: 5,
      droopBottom: 0.34,
      droopTop: -0.18,
      tint: [0.76, 0.92, 0.90], // azul-espruce alpino sutil
    },
    {
      // Espruce maduro largo de encosta e enquadramento.
      height: 10.6,
      radBottom: 0.31,
      radTop: 0.04,
      bendX: -0.12,
      bendZ: 0.14,
      whorls: 15,
      skirtStart: 0.12,
      maxRadius: 3.1,
      crownPower: 0.98,
      branchesBottom: 8,
      branchesTop: 5,
      droopBottom: 0.42,
      droopTop: -0.14,
      tint: [0.80, 0.96, 0.78], // esmeralda-musgo clássico
    },
    {
      // Abeto/lariço subalpino mais baixo e assimétrico (variação de cor e porte).
      height: 8.8,
      radBottom: 0.25,
      radTop: 0.035,
      bendX: 0.24,
      bendZ: 0.18,
      whorls: 13,
      skirtStart: 0.18,
      maxRadius: 2.65,
      crownPower: 1.08,
      branchesBottom: 6,
      branchesTop: 4,
      droopBottom: 0.28,
      droopTop: -0.16,
      tint: [0.96, 1.00, 0.70], // oliva-quente alpino
    },
  ];
  const coniferArchs = coniferSpecs.map((s, i) => buildConiferArchetype(s, WORLD_SEED + 1201 + i * 197));
  const birchArchs = [
    buildBirchArchetype(WORLD_SEED + 2101, true),
    buildBirchArchetype(WORLD_SEED + 2309, false),
  ];
  const juniperGeo = buildJuniperShrubGeo(WORLD_SEED + 2609);
  const grassGeo = buildGrassTuftGeo(WORLD_SEED + 2801);
  const cattailGeo = buildCattailGeo();
  const flowerGeo = buildWildflowerGeo();
  const lilyPadGeo = buildLilyPadGeo(0.35);
  const lilyFlowerGeo = buildWaterLilyFlowerGeo();

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // ---------------- 1. Posicionamento das coníferas (~620 árvores em high) ----------------
  const rngT = createRng(WORLD_SEED + 3109);
  const coniferData = coniferArchs.map(() => []);

  const pushConifer = (x, z, scale, archIdx, colorHint = null) => {
    const h = getTerrainHeight(x, z);
    const col = colorHint || new THREE.Color().setRGB(
      clamp(0.76 + rngT() * 0.34, 0.65, 1.15),
      clamp(0.82 + rngT() * 0.28, 0.68, 1.16),
      clamp(0.74 + rngT() * 0.26, 0.62, 1.08)
    );
    coniferData[archIdx].push({
      x,
      y: h - 0.12,
      z,
      sx: scale * (0.9 + rngT() * 0.22),
      sy: scale * (0.92 + rngT() * 0.24),
      sz: scale * (0.9 + rngT() * 0.22),
      yaw: rngT() * Math.PI * 2,
      tiltX: (rngT() - 0.5) * 0.055,
      tiltZ: (rngT() - 0.5) * 0.055,
      col,
    });
  };

  // 1a. Ilhota arborizada: exatamente 6 espruces icônicos em silhueta clássica!
  const isletTrees = [
    { lx: -0.6, lz: -0.6, scale: 1.08, arch: 0 },
    { lx: 1.4, lz: -0.8, scale: 0.96, arch: 1 },
    { lx: -2.4, lz: 0.2, scale: 0.88, arch: 0 },
    { lx: 0.2, lz: 1.4, scale: 0.78, arch: 2 },
    { lx: -3.2, lz: -1.1, scale: 0.72, arch: 2 },
    { lx: 2.9, lz: -0.2, scale: 0.84, arch: 0 },
  ];
  const iCos = Math.cos(ISLET_CONFIG.rotation);
  const iSin = Math.sin(ISLET_CONFIG.rotation);
  for (const it of isletTrees) {
    const x = ISLET_CONFIG.x + it.lx * iCos + it.lz * iSin;
    const z = ISLET_CONFIG.z - it.lx * iSin + it.lz * iCos;
    pushConifer(x, z, it.scale, it.arch);
  }

  // 1b. Moldura heroica na margem esquerda (x < -16) e direita (x > 21).
  const frameCoords = [
    [-20.5, 29.5, 1.05, 1],
    [-24.8, 25.0, 1.18, 0],
    [-29.2, 18.8, 1.08, 1],
    [-33.5, 11.4, 1.12, 0],
    [24.5, 30.8, 1.04, 1],
    [28.6, 25.4, 1.14, 0],
    [33.2, 19.6, 1.02, 2],
    [36.5, 11.2, 1.10, 0],
  ];
  for (const [fx, fz, fs, fa] of frameCoords) {
    if (getTerrainHeight(fx, fz) > 0.45 && !isCameraCorridor(fx, fz, 0.9)) {
      pushConifer(fx, fz, fs, fa);
    }
  }

  // 1c. Cinturão denso da margem + anfiteatro florestal subalpino até treeline (y ≈ 30.5m).
  const targetForest = 610;
  let placedTrees = 0;
  const occupied = [];
  for (let tries = 0; tries < 18000 && placedTrees < targetForest; tries++) {
    // Bias suave para mais densidade no lado norte (-Z) que reflete no espelho d'água!
    const a = rngT() * Math.PI * 2;
    const r = 30 + Math.pow(rngT(), 0.78) * 96;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;

    if (isTreeExcluded(x, z)) continue;
    const sd = getLakeSignedDistance(x, z);
    if (sd < 3.4) continue;
    const h = getTerrainHeight(x, z);
    if (h < 0.65 || h > 30.5) continue;
    const slope = getSlope(x, z);
    if (slope > (h > 14 ? 0.52 : 0.48)) continue;

    // Espaçamento mínimo leve para evitar fusões estranhas de troncos.
    const minDist = r < 62 ? 3.2 : 3.9;
    let crowd = false;
    for (let k = occupied.length - 1; k >= Math.max(0, occupied.length - 260); k--) {
      const o = occupied[k];
      const dx = x - o[0];
      const dz = z - o[1];
      if (dx * dx + dz * dz < minDist * minDist) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;

    // Árvores ligeiramente mais baixas conforme sobem até a linha das árvores.
    const altScale = lerp(1.14, 0.64, smoothstep(8.0, 30.0, h));
    const scale = altScale * (0.76 + rngT() * 0.48);
    const archPick = rngT();
    const arch = archPick < 0.42 ? 0 : archPick < 0.80 ? 1 : 2;
    pushConifer(x, z, scale, arch);
    occupied.push([x, z]);
    placedTrees++;
  }

  // Constrói InstancedMesh pairs (tronco + folhagem + shadow depth rendada!)
  const coniferGroups = [];
  for (let i = 0; i < coniferArchs.length; i++) {
    const list = coniferData[i];
    shuffleArray(list, rngT);
    const tMesh = new THREE.InstancedMesh(coniferArchs[i].trunkGeo, pineTrunkMat, list.length);
    const fMesh = new THREE.InstancedMesh(coniferArchs[i].foliageGeo, spruceFoliageMat, list.length);
    tMesh.name = `ConiferTrunk_${i}`;
    fMesh.name = `ConiferFoliage_${i}`;
    tMesh.castShadow = true;
    tMesh.receiveShadow = true;
    fMesh.castShadow = true;
    fMesh.receiveShadow = true;
    fMesh.customDepthMaterial = spruceDepthMat;

    for (let j = 0; j < list.length; j++) {
      const it = list[j];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.tiltX, it.yaw, it.tiltZ);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      tMesh.setMatrixAt(j, dummy.matrix);
      fMesh.setMatrixAt(j, dummy.matrix);
      fMesh.setColorAt(j, it.col);
    }
    tMesh.instanceMatrix.needsUpdate = true;
    fMesh.instanceMatrix.needsUpdate = true;
    if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
    tMesh.userData.maxCount = list.length;
    fMesh.userData.maxCount = list.length;
    group.add(tMesh);
    group.add(fMesh);
    coniferGroups.push({ tMesh, fMesh });
  }

  // ---------------- 2. Bétulas prateadas (2 arquétipos, contraste cromático alpino!) ----------------
  const rngBi = createRng(WORLD_SEED + 3607);
  const birchData = [[], []];
  const birchPlacements = [
    // Uma bétula inclinada charmosa na ilhota.
    { x: ISLET_CONFIG.x + 3.4 * iCos + 1.2 * iSin, z: ISLET_CONFIG.z - 3.4 * iSin + 1.2 * iCos, s: 0.72, arch: 1, autumn: 0.45 },
    // Moldura esquerda e direita da margem (destacadas contra os pinheiros escuros!).
    { x: -18.8, z: 24.4, s: 0.92, arch: 0, autumn: 0.35 },
    { x: -26.4, z: 12.6, s: 0.98, arch: 1, autumn: 0.6 },
    { x: -31.8, z: -6.4, s: 1.05, arch: 0, autumn: 0.25 },
    { x: 22.8, z: 26.8, s: 0.88, arch: 1, autumn: 0.5 },
    { x: 29.8, z: 11.4, s: 1.04, arch: 0, autumn: 0.35 },
    // Ao lado da cabana (fora do corredor frontal).
    { x: CABIN_CONFIG.x + 8.6, z: CABIN_CONFIG.z - 3.2, s: 0.96, arch: 0, autumn: 0.58 },
    { x: CABIN_CONFIG.x + 6.4, z: CABIN_CONFIG.z + 7.2, s: 0.84, arch: 1, autumn: 0.42 },
    { x: CABIN_CONFIG.x - 8.8, z: CABIN_CONFIG.z - 6.8, s: 1.02, arch: 0, autumn: 0.3 },
    // Margem norte para brilho sutil dourado refletido no lago!
    { x: 14.5, z: -31.2, s: 1.06, arch: 0, autumn: 0.62 },
    { x: 6.2, z: -34.8, s: 0.94, arch: 1, autumn: 0.45 },
    { x: -11.5, z: -35.6, s: 1.02, arch: 0, autumn: 0.55 },
  ];
  for (const bp of birchPlacements) {
    const h = getTerrainHeight(bp.x, bp.z);
    if (h < 0.35) continue;
    birchData[bp.arch].push({ x: bp.x, y: h - 0.1, z: bp.z, s: bp.s, yaw: rngBi() * Math.PI * 2, autumn: bp.autumn });
  }
  // Mais algumas bétulas aleatórias na orla florestal.
  for (let tries = 0; tries < 900 && birchData[0].length + birchData[1].length < 44; tries++) {
    const a = rngBi() * Math.PI * 2;
    const r = 34 + rngBi() * 34;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    if (isTreeExcluded(x, z)) continue;
    const h = getTerrainHeight(x, z);
    if (h < 0.8 || h > 11.5 || getSlope(x, z) > 0.42) continue;
    const arch = rngBi() > 0.45 ? 0 : 1;
    birchData[arch].push({ x, y: h - 0.1, z, s: 0.78 + rngBi() * 0.38, yaw: rngBi() * Math.PI * 2, autumn: rngBi() });
  }

  const birchGroups = [];
  for (let i = 0; i < birchArchs.length; i++) {
    const list = birchData[i];
    const tMesh = new THREE.InstancedMesh(birchArchs[i].trunkGeo, birchTrunkMat, list.length);
    const fMesh = new THREE.InstancedMesh(birchArchs[i].foliageGeo, birchFoliageMat, list.length);
    tMesh.name = `BirchTrunk_${i}`;
    fMesh.name = `BirchFoliage_${i}`;
    tMesh.castShadow = true;
    tMesh.receiveShadow = true;
    fMesh.castShadow = true;
    fMesh.receiveShadow = true;
    fMesh.customDepthMaterial = birchDepthMat;

    for (let j = 0; j < list.length; j++) {
      const it = list[j];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set((rngBi() - 0.5) * 0.09, it.yaw, (rngBi() - 0.5) * 0.09);
      dummy.scale.setScalar(it.s);
      dummy.updateMatrix();
      tMesh.setMatrixAt(j, dummy.matrix);
      fMesh.setMatrixAt(j, dummy.matrix);
      // Tom natural entre verde-sálvia fresco e toque dourado outonal.
      tmpColor.setRGB(lerp(0.86, 1.18, it.autumn), lerp(1.0, 1.04, it.autumn), lerp(0.82, 0.62, it.autumn));
      fMesh.setColorAt(j, tmpColor);
    }
    tMesh.instanceMatrix.needsUpdate = true;
    fMesh.instanceMatrix.needsUpdate = true;
    if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
    tMesh.userData.maxCount = list.length;
    fMesh.userData.maxCount = list.length;
    group.add(tMesh);
    group.add(fMesh);
    birchGroups.push({ tMesh, fMesh });
  }

  // ---------------- 3. Arbustos baixos de zimbro alpino ----------------
  const rngSh = createRng(WORLD_SEED + 4111);
  const shrubList = [];
  // 12 arbustos acolchoados sob os pinheiros da ilhota!
  for (let i = 0; i < 12; i++) {
    const a = rngSh() * Math.PI * 2;
    const rad = 0.25 + rngSh() * 0.62;
    const lx = Math.cos(a) * ISLET_CONFIG.rx * rad;
    const lz = Math.sin(a) * ISLET_CONFIG.rz * rad;
    const x = ISLET_CONFIG.x + lx * iCos + lz * iSin;
    const z = ISLET_CONFIG.z - lx * iSin + lz * iCos;
    const h = getTerrainHeight(x, z);
    if (h > 0.3) shrubList.push({ x, y: h - 0.08, z, s: 0.72 + rngSh() * 0.55 });
  }
  for (let tries = 0; tries < 2200 && shrubList.length < 118; tries++) {
    const a = rngSh() * Math.PI * 2;
    const r = 24 + rngSh() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    if (isInDockFootprint(x, z, 2.5) || Math.hypot(x - CABIN_CONFIG.x, z - CABIN_CONFIG.z) < 6.4) continue;
    if (isCameraCorridor(x, z, 0.72)) continue;
    const h = getTerrainHeight(x, z);
    if (h < 0.45 || h > 16.0 || getSlope(x, z) > 0.46) continue;
    shrubList.push({ x, y: h - 0.08, z, s: 0.65 + rngSh() * 0.78 });
  }
  shuffleArray(shrubList, rngSh);
  const shrubMesh = new THREE.InstancedMesh(juniperGeo, spruceFoliageMat, shrubList.length);
  shrubMesh.name = 'AlpineShrubs';
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;
  shrubMesh.customDepthMaterial = spruceDepthMat;
  for (let i = 0; i < shrubList.length; i++) {
    const it = shrubList[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, rngSh() * Math.PI * 2, 0);
    dummy.scale.set(it.s, it.s * (0.72 + rngSh() * 0.35), it.s);
    dummy.updateMatrix();
    shrubMesh.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(0.84 + rngSh() * 0.24, 0.92 + rngSh() * 0.2, 0.72 + rngSh() * 0.16);
    shrubMesh.setColorAt(i, tmpColor);
  }
  shrubMesh.instanceMatrix.needsUpdate = true;
  if (shrubMesh.instanceColor) shrubMesh.instanceColor.needsUpdate = true;
  shrubMesh.userData.maxCount = shrubList.length;
  group.add(shrubMesh);

  // ---------------- 4. Tufos de capim/junco, taboas e flores silvestres ----------------
  const rngG = createRng(WORLD_SEED + 4603);
  const grassList = [];
  const flowerList = [];
  for (let tries = 0; tries < 9000 && grassList.length < 1120; tries++) {
    const a = rngG() * Math.PI * 2;
    const r = 10 + rngG() * 48;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    if (isInDockFootprint(x, z, 1.3)) continue;
    if (Math.hypot(x - CABIN_CONFIG.x, z - CABIN_CONFIG.z) < 5.3) continue;
    // Deixa área imediata sob a lente da câmera e o centro de Margem Rasa limpos (sem tufo na lente!).
    if (Math.hypot(x + 6.5, z - 33.8) < 2.6) continue;
    if (Math.hypot(x + 11.5, z - 25.4) < 3.8) continue;
    const shoreLine = distToSegment2D(x, z, -11.5, 25.0, 1.0, -12.0);
    if (shoreLine.dist < 3.6 && shoreLine.t < 0.32) continue;

    const h = getTerrainHeight(x, z);
    if (h < -0.06 || h > 4.6) continue;
    const moist = getMoisture(x, z);
    if (rngG() > 0.3 + moist * 0.7) continue;

    const s = (0.72 + rngG() * 0.92) * lerp(1.15, 0.82, smoothstep(0.4, 3.2, h));
    grassList.push({ x, y: h - 0.04, z, s, moist });

    if (h > 0.32 && h < 3.4 && flowerList.length < 190 && rngG() < 0.22) {
      flowerList.push({ x: x + (rngG() - 0.5) * 0.4, y: h, z: z + (rngG() - 0.5) * 0.4, s: 0.8 + rngG() * 0.65 });
    }
  }
  // Tufos extras perto da praia esquerda/direita enquadrando o píer.
  for (let tries = 0; tries < 1400 && grassList.length < 1260; tries++) {
    const side = rngG() < 0.5 ? -1 : 1;
    const x = side < 0 ? lerp(-24, -10.5, rngG()) : lerp(18, 28, rngG());
    const z = lerp(17, 32.5, rngG());
    if (isInDockFootprint(x, z, 1.5)) continue;
    if (Math.hypot(x + 11.5, z - 25.4) < 3.8) continue;
    const shoreLine2 = distToSegment2D(x, z, -11.5, 25.0, 1.0, -12.0);
    if (shoreLine2.dist < 3.6 && shoreLine2.t < 0.32) continue;
    const h = getTerrainHeight(x, z);
    if (h < -0.05 || h > 2.2) continue;
    grassList.push({ x, y: h - 0.04, z, s: 0.85 + rngG() * 0.82, moist: 0.8 });
    if (h > 0.35 && flowerList.length < 220 && rngG() < 0.25) {
      flowerList.push({ x, y: h, z, s: 0.85 + rngG() * 0.55 });
    }
  }
  shuffleArray(grassList, rngG);
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassList.length);
  grassMesh.name = 'ShorelineGrass';
  grassMesh.receiveShadow = true;
  for (let i = 0; i < grassList.length; i++) {
    const it = grassList[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, rngG() * Math.PI * 2, 0);
    dummy.scale.set(it.s, it.s * (0.8 + rngG() * 0.45), it.s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    const tint = 0.72 + rngG() * 0.34;
    tmpColor.setRGB(tint * (1.06 - it.moist * 0.08), tint * (0.94 + it.moist * 0.04), tint * 0.76);
    grassMesh.setColorAt(i, tmpColor);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.userData.maxCount = grassList.length;
  group.add(grassMesh);

  // Flores silvestres alpinas (brancas, amarelas suaves e lavanda).
  const flowerPalette = [
    new THREE.Color('#f2f0e4'),
    new THREE.Color('#e8c958'),
    new THREE.Color('#c2b0e6'),
    new THREE.Color('#e3a7bf'),
  ];
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerList.length);
  flowerMesh.name = 'AlpineWildflowers';
  for (let i = 0; i < flowerList.length; i++) {
    const it = flowerList[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, rngG() * Math.PI * 2, 0);
    dummy.scale.setScalar(it.s);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, flowerPalette[Math.floor(rngG() * flowerPalette.length)]);
  }
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.userData.maxCount = flowerList.length;
  group.add(flowerMesh);

  // Taboas / juncos em moitas calmas nas enseadas rasas.
  const reedCenters = [
    { x: -16.8, z: 21.8, n: 38, r: 3.4 },
    { x: -20.8, z: 16.4, n: 42, r: 3.6 },
    { x: -23.4, z: 11.2, n: 36, r: 3.2 },
    { x: -25.0, z: 3.5, n: 30, r: 3.0 },
    { x: -22.2, z: -13.6, n: 32, r: 3.2 },
    { x: -10.2, z: -15.4, n: 26, r: 2.8 },
    { x: 21.4, z: 25.0, n: 38, r: 3.4 },
    { x: 26.2, z: 18.8, n: 32, r: 3.2 },
    { x: 20.5, z: -26.8, n: 30, r: 3.2 },
    { x: -3.5, z: -31.8, n: 26, r: 3.0 },
  ];
  const cattailList = [];
  for (const rc of reedCenters) {
    for (let i = 0; i < rc.n; i++) {
      const a = rngG() * Math.PI * 2;
      const d = Math.pow(rngG(), 0.7) * rc.r;
      const x = rc.x + Math.cos(a) * d;
      const z = rc.z + Math.sin(a) * d;
      if (isInDockFootprint(x, z, 1.8)) continue;
      const h = getTerrainHeight(x, z);
      if (h < -0.68 || h > 0.45) continue;
      cattailList.push({ x, y: h - 0.08, z, s: 0.78 + rngG() * 0.48 });
    }
  }
  const cattailMesh = new THREE.InstancedMesh(cattailGeo, cattailMat, cattailList.length);
  cattailMesh.name = 'CattailReeds';
  cattailMesh.castShadow = true;
  cattailMesh.receiveShadow = true;
  for (let i = 0; i < cattailList.length; i++) {
    const it = cattailList[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set((rngG() - 0.5) * 0.14, rngG() * Math.PI * 2, (rngG() - 0.5) * 0.14);
    dummy.scale.set(it.s, it.s * (0.85 + rngG() * 0.35), it.s);
    dummy.updateMatrix();
    cattailMesh.setMatrixAt(i, dummy.matrix);
    const v = 0.85 + rngG() * 0.25;
    tmpColor.setRGB(v, v, v * 0.96);
    cattailMesh.setColorAt(i, tmpColor);
  }
  cattailMesh.instanceMatrix.needsUpdate = true;
  if (cattailMesh.instanceColor) cattailMesh.instanceColor.needsUpdate = true;
  cattailMesh.userData.maxCount = cattailList.length;
  group.add(cattailMesh);

  // ---------------- 5. Vitórias-régias e nenúfares flutuantes ----------------
  const rngL = createRng(WORLD_SEED + 5209);
  const lilyCoves = [
    { x: -16.8, z: 14.2, count: 22, spread: 3.4 },
    { x: -19.6, z: 11.4, count: 16, spread: 2.8 },
    { x: -20.2, z: 16.0, count: 10, spread: 2.2 },
    { x: -23.0, z: -13.8, count: 14, spread: 2.6 },
    { x: -10.8, z: -16.2, count: 12, spread: 2.4 },
  ];
  const lilyPads = [];
  const lilyFlowers = [];
  for (const cove of lilyCoves) {
    for (let i = 0; i < cove.count; i++) {
      const a = rngL() * Math.PI * 2;
      const d = Math.pow(rngL(), 0.72) * cove.spread;
      const x = cove.x + Math.cos(a) * d;
      const z = cove.z + Math.sin(a) * d;
      const h = getTerrainHeight(x, z);
      if (h > -0.22) continue;
      const s = 0.65 + rngL() * 0.78;
      const yaw = rngL() * Math.PI * 2;
      const phase = rngL() * Math.PI * 2;
      lilyPads.push({ x, z, s, yaw, phase });
      if (rngL() < 0.22 && lilyFlowers.length < 15) {
        lilyFlowers.push({ x: x + (rngL() - 0.5) * 0.28, z: z + (rngL() - 0.5) * 0.28, s: 0.9 + rngL() * 0.45, yaw: rngL() * Math.PI * 2, phase });
      }
    }
  }
  const lilyPadMesh = new THREE.InstancedMesh(lilyPadGeo, lilyPadMat, lilyPads.length);
  lilyPadMesh.name = 'LilyPads';
  lilyPadMesh.receiveShadow = true;
  for (let i = 0; i < lilyPads.length; i++) {
    const p = lilyPads[i];
    dummy.position.set(p.x, WATER_LEVEL + 0.015, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    lilyPadMesh.setMatrixAt(i, dummy.matrix);
    const gv = 0.8 + rngL() * 0.36;
    tmpColor.setRGB(gv * 0.95, gv * 1.05, gv * 0.88);
    lilyPadMesh.setColorAt(i, tmpColor);
  }
  lilyPadMesh.instanceMatrix.needsUpdate = true;
  if (lilyPadMesh.instanceColor) lilyPadMesh.instanceColor.needsUpdate = true;
  group.add(lilyPadMesh);

  const lilyFlowerMesh = new THREE.InstancedMesh(lilyFlowerGeo, lilyFlowerMat, lilyFlowers.length);
  lilyFlowerMesh.name = 'WaterLilies';
  for (let i = 0; i < lilyFlowers.length; i++) {
    const f = lilyFlowers[i];
    dummy.position.set(f.x, WATER_LEVEL + 0.025, f.z);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    lilyFlowerMesh.setMatrixAt(i, dummy.matrix);
  }
  lilyFlowerMesh.instanceMatrix.needsUpdate = true;
  group.add(lilyFlowerMesh);

  // ---------------- 6. Integra matacões, seixos e troncos de rocks.js ----------------
  const rocksBundle = buildRocksAndPebbles({
    quality,
    sunDirection,
    waterLevel: WATER_LEVEL,
    isCameraCorridor,
  });
  group.add(rocksBundle.group);

  // ---------------- Controle de qualidade e loop de animação ----------------
  const setQuality = (q) => {
    const cfg = QUALITY_LEVELS[q] || QUALITY_LEVELS.high;
    const tDensity = cfg.treeDensity;
    const gDensity = q === 'low' ? 0.55 : q === 'medium' ? 0.8 : 1.0;

    for (const cg of coniferGroups) {
      const cnt = Math.max(1, Math.floor(cg.fMesh.userData.maxCount * tDensity));
      cg.tMesh.count = cnt;
      cg.fMesh.count = cnt;
    }
    for (const bg of birchGroups) {
      const cnt = Math.max(1, Math.floor(bg.fMesh.userData.maxCount * tDensity));
      bg.tMesh.count = cnt;
      bg.fMesh.count = cnt;
    }
    shrubMesh.count = Math.max(1, Math.floor(shrubMesh.userData.maxCount * gDensity));
    grassMesh.count = Math.max(1, Math.floor(grassMesh.userData.maxCount * gDensity));
    flowerMesh.count = Math.max(1, Math.floor(flowerMesh.userData.maxCount * gDensity));
    cattailMesh.count = Math.max(1, Math.floor(cattailMesh.userData.maxCount * gDensity));
    rocksBundle.setQuality(q);
  };
  setQuality(quality);

  const update = ({ elapsed = 0, windStrength = 0.48, sunDirection: sd, sunColor, nightFactor = 0 } = {}) => {
    windUniforms.uTime.value = elapsed;
    windUniforms.uWindStrength.value = windStrength;
    trunkWindUniforms.uTime.value = elapsed;
    trunkWindUniforms.uWindStrength.value = windStrength;
    grassWindUniforms.uTime.value = elapsed;
    grassWindUniforms.uWindStrength.value = windStrength;

    // Atualiza flutuação suave das vitórias-régias acompanhando a superfície real da água!
    for (let i = 0; i < lilyPads.length; i++) {
      const p = lilyPads[i];
      const wy = sampleWaveHeight(p.x, p.z, elapsed, windStrength * 0.45);
      const tiltX = Math.sin(elapsed * 1.1 + p.phase) * 0.04 * (0.3 + windStrength);
      const tiltZ = Math.cos(elapsed * 0.9 + p.phase * 1.3) * 0.04 * (0.3 + windStrength);
      dummy.position.set(p.x, WATER_LEVEL + wy + 0.012, p.z);
      dummy.rotation.set(tiltX, p.yaw + Math.sin(elapsed * 0.3 + p.phase) * 0.03, tiltZ);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      lilyPadMesh.setMatrixAt(i, dummy.matrix);
    }
    lilyPadMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < lilyFlowers.length; i++) {
      const f = lilyFlowers[i];
      const wy = sampleWaveHeight(f.x, f.z, elapsed, windStrength * 0.45);
      dummy.position.set(f.x, WATER_LEVEL + wy + 0.02, f.z);
      dummy.rotation.set(
        Math.sin(elapsed * 1.2 + f.phase) * 0.05,
        f.yaw,
        Math.cos(elapsed * 0.95 + f.phase) * 0.05
      );
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      lilyFlowerMesh.setMatrixAt(i, dummy.matrix);
    }
    lilyFlowerMesh.instanceMatrix.needsUpdate = true;

    rocksBundle.update({ elapsed, sunDirection: sd, sunColor, nightFactor });
  };

  const dispose = () => {
    coniferArchs.forEach((a) => {
      a.trunkGeo.dispose();
      a.foliageGeo.dispose();
    });
    birchArchs.forEach((a) => {
      a.trunkGeo.dispose();
      a.foliageGeo.dispose();
    });
    juniperGeo.dispose();
    grassGeo.dispose();
    cattailGeo.dispose();
    flowerGeo.dispose();
    lilyPadGeo.dispose();
    lilyFlowerGeo.dispose();

    pineTrunkMat.dispose();
    spruceFoliageMat.dispose();
    spruceDepthMat.dispose();
    birchTrunkMat.dispose();
    birchFoliageMat.dispose();
    birchDepthMat.dispose();
    grassMat.dispose();
    cattailMat.dispose();
    flowerMat.dispose();
    lilyPadMat.dispose();
    lilyFlowerMat.dispose();

    pineBarkTex.map.dispose();
    pineBarkTex.bumpMap.dispose();
    birchBarkTex.map.dispose();
    birchBarkTex.bumpMap.dispose();
    spruceFrondTex.dispose();
    birchLeafTex.dispose();
    lilyPadTex.dispose();

    rocksBundle.dispose();
  };

  return {
    group,
    update,
    setQuality,
    counts: {
      conifers: coniferGroups.reduce((s, g) => s + g.fMesh.userData.maxCount, 0),
      birches: birchGroups.reduce((s, g) => s + g.fMesh.userData.maxCount, 0),
      shrubs: shrubList.length,
      grass: grassList.length,
      cattails: cattailList.length,
      wildflowers: flowerList.length,
      lilyPads: lilyPads.length,
      lilyFlowers: lilyFlowers.length,
      ...rocksBundle.counts,
    },
    dispose,
  };
}
