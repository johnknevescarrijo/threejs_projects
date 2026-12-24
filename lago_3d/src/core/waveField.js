// Definição matemática compartilhada das ondas Gerstner (usada no shader da água e na flutuação do barco/vitórias-régias).

export const WAVE_COMPONENTS = [
  // { dirX, dirZ, amplitude, wavelength, steepness, speed }
  { dirX: 0.78, dirZ: 0.62, amplitude: 0.042, wavelength: 7.4, steepness: 0.24, speed: 1.05 },
  { dirX: -0.46, dirZ: 0.88, amplitude: 0.028, wavelength: 4.9, steepness: 0.22, speed: 1.24 },
  { dirX: 0.94, dirZ: -0.34, amplitude: 0.017, wavelength: 3.1, steepness: 0.18, speed: 1.48 },
  { dirX: -0.82, dirZ: -0.57, amplitude: 0.012, wavelength: 2.05, steepness: 0.16, speed: 1.72 },
];

export function sampleWaveHeight(x, z, time, windStrength = 0.48) {
  const ampScale = 0.22 + windStrength * 0.95;
  let y = 0;
  for (let i = 0; i < WAVE_COMPONENTS.length; i++) {
    const w = WAVE_COMPONENTS[i];
    const k = (Math.PI * 2) / w.wavelength;
    const phase = k * (w.dirX * x + w.dirZ * z) - w.speed * (0.7 + windStrength * 0.55) * time * k * 0.55;
    y += Math.sin(phase) * w.amplitude * ampScale;
  }
  return y;
}

export function sampleWaveNormal(x, z, time, windStrength = 0.48, eps = 0.22) {
  const hL = sampleWaveHeight(x - eps, z, time, windStrength);
  const hR = sampleWaveHeight(x + eps, z, time, windStrength);
  const hD = sampleWaveHeight(x, z - eps, time, windStrength);
  const hU = sampleWaveHeight(x, z + eps, time, windStrength);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const inv = 1.0 / (Math.hypot(nx, ny, nz) || 1);
  return { x: nx * inv, y: ny * inv, z: nz * inv };
}
