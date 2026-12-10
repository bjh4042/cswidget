const test = require('node:test');
const assert = require('node:assert');
const { dockSide, dockedBounds } = require('../badge-dock.cjs');
const { placePopup } = require('../popup-position.cjs');

const one = { bounds:{x:0,y:0,width:1920,height:1080}, workArea:{x:0,y:0,width:1920,height:1040} };
const two = { bounds:{x:1920,y:0,width:1920,height:1080}, workArea:{x:1920,y:0,width:1920,height:1040} };

test('가장자리 붙이기: 바깥쪽 끝만, 옆 모니터와 맞닿은 쪽은 붙이지 않음', () => {
  const box = (x) => ({ x, y:500, width:84, height:84 });
  assert.equal(dockSide(box(1830), one, [one]), 'right');
  assert.equal(dockSide(box(1830), one, [one, two]), null);
  assert.equal(dockSide(box(4), one, [one, two]), 'left');
  assert.equal(dockSide(box(900), one, [one]), null);
  assert.deepEqual(dockedBounds('right', 500, 84, one.workArea), { x:1882, y:500, width:84, height:84 });
  assert.equal(dockedBounds('right', 500, 84, one.workArea, true).x, 1836);
  assert.equal(dockedBounds('left', 2000, 84, one.workArea).y, 956);
});

test('글자 크기 배율만큼 패널이 커지고 화면 안에 머묾', () => {
  const anchor = { x:1800, y:900, width:84, height:84 };
  const normal = placePopup(anchor, one.workArea, 'list', 1).bounds;
  const large = placePopup(anchor, one.workArea, 'list', 1.3).bounds;
  assert.ok(large.width > normal.width && large.height > normal.height);
  assert.ok(large.x >= 0 && large.y + large.height <= 1040);
});

test('이번 주 달력과 기념일', async () => {
  const { weekOf, occasionOn } = await import('../web/date-recommendations.js');
  const week = weekOf('2026-12-24');
  assert.equal(week.length, 7);
  assert.equal(week[0].iso, '2026-12-21');
  assert.equal(week.find((day) => day.iso === '2026-12-25').occasion, '크리스마스');
  assert.equal(occasionOn('2027-02-07'), '설날');
  assert.equal(occasionOn('2026-12-26'), '');
});

test('말풍선 알림 위치: 로고 위치에 따라 위·아래·옆, 정렬과 꼬리', () => {
  const { placeBubble } = require('../popup-position.cjs');
  const work = { x:0, y:0, width:1920, height:1040 };
  const rightBottom = placeBubble({ x:1814, y:932, width:84, height:84 }, work, 300);
  assert.deepEqual([rightBottom.direction, rightBottom.align, rightBottom.tail], ['up', 'end', 'down']);
  assert.equal(rightBottom.bounds.y + rightBottom.bounds.height, 926);
  assert.equal(rightBottom.bounds.x + rightBottom.bounds.width, 1898);
  const leftTop = placeBubble({ x:20, y:20, width:84, height:84 }, work, 300);
  assert.deepEqual([leftTop.direction, leftTop.align, leftTop.tail], ['down', 'start', 'up']);
  assert.equal(leftTop.bounds.x, 20);
  const docked = placeBubble({ x:1882, y:500, width:84, height:84 }, work, 300, 1, 'right');
  assert.deepEqual([docked.direction, docked.tail], ['side', 'right']);
  assert.ok(docked.bounds.x + docked.bounds.width <= 1882);
  const tall = placeBubble({ x:1814, y:932, width:84, height:84 }, work, 5000);
  assert.ok(tall.bounds.y >= 0 && tall.bounds.height <= 1040);
});
