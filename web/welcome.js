const el = (id) => document.getElementById(id);
const choice = { myGrade:null, fontScale:1, startOnLogin:null, morningSong:true, region:null, only:'' };
let setup = { windows:false };
let step = 1;

function press(selector, attribute, value) {
  for (const button of document.querySelectorAll(selector)) button.setAttribute('aria-pressed', String(button.dataset[attribute] === String(value)));
}

const lastStep = 4;
function missing() {
  if (choice.only) return '';
  if (step === 1 && choice.myGrade === null) return '학교급·학년을 골라 주세요';
  if (step === 3 && setup.windows && choice.startOnLogin === null) return '시작 프로그램 여부를 골라 주세요';
  return '';
}

function render() {
  for (const section of document.querySelectorAll('[data-step]')) section.hidden = Number(section.dataset.step) !== step;
  for (const dot of document.querySelectorAll('[data-dot]')) dot.classList.toggle('on', Number(dot.dataset.dot) <= step);
  el('prev').hidden = step === 1 || Boolean(choice.only);
  el('next').textContent = choice.only ? (choice.region ? '저장' : '지역 없이 닫기') : step === lastStep ? '시작하기' : step === 2 && !choice.region ? '건너뛰기' : '다음';
  document.querySelector('.steps').hidden = Boolean(choice.only);
  const need = missing();
  el('next').disabled = Boolean(need);
  el('need').textContent = need;
}

window.lessonWelcome.setup((data) => {
  setup = data;
  choice.only = data.only === 'region' ? 'region' : '';
  choice.region = data.region ?? null;
  if (choice.only) step = 2;
  if (choice.region) el('region-state').textContent = `지금 지역: ${choice.region.label}`;
  document.documentElement.dataset.theme = data.theme;
  el('startup-block').hidden = !data.windows;
  el('portable-note').hidden = !data.portable;
  choice.fontScale = data.fontScale || 1;
  if (data.myGrade) choice.myGrade = data.myGrade;
  press('[data-scale]', 'scale', choice.fontScale);
  choice.morningSong = data.morningSong !== false;
  press('[data-morning]', 'morning', String(choice.morningSong));
  if (choice.myGrade !== null) press('[data-grade]', 'grade', choice.myGrade);
  render();
  document.querySelector('[data-grade]').focus();
});

for (const button of document.querySelectorAll('[data-grade]')) {
  button.addEventListener('click', () => { choice.myGrade = Number(button.dataset.grade); press('[data-grade]', 'grade', choice.myGrade); render(); });
}
for (const button of document.querySelectorAll('[data-scale]')) {
  button.addEventListener('click', () => { choice.fontScale = Number(button.dataset.scale); press('[data-scale]', 'scale', button.dataset.scale); });
}
for (const button of document.querySelectorAll('[data-startup]')) {
  button.addEventListener('click', () => { choice.startOnLogin = button.dataset.startup === 'true'; press('[data-startup]', 'startup', button.dataset.startup); render(); });
}
for (const button of document.querySelectorAll('[data-morning]')) {
  button.addEventListener('click', () => { choice.morningSong = button.dataset.morning === 'true'; press('[data-morning]', 'morning', button.dataset.morning); });
}
// 지역 찾기: 앱에 든 전국 시·군 목록에서 글자를 칠 때마다 바로 찾습니다('천', 'ㅊㅇ', '충남 천안' 모두 됨).
// 목록에 없는 작은 지명은 '찾기'를 누르면 공개 날씨 서비스(Open-Meteo) 지명 검색으로 한 번 더 찾습니다.
function pickRegion(region, button) {
  choice.region = { label:region.label, lat:region.lat, lon:region.lon };
  for (const other of el('region-list').children) other.setAttribute('aria-pressed', String(other === button));
  el('region-state').textContent = `고른 지역: ${region.label}`;
  render();
}
function showRegions(results, query, live) {
  if (results === null) { el('region-state').textContent = '인터넷 연결을 확인해 주세요. 나중에 로고 오른쪽 클릭 → 설정 → 날씨에서 고를 수 있어요.'; return []; }
  el('region-state').textContent = results.length ? '맞는 지역을 눌러 고르세요.'
    : live ? `‘${query}’에 맞는 시·군이 없어요. ‘찾기’를 누르면 읍·면 이름까지 찾아봐요.` : '찾지 못했어요. 시·군 이름으로 다시 적어 보세요.';
  const buttons = results.map((region) => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('strong');
    name.textContent = region.label;
    const detail = document.createElement('small');
    detail.textContent = region.detail;
    button.append(name, detail);
    button.setAttribute('aria-pressed', String(choice.region?.label === region.label));
    button.addEventListener('click', () => pickRegion(region, button));
    return button;
  });
  el('region-list').replaceChildren(...buttons);
  return buttons;
}
let regionTimer;
let regionAsk = 0;
el('region-query').addEventListener('input', () => {
  clearTimeout(regionTimer);
  const query = el('region-query').value.trim();
  if (!query) { el('region-list').replaceChildren(); el('region-state').textContent = ''; return; }
  regionTimer = setTimeout(async () => {
    const ask = ++regionAsk;
    const results = await window.lessonWelcome.regions(query, true);
    if (ask === regionAsk) showRegions(results, query, true);
  }, 120);
});
el('region-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearTimeout(regionTimer);
  const query = el('region-query').value.trim();
  if (!query) return;
  const ask = ++regionAsk;
  el('region-state').textContent = '찾는 중…';
  const results = await window.lessonWelcome.regions(query, false);
  if (ask !== regionAsk) return;
  const buttons = showRegions(results, query, false);
  // Enter를 누르면 맨 위 지역을 바로 고릅니다.
  if (results?.length) pickRegion(results[0], buttons[0]);
});
el('prev').addEventListener('click', () => { step = Math.max(1, step - 1); render(); });
el('next').addEventListener('click', () => {
  if (missing()) return;
  if (choice.only) { window.lessonWelcome.done(choice); return; }
  if (step < lastStep) { step += 1; render(); (step === 2 ? el('region-query') : el('next')).focus(); return; }
  window.lessonWelcome.done(choice);
});
render();
