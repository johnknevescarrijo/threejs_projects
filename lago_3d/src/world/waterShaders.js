// Shaders GLSL da água alpina (saída linear HDR para EffectComposer — sem tone mapping/sRGB manual).
// Compatível com WebGL2 / Angle / SwiftShader (sem OES_texture_float_linear e sem palavras reservadas).

export const MAX_RIPPLES = 16;

export const WATER_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uWaterLevel;
uniform float uWorldSpan;
uniform float uHeightMapSize;
uniform float uWindStrength;
uniform mat4 uTextureMatrix;
uniform sampler2D uHeightMap;

// 4 componentes Gerstner idênticas a src/core/waveField.js:
// uWaveDirAmp[i] = vec4(dirX, dirZ, amplitude, steepness)
// uWaveParams[i] = vec4(k, omegaFactor, wavelength, 0.0)
uniform vec4 uWaveDirAmp[4];
uniform vec4 uWaveParams[4];

varying vec3 vWorldPos;
varying vec3 vFlatWorldPos;
varying vec3 vViewPos;
varying vec4 vScreenPos;
varying vec4 vMirrorCoord;

vec4 sampleHeightFieldV(vec2 worldXZ) {
  vec2 f = clamp((worldXZ / uWorldSpan + 0.5) * (uHeightMapSize - 1.0), vec2(0.0), vec2(uHeightMapSize - 1.001));
  vec2 i0 = floor(f);
  vec2 t = f - i0;
  float invRes = 1.0 / uHeightMapSize;
  vec4 s00 = texture2D(uHeightMap, (i0 + vec2(0.5, 0.5)) * invRes);
  vec4 s10 = texture2D(uHeightMap, (i0 + vec2(1.5, 0.5)) * invRes);
  vec4 s01 = texture2D(uHeightMap, (i0 + vec2(0.5, 1.5)) * invRes);
  vec4 s11 = texture2D(uHeightMap, (i0 + vec2(1.5, 1.5)) * invRes);
  return mix(mix(s00, s10, t.x), mix(s01, s11, t.x), t.y);
}

void main() {
  vec4 baseWorld = modelMatrix * vec4(position, 1.0);
  vec2 xz = baseWorld.xz;

  vec4 hf = sampleHeightFieldV(xz);
  float depth = hf.g;

  // Amortece deslocamento vertical/horizontal na praia rasa para não atravessar seixos secos.
  float shoreDamp = smoothstep(-0.04, 0.88, depth);
  float ampScale = (0.22 + uWindStrength * 0.95) * shoreDamp;
  float speedScale = 0.7 + uWindStrength * 0.55;

  float dispX = 0.0;
  float dispY = 0.0;
  float dispZ = 0.0;

  for (int i = 0; i < 4; i++) {
    vec4 da = uWaveDirAmp[i];
    vec4 wp = uWaveParams[i];
    float k = wp.x;
    float phase = k * (da.x * xz.x + da.y * xz.y) - wp.y * speedScale * uTime * k * 0.55;
    float a = da.z * ampScale;
    float s = sin(phase);
    float c = cos(phase);
    // Altura exata de sampleWaveHeight() + pinça horizontal Gerstner suave.
    dispY += s * a;
    float pinch = a * da.w * 0.42;
    dispX += da.x * c * pinch;
    dispZ += da.y * c * pinch;
  }

  vec3 flatPos = vec3(xz.x, uWaterLevel, xz.y);
  vec3 worldPos = vec3(xz.x + dispX, uWaterLevel + dispY, xz.y + dispZ);

  vec4 viewPos = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * viewPos;

  vWorldPos = worldPos;
  vFlatWorldPos = flatPos;
  vViewPos = viewPos.xyz;
  vScreenPos = gl_Position;
  vMirrorCoord = uTextureMatrix * vec4(flatPos, 1.0);
}
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uWaterLevel;
uniform float uWorldSpan;
uniform float uHeightMapSize;
uniform float uWindStrength;
uniform float uWaterClarity;
uniform float uWaterGlint;
uniform float uNightFactor;
uniform float uFogDensity;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uHasDepthTexture;
uniform vec2 uIsletCenter;
uniform vec2 uWaterfallPlunge;
uniform vec3 uCameraPos;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uWaterShallow;
uniform vec3 uWaterDeep;
uniform vec3 uFogColor;
uniform mat4 uTextureMatrix;

uniform sampler2D uHeightMap;
uniform sampler2D uReflectionMap;
uniform sampler2D uRefractionMap;
uniform sampler2D uRefractionDepth;

uniform vec4 uWaveDirAmp[4];
uniform vec4 uWaveParams[4];
// uRipples[i] = vec4(x, z, startTime, strength)
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform float uRippleRadii[${MAX_RIPPLES}];

varying vec3 vWorldPos;
varying vec3 vFlatWorldPos;
varying vec3 vViewPos;
varying vec4 vScreenPos;
varying vec4 vMirrorCoord;

const float PI = 3.14159265359;

// Ruído determinístico leve e contínuo para micro-ondas, lufadas de vento, espuma e cáusticas.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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

float fbm3(vec2 p) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += valueNoise(p) * amp;
    p = rot * p * 2.07 + vec2(11.3, -7.1);
    amp *= 0.5;
  }
  return sum;
}

vec4 sampleHeightField(vec2 worldXZ) {
  vec2 f = clamp((worldXZ / uWorldSpan + 0.5) * (uHeightMapSize - 1.0), vec2(0.0), vec2(uHeightMapSize - 1.001));
  vec2 i0 = floor(f);
  vec2 t = f - i0;
  float invRes = 1.0 / uHeightMapSize;
  vec4 s00 = texture2D(uHeightMap, (i0 + vec2(0.5, 0.5)) * invRes);
  vec4 s10 = texture2D(uHeightMap, (i0 + vec2(1.5, 0.5)) * invRes);
  vec4 s01 = texture2D(uHeightMap, (i0 + vec2(0.5, 1.5)) * invRes);
  vec4 s11 = texture2D(uHeightMap, (i0 + vec2(1.5, 1.5)) * invRes);
  return mix(mix(s00, s10, t.x), mix(s01, s11, t.x), t.y);
}

// Mesma fórmula de perspectiveDepthToViewZ em Three.js 0.188.0 (retorna viewZ negativo).
float linearizeDepth(float depthVal) {
  float viewZ = (uCameraNear * uCameraFar) / ((uCameraFar - uCameraNear) * depthVal - uCameraFar);
  return -viewZ;
}

// Gradiente analítico de micro-ondulações capilares (4 oitavas rotacionadas).
float capillaryHeight(vec2 p, float t) {
  mat2 r1 = mat2(0.84, -0.54, 0.54, 0.84);
  mat2 r2 = mat2(-0.62, -0.78, 0.78, -0.62);
  mat2 r3 = mat2(0.42, 0.91, -0.91, 0.42);
  float h = 0.0;
  h += (valueNoise(p * 0.48 + vec2(t * 0.28, t * 0.16)) - 0.5) * 0.48;
  h += (valueNoise(r1 * p * 1.13 + vec2(-t * 0.37, t * 0.24)) - 0.5) * 0.26;
  h += (valueNoise(r2 * p * 2.41 + vec2(t * 0.52, -t * 0.41)) - 0.5) * 0.14;
  h += (valueNoise(r3 * p * 4.85 + vec2(-t * 0.68, -t * 0.53)) - 0.5) * 0.07;
  return h;
}

// Rede orgânica de cáusticas (duas camadas interferentes com leve distorção).
float causticPattern(vec2 uv, float t) {
  vec2 p1 = uv * 1.05 + vec2(t * 0.22, -t * 0.15);
  vec2 p2 = mat2(0.76, -0.65, 0.65, 0.76) * uv * 1.42 + vec2(-t * 0.18, t * 0.24);
  float w1 = valueNoise(p1 * 1.6 + vec2(0.0, t * 0.12));
  float w2 = valueNoise(p2 * 1.5 - vec2(t * 0.11, 0.0));
  float c1 = abs(sin((p1.x + w1 * 1.8) * 3.1 + cos((p1.y - w2 * 1.6) * 2.9)));
  float c2 = abs(sin((p2.x - w2 * 1.7) * 3.3 + cos((p2.y + w1 * 1.5) * 3.0)));
  float web = pow(clamp(1.0 - min(c1, c2), 0.0, 1.0), 3.6);
  float glint = pow(clamp((1.0 - c1) * (1.0 - c2), 0.0, 1.0), 2.4);
  return web * 0.85 + glint * 1.15;
}

// Renda de espuma orgânica nas margens, rochas e base da cachoeira.
float foamLace(vec2 p, float t) {
  float n1 = fbm3(p * 1.35 + vec2(t * 0.12, -t * 0.08));
  float n2 = fbm3(p * 3.4 - vec2(t * 0.19, t * 0.14));
  float cell = abs(n2 - 0.5) * 2.0;
  float lace = smoothstep(0.14, 0.62, n1) * (1.0 - smoothstep(0.08, 0.42, cell));
  return clamp(lace * 1.35, 0.0, 1.0);
}

// Calcula normal combinada: ondas Gerstner + micro-ondas capilares com faixas espelhadas + ripples + cachoeira.
vec3 computeWaterNormal(vec2 xz, float depth, float camDist, out float gustMask, out float rippleFoam, out float boilMask) {
  float shoreDamp = smoothstep(-0.04, 0.85, depth);

  // Máscara lenta de rajadas/calmaria — preserva enseadas e sotavento da ilhota como espelhos!
  vec2 gustUv = xz * 0.042 + vec2(uTime * 0.018, -uTime * 0.011);
  float rawGust = fbm3(gustUv);
  float rawGust2 = valueNoise(xz * 0.095 - vec2(uTime * 0.024, uTime * 0.016));
  gustMask = smoothstep(0.28, 0.78, rawGust * 0.72 + rawGust2 * 0.28);

  // Abrigo natural perto da margem rasa e atrás da ilhota (efeito espelho alpino).
  float isletDist = length((xz - uIsletCenter) * vec2(0.85, 1.0));
  float isletLee = smoothstep(3.0, 16.0, isletDist);
  float coveShelter = smoothstep(0.15, 3.2, depth) * mix(0.45, 1.0, isletLee);
  float windCalm = mix(0.20, 1.0, gustMask) * mix(0.32, 1.0, coveShelter);
  // Atenuação anti-aliasing suave para distância longa.
  float distAA = smoothstep(160.0, 18.0, camDist);

  // Gradiente exato das 4 ondas Gerstner (escala reduzida nas zonas de espelho).
  float dHdx = 0.0;
  float dHdz = 0.0;
  float ampScale = (0.22 + uWindStrength * 0.95) * shoreDamp * mix(0.55, 1.0, windCalm);
  float speedScale = 0.7 + uWindStrength * 0.55;

  for (int i = 0; i < 4; i++) {
    vec4 da = uWaveDirAmp[i];
    vec4 wp = uWaveParams[i];
    float k = wp.x;
    float phase = k * (da.x * xz.x + da.y * xz.y) - wp.y * speedScale * uTime * k * 0.55;
    float deriv = cos(phase) * da.z * ampScale * k;
    dHdx += deriv * da.x;
    dHdz += deriv * da.y;
  }

  // Micro-ondulações capilares (diferença central compacta).
  float eps = 0.09;
  float capTime = uTime * (0.65 + uWindStrength * 0.85);
  float hC = capillaryHeight(xz, capTime);
  float hX = capillaryHeight(xz + vec2(eps, 0.0), capTime);
  float hZ = capillaryHeight(xz + vec2(0.0, eps), capTime);
  float capStrength = (0.042 + uWindStrength * 0.145) * windCalm * distAA * smoothstep(-0.02, 0.32, depth);
  dHdx += ((hX - hC) / eps) * capStrength;
  dHdz += ((hZ - hC) / eps) * capStrength;

  // Fervura contínua na bacia de queda da cachoeira.
  vec2 wfDelta = xz - uWaterfallPlunge;
  float wfDist = length(wfDelta);
  boilMask = 1.0 - smoothstep(1.2, 8.8, wfDist);
  if (boilMask > 0.002) {
    float boilAngle = wfDist * 2.6 - uTime * 3.8;
    vec2 radial = wfDelta / max(wfDist, 0.001);
    float boilWave = sin(boilAngle) * 0.42 + cos(wfDist * 5.2 - uTime * 6.1) * 0.25;
    dHdx += radial.x * boilWave * boilMask * 0.42;
    dHdz += radial.y * boilWave * boilMask * 0.42;
  }

  // Buffer circular de até 16 ondas concêntricas interativas (cliques, peixes, barco, cachoeira).
  rippleFoam = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 rp = uRipples[i];
    float strength = rp.w;
    if (strength <= 0.001) continue;
    float age = uTime - rp.z;
    if (age <= 0.0 || age > 6.5) continue;

    vec2 dVec = xz - rp.xy;
    float dist = length(dVec);
    float rFront = uRippleRadii[i] + age * 1.92;
    float band = dist - rFront;
    if (abs(band) > 3.2) continue;

    float env = exp(-band * band * 1.55) * exp(-age * 0.58) * (1.0 / (1.0 + dist * 0.12));
    float carrier = band * 8.8 - age * 3.4;
    float slope = cos(carrier) * 8.8 - sin(carrier) * (2.0 * band * 1.55);
    vec2 dir = dVec / max(dist, 0.001);
    float disp = slope * env * strength * 0.044;
    dHdx += dir.x * disp;
    dHdz += dir.y * disp;

    // Anel sutil de espuma apenas no início de respingos fortes (mantém ondas vítreas).
    float splashRing = exp(-band * band * 8.0) * max(sin(carrier), 0.0);
    rippleFoam += splashRing * (1.0 - smoothstep(0.0, 0.65, age)) * clamp(strength - 0.45, 0.0, 1.0) * 0.24;
  }

  return normalize(vec3(-dHdx, 1.0, -dHdz));
}

// Gradiente analítico do céu (usado apenas em bordas extremas de reflectionRT e janela de Snell).
vec3 evaluateSkyFallback(vec3 dir, vec3 sunDir) {
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(h, 0.52));
  float sunDot = max(dot(dir, sunDir), 0.0);
  float glow = pow(sunDot, 12.0) * 0.38 + pow(sunDot, 280.0) * mix(3.8, 1.4, uNightFactor);
  col += uSunColor * glow;
  return col;
}

// GGX microfacet specular (duplo lóbulo para brilho solar/lunar orgânico).
float ggxD(float NdotH, float alpha) {
  float a2 = alpha * alpha;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float smithG1(float NdotX, float k) {
  return NdotX / max(NdotX * (1.0 - k) + k, 0.0001);
}

void main() {
  vec2 screenUv = (vScreenPos.xy / max(vScreenPos.w, 0.0001)) * 0.5 + 0.5;
  vec3 toCam = uCameraPos - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.0001);
  vec3 sunDir = normalize(uSunDirection);

  vec4 hf = sampleHeightField(vWorldPos.xz);
  float heightDepth = hf.g;

  float gustMask = 0.0;
  float rippleFoam = 0.0;
  float boilMask = 0.0;
  vec3 N = computeWaterNormal(vWorldPos.xz, heightDepth, camDist, gustMask, rippleFoam, boilMask);

  // =========================================================================
  // MODO SUBAQUÁTICO (face inferior da água: Janela de Snell + TIR)
  // =========================================================================
  if (!gl_FrontFacing) {
    vec3 Nup = N;
    vec3 Ndown = -Nup;
    vec3 I = -V; // raio subindo da câmera até a superfície
    float rawCos = clamp(dot(I, Nup), 0.0, 1.0);
    float flatCos = clamp(I.y, 0.0, 1.0);
    float snellCos = mix(flatCos, rawCos, 0.58);
    // Ângulo crítico água->ar: sin(theta_c) = 1 / 1.333 => cos(theta_c) = 0.6612 (~48.6°).
    float snellWindow = smoothstep(0.54, 0.71, snellCos);

    vec2 snellUv = clamp(screenUv + Nup.xz * 0.075 * (0.28 + 0.72 * snellWindow), vec2(0.002), vec2(0.998));
    vec3 aboveTex = texture2D(uRefractionMap, snellUv).rgb;
    vec3 skyUp = evaluateSkyFallback(normalize(vec3(I.x * 0.85, max(I.y, 0.14), I.z * 0.85)), sunDir);
    vec3 aboveColor = mix(aboveTex, skyUp * 1.15, 0.38);
    aboveColor = max(aboveColor, skyUp * 0.42) * mix(vec3(0.92, 1.08, 1.16) * 1.28, vec3(0.55, 0.74, 0.95) * 0.88, uNightFactor);

    // Reflexão interna total (TIR) com contraste de ondas prateadas/esmeralda no teto líquido.
    vec3 tirDark = uWaterDeep * mix(0.62, 0.24, uNightFactor);
    vec3 tirBright = mix(uWaterShallow, vec3(0.28, 0.78, 0.82), 0.45) * mix(0.95, 0.32, uNightFactor);
    float tirWave = pow(clamp(0.52 + 0.48 * dot(Ndown, normalize(vec3(sunDir.x, -abs(sunDir.y) - 0.25, sunDir.z))), 0.0, 1.0), 2.4);
    float tirCrest = smoothstep(0.45, 0.92, tirWave);
    float sunGlow = pow(max(dot(I, sunDir), 0.0), 14.0) * mix(1.8, 0.65, uNightFactor);
    vec3 tirColor = mix(tirDark, tirBright, 0.22 + 0.78 * tirCrest) + uSunColor * sunGlow * 0.24;

    // Anel cáustico nítido no limite do ângulo crítico (~48.6°).
    float rimBand = smoothstep(0.50, 0.63, snellCos) * (1.0 - smoothstep(0.64, 0.78, snellCos));
    float rimCaustic = causticPattern(vWorldPos.xz * 0.55, uTime * 0.95);
    vec3 rimGlow = mix(uWaterShallow, vec3(0.86, 1.0, 1.0), 0.62) * rimBand * (0.45 + 0.75 * rimCaustic) * mix(0.92, 0.28, uNightFactor);

    vec3 underColor = mix(tirColor, aboveColor + uSunColor * sunGlow * 0.28, snellWindow) + rimGlow;

    // Janela de Snell atravessa melhor a água clara verticalmente do que o horizonte subaquático turvo.
    float fogScale = mix(0.72, 0.36, snellWindow);
    float effDist = camDist * fogScale;
    float fogF = 1.0 - exp(-uFogDensity * uFogDensity * effDist * effDist);
    underColor = mix(underColor, uFogColor, clamp(fogF, 0.0, 1.0));
    gl_FragColor = vec4(underColor, 1.0);
    return;
  }

  // =========================================================================
  // MODO ACIMA D'ÁGUA (refração + bleed guard, absorção, cáusticas, reflexão, GGX, espuma)
  // =========================================================================
  float surfaceLinearZ = -vViewPos.z;
  float rawDepthThick = max(heightDepth / max(abs(V.y), 0.20), 0.0);
  float baseSceneZ = surfaceLinearZ + rawDepthThick;

  if (uHasDepthTexture > 0.5) {
    float rawDepthSample = texture2D(uRefractionDepth, clamp(screenUv, vec2(0.001), vec2(0.999))).x;
    baseSceneZ = linearizeDepth(rawDepthSample);
    rawDepthThick = max(baseSceneZ - surfaceLinearZ, 0.0);
  }

  // Offset de refração suavizado perto das bordas da tela para evitar manchas/faixas laterais.
  float refrScreenTaper =
    smoothstep(0.0, 0.06, screenUv.x) *
    smoothstep(1.0, 0.94, screenUv.x) *
    smoothstep(0.0, 0.06, screenUv.y) *
    smoothstep(1.0, 0.94, screenUv.y);
  float refrStrength = 0.026 * clamp(rawDepthThick * 0.52, 0.0, 1.0) * smoothstep(130.0, 10.0, camDist) * refrScreenTaper;
  vec2 refrOffset = N.xz * refrStrength;
  vec2 refrUv = clamp(screenUv + refrOffset, vec2(0.002), vec2(0.998));

  float refrSceneZ = baseSceneZ;
  if (uHasDepthTexture > 0.5) {
    float testZ = linearizeDepth(texture2D(uRefractionDepth, refrUv).x);
    // Bleed guard: se o pixel deslocado estiver acima da água (rocha, píer, barco, margem), volta ao UV sem offset!
    if (testZ < surfaceLinearZ - 0.02) {
      refrUv = clamp(screenUv, vec2(0.002), vec2(0.998));
      refrOffset = vec2(0.0);
      refrSceneZ = baseSceneZ;
    } else {
      refrSceneZ = testZ;
    }
  } else {
    // Fallback analítico sem DepthTexture: evita vazar terra seca adjacente.
    vec2 approxWorld = vWorldPos.xz + N.xz * clamp(heightDepth, 0.0, 0.8) * 0.45;
    if (sampleHeightField(approxWorld).g < 0.0) {
      refrUv = clamp(screenUv, vec2(0.002), vec2(0.998));
      refrOffset = vec2(0.0);
    }
  }

  // Refração base + dispersão cromática muito sutil (sem halos arco-íris nas estacas).
  vec3 refractBase = texture2D(uRefractionMap, refrUv).rgb;
  vec3 refractRaw = texture2D(uRefractionMap, clamp(screenUv, vec2(0.002), vec2(0.998))).rgb;
  float chromaAmp = 0.032 * smoothstep(2.6, 0.25, rawDepthThick) * uWaterClarity;
  vec2 rUv = clamp(refrUv + refrOffset * chromaAmp, vec2(0.002), vec2(0.998));
  vec2 bUv = clamp(refrUv - refrOffset * chromaAmp, vec2(0.002), vec2(0.998));
  vec3 refractDisp = refractBase;
  if (uHasDepthTexture > 0.5 && chromaAmp > 0.005) {
    float rz = linearizeDepth(texture2D(uRefractionDepth, rUv).x);
    float bz = linearizeDepth(texture2D(uRefractionDepth, bUv).x);
    if (rz >= surfaceLinearZ - 0.02) refractDisp.r = texture2D(uRefractionMap, rUv).r;
    if (bz >= surfaceLinearZ - 0.02) refractDisp.b = texture2D(uRefractionMap, bUv).b;
  }

  // Combinação inteligente: espessura ótica pelo DepthTexture + batimetria analítica para distância.
  float opticalThick = max(heightDepth / max(abs(V.y), 0.22), 0.0);
  float contactDepth = max(heightDepth, 0.0);
  if (uHasDepthTexture > 0.5) {
    float depthTexThick = max(refrSceneZ - surfaceLinearZ, 0.0);
    float useTex = smoothstep(145.0, 22.0, camDist);
    opticalThick = mix(opticalThick, depthTexThick, useTex);
    // Profundidade de contato detecta rochas, estacas do píer e casco do barco com precisão sub-centimétrica!
    float vertFromTex = depthTexThick * clamp(abs(V.y) + 0.14, 0.24, 1.0);
    contactDepth = min(max(heightDepth, 0.0), mix(max(heightDepth, 0.0), vertFromTex, useTex));
  }
  opticalThick = clamp(opticalThick, 0.0, 32.0);

  // Cáusticas cromáticas animadas projetadas no fundo submerso visível.
  vec3 viewRay = -V;
  float causticReach = min(opticalThick, 7.5);
  vec2 floorXZ = vWorldPos.xz + viewRay.xz * causticReach * 0.55;
  float cR = causticPattern(floorXZ + vec2(0.035, 0.01), uTime * 1.15);
  float cG = causticPattern(floorXZ, uTime * 1.15);
  float cB = causticPattern(floorXZ - vec2(0.035, 0.01), uTime * 1.15);
  vec3 caustics = vec3(cR, cG, cB);
  float sunElev = max(sunDir.y, 0.0);
  float causticMask = smoothstep(0.03, 0.30, contactDepth) * (1.0 - smoothstep(1.8, 6.2, contactDepth));
  causticMask *= (0.35 + 0.65 * uWaterClarity) * mix(0.25 + 0.95 * sunElev, 0.22, uNightFactor);
  refractDisp += caustics * uSunColor * causticMask * 0.28;

  // Absorção espectral de Beer-Lambert + espalhamento esmeralda glacial.
  float turbidity = mix(1.72, 0.48, clamp(uWaterClarity, 0.0, 1.0));
  vec3 absorbCoeff = vec3(0.76, 0.25, 0.14) * turbidity;
  vec3 transmittance = exp(-absorbCoeff * opticalThick);

  float depthTintMix = 1.0 - exp(-opticalThick * (0.28 + 0.22 * (1.0 - uWaterClarity)));
  vec3 scatterTint = mix(uWaterShallow, uWaterDeep, clamp(depthTintMix, 0.0, 1.0));
  // Iluminação física do volume de água (sem brilho neon artificial à noite!).
  float skyLum = mix(0.28 + 0.72 * sunElev, 0.38, uNightFactor);
  vec3 volumeLight = mix(uSkyHorizon, uSunColor, 0.32) * 0.42 + uSkyZenith * 0.28;
  vec3 scatterColor = scatterTint * mix(vec3(0.55) + volumeLight * 0.95, vec3(0.32, 0.42, 0.56), uNightFactor) * skyLum;

  // Subsurface scattering (SSS) esmeralda translúcido em cristas voltadas contra o sol.
  vec3 sssLightDir = normalize(sunDir + N * 0.48);
  float sss = pow(clamp(dot(V, -sssLightDir), 0.0, 1.0), 4.2);
  float crestFactor = smoothstep(-0.02, 0.14, vWorldPos.y - uWaterLevel);
  vec3 sssColor = uWaterShallow * uSunColor * sss * (0.14 + 0.36 * crestFactor) * (1.0 - uNightFactor * 0.75) * (0.4 + 0.6 * uWaterClarity);

  vec3 underwaterLayer = refractDisp * transmittance + scatterColor * (1.0 - transmittance) + sssColor;

  // Reflexão planar real projetada via uTextureMatrix com distorção física de raio refletido.
  vec3 I = -V;
  vec3 reflFlat = reflect(I, vec3(0.0, 1.0, 0.0));
  float chopAmt = mix(0.26, 1.0, gustMask) * (0.35 + 0.65 * uWindStrength);
  vec3 nForRefl = normalize(mix(vec3(0.0, 1.0, 0.0), N, mix(0.52, 0.96, chopAmt)));
  vec3 reflPert = reflect(I, nForRefl);
  // Evita dobrar o raio refletido abaixo do plano da água (que está recortado pelo clipPlane).
  reflPert.y = max(reflPert.y, 0.008);
  reflFlat.y = max(reflFlat.y, 0.008);

  float projDist = clamp(camDist * 0.45, 2.5, 90.0);
  vec4 cFlat = uTextureMatrix * vec4(vFlatWorldPos + reflFlat * projDist, 1.0);
  vec4 cPert = uTextureMatrix * vec4(vFlatWorldPos + reflPert * projDist, 1.0);

  vec2 reflUvBase = vMirrorCoord.xy / max(vMirrorCoord.w, 0.0001);
  // Atenua distorção de reflexão perto das bordas da tela para preservar árvores/rochas sem manchas brancas.
  float reflBorderTaper =
    smoothstep(0.0, 0.09, reflUvBase.x) *
    smoothstep(1.0, 0.91, reflUvBase.x) *
    smoothstep(0.0, 0.08, reflUvBase.y) *
    smoothstep(1.0, 0.92, reflUvBase.y);
  vec2 reflDelta = vec2(0.0);
  if (cFlat.w > 0.1 && cPert.w > 0.1) {
    reflDelta = (cPert.xy / cPert.w) - (cFlat.xy / cFlat.w);
    // Limita deslocamento extremo perto da margem para reflexos sempre limpos.
    float deltaLen = length(reflDelta);
    float maxDelta = 0.062 * smoothstep(0.0, 0.55, max(contactDepth, 0.08));
    if (deltaLen > maxDelta && deltaLen > 0.0001) {
      reflDelta *= (maxDelta / deltaLen);
    }
    // Piso sutil de cintilação capilar na direção do disco solar/lunar (quebra o círculo rígido em reflexo líquido).
    float sunAlign = pow(clamp(dot(normalize(reflPert), sunDir), 0.0001, 1.0), 14.0);
    float shimT = uTime * (1.05 + uWindStrength * 0.85);
    float shimX = valueNoise(vWorldPos.xz * vec2(1.4, 3.8) + vec2(shimT * 0.45, -shimT * 0.35)) - 0.5;
    float shimY = valueNoise(vWorldPos.xz * vec2(2.6, 5.2) + vec2(-shimT * 0.32, shimT * 0.55)) - 0.5;
    float shimScale = (0.0028 + 0.0115 * sunAlign) * smoothstep(0.02, 0.35, max(contactDepth, 0.05));
    reflDelta += vec2(shimX * 0.55, shimY * 1.45) * shimScale;
    reflDelta *= reflBorderTaper;
  }

  vec2 reflUvClamped = clamp(reflUvBase + reflDelta, vec2(0.002), vec2(0.998));

  // Nitidez adaptativa: zonas calmas 1-tap tipo espelho; rajadas com leve micro-suavização de 3 taps.
  vec3 reflColor = texture2D(uReflectionMap, reflUvClamped).rgb;
  float blurSpan = 0.0018 * chopAmt * (1.0 - smoothstep(0.0, 12.0, camDist) * 0.35);
  if (blurSpan > 0.0005) {
    vec2 bOff = vec2(blurSpan, blurSpan * 0.65);
    vec3 r1 = texture2D(uReflectionMap, clamp(reflUvClamped + bOff, vec2(0.002), vec2(0.998))).rgb;
    vec3 r2 = texture2D(uReflectionMap, clamp(reflUvClamped - bOff, vec2(0.002), vec2(0.998))).rgb;
    reflColor = reflColor * 0.5 + (r1 + r2) * 0.25;
  }

  // Fallback escuro/neutro apenas se a coordenada projetada estiver atrás da mirrorCamera (elimina cortinas brancas laterais).
  vec3 edgeFallback = mix(uWaterDeep, uSkyHorizon * 0.36, clamp(reflPert.y, 0.0, 1.0)) * mix(0.62, 0.24, uNightFactor);
  reflColor = mix(edgeFallback, reflColor, step(0.05, vMirrorCoord.w));

  // Fresnel de Schlick (F0 = 0.02 físico da água).
  float NdotV = clamp(dot(N, V), 0.001, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
  // Preserva transparência cristalina na prateleira rasa quando olhada mais de cima.
  float shallowGlass = smoothstep(0.05, 0.65, contactDepth);
  fresnel *= mix(0.68, 1.0, mix(shallowGlass, 1.0, pow(1.0 - NdotV, 2.0)));

  vec3 waterColor = mix(underwaterLayer, reflColor, clamp(fresnel, 0.0, 0.96));

  // Especular microfaceta GGX solar/lunar quebrado por micro-ondulação (sem disco branco sólido na água).
  float spTime = uTime * (0.9 + uWindStrength * 0.9);
  float spDx = valueNoise(vWorldPos.xz * 2.8 + vec2(spTime * 0.7, -spTime * 0.4)) - 0.5;
  float spDz = valueNoise(vWorldPos.xz * 3.1 + vec2(-spTime * 0.5, spTime * 0.6)) - 0.5;
  vec3 Nspec = normalize(N + vec3(spDx, 0.0, spDz) * (0.048 + 0.075 * chopAmt));
  float NdotL = clamp(dot(Nspec, sunDir), 0.0, 1.0);
  if (NdotL > 0.001) {
    vec3 H = normalize(sunDir + V);
    float NdotH = clamp(dot(Nspec, H), 0.0, 1.0);
    float NdotVs = clamp(dot(Nspec, V), 0.001, 1.0);
    float VdotH = clamp(dot(V, H), 0.0, 1.0);
    float Fspec = 0.02 + 0.98 * pow(1.0 - VdotH, 5.0);

    float roughCore = mix(0.062, 0.145, chopAmt);
    float roughSheen = mix(0.18, 0.36, chopAmt);
    float aCore = roughCore * roughCore;
    float aSheen = roughSheen * roughSheen;
    float kCore = ((roughCore + 1.0) * (roughCore + 1.0)) * 0.125;
    float kSheen = ((roughSheen + 1.0) * (roughSheen + 1.0)) * 0.125;

    float Dcore = ggxD(NdotH, aCore);
    float Dsheen = ggxD(NdotH, aSheen);
    float Gcore = smithG1(NdotVs, kCore) * smithG1(NdotL, kCore);
    float Gsheen = smithG1(NdotVs, kSheen) * smithG1(NdotL, kSheen);

    float specCore = (Dcore * Gcore * Fspec) / max(4.0 * NdotVs, 0.001);
    float specSheen = (Dsheen * Gsheen * Fspec) / max(4.0 * NdotVs, 0.001);
    float glintVal = min(specCore * 0.11 + specSheen * 0.095, 2.05) * uWaterGlint;
    waterColor += uSunColor * glintVal * (0.28 + 0.72 * NdotL);
  }

  // Espuma delicada e rendada (sem faixa branca sólida no casco do barco ou colares grossos nas estacas).
  float lapWave = sin(uTime * 1.9 + vWorldPos.x * 0.45 + vWorldPos.z * 0.35) * 0.014;
  float shoreBand = 1.0 - smoothstep(0.0, 0.085 + lapWave, contactDepth);
  float lace = foamLace(vWorldPos.xz * 1.35, uTime);
  float laceMask = smoothstep(0.28, 0.78, lace);
  float shoreFoam = clamp(shoreBand * laceMask * 0.52, 0.0, 0.56);
  shoreFoam *= smoothstep(-0.015, 0.02, heightDepth + 0.03);

  // Espuma turbulenta em redemoinho sob a queda da cachoeira.
  float wfDist = length(vWorldPos.xz - uWaterfallPlunge);
  vec2 wfUv = (vWorldPos.xz - uWaterfallPlunge) * 0.85;
  float swirl = fbm3(wfUv + vec2(sin(uTime * 0.8) * 0.6, cos(uTime * 0.7) * 0.6));
  float wfCore = (1.0 - smoothstep(0.8, 3.6, wfDist)) * 0.86;
  float wfOuter = (1.0 - smoothstep(2.0, 6.4, wfDist)) * smoothstep(0.30, 0.74, swirl + lace * 0.38) * 0.72;
  float waterfallFoam = clamp(wfCore + wfOuter + boilMask * 0.20 * lace, 0.0, 0.86);

  float totalFoam = clamp(max(shoreFoam, waterfallFoam) + rippleFoam * (0.35 + lace * 0.55), 0.0, 0.86);
  vec3 foamLight = mix(uSkyHorizon * 0.75 + uSkyZenith * 0.28, uSunColor * (0.45 + 0.85 * sunElev) + uSkyHorizon * 0.42, 0.68);
  vec3 foamColor = vec3(0.92, 0.96, 1.0) * foamLight * mix(0.88, 0.34, uNightFactor);
  waterColor = mix(waterColor, foamColor, totalFoam);

  // Transição sub-pixel invisível na linha d'água (sem aresta dura de polígono).
  float shoreAlpha = smoothstep(-0.015, 0.045, contactDepth);
  vec3 finalColor = mix(refractRaw, waterColor, shoreAlpha);

  // Neblina atmosférica exponencial (FogExp2 idêntica à cena).
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
  finalColor = mix(finalColor, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(finalColor, 1.0);
}
`;
