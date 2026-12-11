// 업데이트 내역: '## 제목', '### 소제목', '- 항목', '**굵게**'만 읽어 글자로 그립니다(HTML을 그대로 넣지 않음).
const el = (id) => document.getElementById(id);

function inline(parent, text) {
  String(text).split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) { const bold = document.createElement('b'); bold.textContent = part.slice(2, -2); parent.append(bold); }
    else if (part) parent.append(document.createTextNode(part.replace(/`/g, '')));
  });
}

window.lessonWhatsNew.notes().then((data) => {
  if (!data) return;
  document.documentElement.dataset.theme = data.theme;
  el('from').textContent = data.from ? `${data.from} → ${data.version}` : `수업서랍 ${data.version}`;
  const notes = el('notes');
  let list = null;
  for (const line of data.lines) {
    if (line.type === 'title') { el('title').textContent = line.text.replace(/^참쌤스쿨\s*/, ''); list = null; continue; }
    if (line.type === 'li') {
      if (!list) { list = document.createElement('ul'); notes.append(list); }
      const item = document.createElement('li'); inline(item, line.text); list.append(item);
      continue;
    }
    list = null;
    const block = document.createElement(line.type === 'h' ? 'h2' : 'p');
    inline(block, line.text);
    notes.append(block);
  }
});
el('ok').addEventListener('click', () => window.lessonWhatsNew.close());
window.addEventListener('keydown', (event) => { if (event.key === 'Escape' || event.key === 'Enter') window.lessonWhatsNew.close(); });
