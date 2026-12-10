const test = require('node:test');
const assert = require('node:assert');
const { roundedShape } = require('../window-shape.cjs');

test('로고 창 모양: 가운데는 클릭, 투명한 둘레·모서리는 통과', () => {
  for (const size of [66, 84, 106]) {
    const rects = roundedShape(size);
    const hit = (x, y) => rects.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
    assert.ok(rects.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.width <= size && r.y + r.height <= size));
    assert.ok(hit(size / 2, size / 2));
    assert.ok(hit(3, size / 2), '버튼 테두리 바로 밖(그림자 여유)은 남김');
    assert.ok(!hit(0, 0) && !hit(size - 1, size - 1) && !hit(4, 4), '모서리는 통과');
    assert.ok(!hit(0, size / 2), '바깥 둘레는 통과');
  }
});
