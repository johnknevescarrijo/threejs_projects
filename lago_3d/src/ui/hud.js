// HUD minimalista em vidro translúcido para controle de câmeras, iluminação, clima e áudio.

import { CAMERA_PRESETS, TIME_PRESETS, TIME_PRESET_ORDER } from '../core/config.js';

function formatSolarHour(hour) {
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.round((wrapped - h) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createHud({ initialState, callbacks }) {
  const root = document.getElementById('hud-root');
  const cameraButtonsEl = document.getElementById('camera-buttons');
  const timeButtonsEl = document.getElementById('time-buttons');
  const presetTimeDrawerEl = document.getElementById('preset-time-drawer');
  const btnAudio = document.getElementById('btn-audio');
  const btnSettings = document.getElementById('btn-settings');
  const drawer = document.getElementById('settings-drawer');
  const sliderSunTime = document.getElementById('slider-sun-time');
  const valSunTime = document.getElementById('val-sun-time');
  const sliderWind = document.getElementById('slider-wind');
  const valWind = document.getElementById('val-wind');
  const sliderClarity = document.getElementById('slider-clarity');
  const valClarity = document.getElementById('val-clarity');
  const sliderMist = document.getElementById('slider-mist');
  const valMist = document.getElementById('val-mist');
  const qualityButtonsEl = document.getElementById('quality-buttons');
  const fpsEl = document.getElementById('hud-fps');
  const btnRippleDemo = document.getElementById('btn-ripple-demo');

  const cameraBtnMap = new Map();
  const timeBtnMap = new Map();
  const drawerTimeBtnMap = new Map();

  for (const preset of CAMERA_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.textContent = preset.label;
    btn.dataset.camera = preset.id;
    btn.addEventListener('click', () => {
      setActiveCamera(preset.id);
      callbacks.onCameraPreset?.(preset.id);
    });
    cameraButtonsEl.appendChild(btn);
    cameraBtnMap.set(preset.id, btn);
  }

  for (const id of TIME_PRESET_ORDER) {
    const preset = TIME_PRESETS[id];
    const barBtn = document.createElement('button');
    barBtn.type = 'button';
    barBtn.className = 'pill-btn';
    barBtn.textContent = preset.label;
    barBtn.dataset.time = id;
    barBtn.addEventListener('click', () => {
      setActiveTimePreset(id, preset.solarHour);
      callbacks.onTimePreset?.(id);
    });
    timeButtonsEl.appendChild(barBtn);
    timeBtnMap.set(id, barBtn);

    const drawBtn = document.createElement('button');
    drawBtn.type = 'button';
    drawBtn.textContent = preset.id === 'morning' ? 'Manhã' : preset.id === 'dawn' ? 'Alvorada' : preset.id === 'sunset' ? 'Poente' : 'Noite';
    drawBtn.dataset.time = id;
    drawBtn.addEventListener('click', () => {
      setActiveTimePreset(id, preset.solarHour);
      callbacks.onTimePreset?.(id);
    });
    presetTimeDrawerEl.appendChild(drawBtn);
    drawerTimeBtnMap.set(id, drawBtn);
  }

  function setActiveCamera(id) {
    for (const [k, btn] of cameraBtnMap) {
      btn.classList.toggle('active', k === id);
    }
  }

  function setActiveTimePreset(id, solarHour) {
    for (const [k, btn] of timeBtnMap) {
      btn.classList.toggle('active', k === id);
    }
    for (const [k, btn] of drawerTimeBtnMap) {
      btn.classList.toggle('active', k === id);
    }
    if (typeof solarHour === 'number') {
      sliderSunTime.value = String(solarHour);
      valSunTime.textContent = formatSolarHour(solarHour);
    }
  }

  function setActiveQuality(quality) {
    qualityButtonsEl.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quality === quality);
    });
  }

  function setAudioUI(enabled) {
    btnAudio.classList.toggle('is-active', enabled);
    const icon = btnAudio.querySelector('.chip-icon');
    if (icon) icon.textContent = enabled ? '🔊' : '🔇';
  }

  btnSettings.addEventListener('click', () => {
    const willOpen = drawer.hidden;
    drawer.hidden = !willOpen;
    btnSettings.setAttribute('aria-expanded', String(willOpen));
    btnSettings.classList.toggle('is-active', willOpen);
  });

  btnAudio.addEventListener('click', async () => {
    const active = await callbacks.onToggleAudio?.();
    setAudioUI(Boolean(active));
  });

  sliderSunTime.addEventListener('input', () => {
    const hour = parseFloat(sliderSunTime.value);
    valSunTime.textContent = formatSolarHour(hour);
    for (const btn of timeBtnMap.values()) btn.classList.remove('active');
    for (const btn of drawerTimeBtnMap.values()) btn.classList.remove('active');
    callbacks.onSolarHour?.(hour);
  });

  sliderWind.addEventListener('input', () => {
    const val = parseFloat(sliderWind.value);
    valWind.textContent = val.toFixed(2);
    callbacks.onWindChange?.(val);
  });

  sliderClarity.addEventListener('input', () => {
    const val = parseFloat(sliderClarity.value);
    valClarity.textContent = val.toFixed(2);
    callbacks.onClarityChange?.(val);
  });

  sliderMist.addEventListener('input', () => {
    const val = parseFloat(sliderMist.value);
    valMist.textContent = val.toFixed(2);
    callbacks.onMistChange?.(val);
  });

  qualityButtonsEl.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality;
      setActiveQuality(q);
      callbacks.onQualityChange?.(q);
    });
  });

  btnRippleDemo.addEventListener('click', () => {
    callbacks.onDemoRipple?.();
  });

  function onKeyDown(e) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'h' || e.key === 'H') {
      root.classList.toggle('hud-hidden');
    } else if (e.key >= '1' && e.key <= String(CAMERA_PRESETS.length)) {
      const preset = CAMERA_PRESETS[Number(e.key) - 1];
      setActiveCamera(preset.id);
      callbacks.onCameraPreset?.(preset.id);
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // Estado inicial
  setActiveCamera(initialState.cameraPreset);
  setActiveTimePreset(initialState.timePreset, initialState.solarHour);
  setActiveQuality(initialState.quality);
  sliderWind.value = String(initialState.windStrength);
  valWind.textContent = initialState.windStrength.toFixed(2);
  sliderClarity.value = String(initialState.waterClarity);
  valClarity.textContent = initialState.waterClarity.toFixed(2);
  sliderMist.value = String(initialState.mistLevel);
  valMist.textContent = initialState.mistLevel.toFixed(2);
  setAudioUI(Boolean(initialState.audioEnabled));

  return {
    setActiveCamera,
    setActiveTimePreset,
    setFps(fps) {
      fpsEl.textContent = `${Math.round(fps)} FPS`;
    },
    setVisible(visible) {
      root.classList.toggle('hud-hidden', !visible);
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
