const badge = document.getElementById('badge');
let pointer = null;
badge.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || pointer !== null) return;
  pointer = event.pointerId;
  badge.setPointerCapture(pointer);
  window.desktopBadge.gesture('start');
});
badge.addEventListener('pointermove', (event) => {
  if (pointer === event.pointerId) window.desktopBadge.gesture('move');
});
for (const [eventName, action] of [['pointerup', 'end'], ['pointercancel', 'cancel'], ['lostpointercapture', 'cancel']]) {
  badge.addEventListener(eventName, (event) => {
    if (pointer !== event.pointerId) return;
    if (action === 'end') window.desktopBadge.gesture('move');
    pointer = null;
    window.desktopBadge.gesture(action);
  });
}
badge.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  window.desktopBadge.gesture('menu');
});
badge.addEventListener('click', (event) => {
  if (event.detail === 0) window.desktopBadge.gesture('open');
});
// 편의 16번: 가장자리에 붙은 로고는 마우스를 올리면 나옵니다.
badge.addEventListener('pointerenter', () => { if (pointer === null) window.desktopBadge.gesture('hover'); });
badge.addEventListener('pointerleave', () => { if (pointer === null) window.desktopBadge.gesture('leave'); });
window.desktopBadge.unread((count) => {
  const dot = document.getElementById('dot');
  dot.hidden = !count;
  dot.textContent = count > 99 ? '99+' : String(count);
  dot.classList.toggle('wide', count > 9);
  badge.setAttribute('aria-label', count ? `참쌤스쿨 수업서랍 메뉴 · 새 자료 ${count}개` : '참쌤스쿨 수업서랍 메뉴');
});
// 뚝딱 1번 참고: 로고가 살아 있는 느낌. 계속 흔들면 느린 PC에서 화면을 계속 다시 그리므로
// 켤 때·마우스를 올렸을 때·새 소식이 있을 때만 몇 초 흔들고 멈춥니다.
let moodTimer;
let swayTimer;
function mood(name) {
  if (pointer !== null) return;
  if (name === 'sway') {
    clearTimeout(swayTimer);
    badge.classList.add('sway');
    swayTimer = setTimeout(() => badge.classList.remove('sway'), 6400);
    return;
  }
  clearTimeout(moodTimer);
  badge.classList.remove('gulp','hop');
  void badge.offsetWidth;
  badge.classList.add(name);
  moodTimer = setTimeout(() => badge.classList.remove(name), 700);
  if (name === 'hop') mood('sway');
}
window.desktopBadge.mood(mood);
badge.addEventListener('pointerenter', () => mood('sway'));
badge.addEventListener('pointerdown', () => badge.classList.remove('sway','gulp','hop'));
window.desktopBadge.dock((side) => { document.documentElement.dataset.dock = side || ''; });
window.desktopBadge.appearance(
  (theme) => { document.documentElement.dataset.theme = theme; },
  (expanded) => { badge.setAttribute('aria-expanded', String(expanded)); },
  (speaking) => { badge.dataset.speaking = String(speaking); }
);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.desktopBadge.gesture('close');
});
