// 설정 창: 값을 바꾸면 그 자리에서 바로 적용합니다(저장 단추 없음).
const el = (id) => document.getElementById(id);
const fields = [...document.querySelectorAll('[data-key]')];

function fill(select, pairs) {
  if (select.options.length === pairs.length) return;
  select.replaceChildren(...pairs.map(([value, label]) => new Option(label, String(value))));
}

// data-needs="quiet&quietKind=periods" · "!quiet"
function needs(rule, values) {
  return rule.split('&').every((part) => {
    if (part.startsWith('!')) return !values[part.slice(1)];
    const [key, want] = part.split('=');
    return want === undefined ? Boolean(values[key]) : String(values[key]) === want;
  });
}

// 메뉴에 보일 것: 켜고 끄기 + 위아래로 옮기기
let layout = [];
function sendLayout(next) {
  layout = next;
  window.lessonSettings.set('menuLayout', next.map(({ id, show }) => `${show ? '' : '-'}${id}`).join(','));
}
function renderLayout(state) {
  layout = state.menuLayout;
  const names = new Map(state.options.menuParts);
  const box = el('menu-layout');
  const focused = document.activeElement?.dataset?.layout;
  box.replaceChildren(...layout.map(({ id, show }, index) => {
    const item = document.createElement('li');
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.role = 'switch';
    toggle.checked = show;
    toggle.id = `layout-${id}`;
    toggle.dataset.layout = `${id}:show`;
    toggle.addEventListener('change', () => sendLayout(layout.map((part) => part.id === id ? { ...part, show:toggle.checked } : part)));
    const label = document.createElement('label');
    label.htmlFor = toggle.id;
    label.textContent = names.get(id) ?? id;
    const move = (step) => {
      const next = [...layout];
      const [part] = next.splice(index, 1);
      next.splice(index + step, 0, part);
      sendLayout(next);
    };
    const up = Object.assign(document.createElement('button'), { type:'button', className:'arrow', textContent:'↑', disabled:index === 0 });
    up.setAttribute('aria-label', `${label.textContent} 위로`);
    up.dataset.layout = `${id}:up`;
    up.addEventListener('click', () => move(-1));
    const down = Object.assign(document.createElement('button'), { type:'button', className:'arrow', textContent:'↓', disabled:index === layout.length - 1 });
    down.setAttribute('aria-label', `${label.textContent} 아래로`);
    down.dataset.layout = `${id}:down`;
    down.addEventListener('click', () => move(1));
    item.append(label, up, down, toggle);
    return item;
  }));
  if (focused) box.querySelector(`[data-layout="${focused}"]`)?.focus();
}

// 좋아하는 분류: 보통 → 먼저 → 숨기기
const prefLabels = { first:'★ 먼저', hide:'숨김' };
function renderCategories(state) {
  const box = el('categories');
  const focused = document.activeElement?.dataset?.category;
  box.replaceChildren(...state.options.categories.map((name) => {
    const pref = state.categoryPrefs[name] ?? 'normal';
    const button = Object.assign(document.createElement('button'), { type:'button', className:`category ${pref}` });
    button.dataset.category = name;
    button.append(Object.assign(document.createElement('span'), { textContent:name }));
    if (prefLabels[pref]) button.append(Object.assign(document.createElement('small'), { textContent:prefLabels[pref] }));
    button.setAttribute('aria-label', `${name}: ${prefLabels[pref] ?? '보통'}`);
    button.addEventListener('click', () => {
      const next = pref === 'normal' ? 'first' : pref === 'first' ? 'hide' : 'normal';
      window.lessonSettings.set('categoryPref', `${name}|${next}`);
    });
    return button;
  }));
  if (focused) box.querySelector(`[data-category="${CSS.escape(focused)}"]`)?.focus();
}

// 단축키: 단추를 누르고 새 키 조합을 누릅니다.
let capturing = false;
const keyName = (event) => {
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(event.key)) return event.key;
  return '';
};
el('shortcut-button').addEventListener('click', () => {
  capturing = true;
  el('shortcut-button').textContent = '새 키를 누르세요…';
  el('shortcut-button').classList.add('capturing');
});
el('shortcut-button').addEventListener('blur', () => {
  if (!capturing) return;
  capturing = false;
  el('shortcut-button').classList.remove('capturing');
  window.lessonSettings.state().then(apply);
});
window.addEventListener('keydown', (event) => {
  if (!capturing) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.key === 'Escape') { el('shortcut-button').blur(); return; }
  const key = keyName(event);
  if (!key) return;
  const mods = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean);
  capturing = false;
  el('shortcut-button').classList.remove('capturing');
  window.lessonSettings.set('shortcut', [...mods, key].join('+'));
}, true);
el('shortcut-reset').addEventListener('click', () => window.lessonSettings.set('shortcut', 'reset'));

function apply(state) {
  if (!state) return;
  document.documentElement.dataset.theme = state.theme;
  fill(el('morningSong'), [['off', '끄기'], ...state.options.morningTimes]);
  fill(el('quietStart'), state.options.quietStarts);
  fill(el('quietEnd'), state.options.quietEnds);
  fill(el('fontScale'), state.options.fontScales);
  for (const key of ['classStart', 'classLength', 'classRest', 'lunchAfter', 'lunchLength', 'classCount']) fill(el(key), state.options[key]);
  fill(el('startView'), state.options.startViews);
  for (const field of fields) {
    const value = state.values[field.dataset.key];
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = String(value);
  }
  for (const row of document.querySelectorAll('[data-needs]')) row.hidden = !needs(row.dataset.needs, state.values);
  el('periods').textContent = state.periods;
  renderLayout(state);
  renderCategories(state);
  if (!capturing) el('shortcut-button').textContent = state.shortcut;
  for (const node of document.querySelectorAll('.shortcut-text')) node.textContent = state.shortcut;
  el('shortcut-hint').textContent = state.shortcutError || '단추를 누른 뒤 새 키를 눌러 주세요 (예: Ctrl+Alt+J). Esc는 취소.';
  el('shortcut-hint').classList.toggle('error', Boolean(state.shortcutError));
  el('start-section').hidden = state.values.startup === null;
  el('playerDisplay').disabled = state.screens < 2 && state.values.playerDisplay !== 'other';
  el('region-button').textContent = state.values.region ? `${state.values.region} · 바꾸기` : '고르기';
  el('logo-button').textContent = state.logoVisible ? '잠시 숨기기' : '다시 보이기';
  el('version').textContent = `수업서랍 ${state.version}`;
}

for (const field of fields) {
  field.addEventListener('change', () => {
    let value = field.type === 'checkbox' ? field.checked : field.value;
    if ('number' in field.dataset) value = Number(value);
    if (field.dataset.numberOr && value !== field.dataset.numberOr) value = Number(value);
    window.lessonSettings.set(field.dataset.key, value);
  });
}
for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => window.lessonSettings.action(button.dataset.action));
}
window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !capturing) window.close(); });
window.lessonSettings.changed(apply);
window.lessonSettings.state().then(apply);
