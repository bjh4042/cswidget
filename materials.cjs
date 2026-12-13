// 영상 아래 '이 글의 자료': 블로그 글 HTML에서 첨부파일과 수업 자료 링크를 뽑습니다.
// - 티스토리 첨부파일: blog.kakaocdn.net(또는 daumcdn) 주소에 attach=1이 붙은 링크. 주소에 만료 시간이 있어 저장하지 않고 열 때마다 새로 읽습니다.
// - 자료 링크: 글 본문에 걸린 다른 사이트 주소(구글 드라이브·캔바·네이버 블로그·비바샘·연수 페이지 등)는 모두 담습니다.
//   유튜브(영상은 창에서 바로 봄)·참쌤스쿨 안쪽 링크·SNS·저작권 표시 링크는 뺍니다.
//   본문 범위를 찾지 못한 글은 예전처럼 잘 아는 자료 사이트(캔바·구글 드라이브 등)만 담습니다.
const fileHosts = /^(blog\.kakaocdn\.net|[a-z0-9-]+\.daumcdn\.net)$/;
const linkHosts = [
  ['canva.link', '캔바 템플릿'], ['canva.com', '캔바 템플릿'], ['miricanvas.com', '미리캔버스 템플릿'],
  ['drive.google.com', '구글 드라이브 자료'], ['docs.google.com', '구글 문서 자료'], ['forms.gle', '구글 설문'],
  ['padlet.com', '패들렛'], ['wordwall.net', '워드월 활동'],
  ['blog.naver.com', '네이버 블로그'], ['naver.me', '네이버 링크'], ['notion.so', '노션'], ['notion.site', '노션'],
  ['vivasam.com', '비바샘'], ['i-scream.co.kr', '아이스크림'], ['indischool.com', '인디스쿨'], ['zep.us', 'ZEP'],
  ['band.us', '밴드'], ['allo.io', '알로'], ['figma.com', '피그마'], ['genially.com', '지니얼리'], ['quizn.show', '퀴즈앤'],
  ['kahoot.it', '카훗'], ['tkbell.co.kr', '띵커벨'], ['teacherville.co.kr', '티처빌'], ['coolschool.co.kr', '쿨스쿨'], ['classting.com', '클래스팅'], ['chamssaem.kr', '참코딩 수업 앱']
];
// 자료가 아닌 링크: 영상(유튜브), 블로그 안쪽 이동, 이미지·첨부 서버, SNS·공유 단추, 저작권 표시
const skipHosts = ['youtube.com', 'youtu.be', 'youtube-nocookie.com', 'chamssaem.com', 'tistory.com', 'kakaocdn.net', 'daumcdn.net',
  'kakao.com', 'daum.net', 'instagram.com', 'facebook.com', 'twitter.com', 'x.com', 'threads.net', 'creativecommons.org'];
const hostIn = (hostname, list) => list.some((host) => hostname === host || hostname.endsWith(`.${host}`));

// 티스토리 글 본문: contents_style 상자에서 공감·저작권 단추(container_postbtn) 앞까지
function articleBody(html) {
  const text = String(html);
  const start = text.search(/class\s*=\s*["'][^"']*\b(?:contents_style|tt_article_useless_p_margin)\b/);
  if (start < 0) return null;
  const rest = text.slice(start);
  const end = rest.search(/class\s*=\s*["'][^"']*\b(?:container_postbtn|another_category|postbtn_like)\b|data-tistory-react-app/);
  return end < 0 ? rest : rest.slice(0, end);
}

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

// 같은 자료인지 견줄 주소: 공유·통계 꼬리표(usp, utm_*, ouid 등)는 빼고 봅니다.
function linkKey(url) {
  const kept = [...url.searchParams].filter(([name]) => !/^(usp|utm_.+|ouid|rtpof|sd|si|fbclid)$/i.test(name))
    .map(([name, value]) => `${name}=${value}`).join('&');
  return `${url.hostname.replace(/^(www|m)\./, '')}${url.pathname.replace(/\/$/, '')}${kept ? `?${kept}` : ''}`;
}

// 파일은 40개, 링크는 12개까지 보여 줍니다(링크는 파일이 많아도 빠지지 않게 따로 셉니다). 넘친 개수는 결과의 more에 적습니다.
function parseMaterials(html, { files:fileLimit = 40, links:linkLimit = 12 } = {}) {
  const body = articleBody(html);
  const found = new Map();
  const anchor = /<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of String(body ?? html).matchAll(anchor)) {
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
    if (url.port || hostIn(url.hostname, skipHosts)) continue;
    // 본문을 찾은 글은 다른 사이트 링크를 모두, 못 찾은 글은 잘 아는 자료 사이트만
    const known = linkLabel(url.hostname);
    if (!known && !body) continue;
    const label = known ?? '바로가기';
    const host = url.hostname.replace(/^www\./, '');
    // 링크 미리보기 카드(opengraph)면 그 제목을, 아니면 링크 글자를 이름으로 씁니다(주소 그대로면 쓰지 않음).
    const card = /class\s*=\s*["']og-title["'][^>]*>([\s\S]*?)<\/p>/i.exec(match[3]);
    // 'OO - Google Drive'의 꼬리말은 떼고, '로드 중' 같은 빈 제목은 쓰지 않습니다.
    const title = (card ? plain(card[1]) : text).replace(/\s+-\s+Google\s*(Drive|드라이브|Docs|문서|Slides|프레젠테이션|Sheets|스프레드시트|Forms|설문지)\s*$/i, '').trim();
    const named = title && !/^https?:\/{1,2}/i.test(title) && !/로드 중|loading/i.test(title) && title.length <= 80 ? title : '';
    const key = linkKey(url);
    const previous = found.get(key);
    if (!previous) found.set(key, { kind:'link', name:named || (known ? label : host), detail:known ? label : `${label} · ${host}`, host:url.hostname, url:url.href, named:Boolean(named) });
    else if (!previous.named && named) found.set(key, { ...previous, name:named, named:true });
  }
  let files = 0, links = 0, more = 0;
  const list = [];
  for (const { named, ...entry } of found.values()) {
    const room = entry.kind === 'file' ? files++ < fileLimit : links++ < linkLimit;
    if (room) list.push(entry); else more += 1;
  }
  list.more = more;
  return list;
}

module.exports = { parseMaterials, fileHosts, articleBody };
