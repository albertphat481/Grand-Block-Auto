const DEFAULTS = Object.freeze({
  forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft',
  handbrake: 'Space', horn: 'KeyH', enterExit: 'KeyF', camera: 'KeyV', map: 'KeyM',
  radio: 'KeyR', unstuck: 'KeyN', interact: 'KeyE', miniGame: 'KeyG', chat: 'KeyT', roster: 'Tab',
});
const ARROW_ALIASES = { ArrowUp: 'forward', ArrowDown: 'backward', ArrowLeft: 'left', ArrowRight: 'right' };
const STORAGE_KEY = 'gba-keymaps-v1';

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const merged = { ...DEFAULTS };
    for (const [action, code] of Object.entries(saved)) {
      if (action in DEFAULTS && typeof code === 'string' && code.length <= 32) merged[action] = code;
    }
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

export class KeymapManager {
  constructor() {
    this.defaults = { ...DEFAULTS };
    this.bindings = readSaved();
  }

  codeFor(action) { return this.bindings[action] || DEFAULTS[action]; }

  actionFor(code) {
    const mapped = Object.keys(this.bindings).find((action) => this.bindings[action] === code);
    return mapped || ARROW_ALIASES[code] || null;
  }

  set(action, code) {
    if (!(action in DEFAULTS) || !code || code === 'Escape') return false;
    const conflict = Object.keys(this.bindings).find((name) => name !== action && this.bindings[name] === code);
    if (conflict) this.bindings[conflict] = this.bindings[action];
    this.bindings[action] = code;
    this.save();
    return true;
  }

  reset() {
    this.bindings = { ...DEFAULTS };
    this.save();
  }

  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.bindings)); } catch { /* Storage can be disabled. */ }
  }
}

export const keymap = new KeymapManager();
export const KEYMAP_ACTIONS = [
  ['forward', 'Đi tới / tăng ga'], ['backward', 'Lùi / phanh'], ['left', 'Rẽ trái'], ['right', 'Rẽ phải'],
  ['sprint', 'Chạy nhanh / tăng tốc'], ['handbrake', 'Phanh tay / drift'], ['horn', 'Còi xe'],
  ['enterExit', 'Vào xe / xuống xe'], ['camera', 'Đổi góc nhìn'], ['map', 'Mở bản đồ'],
  ['radio', 'Đổi radio'], ['interact', 'Tương tác'], ['miniGame', 'Bắt đầu thử thách'],
];

export function formatKey(code) {
  const names = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab' };
  return names[code] || code.replace(/^Key/, '').replace(/^Digit/, '');
}

export function bindKeymapPanel(panel, resetButton) {
  if (!panel) return;
  let capturing = null;
  const render = () => {
    panel.replaceChildren();
    for (const [action, label] of KEYMAP_ACTIONS) {
      const row = document.createElement('label');
      row.className = 'keymap-row';
      const title = document.createElement('span');
      title.textContent = label;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.keyAction = action;
      button.textContent = capturing === action ? 'Nhấn phím…' : formatKey(keymap.codeFor(action));
      button.setAttribute('aria-label', `${label}: ${button.textContent}`);
      button.addEventListener('click', () => { capturing = action; render(); panel.querySelector(`[data-key-action="${action}"]`)?.focus(); });
      row.append(title, button);
      panel.append(row);
    }
  };
  panel.addEventListener('keydown', (event) => {
    if (!capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (keymap.set(capturing, event.code)) capturing = null;
    render();
  });
  resetButton?.addEventListener('click', () => { capturing = null; keymap.reset(); render(); });
  render();
}
