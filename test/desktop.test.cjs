const test = require('node:test');
const assert = require('node:assert');
const { quietTime, clockLabel, preferGrade, toggleFavorite } = require('../desktop-records.cjs');
const { linkDecision } = require('../external-links.cjs');
const { isNewer, readRelease, checkForUpdate } = require('../update-check.cjs');

const kst = (h, m) => new Date(Date.UTC(2026, 11, 8, h - 9, m));

test('조용한 시간: 기본값과 사용자 설정', () => {
  assert.equal(quietTime(kst(8, 59)), false);
  assert.equal(quietTime(kst(9, 0)), true);
  assert.equal(quietTime(kst(14, 29)), true);
  assert.equal(quietTime(kst(14, 30)), false);
  assert.equal(quietTime(kst(15, 30), 540, 940), true);
  assert.equal(quietTime(kst(15, 40), 540, 940), false);
  assert.equal(clockLabel(890), '14:50');
});

test('내 학년 자료가 먼저, 학년 없는 자료가 다음, 원래 순서 유지', () => {
  const items = [{id:'a',grades:[5]},{id:'b',grades:[]},{id:'c',grades:[3,4]},{id:'d',grades:[1]},{id:'e',grades:[3]}];
  assert.deepEqual(preferGrade(items, 3).map(({id}) => id), ['c','e','b','a','d']);
  assert.equal(preferGrade(items, 0), items);
});

test('즐겨찾기 추가와 해제', () => {
  const item = {id:'blog:1',title:'독도의 날',source:'https://chamssaem.com/123'};
  const added = toggleFavorite([], item, 1);
  assert.equal(added.length, 1);
  assert.equal(added[0].key, 'blog:/123');
  assert.equal(added[0].item.title, '독도의 날');
  assert.deepEqual(toggleFavorite(added, {...item,id:'all:1'}), []);
});

test('앱 링크: 알려진 배포 도메인은 열고, 처음 보는 곳은 묻고, http는 막음', () => {
  assert.equal(linkDecision('https://hash2n.vercel.app/x').action, 'open');
  assert.equal(linkDecision('https://www.chamssaem.kr/a').action, 'open');
  assert.equal(linkDecision('https://growpoint.kr/').action, 'ask');
  assert.equal(linkDecision('https://growpoint.kr/', ['growpoint.kr']).action, 'open');
  assert.equal(linkDecision('https://evilvercel.app/').action, 'ask');
  assert.equal(linkDecision('http://hash2n.vercel.app/').action, 'block');
  assert.equal(linkDecision('https://a.vercel.app:8443/').action, 'block');
  assert.equal(linkDecision('javascript:alert(1)').action, 'block');
});

test('버전 비교와 릴리스 정보 읽기', () => {
  assert.equal(isNewer('0.9.2', '0.9.1'), true);
  assert.equal(isNewer('v0.10.0', '0.9.9'), true);
  assert.equal(isNewer('0.9.1', '0.9.1'), false);
  assert.equal(isNewer('0.8.9', '0.9.1'), false);
  assert.equal(readRelease({tag_name:'v1.0.0',html_url:'https://github.com/a/b/releases/v1.0.0'}).version, '1.0.0');
  assert.equal(readRelease({tag_name:'v1.0.0',prerelease:true}), null);
  assert.equal(readRelease({version:'0.9.2',url:'javascript:x'},'https://chamssaem.com/').url, 'https://chamssaem.com/');
});

test('업데이트 확인: 주소 없음 / 새 버전 / 최신', async () => {
  assert.equal((await checkForUpdate({url:'', current:'0.9.1'})).status, 'disabled');
  const fetcher = (body) => async () => ({ ok:true, json:async () => body });
  assert.equal((await checkForUpdate({fetcher:fetcher({version:'0.9.2'}), url:'https://x/y.json', current:'0.9.1'})).status, 'available');
  assert.equal((await checkForUpdate({fetcher:fetcher({version:'0.9.1'}), url:'https://x/y.json', current:'0.9.1'})).status, 'latest');
});
