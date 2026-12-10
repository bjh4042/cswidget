// 편의 16번: 로고를 화면 왼쪽·오른쪽 끝에 놓으면 반쯤 숨겨 붙이고, 마우스를 올리면 다시 나옵니다.
// 옆에 다른 모니터가 이어져 있는 가장자리에는 붙이지 않습니다(반쪽이 옆 화면에 보이지 않게).
const snapDistance = 24;
const hiddenShare = 0.55;

function overlapsVertically(a, b) {
  return a.y < b.y + b.height && b.y < a.y + a.height;
}

// bounds: 로고 위치, current: 로고가 있는 화면 {bounds, workArea}, displays: 모든 화면
function dockSide(bounds, current, displays = []) {
  const { workArea, bounds:screenBounds } = current;
  const right = workArea.x + workArea.width;
  const near = bounds.x - workArea.x <= snapDistance ? 'left'
    : right - (bounds.x + bounds.width) <= snapDistance ? 'right' : null;
  if (!near) return null;
  const edge = near === 'left' ? screenBounds.x : screenBounds.x + screenBounds.width;
  const neighbour = displays.some(({ bounds:other }) => other !== screenBounds && overlapsVertically(other, bounds)
    && (near === 'left' ? Math.abs(other.x + other.width - edge) <= 1 : Math.abs(other.x - edge) <= 1));
  return neighbour ? null : near;
}

function dockedBounds(side, y, width, workArea, peek = false) {
  const top = Math.min(Math.max(y, workArea.y), workArea.y + workArea.height - width);
  const hidden = peek ? 0 : Math.round(width * hiddenShare);
  const x = side === 'left' ? workArea.x - hidden : workArea.x + workArea.width - width + hidden;
  return { x, y:top, width, height:width };
}

module.exports = { dockSide, dockedBounds, snapDistance };
