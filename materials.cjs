// 영상 아래 '이 글의 자료': 블로그 글 HTML에서 첨부파일과 수업 자료 링크를 뽑습니다.
// - 티스토리 첨부파일: blog.kakaocdn.net(또는 daumcdn) 주소에 attach=1이 붙은 링크. 주소에 만료 시간이 있어 저장하지 않고 열 때마다 새로 읽습니다.
// - 자료 링크: 캔바, 미리캔버스, 구글 드라이브·문서, 패들렛, 워드월
const fileHosts = /^(blog\.kakaocdn\.net|[a-z0-9-]+\.daumcdn\.net)$/;
const linkHosts = [
  ['canva.link', '캔바 템플릿'], ['canva.com', '캔바 템플릿'], ['miricanvas.com', '미리캔버스 템플릿'],
  ['drive.google.com', '구글 드라이브 자료'], ['docs.google.com', '구글 문서 자료'],
  ['padlet.com', '패들렛'], ['wordwall.net', '워드월 활동']
];

function decode(text) {
  return String(text)
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

function plain(html) {
  return decode(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extOf(name) {
  const match = /\.([a-z0-9]{2,5})$/i.exec(name);
  return match ? match[1].toLowerCase() : '';
}

function linkLabel(hostname) {
  return linkHosts.find(([host]) => hostname === host || hostname.endsWith(`.${host}`))?.[1] ?? null;
}

function parseMaterials(html, limit = 8) {
  const found = new Map();
  const anchor = /<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of String(html).matchAll(anchor)) {
    let url;
    try { url = new URL(decode(match[2])); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const text = plain(match[3]);
    if (fileHosts.test(url.hostname) && url.searchParams.get('attach') === '1') {
      const sized = /^(.*?\.[a-z0-9]{2,5})\s*([\d.,]+\s*(?:[KMG]B|bytes?))?\s*$/i.exec(text);
      let name = sized?.[1]?.trim();
      if (!name) {
        try { name = decodeURIComponent(url.pathname.split('/').pop() ?? ''); } catch { name = ''; }
      }
      if (!name || !extOf(name)) continue;
      const key = url.pathname;
      if (!found.has(key)) found.set(key, { kind:'file', name:name.slice(0, 120), ext:extOf(name), size:sized?.[2]?.replace(/\s+/g, '') ?? '', url:url.href });
      continue;
    }
    const label = linkLabel(url.hostname);
    if (!label) continue;
    const key = url.href.replace(/[?#].*$/, '');
    const named = text && !/^https?:\/\//i.test(text) && text.length <= 80 ? text : '';
    const previous = found.get(key);
    if (!previous) found.set(key, { kind:'link', name:named || label, detail:label, host:url.hostname, url:url.href });
    else if (!previous.named && named) found.set(key, { ...previous, name:named, named:true });
  }
  return [...found.values()].map(({ named, ...rest }) => rest).slice(0, limit);
}

module.exports = { parseMaterials, fileHosts };
