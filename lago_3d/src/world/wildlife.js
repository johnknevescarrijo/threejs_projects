// Vida selvagem alpina: cardumes de trutas com nado senoidal e saltos ocasionais,
// andorinhas alpinas planando em térmicas e partículas de pólen / vaga-lumes noturnos.

import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';
import { createRng, clamp, lerp } from '../core/noise.js';
import { getTerrainHeight } from '../core/terrainField.js';

function createTroutGeometry() {
  // Constrói um perfil fusiforme realista (frente em +Z, cauda em -Z) com nadadeiras dorsal e caudal.
  const positions = [];
  const colors = [];
  const indices = [];

  const bodyRings = 12;
  const radialSegs = 8;
  const length = 0.48;

  const colBack = new THREE.Color('#273624');
  const colFlank = new THREE.Color('#776d4f');
  const colStripe = new THREE.Color('#a45f5a');
  const colBelly = new THREE.Color('#969fa3');
  const tmpCol = new THREE.Color();

  for (let ir = 0; ir <= bodyRings; ir++) {
    const t = ir / bodyRings; // 0 = nariz (+Z), 1 = cauda (-Z)
    const z = lerp(length * 0.52, -length * 0.48, t);

    // Largura e altura características de uma truta arco-íris / alpina.
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const halfW = (0.044 * env + 0.004) * (1.0 - 0.35 * t);
    const halfH = 0.068 * env + 0.008;

    for (let is = 0; is <= radialSegs; is++) {
      const a = (is / radialSegs) * Math.PI * 2;
      const sx = Math.sin(a) * halfW;
      const sy = Math.cos(a) * halfH;
      positions.push(sx, sy, z);

      const ny = Math.cos(a); // +1 dorso, 0 flanco, -1 barriga
      if (ny > 0.25) {
        tmpCol.copy(colFlank).lerp(colBack, (ny - 0.25) / 0.75);
      } else if (ny < -0.25) {
        tmpCol.copy(colFlank).lerp(colBelly, (-ny - 0.25) / 0.75);
      } else {
        const stripeMask = Math.exp(-Math.pow(ny * 4.2, 2)) * Math.sin(t * Math.PI);
        tmpCol.copy(colFlank).lerp(colStripe, stripeMask * 0.65);
      }
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const stride = radialSegs + 1;
  for (let ir = 0; ir < bodyRings; ir++) {
    for (let is = 0; is < radialSegs; is++) {
      const a = ir * stride + is;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const addTri = (p0, p1, p2, c0) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2);
    colors.push(c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c0.r, c0.g, c0.b);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 1);
  };

  // Nadadeira caudal bifurcada.
  const finCol = new THREE.Color('#5a5b48');
  addTri([0, 0.01, -0.21], [0, 0.072, -0.34], [0, 0.0, -0.28], finCol);
  addTri([0, -0.01, -0.21], [0, 0.0, -0.28], [0, -0.068, -0.34], finCol);
  // Nadadeira dorsal.
  addTri([0, 0.056, 0.03], [0, 0.115, -0.04], [0, 0.048, -0.09], finCol);
  // Pequenas nadadeiras peitorais laterais.
  addTri([0.032, -0.018, 0.09], [0.088, -0.042, 0.01], [0.025, -0.026, 0.0], finCol);
  addTri([-0.032, -0.018, 0.09], [-0.088, -0.042, 0.01], [-0.025, -0.026, 0.0], finCol);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSwallowGeometry() {
  // Silhueta elegante de andorinha alpina em V com asas pontudas e cauda bifurcada (frente em +Z).
  const positions = [];
  const colors = [];
  const indices = [];

  const bodyDark = new THREE.Color('#19212c');
  const bellyPale = new THREE.Color('#8d99a6');
  const wingTip = new THREE.Color('#121720');

  const addTri = (a, b, c, ca, cb, cc) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 1);
  };

  // Fuselagem central fina (topo escuro, barriga clara).
  addTri([0, 0.015, 0.24], [0.045, 0, 0.0], [0, -0.015, -0.14], bodyDark, bodyDark, bellyPale);
  addTri([0, 0.015, 0.24], [0, -0.015, -0.14], [-0.045, 0, 0.0], bodyDark, bellyPale, bodyDark);

  // Asas longas e encurvadas em dois painéis por lado.
  for (const s of [1, -1]) {
    const rootF = [s * 0.032, 0.008, 0.09];
    const rootB = [s * 0.03, 0.0, -0.05];
    const midF = [s * 0.27, 0.045, 0.03];
    const midB = [s * 0.24, 0.025, -0.08];
    const tip = [s * 0.56, 0.075, -0.17];

    addTri(rootF, midF, rootB, bodyDark, bodyDark, bellyPale);
    addTri(rootB, midF, midB, bellyPale, bodyDark, wingTip);
    addTri(midF, tip, midB, bodyDark, wingTip, wingTip);

    // Cauda bifurcada.
    addTri([0, 0.0, -0.1], [s * 0.075, 0.008, -0.29], [0, 0.0, -0.19], bodyDark, wingTip, bodyDark);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createWildlife({ waterLevel = WATER_LEVEL, onWaterSplash } = {}) {
  const group = new THREE.Group();
  group.name = 'wildlife';
  const disposables = [];
  const rng = createRng(55903);

  // ================= 1. Cardumes de trutas alpinas =================
  const troutCount = 28;
  const troutGeo = createTroutGeometry();
  const troutPhases = new Float32Array(troutCount);
  const troutSpeeds = new Float32Array(troutCount);

  const shoals = [
    // Cardume principal visível tanto do píer quanto na câmera subaquática!
    { cx: 8.6, cz: 18.8, rx: 3.4, rz: 2.8, baseY: waterLevel - 1.05, count: 12 },
    // Cardume da margem rasa sul / foreground.
    { cx: -2.8, cz: 18.6, rx: 4.5, rz: 2.4, baseY: waterLevel - 0.88, count: 9 },
    // Cardume calmo perto da ilhota rochosa.
    { cx: -11.8, cz: -6.8, rx: 3.8, rz: 3.2, baseY: waterLevel - 1.2, count: 7 },
  ];

  const fishData = [];
  for (const shoal of shoals) {
    for (let i = 0; i < shoal.count; i++) {
      const idx = fishData.length;
      troutPhases[idx] = rng() * Math.PI * 2;
      troutSpeeds[idx] = 6.2 + rng() * 3.1;
      fishData.push({
        cx: shoal.cx,
        cz: shoal.cz,
        rx: shoal.rx * (0.55 + rng() * 0.6),
        rz: shoal.rz * (0.55 + rng() * 0.6),
        baseY: shoal.baseY + (rng() - 0.5) * 0.42,
        angle: rng() * Math.PI * 2,
        angSpeed: (0.28 + rng() * 0.22) * (rng() < 0.5 ? 1 : -1),
        wobbleFreq: 0.7 + rng() * 0.6,
        wobblePhase: rng() * Math.PI * 2,
        scale: 0.8 + rng() * 0.68,
        leapTime: -1,
        leapDur: 0.85,
        leapStartX: 0,
        leapStartZ: 0,
        leapDirX: 1,
        leapDirZ: 0,
        splashedOut: false,
        splashedIn: false,
      });
    }
  }
  troutGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(troutPhases, 1));
  troutGeo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(troutSpeeds, 1));

  const troutUniforms = { uTime: { value: 0 } };
  const troutMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.14,
  });
  troutMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = troutUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Propulsão em S da cabeça (+Z) até a cauda (-Z).
        float tTail = clamp((0.22 - transformed.z) / 0.52, 0.0, 1.0);
        transformed.x += sin(uTime * aSpeed + aPhase + transformed.z * 9.5) * 0.042 * tTail * tTail;`
      );
  };

  const troutMesh = new THREE.InstancedMesh(troutGeo, troutMat, troutCount);
  troutMesh.castShadow = false;
  troutMesh.receiveShadow = true;
  troutMesh.frustumCulled = false;
  group.add(troutMesh);
  disposables.push(troutGeo, troutMat);

  let nextLeapTimer = 3.2;
  let activeLeapIdx = -1;

  // ================= 2. Andorinhas alpinas planando em térmicas =================
  const birdCount = 14;
  const birdGeo = createSwallowGeometry();
  const birdPhases = new Float32Array(birdCount);
  const birdFlaps = new Float32Array(birdCount);
  const birdData = [];

  for (let i = 0; i < birdCount; i++) {
    birdPhases[i] = rng() * Math.PI * 2;
    birdFlaps[i] = 7.2 + rng() * 3.0;
    birdData.push({
      cx: (rng() - 0.5) * 24,
      cz: -14 + (rng() - 0.5) * 26,
      rx: 18 + rng() * 30,
      rz: 14 + rng() * 24,
      baseY: 14.5 + rng() * 21.0,
      angle: rng() * Math.PI * 2,
      angSpeed: (0.14 + rng() * 0.14) * (i % 2 === 0 ? 1 : -1),
      bobPhase: rng() * Math.PI * 2,
      scale: 0.9 + rng() * 0.65,
    });
  }
  birdGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(birdPhases, 1));
  birdGeo.setAttribute('aFlap', new THREE.InstancedBufferAttribute(birdFlaps, 1));

  const birdUniforms = { uTime: { value: 0 } };
  const birdMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  birdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = birdUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        attribute float aFlap;
        uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Alterna suavemente entre bater asas e planar nas térmicas alpinas.
        float glideMask = smoothstep(-0.25, 0.55, sin(uTime * 0.42 + aPhase * 1.7));
        float span = abs(transformed.x);
        float flap = sin(uTime * aFlap + aPhase) * span * 0.46 * glideMask;
        transformed.y += flap;`
      );
  };

  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdMesh.castShadow = false;
  birdMesh.receiveShadow = false;
  birdMesh.frustumCulled = false;
  group.add(birdMesh);
  disposables.push(birdGeo, birdMat);

  // ================= 3. Pólen dourado diurno & vaga-lumes noturnos =================
  const motesCount = 120;
  const motePos = new Float32Array(motesCount * 3);
  const moteBase = new Float32Array(motesCount * 3);
  const motePhase = new Float32Array(motesCount);
  const moteSize = new Float32Array(motesCount);

  for (let i = 0; i < motesCount; i++) {
    let px = 0;
    let pz = 0;
    const zone = i % 4;
    if (zone === 0) {
      // Ao redor do píer e da margem sudeste.
      px = 10 + (rng() - 0.5) * 18;
      pz = 21 + (rng() - 0.5) * 16;
    } else if (zone === 1) {
      // Baía calma oeste / juncos.
      px = -14 + (rng() - 0.5) * 20;
      pz = 14 + (rng() - 0.5) * 18;
    } else if (zone === 2) {
      // Entorno da cabana alpina.
      px = 31 + (rng() - 0.5) * 14;
      pz = -14 + (rng() - 0.5) * 14;
    } else {
      // Entorno da ilhota rochosa.
      px = -16 + (rng() - 0.5) * 14;
      pz = -10 + (rng() - 0.5) * 12;
    }
    const groundY = Math.max(getTerrainHeight(px, pz), waterLevel);
    const py = groundY + 0.35 + rng() * 2.85;

    moteBase[i * 3] = px;
    moteBase[i * 3 + 1] = py;
    moteBase[i * 3 + 2] = pz;
    motePos[i * 3] = px;
    motePos[i * 3 + 1] = py;
    motePos[i * 3 + 2] = pz;
    motePhase[i] = rng() * Math.PI * 2;
    moteSize[i] = 0.65 + rng() * 1.15;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSize, 1));

  const moteUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uSunColor: { value: new THREE.Color('#fff1d9') },
    uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2) },
  };
  const moteMat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uNightFactor;
      uniform float uPixelRatio;
      varying float vPulse;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.48 + aPhase * 1.9) * 0.62;
        p.y += sin(uTime * 0.63 + aPhase * 2.7) * 0.34;
        p.z += cos(uTime * 0.41 + aPhase * 1.4) * 0.62;
        float blink = pow(0.5 + 0.5 * sin(uTime * (1.2 + mod(aPhase, 1.4)) + aPhase * 5.0), 3.0);
        vPulse = mix(0.45 + 0.35 * sin(uTime * 0.9 + aPhase), 0.12 + 0.98 * blink, uNightFactor);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float sizePx = aSize * mix(16.0, 34.0, uNightFactor) * uPixelRatio;
        gl_PointSize = clamp(sizePx * (14.0 / max(-mv.z, 1.5)), 1.5, 22.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNightFactor;
      uniform vec3 uSunColor;
      varying float vPulse;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 2.2);
        vec3 dayCol = mix(vec3(1.0, 0.92, 0.72), uSunColor, 0.4) * 0.75;
        vec3 nightCol = vec3(1.25, 1.02, 0.28);
        vec3 col = mix(dayCol, nightCol, uNightFactor);
        float alpha = glow * vPulse * mix(0.24, 0.92, uNightFactor);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const motesPoints = new THREE.Points(moteGeo, moteMat);
  motesPoints.renderOrder = 6;
  motesPoints.frustumCulled = false;
  group.add(motesPoints);
  disposables.push(moteGeo, moteMat);

  const dummy = new THREE.Object3D();

  function update({ elapsed, delta = 0.016, windStrength = 0.48, nightFactor = 0, sunColor } = {}) {
    troutUniforms.uTime.value = elapsed;
    birdUniforms.uTime.value = elapsed;
    moteUniforms.uTime.value = elapsed;
    moteUniforms.uNightFactor.value = nightFactor;
    if (sunColor) moteUniforms.uSunColor.value.copy(sunColor);

    // Dispara saltos ocasionais de trutas (principalmente nos cardumes visíveis).
    nextLeapTimer -= delta;
    if (nextLeapTimer <= 0 && activeLeapIdx < 0) {
      nextLeapTimer = 6.0 + rng() * 5.0;
      const pick = Math.floor(rng() * 21); // cardumes do píer e margem rasa
      const f = fishData[pick];
      if (f) {
        activeLeapIdx = pick;
        f.leapTime = 0;
        f.leapDur = 0.78;
        f.leapStartX = f.cx + Math.cos(f.angle) * f.rx;
        f.leapStartZ = f.cz + Math.sin(f.angle) * f.rz;
        const dir = f.angSpeed > 0 ? 1 : -1;
        const tx = -Math.sin(f.angle) * f.rx * dir;
        const tz = Math.cos(f.angle) * f.rz * dir;
        const tl = Math.hypot(tx, tz) || 1;
        f.leapDirX = tx / tl;
        f.leapDirZ = tz / tl;
        f.splashedOut = false;
        f.splashedIn = false;
      }
    }

    for (let i = 0; i < troutCount; i++) {
      const f = fishData[i];
      if (i === activeLeapIdx && f.leapTime >= 0) {
        f.leapTime += delta;
        const p = f.leapTime / f.leapDur;
        if (p >= 1.0) {
          if (!f.splashedIn && typeof onWaterSplash === 'function') {
            onWaterSplash(f.leapStartX + f.leapDirX * 1.45, f.leapStartZ + f.leapDirZ * 1.45, 0.85, 0.34);
          }
          f.leapTime = -1;
          activeLeapIdx = -1;
        } else {
          const dist = p * 1.45;
          const arcY = waterLevel - 0.14 + Math.sin(p * Math.PI) * 0.68;
          if (p > 0.12 && !f.splashedOut && typeof onWaterSplash === 'function') {
            f.splashedOut = true;
            onWaterSplash(f.leapStartX + f.leapDirX * 0.2, f.leapStartZ + f.leapDirZ * 0.2, 0.68, 0.26);
          }
          if (p > 0.88 && !f.splashedIn && typeof onWaterSplash === 'function') {
            f.splashedIn = true;
            onWaterSplash(f.leapStartX + f.leapDirX * 1.32, f.leapStartZ + f.leapDirZ * 1.32, 0.85, 0.34);
          }
          const pitch = Math.cos(p * Math.PI) * 0.78;
          dummy.position.set(f.leapStartX + f.leapDirX * dist, arcY, f.leapStartZ + f.leapDirZ * dist);
          dummy.rotation.set(-pitch, Math.atan2(f.leapDirX, f.leapDirZ), Math.sin(p * Math.PI * 2) * 0.2);
          dummy.scale.setScalar(f.scale);
          dummy.updateMatrix();
          troutMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
      }

      const ang = f.angle + elapsed * f.angSpeed;
      const x = f.cx + Math.cos(ang) * f.rx;
      const z = f.cz + Math.sin(ang) * f.rz;
      const dirSign = f.angSpeed > 0 ? 1 : -1;
      const vx = -Math.sin(ang) * f.rx * dirSign;
      const vz = Math.cos(ang) * f.rz * dirSign;

      const bedY = getTerrainHeight(x, z);
      const safeMin = bedY + 0.36;
      const safeMax = waterLevel - 0.34;
      const rawY = f.baseY + Math.sin(elapsed * f.wobbleFreq + f.wobblePhase) * 0.14;
      const y = safeMin < safeMax ? clamp(rawY, safeMin, safeMax) : waterLevel - 0.55;

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(elapsed * 0.9 + f.wobblePhase) * 0.08);
      dummy.scale.setScalar(f.scale);
      dummy.updateMatrix();
      troutMesh.setMatrixAt(i, dummy.matrix);
    }
    troutMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < birdCount; i++) {
      const b = birdData[i];
      const ang = b.angle + elapsed * b.angSpeed * (0.9 + windStrength * 0.22);
      const x = b.cx + Math.cos(ang) * b.rx;
      const z = b.cz + Math.sin(ang) * b.rz;
      const dirSign = b.angSpeed > 0 ? 1 : -1;
      const vx = -Math.sin(ang) * b.rx * dirSign;
      const vz = Math.cos(ang) * b.rz * dirSign;
      const y = b.baseY + Math.sin(elapsed * 0.35 + b.bobPhase) * 1.9;
      const yaw = Math.atan2(vx, vz);
      const bank = dirSign * -0.28 + Math.sin(elapsed * 0.55 + b.bobPhase) * 0.08;

      dummy.position.set(x, y, z);
      dummy.rotation.set(Math.cos(elapsed * 0.35 + b.bobPhase) * -0.06, yaw, bank);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      birdMesh.setMatrixAt(i, dummy.matrix);
    }
    birdMesh.instanceMatrix.needsUpdate = true;

    // Atualiza deriva global sutil de vento no campo de pólen / vaga-lumes.
    const posArr = moteGeo.attributes.position.array;
    const windShift = Math.sin(elapsed * 0.22) * (0.5 + windStrength * 1.15);
    for (let i = 0; i < motesCount; i++) {
      posArr[i * 3] = moteBase[i * 3] + windShift * (0.4 + (i % 3) * 0.25);
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  function dispose() {
    for (const d of disposables) {
      d?.dispose?.();
    }
  }

  return {
    group,
    update,
    dispose,
  };
}
