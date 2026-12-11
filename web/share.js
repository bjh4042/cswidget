const el = (id) => document.getElementById(id);
let current = null;
// 7번: 바구니 자료 여러 개를 QR 한 화면에(학생은 필요한 QR을 찍음)
function showMany(data) {
  document.body.classList.add('many-mode');
  document.title = `QR 모아 보기 · ${data.title}`;
  el('title').textContent = data.title;
  el('qr').hidden = true;
  el('url').hidden = true;
  for (const id of ['copy', 'colleague']) el(id).hidden = true;
  el('many').hidden = false;
  el('many').replaceChildren(...data.many.map((entry, index) => {
    const card = document.createElement('figure');
    const image = document.createElement('img');
    image.src = entry.qr;
    image.alt = `${entry.title} QR 코드`;
    const caption = document.createElement('figcaption');
    caption.textContent = `${index + 1}. ${entry.title}`;
    card.append(image, caption);
    return card;
  }));
  el('many').style.setProperty('--columns', String(Math.min(3, data.many.length)));
  el('full').focus();
}

window.lessonShare.receive((data) => {
  if (Array.isArray(data.many)) { current = null; showMany(data); return; }
  current = data;
  document.title = `QR 공유 · ${data.title}`;
  el('title').textContent = data.title;
  el('qr').src = data.qr;
  // 화면에는 꼬리표(utm)를 뗀 깔끔한 주소만 보여 줍니다. QR과 복사에는 그대로 둡니다.
  let shown = data.url;
  try { const url = new URL(data.url); for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key); shown = url.href; } catch { /* 그대로 */ }
  el('url').textContent = shown;
  el('copied').textContent = '';
  el('copy').focus();
});
el('copy').addEventListener('click', () => {
  if (!current) return;
  window.lessonShare.command('copy', current.url);
  el('copied').textContent = '주소를 복사했어요. 메신저나 클래스룸에 붙여 넣으세요.';
});
el('colleague').addEventListener('click', () => {
  if (!current) return;
  window.lessonShare.command('copy-colleague', current.colleague);
  el('copied').textContent = '소개 문구를 복사했어요. 동료 선생님께 메신저로 붙여 넣어 보내세요.';
});
el('full').addEventListener('click', () => window.lessonShare.command('fullscreen'));
el('close').addEventListener('click', () => window.lessonShare.command('close'));
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.lessonShare.command('close');
  if (event.key === 'F11') { event.preventDefault(); window.lessonShare.command('fullscreen'); }
});
