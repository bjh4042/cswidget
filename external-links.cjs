// 개선 6번: 참코딩 앱 목록에서 온 주소를 아무 확인 없이 열지 않습니다.
// 선생님들이 자주 쓰는 배포 주소와 참쌤스쿨 도메인은 바로 열고,
// 처음 보는 도메인은 한 번 묻고 "다시 묻지 않기"를 고르면 기억합니다.
const knownSuffixes = [
  'chamssaem.com', 'chamssaem.kr', 'dolearn.ai',
  'vercel.app', 'lovable.app', 'netlify.app', 'github.io', 'pages.dev', 'web.app',
  'firebaseapp.com', 'glitch.me', 'replit.app', 'onrender.com', 'sites.google.com',
  // 블로그 글에 붙는 수업 자료 링크(시안 ③)
  'canva.link', 'canva.com', 'miricanvas.com', 'drive.google.com', 'docs.google.com', 'padlet.com', 'wordwall.net',
  'forms.gle', 'blog.naver.com', 'naver.me', 'notion.so', 'notion.site', 'vivasam.com', 'i-scream.co.kr', 'indischool.com', 'zep.us',
  'tkbell.co.kr', 'teacherville.co.kr', 'coolschool.co.kr'
];

function hostOf(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url.hostname.toLowerCase();
  } catch { return null; }
}

function isKnownHost(hostname) {
  return knownSuffixes.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`));
}

// 'open'   : 바로 연다
// 'ask'    : 처음 보는 도메인이라 묻는다
// 'block'  : https가 아니거나 잘못된 주소
function linkDecision(value, trustedHosts = []) {
  const hostname = hostOf(value);
  if (!hostname) return { action:'block', hostname:null };
  if (isKnownHost(hostname) || trustedHosts.includes(hostname)) return { action:'open', hostname };
  return { action:'ask', hostname };
}

// 소비 1번: 참쌤스쿨 사이트로 가는 링크에 '수업서랍에서 왔음' 꼬리표를 붙여 방문 통계에서 따로 볼 수 있게 합니다.
// 개인을 알아볼 수 있는 값은 넣지 않습니다. 이미 utm이 있는 주소는 건드리지 않습니다.
const trackedHosts = new Set(['chamssaem.com', 'www.chamssaem.com', 'chamssaem.kr', 'www.chamssaem.kr']);

function withUtm(href, medium = 'desktop', campaign = '') {
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || !trackedHosts.has(url.hostname) || url.searchParams.has('utm_source')) return href;
    url.searchParams.set('utm_source', 'lessonkit');
    url.searchParams.set('utm_medium', medium);
    if (campaign) url.searchParams.set('utm_campaign', campaign);
    return url.href;
  } catch { return href; }
}

module.exports = { linkDecision, isKnownHost, hostOf, knownSuffixes, withUtm };
