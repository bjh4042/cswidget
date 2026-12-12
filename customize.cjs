// 사용자 맞춤 설정(1.3.0): 수업 시간표·좋아하는 분류·메뉴 순서·시작 화면·단축키.
// 화면 없이 계산만 하는 함수들이라 테스트에서 바로 씁니다.
const { koreaMinutes, clockLabel } = require('./desktop-records.cjs');

// ── 6번: 수업 시간엔 조용히 — 교시 시간표 ─────────────────────────
const timetableDefaults = { start:540, length:40, rest:10, lunchAfter:4, lunch:50, count:6 };
const timetableChoices = {
  start:[500, 510, 520, 530, 540, 550],
  length:[40, 45, 50],
  rest:[5, 10, 15],
  lunchAfter:[3, 4, 5],
  lunch:[40, 50, 60, 70],
  count:[4, 5, 6, 7]
};

function cleanTimetable(value) {
  const out = { ...timetableDefaults };
  for (const key of Object.keys(timetableDefaults)) {
    const number = Number(value?.[key]);
    if (timetableChoices[key].includes(number)) out[key] = number;
  }
  return out;
}

// [{ period, start, end }] 분 단위(하루 0시부터)
function classPeriods(timetable) {
  const table = cleanTimetable(timetable);
  const periods = [];
  let clock = table.start;
  for (let period = 1; period <= table.count; period++) {
    periods.push({ period, start:clock, end:clock + table.length });
    clock += table.length + (period === table.lunchAfter ? table.lunch : table.rest);
  }
  return periods;
}

function periodsLabel(timetable) {
  const periods = classPeriods(timetable);
  const table = cleanTimetable(timetable);
  const lunch = periods[table.lunchAfter - 1];
  const parts = [`1교시 ${clockLabel(periods[0].start)}`, `${periods.length}교시 끝 ${clockLabel(periods.at(-1).end)}`];
  if (lunch && table.lunchAfter < periods.length) parts.splice(1, 0, `점심 ${clockLabel(lunch.end)}~${clockLabel(lunch.end + table.lunch)}`);
  return parts.join(' · ');
}

// 평일 수업 중이면 그 교시, 아니면 null(쉬는 시간·점심·주말은 알림 허용)
function classNow(now, timetable) {
  const day = new Date(now.getTime() + 9 * 3600000).getUTCDay();
  if (day === 0 || day === 6) return null;
  const minute = koreaMinutes(now);
  return classPeriods(timetable).find(({ start, end }) => minute >= start && minute < end) ?? null;
}

// ── 9번: 좋아하는 분류는 먼저, 숨긴 분류는 빼기 ──────────────────────
function cleanCategoryPrefs(value, names) {
  const out = {};
  for (const [name, pref] of Object.entries(value ?? {})) {
    if ((!names || names.includes(name)) && (pref === 'first' || pref === 'hide')) out[name] = pref;
  }
  return out;
}

function hiddenByPrefs(item, prefs) {
  return Boolean(item?.blogCategory) && prefs[item.blogCategory] === 'hide';
}

// boost=true면 좋아하는 분류를 앞으로(같은 묶음 안의 순서는 그대로)
function applyCategoryPrefs(list, prefs, boost = false) {
  if (!prefs || !Object.keys(prefs).length) return list;
  const kept = list.filter((item) => !hiddenByPrefs(item, prefs));
  if (!boost) return kept;
  const first = kept.filter((item) => prefs[item.blogCategory] === 'first');
  return first.length ? [...first, ...kept.filter((item) => prefs[item.blogCategory] !== 'first')] : kept;
}

function orderCategories(names, prefs) {
  const shown = names.filter((name) => prefs?.[name] !== 'hide');
  return [...shown.filter((name) => prefs?.[name] === 'first'), ...shown.filter((name) => prefs?.[name] !== 'first')];
}

// ── 10번: 메뉴 순서와 보이기 ──────────────────────────────────
const menuParts = [
  ['word', '선생님의 한 마디'],
  ['today', '오늘의 추천 카드'],
  ['lines', '알림 줄 (바구니 · 다가오는 날)'],
  ['tabs', '큰 탭 (추천 · 자료 · 내 자료)'],
  ['search', '검색창']
];
const menuIds = menuParts.map(([id]) => id);

// 'word,today,-lines,tabs,search' (앞에 -가 붙으면 숨김)
function parseMenuLayout(text) {
  const seen = new Set();
  const out = [];
  for (const token of String(text ?? '').split(',')) {
    const id = token.replace(/^-/, '');
    if (!menuIds.includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, show:!token.startsWith('-') });
  }
  for (const id of menuIds) if (!seen.has(id)) out.push({ id, show:true });
  // 다 숨기면 메뉴가 비므로 검색창은 남깁니다.
  if (!out.some(({ show }) => show)) out.find(({ id }) => id === 'search').show = true;
  return out;
}

function menuLayoutText(layout) {
  return layout.map(({ id, show }) => `${show ? '' : '-'}${id}`).join(',');
}

// ── 11번: 로고를 눌렀을 때 먼저 뜰 화면 ─────────────────────────
const startViews = [
  ['menu', '메뉴'],
  ['week', '이번 주 추천 목록'],
  ['basket', '수업 바구니'],
  ['search', '검색']
];

// ── 12번: 단축키 바꾸기 ─────────────────────────────────────
// Ctrl·Alt 중 하나 이상 + (Shift) + 글자/숫자/F1~F12. 윈도우가 쓰는 조합은 막습니다.
const reservedShortcuts = new Set(['Control+Alt+Delete', 'Alt+F4', 'Control+Alt+Tab', 'Alt+Tab', 'Control+Shift+Escape']);
function validShortcut(value) {
  const parts = String(value ?? '').split('+');
  if (parts.length < 2 || parts.length > 4) return false;
  const key = parts.at(-1);
  const mods = parts.slice(0, -1);
  if (!/^([A-Z0-9]|F([1-9]|1[0-2]))$/.test(key)) return false;
  if (new Set(mods).size !== mods.length || !mods.every((mod) => ['Control', 'Alt', 'Shift'].includes(mod))) return false;
  if (!mods.includes('Control') && !mods.includes('Alt')) return false;
  const ordered = ['Control', 'Alt', 'Shift'].filter((mod) => mods.includes(mod));
  if (ordered.join('+') !== mods.join('+')) return false;
  return !reservedShortcuts.has(value);
}
const shortcutLabel = (value) => String(value ?? '').replace(/Control/g, 'Ctrl');

module.exports = {
  timetableDefaults, timetableChoices, cleanTimetable, classPeriods, periodsLabel, classNow,
  cleanCategoryPrefs, hiddenByPrefs, applyCategoryPrefs, orderCategories,
  menuParts, menuIds, parseMenuLayout, menuLayoutText, startViews, validShortcut, shortcutLabel
};
