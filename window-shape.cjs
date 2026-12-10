// 뚝딱 12번 참고: 로고 창을 둥근 네모 모양으로 잘라, 투명한 둘레와 모서리는 클릭이 뒤 창으로 지나가게 합니다.
// size: 창 한 변(px), inset: 버튼 둘레 여백, radiusRatio: 버튼 모서리 둥글기(버튼 한 변 대비), grow: 그림자·흔들림 여유
function roundedShape(size, { inset = 4, radiusRatio = 0.26, grow = 2 } = {}) {
  const start = Math.max(0, inset - grow);
  const side = Math.min(size, size - start * 2);
  if (side <= 0) return [{ x:0, y:0, width:size, height:size }];
  const radius = Math.min(side / 2, (size - inset * 2) * radiusRatio + grow);
  const rects = [];
  const cornerRows = Math.ceil(radius);
  for (let row = 0; row < cornerRows; row++) {
    const dy = radius - row - 0.5;
    const cut = Math.max(0, Math.ceil(radius - Math.sqrt(Math.max(0, radius * radius - dy * dy))));
    const width = side - cut * 2;
    if (width <= 0) continue;
    rects.push({ x:start + cut, y:start + row, width, height:1 });
    rects.push({ x:start + cut, y:start + side - 1 - row, width, height:1 });
  }
  const middle = side - cornerRows * 2;
  if (middle > 0) rects.push({ x:start, y:start + cornerRows, width:side, height:middle });
  return rects;
}

// 반투명(아크릴) 메뉴 창: 말풍선 몸통(둥근 사각형)만 남기고 바깥 여백을 잘라 냅니다.
function roundedRectShape(width, height, inset, radius) {
  const left = inset.left, top = inset.top;
  const w = Math.max(1, width - inset.left - inset.right);
  const h = Math.max(1, height - inset.top - inset.bottom);
  const r = Math.min(radius, w / 2, h / 2);
  const rows = Math.ceil(r);
  const rects = [];
  for (let row = 0; row < rows; row++) {
    const dy = r - row - 0.5;
    const cut = Math.max(0, Math.ceil(r - Math.sqrt(Math.max(0, r * r - dy * dy))));
    rects.push({ x:left + cut, y:top + row, width:Math.max(1, w - cut * 2), height:1 });
    rects.push({ x:left + cut, y:top + h - 1 - row, width:Math.max(1, w - cut * 2), height:1 });
  }
  if (h - rows * 2 > 0) rects.push({ x:left, y:top + rows, width:w, height:h - rows * 2 });
  return rects;
}

module.exports = { roundedShape, roundedRectShape };
