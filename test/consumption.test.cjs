const test = require('node:test');
const assert = require('node:assert');
const { withUtm } = require('../external-links.cjs');
const { semesterKey, semesterLabel, recordUsage, relatedItems } = require('../desktop-records.cjs');

test('UTM: 참쌤스쿨 주소에만, 이미 붙은 주소는 그대로', () => {
  assert.equal(withUtm('https://chamssaem.com/123', 'qr'), 'https://chamssaem.com/123?utm_source=lessonkit&utm_medium=qr');
  assert.equal(withUtm('https://www.chamssaem.kr/app?x=1', 'desktop', 'tools'), 'https://www.chamssaem.kr/app?x=1&utm_source=lessonkit&utm_medium=desktop&utm_campaign=tools');
  assert.equal(withUtm('https://hash2n.vercel.app/'), 'https://hash2n.vercel.app/');
  assert.equal(withUtm('https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/watch?v=abc');
  assert.equal(withUtm('https://chamssaem.com/1?utm_source=x'), 'https://chamssaem.com/1?utm_source=x');
});

test('학기 구분과 사용 기록 누적·학기 넘김', () => {
  assert.equal(semesterKey('2026-12-08'), '2026-2');
  assert.equal(semesterKey('2027-02-20'), '2026-2');
  assert.equal(semesterKey('2027-03-02'), '2027-1');
  assert.equal(semesterLabel('2026-2'), '2026학년도 2학기');
  let usage = recordUsage(null, { video:'a', timing:'크리스마스 · D-1' }, '2026-12-24');
  usage = recordUsage(usage, { video:'b', timing:'크리스마스 · 오늘' }, '2026-12-24');
  usage = recordUsage(usage, { app:true }, '2026-12-26');
  assert.deepEqual(usage.opened, { blog:0, video:2, app:1, song:0 });
  assert.equal(usage.topics['크리스마스'], 2);
  assert.equal(usage.days.length, 2);
  const next = recordUsage(usage, { source:'https://chamssaem.com/1' }, '2027-03-03');
  assert.equal(next.semester, '2027-1');
  assert.equal(next.opened.blog, 1);
  assert.equal(next.past[0].semester, '2026-2');
});

test('이어서 볼 자료: 같은 주제 우선, 자기 자신 제외, 다른 종류 가산', () => {
  const current = { id:'all:x', title:'[에듀박스] 크리스마스 학급 신문 양식', source:'https://chamssaem.com/9', timing:'크리스마스 · D-17' };
  const pool = [
    { ...current },
    { id:'all:1', title:'크리스마스 유리구슬 카드', video:'v1', timing:'크리스마스 · D-1' },
    { id:'all:2', title:'독도의 날 활동', source:'https://chamssaem.com/2' },
    { id:'all:3', title:'학급 신문 만들기 2탄', source:'https://chamssaem.com/3' }
  ];
  const result = relatedItems(current, pool).map(({id}) => id);
  assert.deepEqual(result, ['all:1', 'all:3']);
});
