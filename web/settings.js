// 설정 창: 바꾼 값은 '저장'을 눌러야 적용합니다. 바뀐 것이 있을 때만 저장 단추가 켜집니다.
// (지역 고르기·눈 미리 보기·로고 숨기기 같은 단추는 누르면 바로 움직입니다.)
const el = (id) => document.getElementById(id);
const fields = [...document.querySelectorAll('[data-key]')];

let saved = null;          // 앱에 저장된 설정(마지막으로 받은 상태)
const draft = new Map();   // 저장하지 않은 바뀐 값: key → value ('categoryPref:이름' → 'first'|'hide'|'normal')
const label = (shortcut) => String(shortcut).replace(/Control/g, 'Ctrl');

function savedValue(key) {
  if (key.startsWith('categoryPref:')) return saved.categoryPrefs[key.slice(13)] ?? 'normal';
  if (key === 'menuLayout') return saved.menuLayout.map(({ id, show }) => `${show ? '' : '-'}${id}`).join(',');
  if (key === 'shortcut') return saved.shortcut;
  return saved.values[key];
}
function stage(key, value) {
  if (!saved) return;
  if (key === 'shortcut' && value === 'reset') value = 'Control+Alt+K';
  const same = key === 'shortcut' ? label(value) === saved.shortcut : String(savedValue(key)) === String(value);
  if (same) draft.delete(key); else draft.set(key, value);
  apply(saved, true);
}

// 교시 시간표 한 줄(저장 전에도 바로 보이게 창에서 계산)
function periodsText(v) {
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  let at = v.classStart;
  let lunch = '';
  for (let period = 1; period <= v.classCount; period++) {
    const end = at + v.classLength;
    if (period === v.lunchAfter && period < v.classCount) lunch = ` · 점심 ${clock(end)}~${clock(end + v.lunchLength)}`;
    if (period === v.classCount) return `1교시 ${clock(v.classStart)}${lunch} · ${v.classCount}교시 끝 ${clock(end)}`;
    at = end + (period === v.lunchAfter ? v.lunchLength : v.classRest);
  }
  return '';
}

// 저장한 상태 + 아직 저장하지 않은 값
function merged(state) {
  const out = { ...state, values:{ ...state.values }, categoryPrefs:{ ...state.categoryPrefs } };
  for (const [key, value] of draft) {
    if (key.startsWith('categoryPref:')) {
      if (value === 'normal') delete out.categoryPrefs[key.slice(13)]; else out.categoryPrefs[key.slice(13)] = value;
    } else if (key === 'menuLayout') {
      out.menuLayout = value.split(',').map((token) => ({ id:token.replace(/^-/, ''), show:!token.startsWith('-') }));
    } else if (key === 'shortcut') out.shortcut = label(value);
    else out.values[key] = value;
  }
  out.periods = periodsText(out.values);
  if (draft.size) out.shortcutError = '';
  return out;
}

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
  stage('menuLayout', next.map(({ id, show }) => `${show ? '' : '-'}${id}`).join(','));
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
      stage(`categoryPref:${name}`, next);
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
  stage('shortcut', [...mods, key].join('+'));
}, true);
el('shortcut-reset').addEventListener('click', () => stage('shortcut', 'reset'));

function apply(incoming, local = false) {
  if (!incoming) return;
  if (!local) saved = incoming;
  const state = merged(saved);
  renderSaveBar();
  document.documentElement.dataset.theme = state.theme;
  fill(el('morningHour'), state.options.morningHours);
  fill(el('morningMinute'), state.options.morningMinutes);
  fill(el('quietStart'), state.options.quietStarts);
  fill(el('quietEnd'), state.options.quietEnds);
  fill(el('fontScale'), state.options.fontScales);
  for (const key of ['classStart', 'classLength', 'classRest', 'lunchAfter', 'lunchLength', 'classCount']) fill(el(key), state.options[key]);
  fill(el('startView'), state.options.startViews);
  fill(el('colorTheme'), state.options.colorThemes);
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
    stage(field.dataset.key, value);
  });
}
for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => window.lessonSettings.action(button.dataset.action));
}
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !capturing) window.close();
  if (event.key === 's' && event.ctrlKey && draft.size) { event.preventDefault(); save(); }
});

// 저장 · 되돌리기
function renderSaveBar() {
  el('save').disabled = draft.size === 0;
  el('revert').disabled = draft.size === 0;
  el('save-state').textContent = draft.size ? `바뀐 설정 ${draft.size}개 · 저장해야 적용돼요` : '저장된 설정이에요';
  el('save-bar').classList.toggle('dirty', draft.size > 0);
}
function save() {
  const changes = [...draft];
  draft.clear();
  for (const [key, value] of changes) {
    if (key.startsWith('categoryPref:')) window.lessonSettings.set('categoryPref', `${key.slice(13)}|${value}`);
    else window.lessonSettings.set(key, value);
  }
  apply(saved, true);
  el('save-state').textContent = '저장했어요';
}
el('save').addEventListener('click', save);
el('revert').addEventListener('click', () => { draft.clear(); apply(saved, true); });
// 저장하지 않고 닫으려 하면 물어봅니다(앱이 '저장하지 않고 닫기 / 계속 고치기' 창을 띄움).
window.addEventListener('beforeunload', (event) => { if (draft.size) { event.preventDefault(); event.returnValue = false; } });
window.lessonSettings.changed(apply);
window.lessonSettings.state().then(apply);

// 1.7 기본 / 자세히: 처음엔 자주 쓰는 설정만 보이고, '자세히'를 누르면 모두 보여요(고른 것은 기억).
(() => {
  const top = el('more-settings');
  const bottom = el('more-settings-bottom');
  const count = document.querySelectorAll('.row.adv, section.adv .row, .link.adv').length;
  let all = false;
  try { all = localStorage.getItem('settings.showAll') === '1'; } catch { /* 저장소를 못 쓰면 기본만 */ }
  const show = (next, scroll) => {
    all = next;
    document.body.classList.toggle('show-all', all);
    top.textContent = all ? '간단히 ▴' : '자세히 ▾';
    top.setAttribute('aria-expanded', String(all));
    top.title = all ? '자주 쓰는 설정만 보기' : `설정 ${count}개 더 보기`;
    bottom.textContent = `자세한 설정 ${count}개 더 보기 ▾`;
    try { localStorage.setItem('settings.showAll', all ? '1' : '0'); } catch { /* 무시 */ }
    if (scroll) scroll.scrollIntoView({ block:'start', behavior:'smooth' });
  };
  top.addEventListener('click', () => show(!all));
  bottom.addEventListener('click', () => show(true, document.querySelector('main .adv')));
  show(all);
})();
