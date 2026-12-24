import * as THREE from 'three';

// Shaders lineares HDR (sem tone mapping nem sRGB manual; OutputPass ou renderer cuidam da saída).

export const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;

void main() {
  vWorldDir = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vWorldDir;

uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uCloudTint;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uWindStrength;
uniform float uNightFactor;
uniform float uStarsIntensity;
uniform float uSunIntensity;
uniform float uCloudCoverage;
uniform float uIsEnvBake;

const float PI = 3.14159265359;

// Ruído determinístico leve e suave para nuvens, estrelas e Via Láctea.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p.zxy, p.yxz + 19.19);
  return fract(p.x * p.y * p.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 5; i++) {
    sum += amp * valueNoise(p);
    p = ROT * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.49;
  }
  return sum;
}

float fbmLow(vec2 p) {
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 3; i++) {
    sum += amp * valueNoise(p);
    p = ROT * p * 2.07 + vec2(9.4, 13.8);
    amp *= 0.48;
  }
  return sum;
}

// Fase Henyey-Greenstein para espalhamento Mie ao redor do sol/lua.
float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
}

// Projeção em camada esférica elevada para evitar distorção forte no horizonte.
vec2 projectCloudLayer(vec3 dir, float shellHeight) {
  float y = max(dir.y, 0.045);
  float r = 1.0;
  float h = shellHeight;
  float t = sqrt(r * r * y * y + 2.0 * r * h + h * h) - r * y;
  return (dir.xz * t) / max(h * 1.45, 0.01);
}

float cumulusDensity(vec2 uv, float coverage) {
  vec2 warp = vec2(
    fbmLow(uv * 0.65 + vec2(3.1, 7.4)),
    fbmLow(uv * 0.65 + vec2(11.3, 2.9))
  ) - 0.5;
  float n = fbm(uv + warp * 0.52);
  float billow = fbmLow(uv * 2.15 - warp * 0.35);
  float d = mix(n, billow, 0.24);
  return smoothstep(coverage, coverage + 0.34, d);
}

float cirrusDensity(vec2 uv) {
  vec2 stretched = vec2(uv.x * 0.52 + uv.y * 0.14, uv.y * 1.95 - uv.x * 0.28);
  vec2 w = vec2(fbmLow(stretched * 0.45), fbmLow(stretched * 0.45 + 6.2)) - 0.5;
  float n = fbm(stretched * 1.15 + w * 0.55);
  return smoothstep(0.56, 0.88, n) * smoothstep(0.32, 0.72, valueNoise(uv * 0.35 + 4.7));
}

vec3 sampleStars(vec3 dir, float time) {
  vec3 col = vec3(0.0);

  // Via Láctea inclinada atravessando a abóbada alpina.
  vec3 galDir = normalize(vec3(
    dir.x * 0.82 - dir.y * 0.45 + dir.z * 0.35,
    dir.x * 0.42 + dir.y * 0.88 + dir.z * 0.21,
    -dir.x * 0.39 - dir.y * 0.14 + dir.z * 0.91
  ));
  float band = exp(-galDir.y * galDir.y * 10.0);
  vec2 galUv = vec2(atan(galDir.z, galDir.x) * 2.4, galDir.y * 5.2);
  float dust = fbm(galUv * 1.8 + vec2(4.2, -1.7));
  float coreGlow = fbmLow(galUv * 0.75 + vec2(1.1, 2.3));
  float milky = band * smoothstep(0.28, 0.80, dust) * (0.48 + 0.90 * coreGlow);
  vec3 milkyCol = mix(vec3(0.16, 0.23, 0.42), vec3(0.36, 0.34, 0.50), coreGlow);
  col += milkyCol * milky * 0.36;

  // Duas camadas de estrelas nítidas com temperatura de cor e cintilação suave.
  for (int layer = 0; layer < 2; layer++) {
    float scale = (layer == 0) ? 132.0 : 258.0;
    vec3 p = dir * scale;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float rnd = hash31(cell + float(layer) * 71.3);
    float threshold = (layer == 0) ? 0.984 : 0.976;
    if (rnd > threshold) {
      vec3 offset = (vec3(
        hash31(cell + 13.1),
        hash31(cell + 29.7),
        hash31(cell + 53.9)
      ) - 0.5) * 0.60;
      float dist = length(f - offset);
      float size = mix(0.08, (layer == 0) ? 0.19 : 0.13, fract(rnd * 97.3));
      float spark = smoothstep(size, size * 0.14, dist);
      float twinkle = 0.82 + 0.18 * sin(time * (1.4 + fract(rnd * 43.1) * 2.8) + rnd * 120.0);
      float temp = fract(rnd * 31.7);
      vec3 starCol = mix(vec3(0.76, 0.87, 1.0), vec3(1.0, 0.95, 0.86), smoothstep(0.18, 0.72, temp));
      starCol = mix(starCol, vec3(1.0, 0.80, 0.60), smoothstep(0.82, 0.99, temp));
      float mag = pow((rnd - threshold) / (1.0 - threshold), 1.35);
      col += starCol * spark * twinkle * (0.42 + mag * (layer == 0 ? 2.8 : 1.4));
    }
  }

  return col;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 sunDir = normalize(uSunDirection);
  vec3 moonDir = normalize(uMoonDirection);
  float elev = clamp(dir.y, -1.0, 1.0);
  float up = max(elev, 0.0);

  // Gradiente atmosférico Rayleigh com faixa de transição suave no horizonte.
  float horizonBase = max(1.0 - up, 1e-4);
  float horizonCurve = pow(horizonBase, 2.35);
  vec3 midSky = mix(uSkyHorizon, uSkyZenith, 0.42);
  vec3 skyCol = mix(uSkyZenith, midSky, pow(horizonBase, 1.15));
  skyCol = mix(skyCol, uSkyHorizon, horizonCurve);

  // Realça levemente a pureza do azul alpino no zênite em dias claros.
  float sunElevFactor = clamp(sunDir.y * 2.4, 0.0, 1.0);
  float twilight = smoothstep(-0.08, 0.14, sunDir.y) * (1.0 - smoothstep(0.14, 0.52, sunDir.y));
  float dayFactor = 1.0 - uNightFactor;

  float sunCos = dot(dir, sunDir);
  float sunCosPos = max(sunCos, 0.0);
  float antiSunCos = max(-sunCos, 0.0);

  // Faixa de espalhamento quente no horizonte voltado para o sol (aurora/crepúsculo).
  float lowBand = exp(-up * 6.4);
  vec2 dirXZ = normalize(vec2(dir.x, dir.z) + vec2(1e-5, 0.0));
  vec2 sunXZ = normalize(vec2(sunDir.x, sunDir.z) + vec2(1e-5, 0.0));
  float sunAzimGlow = pow(max(dot(dirXZ, sunXZ), 1e-4), 3.0);
  vec3 scatterTint = mix(uSunColor, uSkyHorizon, 0.35);
  skyCol += scatterTint * lowBand * sunAzimGlow * (0.28 + 0.65 * twilight) * (0.35 + 0.65 * dayFactor);

  // Cinturão de Vênus sutil no lado oposto ao sol durante amanhecer/pôr do sol.
  float beltBand = smoothstep(0.0, 0.12, up) * exp(-abs(up - 0.13) * 14.0);
  skyCol += vec3(0.45, 0.25, 0.38) * beltBand * antiSunCos * twilight * 0.28;

  // Espalhamento Mie suave ao redor do sol diurno/crepuscular (apaga antes da lua surgir).
  // Mantém a manhã alpina cristalina (sem véu leitoso), preservando o brilho quente no amanhecer/pôr do sol.
  float mieBroad = hgPhase(sunCos, 0.76);
  float mieTight = hgPhase(sunCos, 0.95);
  float sunVis = smoothstep(-0.06, 0.06, sunDir.y) * (1.0 - smoothstep(0.46, 0.66, uNightFactor));
  float sunScale = clamp(uSunIntensity / 3.1, 0.15, 1.35);
  float morningMieTrim = mix(0.68, 1.0, twilight);
  skyCol += uSunColor * (mieBroad * 0.24 + mieTight * 0.15) * morningMieTrim * sunVis * sunScale * (0.68 + 0.42 * lowBand);

  // Disco solar mais fino/natural com borda suave e coroa contida para evitar véu e "bola" colada no reflexo.
  float sunDisc = smoothstep(0.99964, 0.99990, sunCos);
  float sunCorona = (pow(max(sunCosPos, 1e-4), 420.0) * 0.92 + pow(max(sunCosPos, 1e-4), 52.0) * 0.10) * morningMieTrim;
  float sunPeak = mix(5.4, 2.4, uIsEnvBake);
  float sunHorizonMask = smoothstep(-0.02, 0.03, dir.y);
  skyCol += uSunColor * (sunDisc * sunPeak + sunCorona * 0.95) * sunVis * sunHorizonMask * (0.6 + 0.4 * sunElevFactor);

  // Estrelas e Via Láctea antes das nuvens (visíveis já logo acima das selas de 10°).
  float starsMask = uStarsIntensity * smoothstep(0.04, 0.17, up);
  float moonCos = dot(dir, moonDir);
  float moonCosPos = max(moonCos, 0.0);
  if (starsMask > 0.005 && uIsEnvBake < 0.5) {
    float moonGlareBlock = 1.0 - smoothstep(0.94, 0.996, moonCos) * 0.80 * uNightFactor;
    skyCol += sampleStars(dir, uTime) * starsMask * moonGlareBlock;
  }

  // Disco lunar e halo suave somente à noite/crepúsculo tardio (zero sobreposição com o sol).
  float moonVis = smoothstep(0.58, 0.86, uNightFactor) * smoothstep(-0.03, 0.04, moonDir.y);
  if (moonVis > 0.005) {
    vec3 moonGlowCol = vec3(0.72, 0.84, 1.0);
    float moonHalo = pow(max(moonCosPos, 1e-4), 160.0) * 0.65 + pow(max(moonCosPos, 1e-4), 18.0) * 0.13;
    skyCol += moonGlowCol * moonHalo * moonVis * smoothstep(-0.02, 0.05, dir.y);

    float moonAngular = smoothstep(0.99908, 0.99938, moonCos);
    if (moonAngular > 0.001) {
      vec3 upRef = abs(moonDir.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 mRight = normalize(cross(upRef, moonDir));
      vec3 mUp = cross(moonDir, mRight);
      vec2 mUv = vec2(dot(dir - moonDir, mRight), dot(dir - moonDir, mUp)) / 0.043;
      float r2 = dot(mUv, mUv);
      float mz = sqrt(max(1.0 - r2, 0.0));
      vec3 mNormal = normalize(vec3(mUv, mz));
      float maria = fbmLow(mUv * 3.1 + vec2(2.4, 5.1));
      float albedo = mix(0.66, 1.0, smoothstep(0.28, 0.72, maria));
      float limb = pow(max(mz, 1e-4), 0.35);
      vec3 phaseLight = normalize(vec3(0.28, 0.18, 0.94));
      float phase = smoothstep(-0.08, 0.18, dot(mNormal, phaseLight));
      float moonPeak = mix(2.75, 1.55, uIsEnvBake);
      vec3 discCol = vec3(0.88, 0.93, 1.0) * albedo * limb * (0.08 + 0.92 * phase) * moonPeak;
      skyCol = mix(skyCol, discCol, moonAngular * moonVis * smoothstep(-0.01, 0.02, dir.y));
    }
  }

  // Nuvens em camadas (cumulus volumétrico + cirrus altos) com sombra direcional.
  if (dir.y > 0.005) {
    float horizonFade = smoothstep(0.012, 0.22, dir.y);
    float windSpeed = 0.008 + uWindStrength * 0.022;
    vec2 driftA = vec2(uTime * windSpeed * 1.15, -uTime * windSpeed * 0.42);
    vec2 driftB = vec2(uTime * windSpeed * 0.52, uTime * windSpeed * 0.24);

    // Direção de luz ativa para as nuvens (sol de dia, lua de noite).
    vec3 cloudLightDir = normalize(mix(sunDir, moonDir, smoothstep(0.55, 0.92, uNightFactor)));
    vec2 sunStep = normalize(cloudLightDir.xz + vec2(1e-5, 0.0)) * 0.19;
    float lightCos = max(dot(dir, cloudLightDir), 0.0);

    // 1. Cirrus altos e sedosos.
    vec2 cirrusUv = projectCloudLayer(dir, 0.48) * 1.35 + driftB;
    float cir = cirrusDensity(cirrusUv) * horizonFade * 0.52;
    if (cir > 0.005) {
      vec3 cirLit = mix(uCloudTint * (0.72 + 0.35 * dayFactor), uSunColor * 1.25, pow(max(lightCos, 1e-4), 5.0) * 0.65);
      skyCol = mix(skyCol, cirLit, cir * (1.0 - uNightFactor * 0.42));
    }

    // 2. Cumulus alpinos com duas amostras de auto-sombreamento e borda prateada.
    float effCoverage = mix(uCloudCoverage, uCloudCoverage + 0.07, uNightFactor);
    vec2 cumUv = projectCloudLayer(dir, 0.24) * 1.12 + driftA;
    float d = cumulusDensity(cumUv, effCoverage) * horizonFade;
    if (d > 0.004) {
      float dSun1 = cumulusDensity(cumUv + sunStep * 0.85, effCoverage);
      float dSun2 = cumulusDensity(cumUv + sunStep * 1.95, effCoverage);
      float opticalDepth = dSun1 * 0.9 + dSun2 * 0.65 + d * 0.32;
      float transmit = exp(-opticalDepth * 1.45);
      float heightShade = smoothstep(0.0, 0.65, transmit);

      // Base sombreada fria com luz ambiente do céu; topo iluminado quente.
      vec3 shadowTint = mix(
        mix(uSkyZenith * 0.82 + vec3(0.14, 0.17, 0.23), vec3(0.12, 0.15, 0.26), twilight * 0.75),
        vec3(0.05, 0.08, 0.14),
        uNightFactor
      );
      float lightBoost = mix(1.22, 0.78, uNightFactor);
      vec3 litColor = mix(uCloudTint * lightBoost, uSunColor * 1.35, 0.24 * dayFactor + 0.22 * twilight);

      // Silver/gold lining nas bordas finas viradas para o sol/lua.
      float silver = pow(max(lightCos, 1e-4), 6.0) * (1.0 - d * 0.65) * mix(1.45, 0.48, uNightFactor);
      vec3 cloudCol = mix(shadowTint, litColor, 0.28 + 0.72 * heightShade);
      cloudCol += mix(uSunColor, vec3(0.75, 0.85, 1.0), uNightFactor) * silver * 0.58;

      // Funde nuvens distantes suavemente na névoa atmosférica do horizonte.
      cloudCol = mix(uSkyHorizon * 0.98, cloudCol, smoothstep(0.02, 0.28, dir.y));
      float alpha = clamp(d * 0.92, 0.0, 0.94);
      skyCol = mix(skyCol, cloudCol, alpha);
    }
  }

  // Hemisfério inferior fundamentado em reflexo frio de lago/floresta para PMREM e reflexos.
  if (dir.y < 0.0) {
    float down = clamp(-dir.y * 3.2, 0.0, 1.0);
    vec3 groundBounce = mix(
      mix(uFogColor * 0.68, vec3(0.08, 0.17, 0.21), 0.58),
      vec3(0.055, 0.095, 0.165),
      uNightFactor
    );
    skyCol = mix(uSkyHorizon * 0.96, groundBounce, smoothstep(0.0, 1.0, down));
  }

  // Dither sub-LSB para eliminar banding em gradientes de crepúsculo/noite.
  float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 13.7) - 0.5) * 0.0022;
  skyCol = max(skyCol + dither, vec3(0.0));

  gl_FragColor = vec4(skyCol, 1.0);
}
`;

export function createSkyMaterial(initialUniforms = {}) {
  return new THREE.ShaderMaterial({
    name: 'AlpineSkyMaterial',
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
      uMoonDirection: { value: new THREE.Vector3(-0.2, 0.4, -0.9).normalize() },
      uSunColor: { value: new THREE.Color('#fff1d9') },
      uSkyZenith: { value: new THREE.Color('#1e5ba6') },
      uSkyHorizon: { value: new THREE.Color('#b8d7eb') },
      uCloudTint: { value: new THREE.Color('#fffaf0') },
      uFogColor: { value: new THREE.Color('#bdd2e0') },
      uTime: { value: 0 },
      uWindStrength: { value: 0.48 },
      uNightFactor: { value: 0.0 },
      uStarsIntensity: { value: 0.0 },
      uSunIntensity: { value: 3.35 },
      uCloudCoverage: { value: 0.50 },
      uIsEnvBake: { value: 0.0 },
      ...initialUniforms,
    },
  });
}

// Shafts volumétricos cônicos subaquáticos com cáusticas cintilantes e bordas macias.
export const GOD_RAY_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDirV;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDirV = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const GOD_RAY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDirV;

uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
uniform float uSeed;

void main() {
  // Suaviza topo (entrando na superfície) e base (dissolvendo na água profunda).
  float topFade = smoothstep(1.0, 0.88, vUv.y);
  float bottomFade = pow(max(vUv.y, 1e-4), 1.35);
  float vertical = topFade * bottomFade;

  // Cone suave de todos os ângulos: bordas cilíndricas desaparecem suavemente.
  float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDirV)));
  float edge = pow(max(ndotv, 1e-4), 1.15);

  float angle = vUv.x * 6.2831853;
  float streak = 0.68
    + 0.20 * sin(angle * 4.0 + uSeed * 6.1 + uTime * 0.55)
    + 0.12 * sin(angle * 9.0 - uTime * 0.9 + vUv.y * 4.2 + uSeed * 2.3);

  float intensity = vertical * edge * streak * uOpacity;
  gl_FragColor = vec4(uColor * intensity, intensity);
}
`;

// Partículas de micro-bolhas subindo sob a água com ondulação suave.
export const BUBBLE_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;
attribute float aSize;

uniform float uTime;
uniform float uWaterLevel;
uniform vec3 uCenterXZ;
uniform float uPixelRatio;

varying float vAlpha;

void main() {
  vec3 pos = position;
  float spanY = 4.6;
  float riseSpeed = 0.22 + fract(aSeed * 13.7) * 0.26;
  float cycleY = mod(pos.y + uTime * riseSpeed, spanY);
  pos.y = uWaterLevel - 0.14 - (spanY - cycleY);

  // Envolve horizontalmente em torno da câmera para sempre haver bolhas próximas.
  float halfSpan = 9.0;
  pos.x = uCenterXZ.x + mod(pos.x - uCenterXZ.x + halfSpan, halfSpan * 2.0) - halfSpan;
  pos.z = uCenterXZ.z + mod(pos.z - uCenterXZ.z + halfSpan, halfSpan * 2.0) - halfSpan;

  pos.x += sin(uTime * 1.35 + aSeed * 31.0 + cycleY * 1.8) * 0.16;
  pos.z += cos(uTime * 1.15 + aSeed * 47.0 + cycleY * 1.5) * 0.16;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = clamp((aSize * 28.0 * uPixelRatio) / max(-mvPosition.z, 0.4), 1.5, 18.0);

  float nearSurface = smoothstep(uWaterLevel - 0.04, uWaterLevel - 0.48, pos.y);
  float bottomFade = smoothstep(uWaterLevel - spanY - 0.1, uWaterLevel - spanY + 0.65, pos.y);
  vAlpha = nearSurface * bottomFade * (0.28 + 0.45 * fract(aSeed * 29.1));
}
`;

export const BUBBLE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying float vAlpha;
uniform vec3 uColor;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float rim = smoothstep(0.45, 0.88, r) * smoothstep(1.0, 0.82, r);
  float spec = smoothstep(0.36, 0.02, length(p - vec2(-0.32, 0.34)));
  float core = smoothstep(1.0, 0.0, r) * 0.18;
  float alpha = clamp((rim * 0.9 + spec * 0.85 + core) * vAlpha, 0.0, 0.92);
  vec3 col = mix(uColor, vec3(0.95, 1.0, 1.0), spec * 0.8 + rim * 0.35);
  gl_FragColor = vec4(col, alpha);
}
`;
