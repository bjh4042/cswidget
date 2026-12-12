const test = require('node:test');
const assert = require('node:assert/strict');
const custom = require('../customize.cjs');

test('맞춤 6: 교시 시간표 — 수업 중만 조용히, 쉬는 시간·점심·주말은 알림', () => {
  const periods = custom.classPeriods({ start:540, length:40, rest:10, lunchAfter:4, lunch:50, count:6 });
  assert.deepEqual(periods.map(({ start, end }) => [start, end]), [[540,580],[590,630],[640,680],[690,730],[780,820],[830,870]]);
  const at = (iso) => new Date(iso);
  assert.equal(custom.classNow(at('2026-12-14T09:10:00+09:00'), {})?.period, 1);
  assert.equal(custom.classNow(at('2026-12-14T09:45:00+09:00'), {}), null); // 쉬는 시간
  assert.equal(custom.classNow(at('2026-12-14T12:30:00+09:00'), {}), null); // 점심
  assert.equal(custom.classNow(at('2026-12-14T13:05:00+09:00'), {})?.period, 5);
  assert.equal(custom.classNow(at('2026-12-12T10:00:00+09:00'), {}), null); // 토요일
  assert.match(custom.periodsLabel({}), /1교시 09:00 · 점심 12:10~13:00 · 6교시 끝 14:30/);
  assert.equal(custom.cleanTimetable({ start:9999, length:45 }).start, 540);
  assert.equal(custom.cleanTimetable({ start:9999, length:45 }).length, 45);
});

test('맞춤 9: 좋아하는 분류는 앞으로, 숨긴 분류는 빼기', () => {
  const list = [{ id:1, blogCategory:'에듀박스' }, { id:2, blogCategory:'다독다독' }, { id:3 }, { id:4, blogCategory:'웹툰' }];
  const prefs = { 다독다독:'first', 웹툰:'hide' };
  assert.deepEqual(custom.applyCategoryPrefs(list, prefs, true).map(({ id }) => id), [2, 1, 3]);
  assert.deepEqual(custom.applyCategoryPrefs(list, prefs, false).map(({ id }) => id), [1, 2, 3]);
  assert.equal(custom.applyCategoryPrefs(list, {}, true), list);
  assert.deepEqual(custom.orderCategories(['에듀박스', '다독다독', '웹툰'], prefs), ['다독다독', '에듀박스']);
  assert.deepEqual(custom.cleanCategoryPrefs({ 다독다독:'first', 없는분류:'hide', 에듀박스:'x' }, ['다독다독', '에듀박스']), { 다독다독:'first' });
});

test('맞춤 10: 메뉴 순서·보이기, 모두 끄면 검색창은 남김', () => {
  assert.deepEqual(custom.parseMenuLayout('').map(({ id }) => id), ['word', 'today', 'lines', 'tabs', 'search']);
  const layout = custom.parseMenuLayout('search,-word,tabs,bogus,tabs');
  assert.deepEqual(layout.map(({ id, show }) => `${show ? '' : '-'}${id}`), ['search', '-word', 'tabs', 'today', 'lines']);
  assert.equal(custom.menuLayoutText(layout), 'search,-word,tabs,today,lines');
  const none = custom.parseMenuLayout('-word,-today,-lines,-tabs,-search');
  assert.equal(none.find(({ id }) => id === 'search').show, true);
});

test('맞춤 11·12: 시작 화면, 단축키 검사', () => {
  assert.deepEqual(custom.startViews.map(([id]) => id), ['menu', 'week', 'basket', 'search']);
  for (const ok of ['Control+Alt+K', 'Control+Shift+J', 'Alt+F9', 'Control+Alt+Shift+1']) assert.ok(custom.validShortcut(ok), ok);
  for (const bad of ['K', 'Shift+K', 'Alt+Control+K', 'Control+Control+K', 'Control+Alt+Delete', 'Alt+F4', 'Control+Alt+', 'Control+Alt+Space', 'Meta+K']) {
    assert.ok(!custom.validShortcut(bad), bad);
  }
  assert.equal(custom.shortcutLabel('Control+Alt+J'), 'Ctrl+Alt+J');
});

test('학교급: 유치원·중등·고등 가려내기, 유치원은 곰곰놀이터 먼저', async () => {
  const { schoolLevels } = await import('../web/feed-cards.js');
  assert.deepEqual(schoolLevels('초등 3학년 중학년 놀이'), []);
  assert.deepEqual(schoolLevels('유치원 누리과정 놀이'), ['유치원']);
  assert.deepEqual(schoolLevels('중학교 국어 수업'), ['중고등']);
  assert.deepEqual(schoolLevels('고등학교 1학년 진로'), ['중고등']);
  assert.deepEqual(schoolLevels('고등어 그리기'), []);
  const { preferGrade } = require('../desktop-records.cjs');
  const items = [{ id:1, grades:[3] }, { id:2, blogCategory:'곰곰놀이터', levels:['유치원'] }, { id:3 }, { id:4, levels:['중고등'] }];
  assert.deepEqual(preferGrade(items, 10).map(({ id }) => id), [2, 3, 1, 4]);
  assert.deepEqual(preferGrade(items, 11).map(({ id }) => id), [4, 3, 1, 2]);
  assert.deepEqual(preferGrade(items, 3).map(({ id }) => id), [1, 3, 2, 4]);
});
