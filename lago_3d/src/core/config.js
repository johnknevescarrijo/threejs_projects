// Configuração central e fonte única de verdade da cena Lago Alpino.
// Todos os módulos de terreno, água, vegetação, props e câmera leem daqui.

export const WORLD_SEED = 20261224;
export const WATER_LEVEL = 0.0;

// Dimensões do mapa (em metros, +Y para cima, -Z para o norte/montanhas).
export const TERRAIN_SIZE = 320;
export const OUTER_TERRAIN_SIZE = 960;
export const HEIGHTMAP_RESOLUTION = 256;
export const HEIGHTMAP_WORLD_SPAN = 180; // cobre x,z in [-90, +90] com alta precisão para a água

export const LAKE_CENTER = { x: 0, z: -4 };

export const ISLET_CONFIG = {
  x: -16.5,
  z: -11.5,
  rx: 7.4,
  rz: 5.1,
  rotation: 0.34,
  height: 2.95,
};

// Caminho do riacho/cachoeira vindo do flanco noroeste até a enseada norte-oeste.
export const WATERFALL_CONFIG = {
  top: { x: -45.5, y: 16.4, z: -56.0 },
  lip: { x: -36.5, y: 6.4, z: -41.5 },
  plunge: { x: -29.2, y: 0.0, z: -30.5 },
  widthTop: 3.1,
  widthBottom: 5.0,
};

// Píer de cedro partindo da margem sudeste em direção ao centro do lago.
export const DOCK_CONFIG = {
  anchorX: 16.5,
  anchorZ: 30.2,
  dirX: -0.34, // normalizado em runtime no helper
  dirZ: -0.94,
  length: 14.2,
  width: 2.5,
  deckY: 0.68,
  pilingDepth: 2.8,
};

// Barco a remo amarrado ao lado oeste da ponta do píer.
export const BOAT_CONFIG = {
  x: 8.2,
  z: 17.6,
  yaw: 0.52,
  length: 4.35,
  beam: 1.48,
};

// Cabana rústica alpina na península nordeste.
export const CABIN_CONFIG = {
  x: 36.2,
  z: -16.8,
  yaw: -2.22, // frente voltada para o lago/píer
  foundationRadius: 5.6,
};

export const TIME_PRESETS = {
  dawn: {
    id: 'dawn',
    label: 'Amanhecer',
    solarHour: 6.35,
    sunElevationDeg: 11.5,
    sunAzimuthDeg: 244, // sol baixo nascendo a leste-nordeste atrás das cristas
    sunColor: '#ffb57d',
    sunIntensity: 2.55,
    hemiSky: '#8ca9d6',
    hemiGround: '#3e332b',
    hemiIntensity: 0.78,
    ambientColor: '#6f7ca6',
    ambientIntensity: 0.24,
    fogColor: '#cfafa3',
    fogDensity: 0.0044,
    exposure: 1.02,
    waterShallow: '#3d8f86',
    waterDeep: '#0d293a',
    waterGlint: 1.25,
    nightFactor: 0.18,
    mistOpacity: 0.92,
    bloomStrength: 0.28,
    bloomThreshold: 0.9,
    cloudTint: '#ffcfb0',
    skyZenith: '#284a85',
    skyHorizon: '#f2b192',
    starsIntensity: 0.12,
  },
  morning: {
    id: 'morning',
    label: 'Manhã Alpina',
    solarHour: 9.5,
    sunElevationDeg: 25.5,
    sunAzimuthDeg: 106, // desloca o brilho solar para fora da crista da cabana, esculpindo relevo lateral
    sunColor: '#fff1d9',
    sunIntensity: 3.35,
    hemiSky: '#87bfff',
    hemiGround: '#4a4e42',
    hemiIntensity: 0.92,
    ambientColor: '#7ea6cc',
    ambientIntensity: 0.22,
    fogColor: '#bdd2e0',
    fogDensity: 0.0029,
    exposure: 1.0,
    waterShallow: '#2da59e',
    waterDeep: '#0a334a',
    waterGlint: 1.12,
    nightFactor: 0.0,
    mistOpacity: 0.56,
    bloomStrength: 0.19,
    bloomThreshold: 0.96,
    cloudTint: '#fffaf0',
    skyZenith: '#1e5ba6',
    skyHorizon: '#b8d7eb',
    starsIntensity: 0.0,
  },
  sunset: {
    id: 'sunset',
    label: 'Pôr do Sol',
    solarHour: 18.25,
    sunElevationDeg: 9.2,
    sunAzimuthDeg: 202, // sol quase de frente atrás dos picos — trilha dourada no lago!
    sunColor: '#ff964d',
    sunIntensity: 2.95,
    hemiSky: '#7d6ea3',
    hemiGround: '#3d2a22',
    hemiIntensity: 0.68,
    ambientColor: '#6b5978',
    ambientIntensity: 0.24,
    fogColor: '#b57f7a',
    fogDensity: 0.0038,
    exposure: 1.05,
    waterShallow: '#397b7f',
    waterDeep: '#0b2236',
    waterGlint: 1.55,
    nightFactor: 0.42,
    mistOpacity: 0.66,
    bloomStrength: 0.34,
    bloomThreshold: 0.86,
    cloudTint: '#ffb282',
    skyZenith: '#1e2c5c',
    skyHorizon: '#eb8f62',
    starsIntensity: 0.28,
  },
  night: {
    id: 'night',
    label: 'Noite de Lua',
    solarHour: 22.8,
    sunElevationDeg: 20.5,
    sunAzimuthDeg: 186, // lua brilhando acima da sela dos picos e refletindo no espelho do lago
    sunColor: '#c4dcff',
    sunIntensity: 1.48,
    hemiSky: '#3b6099',
    hemiGround: '#1a2738',
    hemiIntensity: 0.88,
    ambientColor: '#2d466e',
    ambientIntensity: 0.56,
    fogColor: '#1a2c47',
    fogDensity: 0.0031,
    exposure: 1.18,
    waterShallow: '#1b5f70',
    waterDeep: '#091f36',
    waterGlint: 1.1,
    nightFactor: 1.0,
    mistOpacity: 0.36,
    bloomStrength: 0.28,
    bloomThreshold: 0.96,
    cloudTint: '#6c8ab8',
    skyZenith: '#0a162e',
    skyHorizon: '#233c63',
    starsIntensity: 1.0,
  },
};

export const TIME_PRESET_ORDER = ['dawn', 'morning', 'sunset', 'night'];

export const CAMERA_PRESETS = [
  {
    id: 'pier',
    label: 'Vista do Píer',
    position: [-7.2, 2.85, 34.0],
    target: [3.4, 5.4, -16.0],
    fov: 52,
  },
  {
    id: 'shore',
    label: 'Margem Rasa',
    position: [-11.5, 1.35, 25.0],
    target: [1.0, 3.8, -12.0],
    fov: 49,
  },
  {
    id: 'aerial',
    label: 'Panorama',
    position: [32.0, 30.0, 60.0],
    target: [-4.0, 2.0, -14.0],
    fov: 48,
  },
  {
    id: 'waterfall',
    label: 'Cachoeira',
    position: [-8.5, 3.8, -19.0],
    target: [-33.0, 5.8, -40.0],
    fov: 49,
  },
  {
    id: 'underwater',
    label: 'Subaquático',
    position: [4.8, -1.75, 13.8],
    target: [10.6, 0.95, 19.6],
    fov: 58,
  },
];

export const QUALITY_LEVELS = {
  low: {
    id: 'low',
    pixelRatioCap: 1.0,
    reflectionSize: 256,
    refractionSize: 256,
    shadowMapSize: 1024,
    waterSegments: 96,
    bloomEnabled: false,
    treeDensity: 0.55,
    pebbleDensity: 0.5,
  },
  medium: {
    id: 'medium',
    pixelRatioCap: 1.5,
    reflectionSize: 512,
    refractionSize: 512,
    shadowMapSize: 2048,
    waterSegments: 144,
    bloomEnabled: true,
    treeDensity: 0.8,
    pebbleDensity: 0.78,
  },
  high: {
    id: 'high',
    pixelRatioCap: 2.0,
    reflectionSize: 768,
    refractionSize: 768,
    shadowMapSize: 2048,
    waterSegments: 192,
    bloomEnabled: true,
    treeDensity: 1.0,
    pebbleDensity: 1.0,
  },
};

export const INITIAL_STATE = {
  timePreset: 'morning',
  solarHour: TIME_PRESETS.morning.solarHour,
  windStrength: 0.48,
  waterClarity: 0.72,
  mistLevel: 0.55,
  quality: 'high',
  cameraPreset: 'pier',
  audioEnabled: false,
};

export function getDockBasis() {
  const len = Math.hypot(DOCK_CONFIG.dirX, DOCK_CONFIG.dirZ) || 1;
  const fx = DOCK_CONFIG.dirX / len;
  const fz = DOCK_CONFIG.dirZ / len;
  // Vetor lateral direito (fx, 0, fz) x (0, 1, 0) = (-fz, 0, fx)
  const rx = -fz;
  const rz = fx;
  return { fx, fz, rx, rz };
}

export function getSunDirectionFromAngles(elevationDeg, azimuthDeg) {
  const elev = (elevationDeg * Math.PI) / 180;
  const azim = (azimuthDeg * Math.PI) / 180;
  const cosE = Math.cos(elev);
  return {
    x: Math.sin(azim) * cosE,
    y: Math.sin(elev),
    z: Math.cos(azim) * cosE,
  };
}
