// 설정 창: 값을 바꾸면 그 자리에서 바로 적용합니다(저장 단추 없음).
const el = (id) => document.getElementById(id);
const fields = [...document.querySelectorAll('[data-key]')];

function fill(select, pairs) {
  if (select.options.length === pairs.length) return;
  select.replaceChildren(...pairs.map(([value, label]) => new Option(label, String(value))));
}

function apply(state) {
  if (!state) return;
  document.documentElement.dataset.theme = state.theme;
  fill(el('morningSong'), [['off', '끄기'], ...state.options.morningTimes]);
  fill(el('quietStart'), state.options.quietStarts);
  fill(el('quietEnd'), state.options.quietEnds);
  fill(el('fontScale'), state.options.fontScales);
  for (const field of fields) {
    const value = state.values[field.dataset.key];
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = String(value);
  }
  for (const row of document.querySelectorAll('[data-needs]')) row.hidden = !state.values[row.dataset.needs];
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
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.close(); });
window.lessonSettings.changed(apply);
window.lessonSettings.state().then(apply);
