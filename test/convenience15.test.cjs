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

test('1.6 제보 중계 서버: 수업서랍만 받고, 종류별 섹션·색으로 패들렛에 올리고, 도배는 막는다', async () => {
  const { default:worker } = await import('../report-worker/worker.js');
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url:String(url), options });
    if (String(url).includes('include=sections')) return new Response(JSON.stringify({ included:[{ type:'section', id:'E', attributes:{ title:'🔴 자동 오류' } }, { type:'section', id:'I', attributes:{ title:'💡 제보·개선' } }] }));
    return new Response('{}', { status:201 });
  };
  try {
    const env = { PADLET_API_KEY:'secret', PADLET_BOARD_ID:'board1234567890ab' };
    const send = (body, ip = '9.9.9.9', ua = 'ChamssaemLessonKit/1.6.0 (Windows)') => worker.fetch(new Request('https://w.workers.dev/report', { method:'POST', headers:{ 'user-agent':ua, 'cf-connecting-ip':ip }, body:JSON.stringify(body) }), env);
    assert.equal((await send({ kind:'idea', text:'좋아요 좋아요' }, '1.1.1.1', 'curl/8')).status, 403);
    assert.equal((await send({ kind:'hack', text:'좋아요 좋아요' })).status, 400);
    assert.equal((await send({ kind:'idea', text:'메뉴 순서를 바꾸고 싶어요', contact:'@t' })).status, 200);
    const idea = JSON.parse(calls.at(-1).options.body);
    assert.equal(calls.at(-1).options.headers['X-API-KEY'], 'secret');
    assert.equal(idea.data.relationships.section.data.id, 'I');
    assert.equal(idea.data.attributes.color, 'blue');
    assert.match(idea.data.attributes.content.subject, /개선 제안/);
    assert.equal((await send({ kind:'auto', text:'TypeError: boom' }, '2.2.2.2')).status, 200);
    assert.equal(JSON.parse(calls.at(-1).options.body).data.relationships.section.data.id, 'E');
    const codes = [];
    for (let i = 0; i < 7; i += 1) codes.push((await send({ kind:'bug', text:`오류 제보 ${i}` }, '3.3.3.3')).status);
    assert.deepEqual(codes.slice(-1), [429]);
  } finally { globalThis.fetch = realFetch; }
});

test('1.6.2 설치 통계: 내려받기는 링크 미리보기를 빼고 세고, 새 설치는 수업서랍만 센다', async () => {
  const { default:worker } = await import('../report-worker/worker.js');
  const store = new Map();
  const env = { PADLET_API_KEY:'k', PADLET_BOARD_ID:'b', STATS:{
    get:async (key) => store.get(key) ?? null, put:async (key, value) => { store.set(key, value); },
    list:async ({ prefix }) => ({ keys:[...store.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })) }) } };
  const get = (path, ua = 'Mozilla/5.0 Chrome/140') => worker.fetch(new Request(`https://w.workers.dev${path}`, { headers:{ 'user-agent':ua } }), env);
  const first = await get('/download');
  assert.equal(first.status, 302);
  assert.match(first.headers.get('location'), /releases\/latest\/download\/Chamssaem-Lesson-Kit-Setup\.exe$/);
  await get('/download', 'kakaotalk-scrap/1.0');
  const install = (ua) => worker.fetch(new Request('https://w.workers.dev/installed', { method:'POST', headers:{ 'user-agent':ua, 'cf-connecting-ip':'5.5.5.5' }, body:'{}' }), env);
  assert.equal((await install('ChamssaemLessonKit/1.6.2 (Windows)')).status, 200);
  assert.equal((await install('curl/8')).status, 403);
  const data = await (await get('/stats?json')).json();
  assert.equal(data.downloads.total, 1);
  assert.equal(data.installs.total, 1);
});

test('1.7 화면 정리: 되돌리기·씀 지우기 명령이 패널에서 통하고, 설정에 기본/자세히가 있음', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..');
  const preload = fs.readFileSync(path.join(root, 'panel-preload.cjs'), 'utf8');
  assert.match(preload, /'undo'/); assert.match(preload, /'unused'/);
  const main = fs.readFileSync(path.join(root, 'main.cjs'), 'utf8');
  assert.match(main, /action === 'undo'/); assert.match(main, /morePicks:/);
  const html = fs.readFileSync(path.join(root, 'web/settings.html'), 'utf8');
  assert.match(html, /id="more-settings"/);
  assert.ok((html.match(/class="adv /g) ?? []).length >= 15);
  const panel = fs.readFileSync(path.join(root, 'web/panel.html'), 'utf8');
  assert.match(panel, /id="undo-toast"/); assert.match(panel, /id="more-picks"/);
});
