// Campo matemático determinístico do vale alpino, bacia do lago, ilhota, cachoeira e picos.
// Permite que terreno, água, pedras, árvores, píer, cabana e peixes concordem exatamente no eixo Y.

import {
  WATER_LEVEL,
  LAKE_CENTER,
  ISLET_CONFIG,
  WATERFALL_CONFIG,
  CABIN_CONFIG,
  HEIGHTMAP_RESOLUTION,
  HEIGHTMAP_WORLD_SPAN,
} from './config.js';
import { clamp, lerp, smoothstep, smootherstep, fbm2D, ridgedFbm2D, domainWarp2D } from './noise.js';

// Distância assinada aproximada (<= 0 dentro do lago, > 0 fora) para uma bacia orgânica em crescente.
export function getLakeSignedDistance(x, z) {
  const w = domainWarp2D(x, z, 5.4, 0.036, 401);
  const dx = w.x - LAKE_CENTER.x;
  const dz = w.z - LAKE_CENTER.z;

  // Lóbulo principal alongado leste-oeste com suave curva de crescente voltada ao norte.
  const bendZ = dz + 0.0085 * dx * dx - 2.2;
  const mainDist = Math.hypot(dx / 38.5, bendZ / 26.8) - 1.0;

  // Enseada rasinha sudeste próxima ao píer/praia.
  const coveSE = Math.hypot((w.x - 14.5) / 17.5, (w.z - 16.0) / 13.0) - 1.0;

  // Enseada da cachoeira a noroeste.
  const coveNW = Math.hypot((w.x + 27.5) / 13.5, (w.z + 25.5) / 11.5) - 1.0;

  // Smooth min (smin) para unir bacia + enseadas sem quinas.
  const k = 0.24;
  let d = smin(mainDist, coveSE, k);
  d = smin(d, coveNW, k * 0.9);

  // Converte para metros aproximados.
  return d * 28.0;
}

function smin(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0.0, 1.0);
  return lerp(b, a, h) - k * h * (1.0 - h);
}

// Função auxiliar para distância até um segmento XZ.
function distToSegment2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz || 1e-6;
  const t = clamp((wx * vx + wz * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return { dist: Math.hypot(px - cx, pz - cz), t };
}

// Avalia os grandes picos alpinos refletidos na água (norte + flancos leste/oeste + colinas ao sul).
function evaluateAlpinePeaks(x, z) {
  const distCenter = Math.hypot(x, z + 6);
  const ridge = ridgedFbm2D(x * 0.0085 + 3.1, z * 0.0085 - 2.4, 5, 2.08, 0.54, 709);
  const detail = fbm2D(x * 0.025 - 1.7, z * 0.025 + 4.3, 4, 2.05, 0.5, 811);

  // Cadeia dramática de maciços Dolomitas assimétricos com cristas e selas profundas ao norte (-Z),
  // deixando o céu, nuvens, estrelas e lua emoldurarem o terço superior e refletirem no lago!
  const warped = domainWarp2D(x, z, 18.0, 0.011, 1303);
  const arete = ridgedFbm2D(warped.x * 0.016 - 4.2, warped.z * 0.014 + 2.8, 5, 2.15, 0.55, 1409);
  const peakSpecs = [
    // { x, z, rx, rz, rot, h, p } — maciços assimétricos + ombros secundários
    { x: -24, z: -146, rx: 52, rz: 36, rot: 0.42, h: 39, p: 1.85 },
    { x: -10, z: -154, rx: 36, rz: 28, rot: -0.35, h: 24, p: 1.75 },
    { x: 46, z: -156, rx: 58, rz: 38, rot: -0.38, h: 48, p: 1.9 },
    { x: 64, z: -148, rx: 40, rz: 30, rot: 0.52, h: 30, p: 1.8 },
    { x: -92, z: -132, rx: 56, rz: 40, rot: 0.28, h: 43, p: 1.8 },
    { x: 108, z: -136, rx: 60, rz: 42, rot: -0.44, h: 45, p: 1.85 },
    { x: -150, z: -76, rx: 58, rz: 44, rot: 0.65, h: 36, p: 1.7 },
    { x: 156, z: -64, rx: 60, rz: 46, rot: -0.58, h: 34, p: 1.7 },
    { x: 4, z: -196, rx: 78, rz: 52, rot: 0.22, h: 60, p: 1.82 },
    { x: -18, z: -206, rx: 50, rz: 38, rot: -0.48, h: 44, p: 1.78 },
    { x: -66, z: -206, rx: 68, rz: 46, rot: 0.36, h: 52, p: 1.84 },
    { x: 84, z: -208, rx: 72, rz: 48, rot: -0.31, h: 55, p: 1.84 },
    // Cordilheira lateral e crista traseira (para órbitas 360° e visão aérea)
    { x: -172, z: 22, rx: 66, rz: 58, rot: 0.15, h: 32, p: 1.55 },
    { x: 174, z: 32, rx: 68, rz: 58, rot: -0.22, h: 30, p: 1.55 },
    { x: -120, z: 132, rx: 74, rz: 66, rot: 0.35, h: 28, p: 1.4 },
    { x: 114, z: 136, rx: 72, rz: 64, rot: -0.28, h: 26, p: 1.4 },
    { x: 0, z: 156, rx: 78, rz: 68, rot: 0.1, h: 24, p: 1.35 },
    // Anel distante majestoso com selas baixas
    { x: -18, z: -285, rx: 112, rz: 74, rot: 0.26, h: 68, p: 1.88 },
    { x: -145, z: -255, rx: 98, rz: 72, rot: -0.32, h: 62, p: 1.82 },
    { x: 142, z: -255, rx: 102, rz: 74, rot: 0.4, h: 64, p: 1.82 },
  ];

  let peakHeight = 0;
  for (let i = 0; i < peakSpecs.length; i++) {
    const pk = peakSpecs[i];
    const dx = x - pk.x;
    const dz = z - pk.z;
    const cr = Math.cos(pk.rot);
    const sr = Math.sin(pk.rot);
    const u = (dx * cr - dz * sr) / pk.rx;
    const v = (dx * sr + dz * cr) / pk.rz;
    const d = Math.hypot(u, v);
    if (d < 1.35) {
      const falloff = Math.pow(clamp(1.0 - d / 1.35, 0, 1), pk.p);
      // Enriquecer o cume com cristas glaciais e arêtes assimétricas (sem aparência de cone liso!)
      const facet = 0.46 + 0.44 * ridge + 0.34 * arete + 0.16 * detail;
      const contrib = pk.h * falloff * facet;
      if (contrib > peakHeight) {
        peakHeight = lerp(peakHeight, contrib, smoothstep(peakHeight * 0.6, peakHeight * 1.1 + 0.1, contrib));
      } else {
        peakHeight += contrib * 0.08;
      }
    }
  }

  // Elevação geral suave de anfiteatro fora do vale central (selas baixas para mostrar o céu!).
  const outerBowl = smoothstep(58, 250, distCenter);
  const northBias = smoothstep(45, -140, z);
  const amphitheater = outerBowl * (4 + northBias * 8) * (0.55 + 0.45 * ridge);

  return peakHeight + amphitheater;
}

// Altura determinística do terreno em (x, z), em metros relativos a WATER_LEVEL = 0.
export function getTerrainHeight(x, z) {
  const sd = getLakeSignedDistance(x, z); // < 0 dentro da água, > 0 na terra

  // Ruído de micro e médio porte para margens e leito orgânicos.
  const bedNoise = fbm2D(x * 0.09, z * 0.09, 4, 2.05, 0.5, 509);
  const shoreGrit = fbm2D(x * 0.28 + 11.2, z * 0.28 - 4.8, 3, 2.05, 0.45, 613);
  const meadowRoll = fbm2D(x * 0.032 - 3.7, z * 0.032 + 2.9, 4, 2.02, 0.5, 677);

  let h;
  if (sd < 0) {
    // Interior do lago: prateleira rasa de seixos descendo suavemente até ~7.4m de profundidade.
    const t = clamp(-sd / 22.0, 0, 1);
    const shelf = smootherstep(0, 0.34, t) * 2.25;
    const basin = smoothstep(0.24, 1.0, t) * 5.25;
    h = WATER_LEVEL - (shelf + basin) + bedNoise * (0.28 + 0.55 * t) + shoreGrit * 0.08 * (1 - t);
    // Garante água clara sob o píer e o barco, mas com declive suave desde a praia.
    h = Math.min(h, -0.02);
  } else {
    // Margem fora d'água: praia baixa de seixos subindo para prados e encostas florestadas.
    const gentleBeach = smoothstep(0, 9.5, sd) * 2.35;
    const hillside = Math.pow(smoothstep(7.0, 68.0, sd), 1.38) * 18.5;
    // Praia foreground sul ainda mais aberta e suave para o olhar do fotógrafo
    const southFlat = smoothstep(10, 42, z) * smoothstep(38, 8, Math.abs(x + 2));
    const slopeScale = lerp(1.0, 0.44, southFlat);

    h = WATER_LEVEL + gentleBeach * slopeScale + hillside * lerp(1.0, 0.52, southFlat);
    h += meadowRoll * smoothstep(0.6, 10.0, sd) * 1.9 + shoreGrit * 0.14;
  }

  // Adiciona picos alpinos ao longe (amortecido na bacia do lago para nunca erguer picos na água!).
  const peakMask = smoothstep(18.0, 56.0, sd);
  if (peakMask > 0.001) {
    h += evaluateAlpinePeaks(x, z) * peakMask;
  }

  // Esculpe a ilhota rochosa arborizada no meio-esquerdo do lago.
  const idx = x - ISLET_CONFIG.x;
  const idz = z - ISLET_CONFIG.z;
  const cosR = Math.cos(ISLET_CONFIG.rotation);
  const sinR = Math.sin(ISLET_CONFIG.rotation);
  const rx = (idx * cosR - idz * sinR) / ISLET_CONFIG.rx;
  const rz = (idx * sinR + idz * cosR) / ISLET_CONFIG.rz;
  const isletR = Math.hypot(rx, rz);
  if (isletR < 1.85) {
    const mound = Math.pow(clamp(1.0 - isletR / 1.55, 0, 1), 1.65);
    const rocky = 0.85 + 0.35 * fbm2D(x * 0.24, z * 0.24, 3, 2.1, 0.5, 929);
    const isletH = -1.6 + (ISLET_CONFIG.height + 1.6) * mound * rocky;
    if (isletR < 1.48) {
      h = Math.max(h, lerp(h, isletH, smoothstep(1.48, 0.72, isletR)));
    }
  }

  // Esculpe o desfiladeiro/ravina da cachoeira a noroeste.
  const upperSeg = distToSegment2D(
    x,
    z,
    WATERFALL_CONFIG.top.x,
    WATERFALL_CONFIG.top.z,
    WATERFALL_CONFIG.lip.x,
    WATERFALL_CONFIG.lip.z
  );
  const lowerSeg = distToSegment2D(
    x,
    z,
    WATERFALL_CONFIG.lip.x,
    WATERFALL_CONFIG.lip.z,
    WATERFALL_CONFIG.plunge.x,
    WATERFALL_CONFIG.plunge.z
  );

  // Eleva suavemente o paredão atrás da queda d'água para formar um penhasco autêntico.
  const cliffBack = Math.hypot((x - (WATERFALL_CONFIG.lip.x - 10)) / 18, (z - (WATERFALL_CONFIG.lip.z - 12)) / 16);
  if (cliffBack < 1.4) {
    const boost = Math.pow(clamp(1.0 - cliffBack / 1.4, 0, 1), 1.5) * 14.5;
    h = Math.max(h, h + boost * smoothstep(-3.0, 10.0, sd));
  }

  if (upperSeg.dist < 10.5) {
    const channelProfile = smoothstep(2.0, 8.8, upperSeg.dist);
    const targetY = lerp(WATERFALL_CONFIG.top.y, WATERFALL_CONFIG.lip.y, upperSeg.t) - 0.55;
    h = lerp(Math.min(h, targetY), h, channelProfile);
  }
  if (lowerSeg.dist < 9.5) {
    const channelProfile = smoothstep(2.4, 8.2, lowerSeg.dist);
    const plungeTarget = lerp(WATERFALL_CONFIG.lip.y - 0.4, -2.4, smootherstep(0.05, 0.92, lowerSeg.t));
    h = lerp(Math.min(h, plungeTarget), h, channelProfile);
  }

  // Plataforma plana sutil para a cabana alpina na encosta nordeste.
  const cabDist = Math.hypot(x - CABIN_CONFIG.x, z - CABIN_CONFIG.z);
  if (cabDist < CABIN_CONFIG.foundationRadius + 7.0) {
    const flatBlend = smoothstep(CABIN_CONFIG.foundationRadius + 6.5, CABIN_CONFIG.foundationRadius - 0.8, cabDist);
    h = lerp(h, 2.25, flatBlend);
  }

  return h;
}

export function getWaterDepth(x, z) {
  return WATER_LEVEL - getTerrainHeight(x, z);
}

export function getShoreDistance(x, z) {
  return getLakeSignedDistance(x, z);
}

export function getTerrainNormal(x, z, eps = 0.35) {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const invLen = 1.0 / (Math.hypot(nx, ny, nz) || 1);
  return { x: nx * invLen, y: ny * invLen, z: nz * invLen };
}

export function getSlope(x, z, eps = 0.45) {
  return 1.0 - getTerrainNormal(x, z, eps).y;
}

export function isOnIslet(x, z, margin = 0) {
  const idx = x - ISLET_CONFIG.x;
  const idz = z - ISLET_CONFIG.z;
  const cosR = Math.cos(ISLET_CONFIG.rotation);
  const sinR = Math.sin(ISLET_CONFIG.rotation);
  const rx = (idx * cosR - idz * sinR) / (ISLET_CONFIG.rx + margin);
  const rz = (idx * sinR + idz * cosR) / (ISLET_CONFIG.rz + margin);
  return rx * rx + rz * rz <= 1.0;
}

export function getMoisture(x, z) {
  const h = getTerrainHeight(x, z);
  const shoreProximity = smoothstep(9.0, 0.0, h - WATER_LEVEL);
  const wfDist = Math.hypot(x - WATERFALL_CONFIG.plunge.x, z - WATERFALL_CONFIG.plunge.z);
  const spray = smoothstep(22.0, 4.0, wfDist);
  const noise = fbm2D(x * 0.06, z * 0.06, 2, 2.0, 0.5, 991) * 0.18;
  return clamp(shoreProximity * 0.85 + spray * 0.55 + noise, 0, 1);
}

// Gera uma grade Float32Array empacotada de altura + distância da margem + inclinação
// para passar como DataTexture (RGBA) ao shader da água (profundidade exata, espuma, caustics).
export function bakeLakeHeightFieldData(resolution = HEIGHTMAP_RESOLUTION, worldSpan = HEIGHTMAP_WORLD_SPAN) {
  const data = new Float32Array(resolution * resolution * 4);
  const heights = new Float32Array(resolution * resolution);
  const half = worldSpan * 0.5;
  const step = worldSpan / (resolution - 1);
  let minH = Infinity;
  let maxH = -Infinity;

  for (let iy = 0; iy < resolution; iy++) {
    const z = -half + iy * step;
    for (let ix = 0; ix < resolution; ix++) {
      const x = -half + ix * step;
      const h = getTerrainHeight(x, z);
      const sd = getLakeSignedDistance(x, z);
      const p = iy * resolution + ix;
      heights[p] = h;
      const idx = p * 4;
      data[idx] = h;
      data[idx + 1] = WATER_LEVEL - h; // depth (>0 submerso, <0 terra seca)
      data[idx + 2] = sd; // signed shore distance aproximada
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
  }

  for (let iy = 0; iy < resolution; iy++) {
    const iy0 = iy > 0 ? iy - 1 : 0;
    const iy1 = iy < resolution - 1 ? iy + 1 : resolution - 1;
    const dz = (iy1 - iy0) * step;
    for (let ix = 0; ix < resolution; ix++) {
      const ix0 = ix > 0 ? ix - 1 : 0;
      const ix1 = ix < resolution - 1 ? ix + 1 : resolution - 1;
      const dx = (ix1 - ix0) * step;
      const nx = (heights[iy * resolution + ix0] - heights[iy * resolution + ix1]) / (dx || 1);
      const nz = (heights[iy0 * resolution + ix] - heights[iy1 * resolution + ix]) / (dz || 1);
      const invLen = 1.0 / (Math.hypot(nx, 1.0, nz) || 1);
      data[(iy * resolution + ix) * 4 + 3] = invLen; // normal.y (flatness: 1 = plano, 0 = penhasco)
    }
  }

  return { data, resolution, worldSpan, minH, maxH };
}
