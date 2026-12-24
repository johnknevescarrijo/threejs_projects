// Terreno alpino de alta resolução: bacia interna do lago + anel contínuo de montanhas Dolomitas.
// Usa MeshStandardMaterial com onBeforeCompile (triplanar PBR, linha d'água úmida, neve e cáusticas).

import * as THREE from 'three';
import {
  TERRAIN_SIZE,
  OUTER_TERRAIN_SIZE,
  WATER_LEVEL,
  HEIGHTMAP_WORLD_SPAN,
  WATERFALL_CONFIG,
} from '../core/config.js';
import { clamp, smoothstep, fbm2D } from '../core/noise.js';
import { getTerrainHeight, getLakeSignedDistance } from '../core/terrainField.js';
import { createTerrainTextureBundle } from './proceduralTextures.js';

function evalMoistureFromHeight(x, z, h, waterLevel) {
  const shoreProximity = smoothstep(9.0, 0.0, h - waterLevel);
  const wfDist = Math.hypot(x - WATERFALL_CONFIG.plunge.x, z - WATERFALL_CONFIG.plunge.z);
  const spray = smoothstep(22.0, 4.0, wfDist);
  const noise = fbm2D(x * 0.06, z * 0.06, 2, 2.0, 0.5, 991) * 0.18;
  return clamp(shoreProximity * 0.85 + spray * 0.55 + noise, 0, 1);
}

// Warp radial suave para concentrar vértices (~0.52m) na margem/leito do lago e preservar cristas ao longe.
function warpAxis(t, halfSpan) {
  const s = t < 0 ? -1 : 1;
  const a = Math.abs(t);
  return s * halfSpan * (0.36 * a + 0.64 * a * a);
}

// Reamostragem bilinear rápida do heightfield pré-gerado dentro de [-90, +90].
function sampleHeightField(heightField, x, z) {
  if (!heightField?.data) return getTerrainHeight(x, z);
  const span = heightField.worldSpan ?? HEIGHTMAP_WORLD_SPAN;
  const half = span * 0.5;
  if (x <= -half || x >= half || z <= -half || z >= half) {
    return getTerrainHeight(x, z);
  }
  const res = heightField.resolution;
  const fx = ((x + half) / span) * (res - 1);
  const fz = ((z + half) / span) * (res - 1);
  const ix0 = Math.min(res - 2, Math.max(0, Math.floor(fx)));
  const iz0 = Math.min(res - 2, Math.max(0, Math.floor(fz)));
  const tx = fx - ix0;
  const tz = fz - iz0;
  const data = heightField.data;

  const h00 = data[(iz0 * res + ix0) * 4];
  const h10 = data[(iz0 * res + ix0 + 1) * 4];
  const h01 = data[((iz0 + 1) * res + ix0) * 4];
  const h11 = data[((iz0 + 1) * res + ix0 + 1) * 4];

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * tz;
}

function sampleNormalAnalytic(x, z, eps, heightField) {
  const hL = sampleHeightField(heightField, x - eps, z);
  const hR = sampleHeightField(heightField, x + eps, z);
  const hD = sampleHeightField(heightField, x, z - eps);
  const hU = sampleHeightField(heightField, x, z + eps);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const invLen = 1.0 / (Math.hypot(nx, ny, nz) || 1);
  return [nx * invLen, ny * invLen, nz * invLen];
}

// Bacia interna 320m x 320m com densidade adaptativa e normais analíticas contínuas na borda.
function buildInnerTerrainGeometry(segments, heightField, waterLevel) {
  const half = TERRAIN_SIZE * 0.5;
  const stride = segments + 1;
  const count = stride * stride;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const terrainData = new Float32Array(count * 2);
  const heights = new Float32Array(count);
  const xs = new Float32Array(stride);
  const zs = new Float32Array(stride);

  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * 2 - 1;
    xs[i] = warpAxis(t, half);
    zs[i] = warpAxis(t, half);
  }

  for (let iz = 0; iz <= segments; iz++) {
    const z = zs[iz];
    for (let ix = 0; ix <= segments; ix++) {
      const x = xs[ix];
      const h = sampleHeightField(heightField, x, z);
      const v = iz * stride + ix;
      heights[v] = h;
      positions[v * 3] = x;
      positions[v * 3 + 1] = h;
      positions[v * 3 + 2] = z;

      uvs[v * 2] = x * 0.05;
      uvs[v * 2 + 1] = z * 0.05;

      terrainData[v * 2] = evalMoistureFromHeight(x, z, h, waterLevel);
      terrainData[v * 2 + 1] = getLakeSignedDistance(x, z);
    }
  }

  // Normais rápidas por diferenças finitas na grade interna; borda ±160m usa normal analítica exata para costura zero.
  for (let iz = 0; iz <= segments; iz++) {
    const tz = (iz / segments) * 2 - 1;
    const z = zs[iz];
    const epsZ = 0.28 + Math.abs(tz) * 0.55;
    const iz0 = Math.max(0, iz - 1);
    const iz1 = Math.min(segments, iz + 1);
    const dz = zs[iz1] - zs[iz0] || 1;
    for (let ix = 0; ix <= segments; ix++) {
      const v = iz * stride + ix;
      if (iz === 0 || iz === segments || ix === 0 || ix === segments) {
        const tx = (ix / segments) * 2 - 1;
        const eps = Math.max(epsZ, 0.28 + Math.abs(tx) * 0.55);
        const [nx, ny, nz] = sampleNormalAnalytic(xs[ix], z, eps, heightField);
        normals[v * 3] = nx;
        normals[v * 3 + 1] = ny;
        normals[v * 3 + 2] = nz;
      } else {
        const dx = xs[ix + 1] - xs[ix - 1] || 1;
        const nx = (heights[v - 1] - heights[v + 1]) / dx;
        const nz = (heights[iz0 * stride + ix] - heights[iz1 * stride + ix]) / dz;
        const invLen = 1.0 / (Math.hypot(nx, 1.0, nz) || 1);
        normals[v * 3] = nx * invLen;
        normals[v * 3 + 1] = invLen;
        normals[v * 3 + 2] = nz * invLen;
      }
    }
  }

  const indices = new Uint32Array(segments * segments * 6);
  let ptr = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Winding CCW visto de +Y: (a, c, b) e (b, c, d).
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setAttribute('aTerrainData', new THREE.BufferAttribute(terrainData, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeBoundingSphere();
  return geom;
}

// Anel externo contínuo (320m -> 960m) com saia interna rebaixada em 0.22m para zero fresta ou Z-fighting.
// Os vértices do anel r=1 coincidem bit-a-bit com a borda ±160m da bacia interna e suas normais.
function buildOuterRingGeometry(segPerSide, radialSteps, waterLevel) {
  const halfInner = TERRAIN_SIZE * 0.5;
  const halfOuter = OUTER_TERRAIN_SIZE * 0.5;
  const perimCount = segPerSide * 4;
  const ringCount = radialSteps + 2; // r=0: saia sobreposta oculta; r=1: borda exata ±160m; r>=2: anel até ±480m
  const stride = perimCount + 1;
  const vertCount = ringCount * stride;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const terrainData = new Float32Array(vertCount * 2);

  // Coordenada normalizada no perímetro de um quadrado unitário [-1, 1]^2 em sentido horário visto de cima.
  const perimeterSample = (idx) => {
    const wrapped = idx % perimCount;
    const side = Math.floor(wrapped / segPerSide);
    const local = (wrapped % segPerSide) / segPerSide;
    const t = local * 2 - 1;
    const w = warpAxis(t, 1.0); // [-1..1] exato como a borda da malha interna!
    if (side === 0) return [w, -1.0];       // norte (-Z): -1 -> +1
    if (side === 1) return [1.0, w];        // leste (+X): -1 -> +1
    if (side === 2) return [-w, 1.0];       // sul (+Z): +1 -> -1
    return [-1.0, -w];                      // oeste (-X): +1 -> -1
  };

  for (let ir = 0; ir < ringCount; ir++) {
    let halfSpan;
    let yOffset = 0.0;
    if (ir === 0) {
      halfSpan = halfInner - 4.2; // saia oculta abaixo da bacia interna
      yOffset = -0.22;
    } else if (ir === 1) {
      halfSpan = halfInner; // encaixe exato na borda da bacia interna
      yOffset = 0.0;
    } else {
      const s = (ir - 1) / radialSteps; // (0..1]
      const eased = 0.42 * s + 0.58 * s * s;
      halfSpan = halfInner + (halfOuter - halfInner) * eased;
    }

    for (let ip = 0; ip <= perimCount; ip++) {
      const [ux, uz] = perimeterSample(ip);
      const x = ux * halfSpan;
      const z = uz * halfSpan;
      const h = getTerrainHeight(x, z) + yOffset;
      const v = ir * stride + ip;
      positions[v * 3] = x;
      positions[v * 3 + 1] = h;
      positions[v * 3 + 2] = z;

      uvs[v * 2] = x * 0.05;
      uvs[v * 2 + 1] = z * 0.05;

      terrainData[v * 2] = ir === 0 ? 0.0 : evalMoistureFromHeight(x, z, h, waterLevel);
      terrainData[v * 2 + 1] = getLakeSignedDistance(x, z);
    }
  }

  const indices = new Uint32Array((ringCount - 1) * perimCount * 6);
  let ptr = 0;
  for (let ir = 0; ir < ringCount - 1; ir++) {
    for (let ip = 0; ip < perimCount; ip++) {
      const a = ir * stride + ip;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Normal calculada para cima (+Y): (a, b, c) e (b, d, c).
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setAttribute('aTerrainData', new THREE.BufferAttribute(terrainData, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeVertexNormals();

  // Garante costura normal exata (bit-a-bit!) no anel r=1 (±160m) e na emenda periódica ip=0/perimCount.
  for (let ip = 0; ip <= perimCount; ip++) {
    const v = stride + ip;
    const [nx, ny, nz] = sampleNormalAnalytic(positions[v * 3], positions[v * 3 + 2], 0.83, null);
    normals[v * 3] = nx;
    normals[v * 3 + 1] = ny;
    normals[v * 3 + 2] = nz;
  }
  for (let ir = 0; ir < ringCount; ir++) {
    const v0 = ir * stride;
    const v1 = ir * stride + perimCount;
    const ax = normals[v0 * 3] + normals[v1 * 3];
    const ay = normals[v0 * 3 + 1] + normals[v1 * 3 + 1];
    const az = normals[v0 * 3 + 2] + normals[v1 * 3 + 2];
    const inv = 1.0 / (Math.hypot(ax, ay, az) || 1);
    normals[v0 * 3] = normals[v1 * 3] = ax * inv;
    normals[v0 * 3 + 1] = normals[v1 * 3 + 1] = ay * inv;
    normals[v0 * 3 + 2] = normals[v1 * 3 + 2] = az * inv;
  }
  geom.attributes.normal.needsUpdate = true;
  geom.computeBoundingSphere();
  return geom;
}

export const TERRAIN_SHADER_CHUNKS = {
  vertexCommon: /* glsl */ `
    attribute vec2 aTerrainData;
    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec2 vTerrainData;
  `,
  vertexWorld: /* glsl */ `
    vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
    vTerrainData = aTerrainData;
  `,
  fragmentCommon: /* glsl */ `
    uniform float uWaterLevel;
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uSunIntensity;
    uniform float uNightFactor;
    uniform float uWaterClarity;
    uniform float uMistLevel;
    uniform float uDetailLevel;
    uniform vec3 uWaterfallPos;
    uniform vec3 uWaterfallLip;

    uniform sampler2D uPebbleMap;
    uniform sampler2D uPebbleNR;
    uniform sampler2D uSiltMap;
    uniform sampler2D uGrassMap;
    uniform sampler2D uGrassNR;
    uniform sampler2D uGraniteMap;
    uniform sampler2D uGraniteNR;
    uniform sampler2D uSnowNR;

    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec2 vTerrainData;

    float terrainHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float terrainNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = terrainHash(i);
      float b = terrainHash(i + vec2(1.0, 0.0));
      float c = terrainHash(i + vec2(0.0, 1.0));
      float d = terrainHash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float terrainFbm(vec2 p) {
      float sum = 0.0;
      float amp = 0.5;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      for (int i = 0; i < 3; i++) {
        sum += amp * terrainNoise(p);
        p = rot * p * 2.03 + vec2(11.7, 5.3);
        amp *= 0.5;
      }
      return sum;
    }

    // Triplanar PBR para paredões Dolomitas sem esticar UVs em penhascos verticais.
    vec4 sampleTriplanar(sampler2D tex, vec3 pos, vec3 w, float scale) {
      vec4 sx = texture2D(tex, pos.zy * scale);
      vec4 sy = texture2D(tex, pos.xz * scale);
      vec4 sz = texture2D(tex, pos.xy * scale);
      return sx * w.x + sy * w.y + sz * w.z;
    }

    // Cáusticas Voronoi/interferência de dupla camada projetadas no leito submerso.
    float causticCell(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      float minDist = 1.0;
      for (int oy = -1; oy <= 1; oy++) {
        for (int ox = -1; ox <= 1; ox++) {
          vec2 g = vec2(float(ox), float(oy));
          float h = terrainHash(i + g);
          float h2 = terrainHash(i + g + vec2(17.3, 41.9));
          vec2 pt = g + 0.5 + 0.36 * vec2(
            sin(uTime * 0.9 + h * 6.28318),
            cos(uTime * 0.82 + h2 * 6.28318)
          );
          float d = length(pt - f);
          minDist = min(minDist, d);
        }
      }
      return pow(clamp(minDist * 1.18, 0.0, 1.0), 2.8) * 1.35;
    }

    float evalCaustics(vec2 xz) {
      vec2 p1 = xz * 0.52 + vec2(uTime * 0.14, -uTime * 0.10);
      vec2 p2 = xz * 0.78 + vec2(-uTime * 0.11, uTime * 0.16);
      float c1 = causticCell(p1);
      float c2 = causticCell(p2);
      float wave = 0.5 + 0.5 * sin(xz.x * 1.15 + uTime * 0.85 + sin(xz.y * 0.9 - uTime * 0.6));
      return clamp((c1 * 0.68 + c2 * 0.62) * (0.78 + 0.28 * wave), 0.0, 1.4);
    }

    float distToSegment3(vec3 p, vec3 a, vec3 b) {
      vec3 ab = b - a;
      float lenSq = max(dot(ab, ab), 1e-4);
      float t = clamp(dot(p - a, ab) / lenSq, 0.0, 1.0);
      return length(p - (a + ab * t));
    }
  `,
  fragmentMap: /* glsl */ `
    vec3 wPos = vWorldPos;
    vec3 wNorm = normalize(vWorldNormal);
    float wy = wPos.y;
    float moisture = vTerrainData.x;
    float flatness = clamp(wNorm.y, 0.0, 1.0);
    float slope = 1.0 - flatness;
    float relY = wy - uWaterLevel;

    // Ruídos macro multiescala para quebrar qualquer repetição vista do Panorama.
    float macroFar = terrainFbm(wPos.xz * 0.011 + vec2(-2.3, 4.1));
    float macroA = terrainFbm(wPos.xz * 0.024 + vec2(3.1, -1.9));
    float macroB = terrainFbm(wPos.xz * 0.075 - vec2(5.4, 2.7));
    float fineN = terrainNoise(wPos.xz * 0.38 + vec2(12.2, -7.8));

    // Pesos triplanares nítidos sem costuras.
    vec3 triW = pow(max(abs(wNorm), vec3(0.0001)), vec3(4.0));
    triW /= (triW.x + triW.y + triW.z);

    // Amostragem de camadas PBR (albedo já decodificado para linear via SRGB8_ALPHA8).
    vec4 siltCol = texture2D(uSiltMap, wPos.xz * 0.14);
    vec2 pebUv1 = wPos.xz * 0.42;
    vec2 pebUv2 = mat2(0.82, -0.57, 0.57, 0.82) * (wPos.xz * 0.19) + vec2(0.37, 0.61);
    vec4 pebCol1 = texture2D(uPebbleMap, pebUv1);
    vec4 pebNR1 = texture2D(uPebbleNR, pebUv1);
    vec4 pebCol = mix(pebCol1, texture2D(uPebbleMap, pebUv2), smoothstep(0.32, 0.72, macroA) * 0.46);

    vec2 grUv1 = wPos.xz * 0.19;
    vec2 grUv2 = mat2(0.74, 0.67, -0.67, 0.74) * (wPos.xz * 0.079) + vec2(0.19, 0.43);
    vec4 grassCol1 = texture2D(uGrassMap, grUv1);
    vec4 grassNR1 = texture2D(uGrassNR, grUv1);
    vec4 grassCol = mix(grassCol1, texture2D(uGrassMap, grUv2), 0.38);

    // Dupla escala triplanar não-harmônica + rotação em XZ/XY/ZY para matar qualquer grade/waffle.
    vec3 rPosRot = vec3(
      wPos.x * 0.80 - wPos.z * 0.60,
      wPos.y * 0.96 + wPos.x * 0.14,
      wPos.x * 0.60 + wPos.z * 0.80
    ) + vec3(19.3, -7.1, 11.7);
    vec4 rockMacro = sampleTriplanar(uGraniteMap, wPos, triW, 0.021);
    vec4 rockDetail = sampleTriplanar(uGraniteMap, rPosRot, triW, 0.087);
    vec4 rockNRMacro = sampleTriplanar(uGraniteNR, wPos, triW, 0.021);
    vec4 rockNRDetail = sampleTriplanar(uGraniteNR, rPosRot, triW, 0.087);
    vec3 rockRGB = mix(rockMacro.rgb, rockDetail.rgb, 0.44 * uDetailLevel + 0.18);
    float rockAO = mix(rockMacro.a, rockDetail.a, 0.48);

    // Variação mineral orgânica (sem listras periódicas em seno).
    float geoPatch = terrainFbm(vec2(wPos.x * 0.014 + wPos.z * 0.012, wy * 0.055 + macroFar * 2.1));
    vec3 doloWarm = vec3(1.04, 0.96, 0.88);
    vec3 doloCool = vec3(0.76, 0.82, 0.89);
    rockRGB *= mix(doloCool, doloWarm, geoPatch * 0.68 + smoothstep(26.0, 72.0, wy) * 0.22);
    rockRGB *= mix(0.66, 1.06, macroFar * 0.6 + macroA * 0.4);

    // Silte glacial escuro e quente no fundo profundo (-2m..-7.5m).
    vec3 siltRGB = siltCol.rgb * mix(vec3(0.46, 0.54, 0.56), vec3(0.72, 0.74, 0.68), macroB);
    // Seixos e cascalho raso úmido em paleta natural escura/terrosa (sem efeito neve-branca!).
    vec3 pebbleRGB = pebCol.rgb * mix(vec3(0.70, 0.66, 0.60), vec3(0.90, 0.81, 0.70), macroB);
    // Prado alpino exuberante + serrapilheira de pinheiro em encostas florestadas (incluindo morro da cabana!).
    float dryMeadow = smoothstep(7.0, 21.0, wy) * (1.0 - moisture * 0.68) + smoothstep(0.56, 0.84, macroA) * 0.36;
    vec3 grassRGB = grassCol.rgb * mix(vec3(0.74, 0.98, 0.72), vec3(1.08, 0.94, 0.64), clamp(dryMeadow, 0.0, 1.0));
    float duffMask = smoothstep(2.6, 8.5, wy) * (1.0 - smoothstep(14.0, 22.0, wy)) * (1.0 - moisture * 0.75) * smoothstep(0.38, 0.74, macroFar);
    grassRGB = mix(grassRGB, grassRGB * vec3(0.92, 0.78, 0.60), duffMask * 0.48);
    grassRGB *= mix(vec3(0.68, 0.88, 0.64), vec3(1.02, 1.00, 0.96), 1.0 - moisture * 0.50);

    // Cascalho de encosta (scree) derivado de granito + seixos.
    vec3 screeRGB = mix(rockRGB * 0.74, pebbleRGB * 0.76, 0.38);

    // Pesos de strata por altura e inclinação: grama/musgo sobe logo após a praia úmida e cobre o morro da cabana!
    float deepW = smoothstep(-0.95 + macroB * 0.4, -3.2 + macroA * 0.6, relY);
    float grassAltIn = smoothstep(0.28 + macroB * 0.22, 0.92 + macroA * 0.28, relY);
    float grassAltOut = 1.0 - smoothstep(15.5 + macroA * 5.0, 26.0 + macroB * 5.5, relY);
    float grassSlope = smoothstep(0.40, 0.64, flatness);
    float grassW = clamp(grassAltIn * grassAltOut * grassSlope, 0.0, 1.0);

    float rockSlopeW = smoothstep(0.28, 0.50, slope);
    float screeBandW = smoothstep(15.0, 24.0, wy) * (1.0 - smoothstep(30.0, 44.0, wy)) * smoothstep(0.20, 0.42, slope);
    float rockAltW = smoothstep(18.0 + macroA * 5.5, 30.0 + macroB * 6.5, wy);
    float rockW = clamp(max(rockSlopeW, rockAltW * 0.95), 0.0, 1.0);

    // Mistura progressiva: seixos -> silte -> prado/musgo -> scree -> paredão Dolomita.
    vec3 tAlbedo = pebbleRGB;
    float tRough = max(pebNR1.b, 0.44);
    float tAO = mix(0.66, 1.0, pebNR1.a);

    tAlbedo = mix(tAlbedo, siltRGB, deepW);
    tRough = mix(tRough, 0.80, deepW);
    tAO = mix(tAO, mix(0.68, 1.0, siltCol.a), deepW);

    tAlbedo = mix(tAlbedo, grassRGB, grassW);
    tRough = mix(tRough, max(grassNR1.b, 0.72), grassW);
    tAO = mix(tAO, mix(0.62, 1.0, grassNR1.a), grassW);

    tAlbedo = mix(tAlbedo, screeRGB, screeBandW * (1.0 - grassW * 0.65));
    tRough = mix(tRough, 0.86, screeBandW * 0.7);

    tAlbedo = mix(tAlbedo, rockRGB, rockW);
    tRough = mix(tRough, max(mix(rockNRMacro.b, rockNRDetail.b, 0.45), 0.66), rockW);
    tAO = mix(tAO, mix(0.52, 1.0, rockAO), rockW);

    // Musgo escuro e rocha úmida no desfiladeiro da cachoeira.
    float wfDist = distToSegment3(wPos, uWaterfallLip, uWaterfallPos);
    float wfWet = smoothstep(14.5, 2.5, wfDist) * smoothstep(-1.5, 16.0, wy);
    float wfMoss = wfWet * smoothstep(0.42, 0.80, flatness) * smoothstep(0.32, 0.72, macroB);
    tAlbedo = mix(tAlbedo, vec3(0.07, 0.14, 0.06), wfMoss * 0.68);
    tAlbedo *= mix(1.0, 0.56, wfWet * 0.72);
    tRough = mix(tRough, 0.30, wfWet * 0.76);

    // Neve alpina e costelas escuras Dolomitas — faces íngremes e cristas estriadas expõem rocha escura!
    float snowLineNoise = (macroA - 0.5) * 11.0 + (macroB - 0.5) * 6.0 + (fineN - 0.5) * 2.5;
    float snowAlt = smoothstep(23.0 + snowLineNoise, 36.0 + snowLineNoise, wy);
    float snowSlope = smoothstep(0.62 + (macroB - 0.5) * 0.09, 0.85, flatness);
    float couloir = smoothstep(0.50, 0.80, macroA * 0.56 + macroB * 0.44) * smoothstep(28.0, 56.0, wy) * smoothstep(0.58, 0.78, flatness) * 0.34;
    // Veios de crista (ridged rock ribs) rasgando os campos de neve para contraste fotográfico de Dolomitas.
    float ribField = terrainFbm(vec2(wPos.x * 0.048 + wPos.z * 0.024, wy * 0.018 + macroA * 1.4));
    float ribRidge = 1.0 - abs(ribField * 2.0 - 1.0);
    float rockRibCut = smoothstep(0.54, 0.80, ribRidge) * smoothstep(0.90, 0.56, flatness);
    // Faixa fina de quebra adicional usando micro-estrato para bordas de neve serrilhadas e orgânicas.
    float snowEdgeBreak = smoothstep(0.28, 0.72, terrainNoise(wPos.xz * 0.11 + vec2(wy * 0.05, 0.0)));
    float snowW = clamp(max(snowAlt * snowSlope, couloir) * (1.0 - rockRibCut * 0.90), 0.0, 1.0);
    snowW = smoothstep(0.18 + (1.0 - snowEdgeBreak) * 0.22, 0.72, snowW);
    // Realça sutilmente a rocha Dolomita escura exposta entre a neve para leitura nítida a 160..280m.
    float exposedSpireMask = smoothstep(25.0, 54.0, wy) * (1.0 - snowW) * smoothstep(0.80, 0.46, flatness);
    tAlbedo *= mix(1.0, 0.76, exposedSpireMask);
    float glacierTint = smoothstep(0.58, 0.92, 1.0 - rockAO) * 0.42 + smoothstep(48.0, 92.0, wy) * 0.14;
    vec3 snowRGB = mix(vec3(0.78, 0.82, 0.88), vec3(0.56, 0.68, 0.84), clamp(glacierTint, 0.0, 0.65));
    vec4 snowNR = texture2D(uSnowNR, wPos.xz * 0.16 + vec2(wPos.y * 0.03, 0.0));
    tAlbedo = mix(tAlbedo, snowRGB, snowW);
    tRough = mix(tRough, mix(0.68, 0.48, clamp(glacierTint, 0.0, 1.0)), snowW);
    tAO = mix(tAO, mix(0.84, 1.0, snowNR.b), snowW * 0.65);

    // Faixa capilar úmida na margem do lago (y ∈ [0.0, 0.58m]) — pedra molhada fosco-acetinada (sem brilho gelo/plástico!).
    float wetTop = 0.46 + uMistLevel * 0.08 + (macroB - 0.5) * 0.22 + (fineN - 0.5) * 0.10;
    float wetBand = 1.0 - smoothstep(0.0, wetTop, relY);
    float submerged = 1.0 - smoothstep(-0.08, 0.10, relY);
    float wetDarken = mix(1.0, mix(0.56, 0.66, submerged), wetBand);
    tAlbedo *= wetDarken;
    tRough = mix(tRough, mix(0.30, 0.44, macroB), wetBand * (1.0 - submerged * 0.25));

    // Aplica micro-contraste macro e AO natural nas fendas.
    tAlbedo *= (0.88 + 0.18 * macroB) * tAO;

    // Armazena para roughnessmap_fragment, normal_fragment_maps e emissivemap_fragment.
    float terrainRoughness = clamp(tRough, 0.28, 0.97);
    float terrainSnowWeight = snowW;
    float terrainGrassWeight = grassW;
    float terrainRockWeight = rockW;
    float terrainDeepWeight = deepW;
    float terrainSparkleMask = snowNR.a;
    vec4 terrainPebbleNR = pebNR1;
    vec4 terrainGrassNR = grassNR1;
    vec4 terrainRockNR = mix(rockNRMacro, rockNRDetail, 0.45 * uDetailLevel + 0.15);
    vec4 terrainSnowNR = snowNR;

    diffuseColor.rgb *= tAlbedo;
  `,
  fragmentRoughness: /* glsl */ `
    roughnessFactor = terrainRoughness;
  `,
  fragmentNormal: /* glsl */ `
    vec3 baseWN = normalize(vWorldNormal);
    vec3 triNW = pow(max(abs(baseWN), vec3(0.0001)), vec3(4.0));
    triNW /= (triNW.x + triNW.y + triNW.z);

    // Perturbação planar em espaço de mundo para seixos/grama/neve.
    vec2 pXZ = (terrainPebbleNR.xy * 2.0 - 1.0) * (1.15 * (1.0 - terrainDeepWeight * 0.72));
    vec2 gXZ = (terrainGrassNR.xy * 2.0 - 1.0) * 0.65;
    vec2 sXZ = (terrainSnowNR.xy * 2.0 - 1.0) * 0.38;
    vec2 flatPerturb = mix(pXZ, gXZ, terrainGrassWeight);
    flatPerturb = mix(flatPerturb, sXZ, terrainSnowWeight);
    vec3 worldPerturb = vec3(flatPerturb.x, 0.0, flatPerturb.y);

    // Perturbação triplanar em espaço de mundo para paredões Dolomitas.
    vec2 rN = (terrainRockNR.xy * 2.0 - 1.0) * (0.92 * (0.55 + 0.45 * uDetailLevel));
    vec3 rockPerturb = (
      vec3(0.0, rN.y, rN.x) * triNW.x +
      vec3(rN.x, 0.0, rN.y) * triNW.y +
      vec3(rN.x, rN.y, 0.0) * triNW.z
    );

    vec3 finalWN = normalize(baseWN + mix(worldPerturb, rockPerturb, terrainRockWeight * (1.0 - terrainSnowWeight * 0.75)));
    normal = normalize((viewMatrix * vec4(finalWN, 0.0)).xyz);
  `,
  fragmentEmissive: /* glsl */ `
    // Cáusticas solares/lunares animadas projetadas abaixo da superfície d'água.
    if (vWorldPos.y < uWaterLevel + 0.02) {
      float depth = max(0.0, uWaterLevel - vWorldPos.y);
      float entryFade = smoothstep(0.01, 0.22, depth);
      float depthAtten = exp(-depth * mix(0.56, 0.28, uWaterClarity));
      float sunElev = smoothstep(-0.04, 0.30, uSunDir.y);
      float nDotL = max(dot(normalize(vWorldNormal), normalize(uSunDir)), 0.12);

      // Leve dispersão cromática entre R/G/B para realismo fotográfico no leito raso.
      float cR = evalCaustics(vWorldPos.xz + vec2(0.032, -0.018));
      float cG = evalCaustics(vWorldPos.xz);
      float cB = evalCaustics(vWorldPos.xz - vec2(0.028, 0.024));
      vec3 causticRGB = vec3(cR, cG, cB);

      // Escurece suavemente à noite para brilho prateado lunar discreto.
      float strength = mix(0.68, 0.18, uNightFactor) * (0.35 + 0.65 * uWaterClarity) * entryFade * depthAtten * sunElev * nDotL;
      totalEmissiveRadiance += causticRGB * uSunColor * strength * clamp(uSunIntensity * 0.38, 0.25, 1.35);
    }

    // Cintilação sutil de cristais de gelo em neve diretamente iluminada pelo sol (sem glare noturno).
    if (terrainSnowWeight > 0.25 && terrainSparkleMask > 0.05 && uNightFactor < 0.35) {
      vec3 viewDirW = normalize(cameraPosition - vWorldPos);
      vec3 halfDirW = normalize(viewDirW + normalize(uSunDir));
      float spec = pow(max(dot(finalWN, halfDirW), 0.0), 56.0);
      float distFade = 1.0 - smoothstep(25.0, 190.0, length(cameraPosition - vWorldPos));
      totalEmissiveRadiance += uSunColor * terrainSparkleMask * spec * terrainSnowWeight * (0.55 + 0.45 * distFade) * (1.0 - uNightFactor * 2.4) * 0.24;
    }
  `,
};

function createTerrainMaterial(textures, uniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.50,
    side: THREE.FrontSide,
  });

  mat.customProgramCacheKey = () => 'alpine-terrain-splat-v3';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_SHADER_CHUNKS.vertexCommon}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${TERRAIN_SHADER_CHUNKS.vertexWorld}`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_SHADER_CHUNKS.fragmentCommon}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${TERRAIN_SHADER_CHUNKS.fragmentMap}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${TERRAIN_SHADER_CHUNKS.fragmentRoughness}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${TERRAIN_SHADER_CHUNKS.fragmentNormal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${TERRAIN_SHADER_CHUNKS.fragmentEmissive}`);
  };

  // Mantém referência de texturas para cleanup explícito.
  mat.userData.terrainTextures = textures;
  return mat;
}

export function createTerrain({
  renderer = null,
  waterLevel = WATER_LEVEL,
  sunDirection = new THREE.Vector3(0.5, 0.4, 0.7),
  windStrength = 0.48,
  heightField = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'alpine-terrain';

  const textures = createTerrainTextureBundle({ renderer });

  const initialSunDir = sunDirection instanceof THREE.Vector3
    ? sunDirection.clone().normalize()
    : new THREE.Vector3(sunDirection?.x ?? 0.5, sunDirection?.y ?? 0.4, sunDirection?.z ?? 0.7).normalize();

  const uniforms = {
    uWaterLevel: { value: waterLevel },
    uTime: { value: 0 },
    uSunDir: { value: initialSunDir },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uSunIntensity: { value: 3.2 },
    uNightFactor: { value: 0.0 },
    uWaterClarity: { value: 0.72 },
    uMistLevel: { value: 0.55 },
    uDetailLevel: { value: 1.0 },
    uWindStrength: { value: windStrength },
    uWaterfallPos: {
      value: new THREE.Vector3(WATERFALL_CONFIG.plunge.x, WATERFALL_CONFIG.plunge.y, WATERFALL_CONFIG.plunge.z),
    },
    uWaterfallLip: {
      value: new THREE.Vector3(WATERFALL_CONFIG.lip.x, WATERFALL_CONFIG.lip.y, WATERFALL_CONFIG.lip.z),
    },
    uPebbleMap: { value: textures.pebbleMap },
    uPebbleNR: { value: textures.pebbleNR },
    uSiltMap: { value: textures.siltMap },
    uGrassMap: { value: textures.grassMap },
    uGrassNR: { value: textures.grassNR },
    uGraniteMap: { value: textures.graniteMap },
    uGraniteNR: { value: textures.graniteNR },
    uSnowNR: { value: textures.snowNR },
  };

  const material = createTerrainMaterial(textures, uniforms);

  const innerGeo = buildInnerTerrainGeometry(224, heightField, waterLevel);
  const innerMesh = new THREE.Mesh(innerGeo, material);
  innerMesh.name = 'terrain-inner-basin';
  innerMesh.receiveShadow = true;
  innerMesh.castShadow = true;
  group.add(innerMesh);

  // Anel externo usa exatamente o mesmo segPerSide=224 para casamento perfeito com a bacia interna.
  const outerGeo = buildOuterRingGeometry(224, 44, waterLevel);
  const outerMesh = new THREE.Mesh(outerGeo, material);
  outerMesh.name = 'terrain-outer-dolomites';
  outerMesh.receiveShadow = true;
  outerMesh.castShadow = false;
  group.add(outerMesh);

  function update({
    elapsed = 0,
    sunDirection: dir,
    sunColor,
    sunIntensity = 3.2,
    nightFactor = 0.0,
    waterClarity = 0.72,
    mistLevel = 0.55,
  } = {}) {
    uniforms.uTime.value = elapsed;
    if (dir) {
      if (dir instanceof THREE.Vector3) {
        uniforms.uSunDir.value.copy(dir).normalize();
      } else {
        uniforms.uSunDir.value.set(dir.x, dir.y, dir.z).normalize();
      }
    }
    if (sunColor) {
      if (sunColor instanceof THREE.Color) {
        uniforms.uSunColor.value.copy(sunColor);
      } else {
        uniforms.uSunColor.value.set(sunColor);
      }
    }
    uniforms.uSunIntensity.value = sunIntensity;
    uniforms.uNightFactor.value = nightFactor;
    uniforms.uWaterClarity.value = waterClarity;
    uniforms.uMistLevel.value = mistLevel;
  }

  function setQuality(quality) {
    if (quality === 'low') {
      uniforms.uDetailLevel.value = 0.0;
      innerMesh.castShadow = false;
    } else if (quality === 'medium') {
      uniforms.uDetailLevel.value = 0.65;
      innerMesh.castShadow = true;
    } else {
      uniforms.uDetailLevel.value = 1.0;
      innerMesh.castShadow = true;
    }
  }

  function dispose() {
    innerGeo.dispose();
    outerGeo.dispose();
    material.dispose();
    textures.dispose();
  }

  return {
    group,
    update,
    setQuality,
    dispose,
  };
}
