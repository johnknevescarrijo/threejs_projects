// Geradores determinísticos de texturas PBR procedurais 100% tileáveis (sem emendas).
// Usam ruído periódico (periodicFbm2D / hash toroidal) com mipmaps e anisotropia ajustada.

import * as THREE from 'three';
import { clamp, lerp, smoothstep, hash2D, periodicFbm2D, createRng } from '../core/noise.js';

function getSafeAnisotropy(renderer, preferred = 8) {
  const max = renderer?.capabilities?.getMaxAnisotropy?.();
  if (!Number.isFinite(max) || max < 1) return 1;
  return Math.min(max, preferred);
}

function configureTexture(tex, { isSRGB = false, repeat = 1, anisotropy = 4 } = {}) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeDataTexture(data, size, opts) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  return configureTexture(tex, opts);
}

// Converte mapa de alturas periódico [0..1] em normal tangent-space empacotado + roughness + AO.
function buildNormalRoughAoTexture(heights, roughs, aos, size, strength, anisotropy) {
  const data = new Uint8Array(size * size * 4);
  const mask = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      // Sobel 3x3 periódico para gradientes suaves e sem serrilhado.
      const tl = heights[ym * size + xm];
      const t = heights[ym * size + x];
      const tr = heights[ym * size + xp];
      const l = heights[y * size + xm];
      const r = heights[y * size + xp];
      const bl = heights[yp * size + xm];
      const b = heights[yp * size + x];
      const br = heights[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const p = y * size + x;
      const i = p * 4;
      data[i] = clamp(Math.round((nx * invLen * 0.5 + 0.5) * 255), 0, 255);
      data[i + 1] = clamp(Math.round((ny * invLen * 0.5 + 0.5) * 255), 0, 255);
      data[i + 2] = clamp(Math.round(roughs[p] * 255), 0, 255);
      data[i + 3] = clamp(Math.round(aos[p] * 255), 0, 255);
    }
  }
  return makeDataTexture(data, size, { isSRGB: false, anisotropy });
}

// Helper toroidal para distância mínima no espaço UV [0, 1]^2.
function toroidalDelta(a, b) {
  let d = a - b;
  if (d > 0.5) d -= 1.0;
  if (d < -0.5) d += 1.0;
  return d;
}

// 1) Seixos e cascalho rolado de rio alpino (Dolomita quente, ardósia fria, quartzo e basalto).
export function createPebbleTextures({ size = 512, renderer = null, seed = 1409 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 8);
  const rng = createRng(seed);
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const aos = new Float32Array(size * size);

  // Paleta terrosa e natural de cascalho alpino úmido (em sRGB, sem tons branco-giz).
  const palette = [
    [98, 92, 83],    // calcário médio quente
    [80, 78, 74],    // granito neutro
    [60, 66, 72],    // ardósia glacial azulada
    [112, 100, 84],  // ocre arenoso suave
    [122, 118, 110], // quartzo fosco moderado
    [52, 49, 46],    // basalto escuro úmido
    [92, 74, 61],    // siena terroso discreto
    [68, 74, 62],    // pedra musgosa suave
  ];

  // Fundo arenoso/siltoso entre pedras + pré-cálculo de micro-ruído para stamp rápido (zero queda visual).
  const fineCache = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grit = periodicFbm2D(u, v, 16, 3, seed + 5);
      const patch = periodicFbm2D(u, v, 4, 3, seed + 41);
      const fine = periodicFbm2D(u, v, 32, 2, seed + 19);
      const p = y * size + x;
      fineCache[p] = fine;
      heights[p] = 0.08 + grit * 0.1 + patch * 0.05;
      roughs[p] = clamp(0.86 + grit * 0.1, 0.76, 0.97);
      aos[p] = clamp(0.32 + grit * 0.18, 0.18, 0.6);
      const i = p * 4;
      const base = 52 + patch * 20 + grit * 14;
      albedo[i] = clamp(Math.round(base * 1.05), 0, 255);
      albedo[i + 1] = clamp(Math.round(base * 0.96), 0, 255);
      albedo[i + 2] = clamp(Math.round(base * 0.85), 0, 255);
      albedo[i + 3] = clamp(Math.round(heights[p] * 255), 0, 255);
    }
  }

  // Três camadas de seixos (pequenos, médios e grandes) com stamp toroidal suave.
  const layers = [
    { count: 520, rMin: 0.014, rMax: 0.028, hMin: 0.24, hMax: 0.42 },
    { count: 240, rMin: 0.028, rMax: 0.054, hMin: 0.42, hMax: 0.72 },
    { count: 88, rMin: 0.048, rMax: 0.084, hMin: 0.66, hMax: 0.98 },
  ];

  for (const layer of layers) {
    for (let k = 0; k < layer.count; k++) {
      const cx = rng();
      const cy = rng();
      const rx = lerp(layer.rMin, layer.rMax, rng());
      const ry = rx * lerp(0.58, 0.92, rng());
      const ang = rng() * Math.PI;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const peakH = lerp(layer.hMin, layer.hMax, rng());
      const cBase = palette[Math.floor(rng() * palette.length)];
      const shade = lerp(0.84, 1.12, rng());
      const warmShift = (rng() - 0.5) * 14;
      const stoneRough = lerp(0.50, 0.74, rng());
      const wobblePhase = rng() * Math.PI * 2;
      const wobbleAmp = lerp(0.03, 0.11, rng());

      const maxR = Math.max(rx, ry) * (1.16 + wobbleAmp);
      const radPx = Math.ceil(maxR * size);
      const px0 = Math.floor(cx * size);
      const py0 = Math.floor(cy * size);

      for (let oy = -radPx; oy <= radPx; oy++) {
        const y = ((py0 + oy) % size + size) % size;
        const dy = toroidalDelta(y / size, cy);
        for (let ox = -radPx; ox <= radPx; ox++) {
          const x = ((px0 + ox) % size + size) % size;
          const dx = toroidalDelta(x / size, cx);

          const lx = (dx * cosA + dy * sinA) / rx;
          const ly = (-dx * sinA + dy * cosA) / ry;
          const theta = Math.atan2(ly, lx);
          const edgeMod = 1.0 + wobbleAmp * Math.sin(theta * 3.0 + wobblePhase) + wobbleAmp * 0.5 * Math.cos(theta * 5.0 - wobblePhase);
          const r = Math.hypot(lx, ly) / edgeMod;
          if (r >= 1.05) continue;

          const p = y * size + x;
          // Halo sutil de AO na base onde o seixo encontra o cascalho.
          if (r >= 1.0) {
            const aoFade = 1.0 - smoothstep(1.0, 1.05, r);
            aos[p] *= 1.0 - aoFade * 0.25;
            continue;
          }

          const dome = Math.pow(Math.max(0, 1.0 - r * r), 0.56);
          const fine = fineCache[p];
          const micro = (fine - 0.5) * 0.08;
          const h = peakH * (0.28 + 0.72 * dome) + micro;

          if (h > heights[p]) {
            const rimDark = lerp(0.68, 1.06, smoothstep(0.0, 0.72, dome));
            const speckle = (hash2D(x, y, seed + 73) - 0.5) * 14 + (fine - 0.5) * 26;
            const i = p * 4;
            albedo[i] = clamp(Math.round((cBase[0] * shade + warmShift + speckle) * rimDark), 0, 255);
            albedo[i + 1] = clamp(Math.round((cBase[1] * shade + warmShift * 0.4 + speckle) * rimDark), 0, 255);
            albedo[i + 2] = clamp(Math.round((cBase[2] * shade - warmShift * 0.3 + speckle) * rimDark), 0, 255);
            heights[p] = clamp(h, 0, 1);
            roughs[p] = clamp(stoneRough + (fine - 0.5) * 0.14 + (1.0 - dome) * 0.14, 0.44, 0.90);
            aos[p] = clamp(lerp(0.46, 1.0, smoothstep(0.0, 0.62, dome)), 0.35, 1.0);
            albedo[i + 3] = clamp(Math.round(heights[p] * 255), 0, 255);
          }
        }
      }
    }
  }

  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: buildNormalRoughAoTexture(heights, roughs, aos, size, 3.8, anisotropy),
  };
}

// 2) Silte mineral glacial e areia submersa para o fundo profundo do lago.
export function createSiltTextures({ size = 256, renderer = null, seed = 2111, includeNormal = true } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 4);
  const albedo = new Uint8Array(size * size * 4);
  const heights = includeNormal ? new Float32Array(size * size) : null;
  const roughs = includeNormal ? new Float32Array(size * size) : null;
  const aos = includeNormal ? new Float32Array(size * size) : null;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = periodicFbm2D(u, v, 4, 3, seed + 13);
      const ripple = Math.sin((u * 6.0 + warp * 1.45) * Math.PI * 2.0) * 0.5 + 0.5;
      const organic = periodicFbm2D(u, v, 6, 4, seed + 53);
      const grain = periodicFbm2D(u, v, 32, 2, seed + 97);
      const h = clamp(ripple * 0.35 + organic * 0.45 + grain * 0.2, 0, 1);

      const p = y * size + x;
      if (includeNormal) {
        heights[p] = h;
        roughs[p] = clamp(0.76 + grain * 0.16 - ripple * 0.06, 0.58, 0.96);
        aos[p] = clamp(0.55 + h * 0.45, 0.45, 1.0);
      }

      // Cinza-azulado glacial + manchas orgânicas verde-oliva escuras.
      const r = lerp(42, 78, organic) + grain * 14 + ripple * 8;
      const g = lerp(52, 86, organic) + grain * 14 + ripple * 10;
      const b = lerp(54, 88, organic) + grain * 12 + ripple * 12;
      const i = p * 4;
      albedo[i] = clamp(Math.round(r), 0, 255);
      albedo[i + 1] = clamp(Math.round(g), 0, 255);
      albedo[i + 2] = clamp(Math.round(b), 0, 255);
      albedo[i + 3] = clamp(Math.round(h * 255), 0, 255);
    }
  }

  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: includeNormal ? buildNormalRoughAoTexture(heights, roughs, aos, size, 1.6, anisotropy) : null,
  };
}

// 3) Prado alpino, musgo úmido e lâminas de grama detalhadas.
export function createGrassTextures({ size = 512, renderer = null, seed = 3203 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 8);
  const rng = createRng(seed);
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const aos = new Float32Array(size * size);

  // Base de solo/musgo oliva-esmeralda natural (nunca verde-neon).
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = periodicFbm2D(u, v, 4, 4, seed + 7);
      const mid = periodicFbm2D(u, v, 12, 3, seed + 29);
      const micro = periodicFbm2D(u, v, 32, 2, seed + 61);
      const h = clamp(0.18 + macro * 0.16 + mid * 0.14 + micro * 0.08, 0, 1);

      const p = y * size + x;
      heights[p] = h;
      roughs[p] = clamp(0.84 + micro * 0.12, 0.72, 0.96);
      aos[p] = clamp(0.42 + macro * 0.25 + mid * 0.18, 0.28, 0.85);

      const dryPatch = smoothstep(0.58, 0.82, macro);
      const r = lerp(lerp(48, 72, mid), 104, dryPatch) + (micro - 0.5) * 16;
      const g = lerp(lerp(66, 94, mid), 98, dryPatch) + (micro - 0.5) * 18;
      const b = lerp(lerp(36, 48, mid), 54, dryPatch) + (micro - 0.5) * 10;
      const i = p * 4;
      albedo[i] = clamp(Math.round(r), 0, 255);
      albedo[i + 1] = clamp(Math.round(g), 0, 255);
      albedo[i + 2] = clamp(Math.round(b), 0, 255);
      albedo[i + 3] = clamp(Math.round(h * 255), 0, 255);
    }
  }

  // Sobrepõe milhares de hastes/lâminas orgânicas com wrap toroidal perfeito.
  const bladeCount = 5200;
  for (let k = 0; k < bladeCount; k++) {
    const bx = rng() * size;
    const by = rng() * size;
    const len = lerp(7, 22, rng());
    const ang = rng() * Math.PI * 2;
    const curve = (rng() - 0.5) * 0.85;
    const isDry = rng() < 0.18;
    const isMoss = !isDry && rng() < 0.24;
    const baseShade = lerp(0.75, 1.24, rng());
    const steps = Math.ceil(len);

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const curAng = ang + curve * t;
      const fx = bx + Math.cos(curAng) * len * t;
      const fy = by + Math.sin(curAng) * len * t;
      const ix = ((Math.floor(fx) % size) + size) % size;
      const iy = ((Math.floor(fy) % size) + size) % size;
      const p = iy * size + ix;
      const h = clamp(0.28 + t * 0.68, 0, 1);

      if (h >= heights[p] - 0.08) {
        const rootToTip = lerp(0.62, 1.18, t) * baseShade;
        let cr = 74;
        let cg = 98;
        let cb = 46;
        if (isDry) {
          cr = 128;
          cg = 114;
          cb = 62;
        } else if (isMoss) {
          cr = 58;
          cg = 88;
          cb = 42;
        }
        const i = p * 4;
        albedo[i] = clamp(Math.round(cr * rootToTip), 0, 255);
        albedo[i + 1] = clamp(Math.round(cg * rootToTip), 0, 255);
        albedo[i + 2] = clamp(Math.round(cb * rootToTip), 0, 255);
        heights[p] = clamp(lerp(heights[p], h, 0.72), 0, 1);
        roughs[p] = clamp(lerp(0.86, 0.68, t), 0.62, 0.94);
        aos[p] = clamp(lerp(0.45, 1.0, t), 0.38, 1.0);
        albedo[i + 3] = clamp(Math.round(heights[p] * 255), 0, 255);
      }
    }
  }

  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: buildNormalRoughAoTexture(heights, roughs, aos, size, 2.7, anisotropy),
  };
}

// 4) Paredão Dolomita / Granito alpino com fraturas diagonais orgânicas (sem padrão de grade/tijolo).
export function createGraniteTextures({ size = 512, renderer = null, seed = 4391 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 8);
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const aos = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Forte domain warping toroidal para quebrar qualquer alinhamento horizontal/vertical.
      const wx = periodicFbm2D(u, v, 3, 4, seed + 11) - 0.5;
      const wy = periodicFbm2D(u + 0.41, v + 0.27, 3, 4, seed + 23) - 0.5;
      const wDetailX = periodicFbm2D(u + wx * 0.22, v + wy * 0.18, 6, 3, seed + 37) - 0.5;
      const wDetailY = periodicFbm2D(u + 0.19 + wy * 0.18, v + 0.63 - wx * 0.22, 6, 3, seed + 43) - 0.5;

      // Estratos orgânicos irregulares (não-periódicos em seno regular).
      const strataA = periodicFbm2D(u * 1.0 + wx * 0.32, v * 2.0 + wy * 0.38, 4, 4, seed + 53);
      const strataB = periodicFbm2D(u * 1.0 + wDetailX * 0.20, v * 1.0 + strataA * 0.45 + wDetailY * 0.14, 6, 3, seed + 71);
      const ridgeField = 1.0 - Math.abs(strataB * 2.0 - 1.0);
      const stepProfile = smoothstep(0.14, 0.78, strataA) * 0.58 + ridgeField * 0.42;

      // Fraturas diagonais cisalhadas e irregulares (nunca grade ortogonal u×v!).
      const du1 = u + v + wx * 0.28 + wDetailX * 0.12;
      const dv1 = v - u * 1.0 + wy * 0.24 + wDetailY * 0.10;
      const diagA = 1.0 - Math.abs(periodicFbm2D(du1, dv1, 4, 4, seed + 59) * 2.0 - 1.0);
      const diagCrackA = Math.pow(clamp(diagA, 0, 1), 7.5) * smoothstep(0.25, 0.75, strataA);

      const du2 = u * 1.0 - v * 1.0 + wy * 0.34;
      const dv2 = v * 2.0 + wx * 0.26 + wDetailY * 0.15;
      const diagB = 1.0 - Math.abs(periodicFbm2D(du2, dv2, 5, 3, seed + 83) * 2.0 - 1.0);
      const diagCrackB = Math.pow(clamp(diagB, 0, 1), 9.0) * 0.65;

      const crevice = clamp(Math.max(diagCrackA, diagCrackB), 0, 1);

      // Facetas e granulação mineral fina de calcário/granito alpino.
      const rockGrain = periodicFbm2D(u + wDetailX * 0.08, v + wDetailY * 0.08, 20, 3, seed + 109);
      const mineralStreak = periodicFbm2D(u + wx * 0.18, v + wy * 0.26, 6, 3, seed + 149);
      const lichenPatch = smoothstep(0.62, 0.88, periodicFbm2D(u, v, 5, 3, seed + 181));

      const h = clamp(stepProfile * 0.56 + rockGrain * 0.34 - crevice * 0.48 + 0.16, 0, 1);
      const p = y * size + x;
      heights[p] = h;
      roughs[p] = clamp(0.78 + (1.0 - stepProfile) * 0.10 + crevice * 0.12 - (rockGrain - 0.5) * 0.10, 0.66, 0.96);
      aos[p] = clamp(lerp(0.96, 0.28, crevice) * lerp(0.72, 1.02, stepProfile), 0.22, 1.0);

      // Cinza-prata calcário Dolomita com veios ardósia e leves manchas minerais ocre/líquen.
      const warmBand = smoothstep(0.50, 0.86, mineralStreak) * 0.62;
      const coolBand = smoothstep(0.28, 0.78, 1.0 - strataA);
      let r = lerp(104, 152, stepProfile) + warmBand * 20 - coolBand * 18 + (rockGrain - 0.5) * 26;
      let g = lerp(102, 149, stepProfile) + warmBand * 11 - coolBand * 14 + (rockGrain - 0.5) * 24;
      let b = lerp(102, 146, stepProfile) - warmBand * 5 - coolBand * 4 + (rockGrain - 0.5) * 24;
      r = lerp(r, r * 0.82, lichenPatch * 0.35);
      g = lerp(g, g * 0.92, lichenPatch * 0.35);
      b = lerp(b, b * 0.76, lichenPatch * 0.35);

      const fissureShade = lerp(1.0, 0.36, crevice);
      const i = p * 4;
      albedo[i] = clamp(Math.round(r * fissureShade), 0, 255);
      albedo[i + 1] = clamp(Math.round(g * fissureShade), 0, 255);
      albedo[i + 2] = clamp(Math.round(b * fissureShade), 0, 255);
      albedo[i + 3] = clamp(Math.round(aos[p] * 255), 0, 255);
    }
  }

  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: buildNormalRoughAoTexture(heights, roughs, aos, size, 3.6, anisotropy),
  };
}

// 5) Micro-normal de neve alpina (sastrugi esculpidos pelo vento) + máscara de brilho cristalino.
export function createSnowTextures({ size = 256, renderer = null, seed = 5501 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const sparkles = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Ondas suaves anisotrópicas modeladas pelo vento.
      const drift = periodicFbm2D(u, v, 4, 3, seed + 7);
      const ripple = Math.sin((v * 5.0 + u * 1.0 + drift * 1.1) * Math.PI * 2.0) * 0.5 + 0.5;
      const grain = periodicFbm2D(u, v, 24, 3, seed + 43);
      const p = y * size + x;
      heights[p] = clamp(drift * 0.55 + ripple * 0.25 + grain * 0.2, 0, 1);
      roughs[p] = clamp(0.60 + grain * 0.22 - ripple * 0.06, 0.50, 0.86);
      // Células esparsas para glint cristalino da neve sob o sol.
      const sp = hash2D(x, y, seed + 193);
      sparkles[p] = sp > 0.965 ? smoothstep(0.965, 1.0, sp) : 0.0;
    }
  }

  return {
    normalRough: buildNormalRoughAoTexture(heights, roughs, sparkles, size, 2.1, anisotropy),
  };
}

// Helpers extras reutilizáveis (rocha musgosa, madeira/cedro e casca de árvore).
export function createMossyRockTextures({ size = 256, renderer = null, seed = 6113 } = {}) {
  const base = createGraniteTextures({ size, renderer, seed });
  const data = base.map.image.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const m = smoothstep(0.5, 0.78, periodicFbm2D(u, v, 6, 3, seed + 77));
      const i = (y * size + x) * 4;
      data[i] = Math.round(lerp(data[i], 58, m * 0.75));
      data[i + 1] = Math.round(lerp(data[i + 1], 88, m * 0.75));
      data[i + 2] = Math.round(lerp(data[i + 2], 42, m * 0.75));
    }
  }
  base.map.needsUpdate = true;
  return base;
}

export function createWoodTextures({ size = 256, renderer = null, seed = 7207 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 4);
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const aos = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = periodicFbm2D(u, v, 4, 3, seed + 13);
      const rings = Math.sin((u * 14.0 + warp * 2.2) * Math.PI * 2.0) * 0.5 + 0.5;
      const grain = periodicFbm2D(u, v, 16, 2, seed + 31);
      const h = clamp(rings * 0.55 + grain * 0.45, 0, 1);
      const p = y * size + x;
      heights[p] = h;
      roughs[p] = clamp(0.68 + (1.0 - rings) * 0.2, 0.54, 0.94);
      aos[p] = clamp(0.62 + h * 0.38, 0.5, 1.0);
      const i = p * 4;
      albedo[i] = clamp(Math.round(lerp(86, 134, h)), 0, 255);
      albedo[i + 1] = clamp(Math.round(lerp(72, 112, h)), 0, 255);
      albedo[i + 2] = clamp(Math.round(lerp(56, 88, h)), 0, 255);
      albedo[i + 3] = 255;
    }
  }
  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: buildNormalRoughAoTexture(heights, roughs, aos, size, 2.2, anisotropy),
  };
}

export function createBarkTextures({ size = 256, renderer = null, seed = 8317 } = {}) {
  const anisotropy = getSafeAnisotropy(renderer, 4);
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const aos = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const furrow = periodicFbm2D(u * 2.0, v * 0.5, 8, 4, seed + 17);
      const flake = periodicFbm2D(u, v, 16, 2, seed + 47);
      const ridge = smoothstep(0.25, 0.72, furrow);
      const h = clamp(ridge * 0.78 + flake * 0.22, 0, 1);
      const p = y * size + x;
      heights[p] = h;
      roughs[p] = clamp(0.84 + (1.0 - ridge) * 0.12, 0.74, 0.98);
      aos[p] = clamp(lerp(0.32, 1.0, ridge), 0.25, 1.0);
      const i = p * 4;
      albedo[i] = clamp(Math.round(lerp(42, 86, h)), 0, 255);
      albedo[i + 1] = clamp(Math.round(lerp(33, 68, h)), 0, 255);
      albedo[i + 2] = clamp(Math.round(lerp(28, 54, h)), 0, 255);
      albedo[i + 3] = 255;
    }
  }
  return {
    map: makeDataTexture(albedo, size, { isSRGB: true, anisotropy }),
    normalRough: buildNormalRoughAoTexture(heights, roughs, aos, size, 3.6, anisotropy),
  };
}

// Conjunto otimizado (8 samplers totais) usado pelo shader PBR splat + triplanar do terreno.
export function createTerrainTextureBundle({ renderer = null } = {}) {
  const pebbles = createPebbleTextures({ size: 512, renderer });
  const silt = createSiltTextures({ size: 256, renderer, includeNormal: false });
  const grass = createGrassTextures({ size: 512, renderer });
  const granite = createGraniteTextures({ size: 512, renderer });
  const snow = createSnowTextures({ size: 256, renderer });

  const textures = [
    pebbles.map,
    pebbles.normalRough,
    silt.map,
    grass.map,
    grass.normalRough,
    granite.map,
    granite.normalRough,
    snow.normalRough,
  ];

  return {
    pebbleMap: pebbles.map,
    pebbleNR: pebbles.normalRough,
    siltMap: silt.map,
    grassMap: grass.map,
    grassNR: grass.normalRough,
    graniteMap: granite.map,
    graniteNR: granite.normalRough,
    snowNR: snow.normalRough,
    dispose() {
      for (const tex of textures) tex.dispose();
    },
  };
}
