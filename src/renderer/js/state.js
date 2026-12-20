// Состояние рендерера и применение настроек к DOM.
export const state = {
  settings: {},
  mode: 'empty', // empty | video | music
  queue: [],
  qIndex: -1,
  bootHwAccel: true
};

export function get(key) {
  return state.settings[key];
}

function applyThemeValues() {
  const s = state.settings;
  const root = document.documentElement;
  if (s.theme) root.dataset.theme = s.theme;
  if (s.motion) root.dataset.motion = s.motion;
  const style = root.style;
  if (typeof s.radius === 'number') style.setProperty('--radius', s.radius + 'px');
  if (typeof s.opacity === 'number') style.setProperty('--alpha', String(s.opacity));
  if (typeof s.blur === 'number') style.setProperty('--blur', s.blur + 'px');
  if (typeof s.margin === 'number') style.setProperty('--margin', s.margin + 'px');
}

function applyKey(key) {
  const themeKeys = ['theme', 'motion', 'radius', 'opacity', 'blur', 'margin'];
  if (themeKeys.includes(key)) applyThemeValues();
}

export async function loadSettings() {
  state.settings = await window.gp.settings.get();
  state.bootHwAccel = state.settings.hwAccel !== false;
  applyThemeValues();
}

export async function set(key, value) {
  const result = await window.gp.settings.set(key, value);
  if (result && result.ok) {
    state.settings[key] = value;
    applyKey(key);
  }
  return result;
}

// Локальный предпросмотр значения (для ползунков, без IPC на каждый input).
export function preview(key, value) {
  state.settings[key] = value;
  applyKey(key);
}

export function onSettingsChanged(cb) {
  return window.gp.settings.onChanged(({ key, value }) => {
    state.settings[key] = value;
    applyKey(key);
    cb(key, value);
  });
}
