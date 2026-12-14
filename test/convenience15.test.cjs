const test = require('node:test');
const assert = require('node:assert/strict');
const { parseState, busyStates, watchBusyScreen } = require('../busy-screen.cjs');

test('1.5 전체 화면·발표 감지: 상태 해석과 윈도우 밖에서는 늘 바쁘지 않음', () => {
  assert.equal(parseState('3\r'), 3);
  assert.equal(parseState('oops'), 0);
  for (const state of [2, 3, 4]) assert.ok(busyStates.has(state));
  for (const state of [1, 5, 6, 7]) assert.ok(!busyStates.has(state));
  const watcher = watchBusyScreen({ platform:'linux' });
  assert.equal(watcher.busy(), false);
  watcher.stop();
});

test('1.5 화면 코드: 작게 띄우기·이어서 틀기·교시·오늘 알림·씀 표시가 연결돼 있다', () => {
  const fs = require('node:fs');
  const read = (file) => fs.readFileSync(require('node:path').join(__dirname, '..', file), 'utf8');
  const main = read('main.cjs'), panel = read('web/panel.js'), app = read('web/app.js'), preload = read('player-preload.cjs');
  assert.match(preload, /'present','mini'/);
  assert.match(app, /player:mini|lessonPlayback\?\.mini/);
  assert.match(main, /function periodReminder/);
  assert.match(main, /function sendUpNext/);
  assert.match(panel, /'basketPeriod'/);
  assert.match(panel, /used-pill/);
  assert.match(read('panel-preload.cjs'), /'playBasket'/);
  assert.match(preload, /index < 64/); // 자료 40개+링크도 받을 수 있게
});
