const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

const panelSizes = {
  bubble: { width:372, height:300 },
  menu: { width:380, height:404 },
  list: { width:494, height:580 }
};

function placePopup(anchor, work, mode, scale = 1, heightOverride = 0) {
  const right = work.x + work.width;
  const bottom = work.y + work.height;
  const gap = 4;
  // 편의 14번: 글자 크기 배율만큼 패널도 키웁니다.
  const desiredWidth = Math.round(panelSizes[mode].width * scale);
  const desiredHeight = heightOverride > 0 ? Math.round(heightOverride) : Math.round(panelSizes[mode].height * scale);
  const width = Math.min(desiredWidth, work.width);
  const height = Math.min(desiredHeight, work.height);
  const centerX = anchor.x + anchor.width / 2;
  const centerY = anchor.y + anchor.height / 2;
  const positionY = clamp(Math.round(centerY - Math.min(92,height / 2)), work.y, bottom - height);
  const rightRoom = right - anchor.x - anchor.width;
  const leftRoom = anchor.x - work.x;

  if (rightRoom >= width + gap || leftRoom >= width + gap) {
    const listWidth = Math.round(panelSizes.list.width * scale);
    const toRight = rightRoom >= listWidth + gap
      || (leftRoom < listWidth + gap && rightRoom >= width + gap);
    return {
      bounds: { x: toRight ? anchor.x + anchor.width + gap : anchor.x - width - gap, y: positionY, width, height },
      side: toRight ? 'left' : 'right', arrow: clamp(Math.round(centerY - positionY), 30, height - 30)
    };
  }
  const aboveRoom = anchor.y - work.y;
  const belowRoom = bottom - anchor.y - anchor.height;
  const below = belowRoom >= height + gap || belowRoom >= aboveRoom;
  const available = (below ? belowRoom : aboveRoom) - gap;
  const fittingHeight = Math.min(height, Math.max(1, available));
  const x = clamp(Math.round(centerX - width / 2), work.x, right - width);
  return {
    bounds: { x, y: below ? anchor.y + anchor.height + gap : Math.max(work.y, anchor.y - fittingHeight - gap), width, height: fittingHeight },
    side: below ? 'top' : 'bottom', arrow: clamp(Math.round(centerX - x), 30, width - 30)
  };
}

// 말풍선 알림(시안 ①⑦): 로고 위치에 따라 위·아래·옆으로 펼치고, 꼬리가 로고를 가리킵니다.
// 화면 아래쪽 로고 → 위로 쌓기, 위쪽 → 아래로, 가장자리에 붙은 로고 → 화면 안쪽 옆으로.
// 로고가 화면 오른쪽 절반이면 오른쪽 정렬, 왼쪽 절반이면 왼쪽 정렬입니다.
function placeBubble(anchor, work, height, scale = 1, dock = null) {
  const gap = 6;
  const width = Math.min(Math.round(372 * scale), work.width);
  const fitHeight = Math.min(Math.max(80, Math.round(height)), work.height);
  const right = work.x + work.width;
  const bottom = work.y + work.height;
  const centerX = anchor.x + anchor.width / 2;
  const centerY = anchor.y + anchor.height / 2;
  if (dock === 'left' || dock === 'right') {
    const x = dock === 'left' ? Math.min(anchor.x + anchor.width + gap, right - width) : Math.max(work.x, anchor.x - width - gap);
    const y = clamp(Math.round(centerY - fitHeight / 2), work.y, bottom - fitHeight);
    return { bounds:{ x, y, width, height:fitHeight }, direction:'side', align:dock === 'left' ? 'start' : 'end',
      tail:dock === 'left' ? 'left' : 'right', tailAt:clamp(Math.round(centerY - y), 18, fitHeight - 18) };
  }
  const alignEnd = centerX >= work.x + work.width / 2;
  const x = clamp(alignEnd ? Math.round(anchor.x + anchor.width - width) : anchor.x, work.x, right - width);
  const up = centerY >= work.y + work.height / 2;
  const y = up ? Math.max(work.y, anchor.y - gap - fitHeight) : Math.min(bottom - fitHeight, anchor.y + anchor.height + gap);
  return { bounds:{ x, y, width, height:fitHeight }, direction:up ? 'up' : 'down', align:alignEnd ? 'end' : 'start',
    tail:up ? 'down' : 'up', tailAt:clamp(Math.round(centerX - x), 18, width - 18) };
}

module.exports = { placePopup, placeBubble, panelSizes };
