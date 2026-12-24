// Rochas graníticas esculpidas, seixos rasos do leito do lago e troncos de madeira musgosa.
// Zero esferas primitivas: matacões recebem fraturas planares estratificadas + ruído 3D multi-oitava,
// normais soldadas suaves, shader PBR com musgo alpino, banda úmida capilar e cáusticas subaquáticas.

import * as THREE from 'three';
import {
  WATER_LEVEL,
  ISLET_CONFIG,
  WATERFALL_CONFIG,
  CABIN_CONFIG,
  DOCK_CONFIG,
  BOAT_CONFIG,
  QUALITY_LEVELS,
  WORLD_SEED,
  getDockBasis,
} from '../core/config.js';
import { createRng, fbm2D, periodicFbm2D, clamp, lerp, smoothstep } from '../core/noise.js';
import { getTerrainHeight, getTerrainNormal, getSlope, getLakeSignedDistance } from '../core/terrainField.js';

// Ruído trigonométrico 3D determinístico e suave para deslocar malhas sem costuras de UV.
function hash3(ix, iy, iz, seed) {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade3(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoise3D(x, y, z, seed = 17) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const u = fade3(x - ix);
  const v = fade3(y - iy);
  const w = fade3(z - iz);

  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = lerp(c000, c100, u);
  const x10 = lerp(c010, c110, u);
  const x01 = lerp(c001, c101, u);
  const x11 = lerp(c011, c111, u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2.0 - 1.0;
}

function fbm3D(x, y, z, octaves = 4, seed = 17) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3D(x * freq, y * freq, z * freq, seed + i * 41);
    norm += amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return norm > 0 ? sum / norm : 0;
}

// Recomputa normais suaves soldando vértices coincidentes (elimina costuras em IcosahedronGeometry).
function computeWeldedNormals(geo, creaseBlend = 0.78) {
  const pos = geo.attributes.position;
  geo.computeVertexNormals();
  const faceNorm = geo.attributes.normal;
  const count = pos.count;

  const accum = new Map();
  const keyOf = (i) =>
    `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;

  for (let i = 0; i < count; i++) {
    const k = keyOf(i);
    let entry = accum.get(k);
    if (!entry) {
      entry = [0, 0, 0];
      accum.set(k, entry);
    }
    entry[0] += faceNorm.getX(i);
    entry[1] += faceNorm.getY(i);
    entry[2] += faceNorm.getZ(i);
  }

  for (let i = 0; i < count; i++) {
    const e = accum.get(keyOf(i));
    const elen = Math.hypot(e[0], e[1], e[2]) || 1;
    const sx = e[0] / elen;
    const sy = e[1] / elen;
    const sz = e[2] / elen;
    const fx = faceNorm.getX(i);
    const fy = faceNorm.getY(i);
    const fz = faceNorm.getZ(i);
    const nx = lerp(fx, sx, creaseBlend);
    const ny = lerp(fy, sy, creaseBlend);
    const nz = lerp(fz, sz, creaseBlend);
    const len = Math.hypot(nx, ny, nz) || 1;
    faceNorm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  faceNorm.needsUpdate = true;
}

// Atribui UVs cúbicas/box simples sem distorção polar.
function assignBoxUVs(geo, scale = 0.55) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) {
      u = x * scale;
      v = z * scale;
    } else if (ax >= ay && ax >= az) {
      u = z * scale;
      v = y * scale;
    } else {
      u = x * scale;
      v = y * scale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

// Texturas PBR procedurais contínuas de granito dolomítico (albedo, bump, roughness).
export function createGraniteTextures(size = 512) {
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
      // Estratificação horizontal sutil combinada com veios e granulação de quartzo/biotita.
      const strata = periodicFbm2D(u * 0.5, v * 2.2, 4, 4, 307);
      const medium = periodicFbm2D(u, v, 8, 4, 419);
      const fine = periodicFbm2D(u, v, 24, 3, 523);
      const speck = periodicFbm2D(u, v, 64, 2, 631);
      const crackField = Math.abs(periodicFbm2D(u + strata * 0.08, v + medium * 0.05, 6, 3, 733) - 0.5);
      const crack = smoothstep(0.014, 0.075, crackField);

      // Grão cristalino de granito: misturas de cinza-quente, quartzo claro e pontos escuros de mica.
      const mica = speck < 0.24 ? -0.18 : 0.0;
      const quartz = speck > 0.78 ? 0.14 : 0.0;

      const base = (0.37 + strata * 0.12 + medium * 0.10 + fine * 0.06 + mica * 0.55 + quartz * 0.55) * (0.76 + 0.24 * crack);
      const warmth = 0.96 + strata * 0.08 - (1 - crack) * 0.04;

      const r = clamp(Math.round(base * warmth * 255 * 1.01), 28, 198);
      const g = clamp(Math.round(base * 255 * 0.98), 28, 194);
      const b = clamp(Math.round(base * (1.0 - (warmth - 0.96) * 0.45) * 255 * 0.93), 26, 186);

      const bump = clamp(Math.round((0.38 + strata * 0.22 + fine * 0.24) * crack * 255), 0, 255);
      const rough = clamp(Math.round((0.76 + (1 - crack) * 0.16 + (1 - fine) * 0.10 - quartz * 0.18) * 255), 145, 250);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Micro-líquen sutil acinzentado/esverdeado pintado no albedo.
  const rng = createRng(WORLD_SEED + 311);
  for (let i = 0; i < 42; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 6 + rng() * 20;
    const tone = rng() > 0.45 ? 'rgba(130, 146, 108, 0.16)' : 'rgba(176, 168, 146, 0.13)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (cx + ox < -rad || cx + ox > size + rad || cy + oy < -rad || cy + oy > size + rad) continue;
        const grad = aCtx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, rad);
        grad.addColorStop(0, tone);
        grad.addColorStop(1, 'rgba(120,120,110,0)');
        aCtx.fillStyle = grad;
        aCtx.beginPath();
        aCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  const setup = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: setup(albedoCanvas, true),
    bumpMap: setup(bumpCanvas, false),
    roughnessMap: setup(roughCanvas, false),
  };
}

// Textura procedural de madeira envelhecida úmida/musgosa para troncos submersos.
export function createDriftwoodTextures(size = 256) {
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
      const warp = periodicFbm2D(u, v, 4, 3, 811) * 0.14;
      const fiber = periodicFbm2D(u * 0.5, v + warp, 16, 4, 829);
      const ridge = periodicFbm2D(u, v + warp * 0.6, 8, 3, 853);
      const mossMask = smoothstep(0.62, 0.85, periodicFbm2D(u, v, 5, 3, 877));

      let r = 82 + fiber * 58 + ridge * 26;
      let g = 69 + fiber * 49 + ridge * 22;
      let b = 56 + fiber * 38 + ridge * 18;
      // Toque sutil de musgo verde-oliva nos vincos úmidos.
      r = lerp(r, 64, mossMask * 0.55);
      g = lerp(g, 88, mossMask * 0.6);
      b = lerp(b, 46, mossMask * 0.55);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = clamp(Math.round(r), 18, 195);
      aImg.data[idx + 1] = clamp(Math.round(g), 18, 188);
      aImg.data[idx + 2] = clamp(Math.round(b), 16, 170);
      aImg.data[idx + 3] = 255;

      const bump = clamp(Math.round((fiber * 0.6 + ridge * 0.4) * 255), 0, 255);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    t.anisotropy = 4;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(aCanvas, true), bumpMap: mk(bCanvas, false) };
}

// 4 arquétipos de matacões graníticos com clivagem planar e cristas esculpidas.
export function createBoulderArchetypes(seed = WORLD_SEED + 101) {
  const configs = [
    { sx: 1.28, sy: 0.72, sz: 0.96, planes: 7, detail: 3, strata: 0.11, crag: 0.24, crease: 0.64 },
    { sx: 1.05, sy: 0.94, sz: 0.88, planes: 8, detail: 3, strata: 0.08, crag: 0.28, crease: 0.56 },
    { sx: 1.48, sy: 0.56, sz: 1.12, planes: 6, detail: 3, strata: 0.14, crag: 0.21, crease: 0.68 },
    { sx: 1.15, sy: 0.82, sz: 1.32, planes: 7, detail: 3, strata: 0.10, crag: 0.26, crease: 0.58 },
  ];

  return configs.map((cfg, idx) => {
    const rng = createRng(seed + idx * 997);
    const geo = new THREE.IcosahedronGeometry(1.0, cfg.detail);
    const pos = geo.attributes.position;

    // Planos de clivagem aleatórios para faces fraturadas autênticas.
    const planes = [];
    for (let p = 0; p < cfg.planes; p++) {
      const th = rng() * Math.PI * 2;
      const cz = rng() * 1.6 - 0.8;
      const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
      planes.push({
        nx: Math.cos(th) * sz,
        ny: cz * 0.9 + (p === 0 ? -0.65 : 0.1), // primeiro plano achata levemente a base
        nz: Math.sin(th) * sz,
        dist: p === 0 ? 0.58 : 0.62 + rng() * 0.26,
        strength: p === 0 ? 0.78 : 0.45 + rng() * 0.35,
      });
    }
    for (const pl of planes) {
      const len = Math.hypot(pl.nx, pl.ny, pl.nz) || 1;
      pl.nx /= len;
      pl.ny /= len;
      pl.nz /= len;
    }

    const noiseSeed = seed + idx * 173;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Ruído 3D + sulcos estratificados tipo Dolomita.
      const n1 = fbm3D(x * 1.45 + idx * 3.1, y * 1.45, z * 1.45 - idx * 2.4, 4, noiseSeed);
      const ridge = 1.0 - Math.abs(valueNoise3D(x * 2.6, y * 2.2, z * 2.6, noiseSeed + 59));
      const strata = Math.sin(y * 9.5 + n1 * 3.2) * cfg.strata;

      let r = 1.0 + n1 * cfg.crag + (ridge - 0.5) * 0.14 + strata * 0.55;
      x *= r * cfg.sx;
      y *= r * cfg.sy;
      z *= r * cfg.sz;

      // Aplica cortes de clivagem suave para facetas geológicas realistas.
      for (const pl of planes) {
        const d = x * pl.nx + y * pl.ny + z * pl.nz;
        const limit = pl.dist * (0.85 + 0.25 * (pl.nx * cfg.sx * pl.nx + pl.ny * cfg.sy * pl.ny + pl.nz * cfg.sz * pl.nz));
        if (d > limit) {
          const push = (d - limit) * pl.strength;
          x -= pl.nx * push;
          y -= pl.ny * push;
          z -= pl.nz * push;
        }
      }

      pos.setXYZ(i, x, y, z);
    }

    // Recenter Y so minY sits near -0.45 and top around +0.55 for predictable sinking.
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    const cy = (box.min.y + box.max.y) * 0.5;
    geo.translate(0, -cy, 0);

    computeWeldedNormals(geo, cfg.crease);
    assignBoxUVs(geo, 0.52);
    return geo;
  });
}

// 3 arquétipos de seixos rolados lisos e achatados para o leito raso.
export function createPebbleArchetypes(seed = WORLD_SEED + 307) {
  const shapes = [
    { sx: 1.25, sy: 0.42, sz: 0.94 },
    { sx: 1.12, sy: 0.52, sz: 0.82 },
    { sx: 1.42, sy: 0.36, sz: 0.78 },
  ];
  return shapes.map((s, idx) => {
    const geo = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = geo.attributes.position;
    const nseed = seed + idx * 127;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const n = fbm3D(x * 1.65 + idx * 4.2, y * 1.75, z * 1.65, 3, nseed);
      const r = 1.0 + n * 0.21;
      x *= r * s.sx * (1.0 + Math.sin(z * 2.4 + idx) * 0.06);
      y *= r * s.sy * (y < 0 ? 0.72 : 0.96); // fundo chato e topo sutilmente erodido
      z *= r * s.sz;
      pos.setXYZ(i, x, y, z);
    }
    computeWeldedNormals(geo, 0.84);
    assignBoxUVs(geo, 0.8);
    return geo;
  });
}

// Tronco retorcido de madeira caída com 2 galhos quebrados (para margens e enseadas rasas).
export function createDriftwoodArchetype(seed = WORLD_SEED + 509) {
  const rng = createRng(seed);
  const pts = [];
  const len = 4.6;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(
      new THREE.Vector3(
        (t - 0.5) * len,
        Math.sin(t * Math.PI) * 0.14 + (rng() - 0.5) * 0.1,
        Math.sin(t * Math.PI * 1.6 + 0.4) * 0.28 + (rng() - 0.5) * 0.08
      )
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const parts = [];
  const buildBranch = (c, radStart, radEnd, segU, segV, twist) => {
    const g = new THREE.TubeGeometry(c, segU, 1.0, segV, false);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const center = c.getPointAt(clamp(u, 0, 1));
      const dx = pos.getX(i) - center.x;
      const dy = pos.getY(i) - center.y;
      const dz = pos.getZ(i) - center.z;
      const lenD = Math.hypot(dx, dy, dz) || 1;
      const capPinch = u < 0.02 || u > 0.98 ? 0.42 : 1.0;
      const gnarled = 1.0 + Math.sin(v * Math.PI * 6.0 + u * twist) * 0.08 + Math.cos(u * 13.0) * 0.06;
      const rad = lerp(radStart, radEnd, u) * gnarled * capPinch;
      pos.setXYZ(
        i,
        center.x + (dx / lenD) * rad,
        center.y + (dy / lenD) * rad,
        center.z + (dz / lenD) * rad
      );
    }
    g.computeVertexNormals();
    return g;
  };

  parts.push(buildBranch(curve, 0.24, 0.11, 20, 10, 9.0));

  // Dois tocos de galhos quebrados emergindo organicamente do tronco.
  const p1 = curve.getPointAt(0.32);
  const b1 = new THREE.CatmullRomCurve3([
    p1.clone().add(new THREE.Vector3(0, -0.02, 0)),
    p1.clone().add(new THREE.Vector3(0.42, 0.28, 0.24)),
    p1.clone().add(new THREE.Vector3(0.76, 0.56, 0.42)),
  ]);
  parts.push(buildBranch(b1, 0.09, 0.032, 8, 7, 6.0));

  const p2 = curve.getPointAt(0.68);
  const b2 = new THREE.CatmullRomCurve3([
    p2.clone(),
    p2.clone().add(new THREE.Vector3(0.34, 0.24, -0.26)),
    p2.clone().add(new THREE.Vector3(0.62, 0.36, -0.45)),
  ]);
  parts.push(buildBranch(b2, 0.075, 0.028, 7, 6, 5.0));

  // Merge manual preservando position, normal e uv (todos não-indexados para segurança).
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of nonIndexed) {
    const n = g.attributes.position.count;
    positions.set(g.attributes.position.array, offset * 3);
    normals.set(g.attributes.normal.array, offset * 3);
    uvs.set(g.attributes.uv.array, offset * 2);
    offset += n;
  }
  for (const g of parts) g.dispose();
  for (const g of nonIndexed) g.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

// Shader PBR customizado de granito: musgo alpino superior + linha d'água úmida + cáusticas subaquáticas.
export function createRockMaterial({ graniteTextures, sunDirection, waterLevel = WATER_LEVEL }) {
  const uniforms = {
    uTime: { value: 0 },
    uWaterLevel: { value: waterLevel },
    uSunDir: { value: new THREE.Vector3(sunDirection.x, sunDirection.y, sunDirection.z).normalize() },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uNightFactor: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    map: graniteTextures.map,
    bumpMap: graniteTextures.bumpMap,
    bumpScale: 0.09,
    roughnessMap: graniteTextures.roughnessMap,
    roughness: 0.92,
    metalness: 0.03,
  });

  material.customProgramCacheKey = () => 'lago-rock-granite-v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 rockWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          rockWp = instanceMatrix * rockWp;
        #endif
        rockWp = modelMatrix * rockWp;
        vRockWorldPos = rockWp.xyz;

        vec3 rockN = objectNormal;
        #ifdef USE_INSTANCING
          mat3 rockIm = mat3( instanceMatrix );
          rockN /= vec3( dot( rockIm[0], rockIm[0] ), dot( rockIm[1], rockIm[1] ), dot( rockIm[2], rockIm[2] ) );
          rockN = rockIm * rockN;
        #endif
        vRockWorldNormal = normalize( mat3( modelMatrix ) * rockN );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWaterLevel;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNormal;

        float rockHash2( vec2 p ) {
          return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 );
        }
        float rockNoise2( vec2 p ) {
          vec2 i = floor( p );
          vec2 f = fract( p );
          vec2 u = f * f * ( 3.0 - 2.0 * f );
          return mix(
            mix( rockHash2( i ), rockHash2( i + vec2( 1.0, 0.0 ) ), u.x ),
            mix( rockHash2( i + vec2( 0.0, 1.0 ) ), rockHash2( i + vec2( 1.0, 1.0 ) ), u.x ),
            u.y
          );
        }
        float rockCaustic( vec2 p, float t ) {
          vec2 q1 = p * 0.92 + vec2( t * 0.34, -t * 0.27 );
          vec2 q2 = p * 1.38 + vec2( -t * 0.29, t * 0.38 );
          float a = sin( q1.x * 2.1 + sin( q1.y * 1.9 + t * 0.6 ) );
          float b = sin( q2.y * 2.3 + cos( q2.x * 2.0 - t * 0.5 ) );
          float c = 1.0 - abs( a * 0.5 + b * 0.5 );
          return pow( clamp( c, 0.0, 1.0 ), 5.5 );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float rockMacro = rockNoise2( vRockWorldPos.xz * 0.28 + vRockWorldPos.y * 0.22 );
        float rockMicro = rockNoise2( vRockWorldPos.xz * 1.9 + vRockWorldPos.y * 1.3 );
        // Variação macro sutil para nunca repetir matacões vizinhos.
        diffuseColor.rgb *= mix( 0.84, 1.16, rockMacro );

        // Musgo alpino orgânico nas faces superiores secas.
        float mossNoise = rockNoise2( vRockWorldPos.xz * 0.95 + 4.3 ) * 0.6 + rockMicro * 0.4;
        float rockUp = smoothstep( 0.54, 0.78, vRockWorldNormal.y + ( mossNoise - 0.5 ) * 0.24 );
        float rockDry = smoothstep( uWaterLevel + 0.22, uWaterLevel + 0.68, vRockWorldPos.y );
        float rockMoss = rockUp * rockDry * smoothstep( 0.34, 0.72, mossNoise );
        vec3 mossCol = mix( vec3( 0.055, 0.105, 0.032 ), vec3( 0.115, 0.165, 0.048 ), rockMicro );
        diffuseColor.rgb = mix( diffuseColor.rgb, mossCol, rockMoss * 0.82 );

        // Banda úmida capilar abaixo de ~0.48m acima do nível da água (úmida, não espelho!).
        float wetEdge = uWaterLevel + 0.48 + ( mossNoise - 0.5 ) * 0.16;
        float rockWet = 1.0 - smoothstep( uWaterLevel + 0.02, wetEdge, vRockWorldPos.y );
        float rockSub = smoothstep( uWaterLevel + 0.04, uWaterLevel - 0.35, vRockWorldPos.y );
        // Escurece a rocha molhada e adiciona leve pátina esverdeada submersa.
        diffuseColor.rgb *= mix( 1.0, 0.54, rockWet );
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.72, 0.90, 0.82 ), rockSub * 0.45 );`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, 0.95, rockMoss * 0.85 );
        roughnessFactor = mix( roughnessFactor, 0.28 + rockMicro * 0.14, rockWet );`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float underDepth = uWaterLevel - vRockWorldPos.y;
        if ( underDepth > 0.0 ) {
          float sunUp = clamp( uSunDir.y * 1.4, 0.0, 1.0 );
          float depthFade = smoothstep( 0.0, 0.22, underDepth ) * ( 1.0 - smoothstep( 1.8, 5.2, underDepth ) );
          float upFace = clamp( vRockWorldNormal.y * 0.85 + 0.15, 0.0, 1.0 );
          float c1 = rockCaustic( vRockWorldPos.xz + vRockWorldPos.y * 0.25, uTime );
          float c2 = rockCaustic( vRockWorldPos.xz * 1.37 - vRockWorldPos.y * 0.18 + vec2( 3.1, -1.7 ), uTime * 0.82 );
          float causticAmt = ( c1 * 0.65 + c2 * 0.45 ) * depthFade * upFace * ( 0.22 + 0.78 * sunUp ) * ( 1.0 - uNightFactor * 0.78 );
          reflectedLight.directDiffuse += uSunColor * causticAmt * 0.72 * diffuseColor.rgb;
        }`
      );
  };

  return { material, uniforms };
}

// Shader leve para os seixos rasos do leito do lago (brilho úmido + cáusticas subaquáticas).
export function createPebbleMaterial({ graniteTextures, sunDirection, waterLevel = WATER_LEVEL }) {
  const uniforms = {
    uTime: { value: 0 },
    uWaterLevel: { value: waterLevel },
    uSunDir: { value: new THREE.Vector3(sunDirection.x, sunDirection.y, sunDirection.z).normalize() },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uNightFactor: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: graniteTextures.bumpMap,
    bumpScale: 0.028,
    roughnessMap: graniteTextures.roughnessMap,
    roughness: 0.82,
    metalness: 0.01,
  });

  material.customProgramCacheKey = () => 'lago-pebble-v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPebWorldPos;
        varying vec3 vPebWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 pebWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          pebWp = instanceMatrix * pebWp;
        #endif
        pebWp = modelMatrix * pebWp;
        vPebWorldPos = pebWp.xyz;
        vec3 pebN = objectNormal;
        #ifdef USE_INSTANCING
          mat3 pebIm = mat3( instanceMatrix );
          pebN /= vec3( dot( pebIm[0], pebIm[0] ), dot( pebIm[1], pebIm[1] ), dot( pebIm[2], pebIm[2] ) );
          pebN = pebIm * pebN;
        #endif
        vPebWorldNormal = normalize( mat3( modelMatrix ) * pebN );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWaterLevel;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vPebWorldPos;
        varying vec3 vPebWorldNormal;

        float pebCaustic( vec2 p, float t ) {
          vec2 q1 = p * 1.15 + vec2( t * 0.36, -t * 0.25 );
          vec2 q2 = p * 1.65 + vec2( -t * 0.31, t * 0.42 );
          float a = sin( q1.x * 2.3 + sin( q1.y * 2.1 + t * 0.6 ) );
          float b = sin( q2.y * 2.4 + cos( q2.x * 1.9 - t * 0.5 ) );
          return pow( clamp( 1.0 - abs( ( a + b ) * 0.5 ), 0.0, 1.0 ), 5.0 );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float pebWet = 1.0 - smoothstep( uWaterLevel + 0.04, uWaterLevel + 0.44, vPebWorldPos.y );
        diffuseColor.rgb *= mix( 1.0, 0.62, pebWet );`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Pedra úmida fosco-acetinada (0.38..0.54) — sem pontos brancos de cerâmica/vidro à noite!
        roughnessFactor = mix( clamp( roughnessFactor, 0.56, 0.92 ), 0.38 + ( roughnessFactor * 0.16 ), pebWet );`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float pebDepth = uWaterLevel - vPebWorldPos.y;
        if ( pebDepth > 0.0 ) {
          float sunUp = clamp( uSunDir.y * 1.4, 0.0, 1.0 );
          float fadeD = smoothstep( 0.0, 0.15, pebDepth ) * ( 1.0 - smoothstep( 1.4, 3.6, pebDepth ) );
          float upN = clamp( vPebWorldNormal.y * 0.9 + 0.1, 0.0, 1.0 );
          float caust = pebCaustic( vPebWorldPos.xz, uTime ) * fadeD * upN * ( 0.25 + 0.75 * sunUp ) * ( 1.0 - uNightFactor * 0.78 );
          reflectedLight.directDiffuse += uSunColor * caust * 0.85 * diffuseColor.rgb;
        }`
      );
  };

  return { material, uniforms };
}

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz || 1e-6;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return { dist: Math.hypot(px - (ax + vx * t), pz - (az + vz * t)), t };
}

function isInDock(x, z, pad = 1.6) {
  const b = getDockBasis();
  const dx = x - DOCK_CONFIG.anchorX;
  const dz = z - DOCK_CONFIG.anchorZ;
  const along = dx * b.fx + dz * b.fz;
  const across = Math.abs(dx * b.rx + dz * b.rz);
  return along > -1.4 && along < DOCK_CONFIG.length + pad && across < DOCK_CONFIG.width * 0.5 + pad;
}

function shuffleArray(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

export function buildRocksAndPebbles({ quality = 'high', sunDirection, waterLevel = WATER_LEVEL, isCameraCorridor }) {
  const group = new THREE.Group();
  group.name = 'RocksAndPebbles';

  const graniteTextures = createGraniteTextures(512);
  const driftwoodTextures = createDriftwoodTextures(256);

  const rockMatObj = createRockMaterial({ graniteTextures, sunDirection, waterLevel });
  const pebbleMatObj = createPebbleMaterial({ graniteTextures, sunDirection, waterLevel });

  const driftMat = new THREE.MeshStandardMaterial({
    map: driftwoodTextures.map,
    bumpMap: driftwoodTextures.bumpMap,
    bumpScale: 0.06,
    roughness: 0.86,
    metalness: 0.0,
  });

  const boulderGeos = createBoulderArchetypes(WORLD_SEED + 101);
  const pebbleGeos = createPebbleArchetypes(WORLD_SEED + 307);
  const driftGeo = createDriftwoodArchetype(WORLD_SEED + 509);

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const tmpColor = new THREE.Color();

  // ---------------- 1. Matacões graníticos (4 arquétipos) ----------------
  const rngB = createRng(WORLD_SEED + 701);
  const boulderData = boulderGeos.map(() => []);

  const pushBoulder = (x, z, sx, sy, sz, sinkFrac, archIdx, yawOverride = null, yOverride = null, tilt = 0.22) => {
    const sampleR = 0.85 * Math.max(sx, sz);
    const hC = getTerrainHeight(x, z);
    const hE = getTerrainHeight(x + sampleR, z);
    const hW = getTerrainHeight(x - sampleR, z);
    const hN = getTerrainHeight(x, z - sampleR);
    const hS = getTerrainHeight(x, z + sampleR);
    const minY = Math.min(hC, hE, hW, hN, hS);
    const maxY = Math.max(hC, hE, hW, hN, hS);
    // Rejeita encostas íngremes onde a base do matacão poderia ficar exposta ou flutuando.
    if (yOverride === null && maxY - minY > sy * 1.15 && hC > 1.2) return;

    const baseGround = yOverride !== null ? Math.min(yOverride, minY + sy * 0.15) : minY;
    const tint = 0.78 + rngB() * 0.28;
    const warm = (rngB() - 0.5) * 0.08;
    const col = new THREE.Color(clamp(tint + warm, 0.46, 0.94), clamp(tint * 0.98, 0.46, 0.92), clamp(tint - warm * 0.7, 0.42, 0.90));
    const idx = archIdx !== undefined ? archIdx : Math.floor(rngB() * boulderGeos.length);
    const yaw = yawOverride !== null ? yawOverride : rngB() * Math.PI * 2;
    const pitch = (rngB() - 0.5) * tilt;
    const roll = (rngB() - 0.5) * tilt;
    // Afunda firmemente abaixo de minY + 0.08 * sy para que nenhuma face inferior apareça no ar.
    const yPos = Math.min(baseGround + sy * 0.08, hC + sy * (0.42 - sinkFrac));
    boulderData[idx].push({
      x,
      y: yPos,
      z,
      sx,
      sy,
      sz,
      yaw,
      pitch,
      roll,
      col,
    });
  };

  // 1a. Desfiladeiro da cachoeira: ladeia toda a queda sem bloquear o canal central.
  const wfUpper = [WATERFALL_CONFIG.top, WATERFALL_CONFIG.lip];
  const wfLower = [WATERFALL_CONFIG.lip, WATERFALL_CONFIG.plunge];
  for (let i = 0; i < 42; i++) {
    const seg = i < 20 ? wfUpper : wfLower;
    const t = rngB();
    const side = i % 2 === 0 ? 1 : -1;
    const ax = seg[0].x;
    const az = seg[0].z;
    const bx = seg[1].x;
    const bz = seg[1].z;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const off = 3.2 + rngB() * 6.5;
    const x = lerp(ax, bx, t) + nx * side * off;
    const z = lerp(az, bz, t) + nz * side * off;
    const h = getTerrainHeight(x, z);
    const baseY = i < 20 ? Math.max(h, lerp(seg[0].y, seg[1].y, t) - 1.1) : h;
    const s = 1.05 + rngB() * 2.1;
    pushBoulder(x, z, s * (0.9 + rngB() * 0.55), s * (0.75 + rngB() * 0.55), s * (0.9 + rngB() * 0.45), 0.42, i % 4, null, baseY);
  }
  // Afloramentos dramáticos na borda da piscina de mergulho da cachoeira.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + (rngB() - 0.5) * 0.25;
    const dist = 4.3 + rngB() * 5.2;
    const x = WATERFALL_CONFIG.plunge.x + Math.cos(a) * dist;
    const z = WATERFALL_CONFIG.plunge.z + Math.sin(a) * dist;
    // Deixa a frente sul aberta para a câmera da cachoeira.
    if (z > WATERFALL_CONFIG.plunge.z + 2.8 && x > WATERFALL_CONFIG.plunge.x - 2.0) continue;
    const h = getTerrainHeight(x, z);
    if (h < -2.6) continue;
    const s = 0.8 + rngB() * 1.45;
    pushBoulder(x, z, s * 1.25, s * 0.72, s, 0.36, i % 4);
  }

  // 1b. Orla rochosa da ilhota arborizada.
  const isletCos = Math.cos(ISLET_CONFIG.rotation);
  const isletSin = Math.sin(ISLET_CONFIG.rotation);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + (rngB() - 0.5) * 0.18;
    const rScale = 0.86 + rngB() * 0.28;
    const lx = Math.cos(a) * ISLET_CONFIG.rx * rScale;
    const lz = Math.sin(a) * ISLET_CONFIG.rz * rScale;
    const x = ISLET_CONFIG.x + lx * isletCos + lz * isletSin;
    const z = ISLET_CONFIG.z - lx * isletSin + lz * isletCos;
    const h = getTerrainHeight(x, z);
    if (h < -1.35 || h > 1.75) continue;
    const s = 0.55 + rngB() * 1.25;
    pushBoulder(x, z, s * (1.0 + rngB() * 0.55), s * (0.58 + rngB() * 0.38), s * (0.85 + rngB() * 0.4), 0.38);
  }

  // 1c. Afloramentos dramáticos de enquadramento na praia esquerda e direita (longe do corredor central).
  const heroClusters = [
    { x: -16.8, z: 22.8, count: 5, rad: 2.8, scale: 1.05 },
    { x: -23.5, z: 16.5, count: 6, rad: 3.6, scale: 1.25 },
    { x: -27.2, z: 7.4, count: 5, rad: 3.4, scale: 1.3 },
    { x: 22.4, z: 24.5, count: 6, rad: 3.4, scale: 1.15 },
    { x: 27.6, z: 16.2, count: 5, rad: 3.2, scale: 1.28 },
    { x: 31.8, z: -3.6, count: 5, rad: 3.4, scale: 1.12 },
    { x: 18.2, z: -28.4, count: 6, rad: 4.0, scale: 1.45 },
    { x: -2.6, z: -32.2, count: 6, rad: 4.2, scale: 1.38 },
    { x: -19.8, z: -31.5, count: 5, rad: 3.6, scale: 1.25 },
    // Pequenos recifes rasos semi-submersos para quebrar reflexos e dar paralaxe!
    { x: -12.6, z: 21.8, count: 3, rad: 1.4, scale: 0.48 },
    { x: 21.2, z: 19.4, count: 3, rad: 1.6, scale: 0.56 },
    { x: -21.0, z: -5.2, count: 3, rad: 1.8, scale: 0.68 },
  ];
  for (const cl of heroClusters) {
    for (let i = 0; i < cl.count; i++) {
      const a = rngB() * Math.PI * 2;
      const d = rngB() * cl.rad;
      const x = cl.x + Math.cos(a) * d;
      const z = cl.z + Math.sin(a) * d;
      if (isInDock(x, z, 2.0)) continue;
      if (Math.hypot(x - BOAT_CONFIG.x, z - BOAT_CONFIG.z) < 4.5) continue;
      if (isCameraCorridor && isCameraCorridor(x, z, 0.55)) continue;
      const h = getTerrainHeight(x, z);
      if (h < -1.15) continue;
      const s = cl.scale * (0.45 + rngB() * 0.72) * (i === 0 ? 1.18 : 1.0);
      pushBoulder(x, z, s * (0.95 + rngB() * 0.55), s * (0.52 + rngB() * 0.42), s * (0.85 + rngB() * 0.45), 0.36);
    }
  }

  // 1d. Dispersão orgânica de matacões ao longo de toda a margem e encostas baixas.
  let placedShore = 0;
  for (let tries = 0; tries < 2600 && placedShore < 145; tries++) {
    const a = rngB() * Math.PI * 2;
    const r = 24 + rngB() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    const sd = getLakeSignedDistance(x, z);
    if (sd < -4.0 || sd > 18.0) continue;
    if (isInDock(x, z, 2.2)) continue;
    if (Math.hypot(x - BOAT_CONFIG.x, z - BOAT_CONFIG.z) < 4.8) continue;
    if (Math.hypot(x - CABIN_CONFIG.x, z - CABIN_CONFIG.z) < 5.9) continue;
    if (isCameraCorridor && isCameraCorridor(x, z, 0.65)) continue;
    const wfCheck = distToSegment2D(
      x,
      z,
      WATERFALL_CONFIG.top.x,
      WATERFALL_CONFIG.top.z,
      WATERFALL_CONFIG.plunge.x,
      WATERFALL_CONFIG.plunge.z
    );
    if (wfCheck.dist < 3.4) continue;

    const h = getTerrainHeight(x, z);
    if (h < -1.45 || h > 7.5 || getSlope(x, z) > 0.30) continue;
    const s = 0.36 + Math.pow(rngB(), 1.7) * 1.25;
    pushBoulder(x, z, s * (0.95 + rngB() * 0.5), s * (0.5 + rngB() * 0.42), s * (0.85 + rngB() * 0.45), 0.42);
    placedShore++;
  }

  // Sem matacões soltos nas paredes íngremes alpinas (evita discos flutuantes na linha da neve).

  const boulderMeshes = [];
  for (let i = 0; i < boulderGeos.length; i++) {
    const list = boulderData[i];
    shuffleArray(list, rngB);
    const mesh = new THREE.InstancedMesh(boulderGeos[i], rockMatObj.material, list.length);
    mesh.name = `Boulders_${i}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (let j = 0; j < list.length; j++) {
      const it = list[j];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.pitch, it.yaw, it.roll);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(j, dummy.matrix);
      mesh.setColorAt(j, it.col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.userData.maxCount = list.length;
    group.add(mesh);
    boulderMeshes.push(mesh);
  }

  // ---------------- 2. Seixos e cascalhos 3D rasos (3 arquétipos) ----------------
  const rngP = createRng(WORLD_SEED + 887);
  const pebblePalette = [
    new THREE.Color('#66625b'), // granito cinza fosco
    new THREE.Color('#4d555b'), // ardósia escura do rio
    new THREE.Color('#776855'), // ocre terroso suave
    new THREE.Color('#807a6f'), // quartzo alpino opaco
    new THREE.Color('#575142'), // marrom musgoso
    new THREE.Color('#605b52'), // pedra alpina média
    new THREE.Color('#3f4549'), // basalto úmido
  ];
  const pebbleData = pebbleGeos.map(() => []);

  const targetPebbles = 2640;
  // ~55% concentrados na praia sul foreground, píer e vista Margem Rasa!
  const addPebbleAt = (x, z, scaleBoost = 1.0) => {
    const h = getTerrainHeight(x, z);
    if (h < -2.35 || h > 0.62) return false;
    const depth = WATER_LEVEL - h;
    // Seixos maiores na borda e pequenos submersos variados.
    const r = (0.08 + Math.pow(rngP(), 1.65) * 0.24) * scaleBoost;
    const n = getTerrainNormal(x, z);
    const arch = Math.floor(rngP() * pebbleGeos.length);
    const baseCol = pebblePalette[Math.floor(rngP() * pebblePalette.length)];
    const jitter = 0.85 + rngP() * 0.28;
    tmpColor.setRGB(
      clamp(baseCol.r * jitter, 0.04, 0.96),
      clamp(baseCol.g * jitter, 0.04, 0.96),
      clamp(baseCol.b * jitter, 0.04, 0.96)
    );
    pebbleData[arch].push({
      x,
      y: h + r * (depth > 0 ? 0.14 : 0.12),
      z,
      sx: r * (0.85 + rngP() * 0.45),
      sy: r * (0.75 + rngP() * 0.5),
      sz: r * (0.85 + rngP() * 0.45),
      nx: n.x,
      ny: n.y,
      nz: n.z,
      yaw: rngP() * Math.PI * 2,
      col: tmpColor.clone(),
    });
    return true;
  };

  let pebCount = 0;
  // Zona heroica: praia sul, Margem Rasa e embaixo/lado do píer!
  for (let tries = 0; tries < 9500 && pebCount < Math.floor(targetPebbles * 0.56); tries++) {
    const x = lerp(-24, 24, rngP());
    const z = lerp(11, 30.5, rngP());
    if (addPebbleAt(x, z, 1.05)) pebCount++;
  }
  // Orla da ilhota (super visível na água transparente).
  for (let tries = 0; tries < 2800 && pebCount < Math.floor(targetPebbles * 0.72); tries++) {
    const a = rngP() * Math.PI * 2;
    const rad = 0.72 + rngP() * 0.72;
    const lx = Math.cos(a) * ISLET_CONFIG.rx * rad;
    const lz = Math.sin(a) * ISLET_CONFIG.rz * rad;
    const x = ISLET_CONFIG.x + lx * isletCos + lz * isletSin;
    const z = ISLET_CONFIG.z - lx * isletSin + lz * isletCos;
    if (addPebbleAt(x, z, 1.15)) pebCount++;
  }
  // Restante do perímetro raso do lago.
  for (let tries = 0; tries < 12000 && pebCount < targetPebbles; tries++) {
    const a = rngP() * Math.PI * 2;
    const r = 18 + rngP() * 34;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    if (addPebbleAt(x, z, 1.0)) pebCount++;
  }

  const pebbleMeshes = [];
  for (let i = 0; i < pebbleGeos.length; i++) {
    const list = pebbleData[i];
    shuffleArray(list, rngP);
    const mesh = new THREE.InstancedMesh(pebbleGeos[i], pebbleMatObj.material, list.length);
    mesh.name = `Pebbles_${i}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    for (let j = 0; j < list.length; j++) {
      const it = list[j];
      normVec.set(it.nx, it.ny, it.nz).normalize();
      qAlign.setFromUnitVectors(upVec, normVec);
      qYaw.setFromAxisAngle(upVec, it.yaw);
      dummy.position.set(it.x, it.y, it.z);
      dummy.quaternion.multiplyQuaternions(qAlign, qYaw);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(j, dummy.matrix);
      mesh.setColorAt(j, it.col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.userData.maxCount = list.length;
    group.add(mesh);
    pebbleMeshes.push(mesh);
  }

  // ---------------- 3. Troncos de madeira musgosa parcialmente submersos ----------------
  const driftwoodPlacements = [
    { x: -16.8, z: 20.6, yaw: 0.48, scale: 1.05, pitch: 0.06, roll: 0.04 },
    { x: -20.6, z: 14.2, yaw: 1.12, scale: 0.92, pitch: -0.05, roll: 0.14 },
    { x: -13.1, z: 23.4, yaw: -0.22, scale: 0.72, pitch: 0.04, roll: -0.06 },
    { x: -22.6, z: -11.4, yaw: 0.85, scale: 0.96, pitch: -0.06, roll: 0.08 },
    { x: -10.8, z: -15.4, yaw: 2.34, scale: 0.82, pitch: 0.05, roll: -0.05 },
    { x: 24.4, z: 19.6, yaw: 1.92, scale: 0.88, pitch: 0.04, roll: 0.05 },
    { x: -24.8, z: -24.2, yaw: -0.64, scale: 1.12, pitch: -0.04, roll: 0.07 },
  ];
  const driftMesh = new THREE.InstancedMesh(driftGeo, driftMat, driftwoodPlacements.length);
  driftMesh.name = 'MossyDriftwood';
  driftMesh.castShadow = true;
  driftMesh.receiveShadow = true;
  driftwoodPlacements.forEach((d, idx) => {
    const h = getTerrainHeight(d.x, d.z);
    // Apoia na areia/leito ou flutua parcialmente na margem rasa.
    const y = h < -0.15 ? Math.max(h + 0.12, WATER_LEVEL - 0.18) : h + 0.08;
    dummy.position.set(d.x, y, d.z);
    dummy.rotation.set(d.pitch, d.yaw, d.roll);
    dummy.scale.setScalar(d.scale);
    dummy.updateMatrix();
    driftMesh.setMatrixAt(idx, dummy.matrix);
  });
  driftMesh.instanceMatrix.needsUpdate = true;
  group.add(driftMesh);

  const setQuality = (q) => {
    const cfg = QUALITY_LEVELS[q] || QUALITY_LEVELS.high;
    const pFactor = cfg.pebbleDensity;
    const bFactor = q === 'low' ? 0.72 : q === 'medium' ? 0.9 : 1.0;
    for (const m of pebbleMeshes) m.count = Math.max(1, Math.floor(m.userData.maxCount * pFactor));
    for (const m of boulderMeshes) m.count = Math.max(1, Math.floor(m.userData.maxCount * bFactor));
  };
  setQuality(quality);

  const update = ({ elapsed, sunDirection: sd, sunColor, nightFactor = 0 }) => {
    rockMatObj.uniforms.uTime.value = elapsed;
    pebbleMatObj.uniforms.uTime.value = elapsed;
    if (sd) {
      rockMatObj.uniforms.uSunDir.value.set(sd.x, sd.y, sd.z).normalize();
      pebbleMatObj.uniforms.uSunDir.value.set(sd.x, sd.y, sd.z).normalize();
    }
    if (sunColor) {
      rockMatObj.uniforms.uSunColor.value.copy(sunColor);
      pebbleMatObj.uniforms.uSunColor.value.copy(sunColor);
    }
    rockMatObj.uniforms.uNightFactor.value = nightFactor;
    pebbleMatObj.uniforms.uNightFactor.value = nightFactor;
  };

  const dispose = () => {
    boulderGeos.forEach((g) => g.dispose());
    pebbleGeos.forEach((g) => g.dispose());
    driftGeo.dispose();
    rockMatObj.material.dispose();
    pebbleMatObj.material.dispose();
    driftMat.dispose();
    graniteTextures.map.dispose();
    graniteTextures.bumpMap.dispose();
    graniteTextures.roughnessMap.dispose();
    driftwoodTextures.map.dispose();
    driftwoodTextures.bumpMap.dispose();
  };

  return {
    group,
    update,
    setQuality,
    counts: {
      boulders: boulderMeshes.reduce((s, m) => s + m.userData.maxCount, 0),
      pebbles: pebbleMeshes.reduce((s, m) => s + m.userData.maxCount, 0),
      driftwood: driftwoodPlacements.length,
    },
    dispose,
  };
}
