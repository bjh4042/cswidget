// 문제 알리기 · 의견 보내기
const el = (id) => document.getElementById(id);
const labels = { bug:'어떤 문제가 있었나요?', idea:'어떻게 바뀌면 좋을까요?', other:'하고 싶은 말을 적어 주세요.' };
const placeholders = {
  bug:"예) 영상 창에서 '모두 받기'를 누르면 아무 일도 일어나지 않아요.",
  idea:'예) 바구니를 학년 선생님과 함께 쓸 수 있으면 좋겠어요.',
  other:'예) 아침 노래 덕분에 아이들이 좋아해요!'
};
let sending = false;
const kind = () => document.querySelector('input[name="kind"]:checked').value;

function update() {
  const length = el('text').value.trim().length;
  el('count').textContent = `${el('text').value.length} / 2000`;
  el('send').disabled = sending || length < 5;
  el('text-label').textContent = labels[kind()];
  el('text').placeholder = placeholders[kind()];
  el('details').closest('label').hidden = kind() !== 'bug';
}
for (const input of document.querySelectorAll('input[name="kind"]')) input.addEventListener('change', update);
el('text').addEventListener('input', update);

el('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sending || el('text').value.trim().length < 5) return;
  sending = true;
  update();
  el('status').className = 'status';
  el('status').textContent = '보내는 중…';
  const result = await window.lessonReport.send({ kind:kind(), text:el('text').value.trim(), contact:el('contact').value.trim(), details:kind() === 'bug' && el('details').checked });
  sending = false;
  if (result?.ok) {
    el('status').className = 'status ok';
    el('status').textContent = '보냈어요. 고맙습니다! 패들렛에서 확인할 수 있어요.';
    el('text').value = '';
  } else {
    el('status').className = 'status error';
    el('status').textContent = result?.message || '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
  }
  update();
});
el('board').addEventListener('click', () => window.lessonReport.action('board'));
el('cancel').addEventListener('click', () => window.lessonReport.action('close'));
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.lessonReport.action('close'); });

window.lessonReport.info().then((info) => {
  el('board').hidden = !info?.board;
  if (info?.kind && labels[info.kind]) document.querySelector(`input[name="kind"][value="${info.kind}"]`).checked = true;
  if (!info?.ready) {
    el('status').className = 'status error';
    el('status').textContent = '제보 받는 곳을 준비하고 있어요. 지금은 패들렛에서 직접 글을 써 주세요.';
  }
  update();
  el('text').focus();
});
