// 배포할 때 참쌤스쿨 블로그 전체 글과 공식 유튜브 전체 영상을 모아 기본 목록(feed-seed.json)에 넣습니다.
// GitHub Actions(release)가 빌드 전에 실행합니다. 실패해도 예전 목록은 그대로 두고 빌드는 계속합니다.
//   node scripts/crawl-all.cjs            → 블로그 + 유튜브
//   node scripts/crawl-all.cjs --blog     → 블로그만
// 서버에 부담을 주지 않도록 한 번에 하나씩, 요청 사이에 잠깐 쉽니다.
const fs = require('node:fs');
const path = require('node:path');
const { parseBlogArchive, parseBlog, parseVideos, decode } = require('../feeds.cjs');

const seedPath = path.join(__dirname, '..', 'feed-seed.json');
const channelId = 'UCHwOQ9wD0XJLnCEYiHQM1jQ';
const uploads = `UU${channelId.slice(2)}`;
const agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 ChamssaemLessonKit-seed';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const onlyBlog = process.argv.includes('--blog');

async function get(url, options = {}, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers:{ 'User-Agent':agent, 'Accept-Language':'ko-KR,ko;q=0.9', ...options.headers },
        signal:AbortSignal.timeout(20000) });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt >= tries) throw new Error(`${url}: ${error.message}`);
      await pause(1500 * attempt);
    }
  }
}

// ── 블로그 ────────────────────────────────────────────────
async function crawlBlogList(base, maxPages, label) {
  const records = [];
  const seen = new Set();
  for (let page = 1; page <= maxPages; page++) {
    const html = await get(`${base}${base.includes('?') ? '&' : '?'}page=${page}`);
    const entries = html ? parseBlogArchive(html) : [];
    const fresh = entries.filter((entry) => !seen.has(entry.id));
    if (!fresh.length) break;
    for (const entry of fresh) { seen.add(entry.id); records.push(entry); }
    if (page % 20 === 0) console.log(`  ${label}: ${page}쪽, ${records.length}개`);
    await pause(250);
  }
  return records;
}

// 블로그 왼쪽 분류 목록에서 분류 주소를 모읍니다. (예: /category/참쌤스쿨 에듀박스/협동미술)
function categoryLinks(html) {
  const links = new Map();
  for (const match of html.matchAll(/href="(\/category\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const href = match[1];
    let name;
    try { name = decodeURIComponent(href.replace(/^\/category\//, '')).replace(/\+/g, ' '); } catch { continue; }
    if (name) links.set(href, name);
  }
  return [...links.entries()];
}

async function crawlBlog() {
  console.log('블로그 전체 글 모으는 중…');
  const all = await crawlBlogList('https://chamssaem.com/category', 800, '전체');
  console.log(`  전체 목록 ${all.length}개`);
  if (all.length < 20) throw new Error('블로그 목록을 거의 받지 못했어요');

  // 분류별 목록을 돌며 글마다 분류 이름을 붙입니다(가장 깊은 분류).
  const home = await get('https://chamssaem.com/category');
  const categories = categoryLinks(home ?? '');
  console.log(`  분류 ${categories.length}개`);
  const categoryOf = new Map();
  for (const [href, name] of categories) {
    try {
      // 주소는 블로그가 준 그대로 씁니다('&'·','가 든 분류 이름이 두 번 인코딩되어 빈 목록이 되던 문제 수정).
      const entries = await crawlBlogList(`https://chamssaem.com${href}`, 300, name);
      for (const entry of entries) {
        const previous = categoryOf.get(entry.id);
        if (!previous || name.split('/').length > previous.split('/').length) categoryOf.set(entry.id, name);
      }
    } catch (error) { console.warn(`  분류 ${name} 건너뜀: ${error.message}`); }
  }

  // 최근 글은 RSS에 분류·본문 영상이 함께 있어 그 정보를 덧붙입니다.
  const rss = await get('https://chamssaem.com/rss').then((xml) => (xml ? parseBlog(xml) : [])).catch(() => []);
  const fromRss = new Map(rss.map((item) => [item.id, item]));
  const records = all.map((entry) => {
    const recent = fromRss.get(entry.id);
    // 분류는 블로그 분류 페이지에서 찾은 전체 경로('참쌤스쿨 에듀박스/수업자료 나눔')를 먼저 씁니다.
    const category = categoryOf.get(entry.id);
    return { ...entry, ...(recent ?? {}),
      categories:category ? [category] : recent?.categories?.length ? recent.categories : [],
      dateOnly:!recent, firstSeen:0 };
  });
  for (const item of rss) if (!records.some((record) => record.id === item.id)) records.unshift({ ...item, firstSeen:0 });
  records.sort((a, b) => (b.published ?? 0) - (a.published ?? 0));
  return records;
}

// ── 유튜브 ────────────────────────────────────────────────
function initialData(html) {
  const raw = /<script[^>]*id="yt-initial-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1]
    ?? /(?:var ytInitialData = |window\["ytInitialData"\] = )(\{.*?\});\s*<\/script>/s.exec(html)?.[1];
  return raw ? JSON.parse(raw) : {};
}

// 응답 속의 영상 항목과 다음 쪽 열쇠(continuation)를 찾습니다.
function walk(node, found = { videos:[], tokens:[] }) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { for (const item of node) walk(item, found); return found; }
  const legacy = node.playlistVideoRenderer;
  if (legacy?.videoId) {
    found.videos.push({ id:legacy.videoId,
      title:legacy.title?.runs?.map(({ text }) => text).join('') ?? legacy.title?.simpleText ?? '',
      ago:(legacy.videoInfo?.runs ?? []).map(({ text }) => text).join(''),
      duration:legacy.lengthText?.simpleText ?? null, playable:legacy.isPlayable !== false });
    return found;
  }
  const lockup = node.lockupViewModel;
  if (lockup?.contentId && lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
    const rows = lockup.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
    found.videos.push({ id:lockup.contentId, title:lockup.metadata?.lockupMetadataViewModel?.title?.content ?? '',
      ago:rows.flatMap((row) => row.metadataParts ?? []).map((part) => part.text?.content ?? '').join(' '), duration:null, playable:true });
    return found;
  }
  const token = node.continuationCommand?.token;
  if (token) found.tokens.push(token);
  for (const value of Object.values(node)) walk(value, found);
  return found;
}

// '3년 전', '5개월 전' 같은 글자로 대강의 날짜를 셉니다(올린 날짜를 못 받았을 때만 씀).
function fromAgo(text, now = Date.now()) {
  const match = /(\d+)\s*(초|분|시간|일|주|개월|년)\s*전/.exec(text ?? '');
  if (!match) return null;
  const unit = { 초:1e3, 분:6e4, 시간:36e5, 일:864e5, 주:6048e5, 개월:2592e6, 년:31536e6 }[match[2]];
  return now - Number(match[1]) * unit;
}

// 올린 날짜 알아내기: ① 재생 정보(player) ② 영상 정보(next)의 '2023. 5. 3.' ③ 영상 페이지. 앞에서 되면 뒤는 묻지 않습니다.
const method = { player:0, next:0, page:0, none:0 };
let innertube = { version:'2.20241201.00.00', key:null };
function koreanDate(text) {
  const match = /(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/.exec(text ?? '') ?? /(\d{4})-(\d{2})-(\d{2})/.exec(text ?? '');
  return match ? Date.parse(`${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}T12:00:00+09:00`) : NaN;
}
async function ask(endpoint, extra) {
  const body = await get(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false${innertube.key ? `&key=${innertube.key}` : ''}`, {
    method:'POST', headers:{ 'Content-Type':'application/json', 'X-Youtube-Client-Name':'1', 'X-Youtube-Client-Version':innertube.version },
    body:JSON.stringify({ context:{ client:{ clientName:'WEB', clientVersion:innertube.version, hl:'ko', gl:'KR' } }, ...extra })
  }, 2).catch(() => null);
  try { return JSON.parse(body ?? 'null'); } catch { return null; }
}
async function uploadDate(id) {
  const player = await ask('player', { videoId:id });
  const micro = player?.microformat?.playerMicroformatRenderer;
  let value = koreanDate(micro?.publishDate ?? micro?.uploadDate);
  if (Number.isFinite(value)) { method.player += 1; return value; }
  const next = await ask('next', { videoId:id });
  const texts = [];
  (function find(node) {
    if (!node || typeof node !== 'object') return;
    if (node.videoPrimaryInfoRenderer?.dateText) texts.push(node.videoPrimaryInfoRenderer.dateText.simpleText ?? '');
    if (node.dateText?.simpleText) texts.push(node.dateText.simpleText);
    for (const child of Object.values(node)) find(child);
  })(next);
  value = koreanDate(texts.find((text) => koreanDate(text)));
  if (Number.isFinite(value)) { method.next += 1; return value; }
  const html = await get(`https://www.youtube.com/watch?v=${id}&hl=ko&gl=KR`, { headers:{ Cookie:'CONSENT=YES+1' } }, 2).catch(() => null);
  const raw = /"uploadDate":"([^"]+)"/.exec(html ?? '')?.[1] ?? /"publishDate":"([^"]+)"/.exec(html ?? '')?.[1]
    ?? /itemprop="uploadDate" content="([^"]+)"/.exec(html ?? '')?.[1];
  value = raw ? Date.parse(raw.length === 10 ? `${raw}T12:00:00+09:00` : raw) : NaN;
  if (Number.isFinite(value)) { method.page += 1; return value; }
  method.none += 1;
  if (method.none <= 2) console.log(`  날짜 못 찾음 ${id}: player=${player ? Object.keys(player).slice(0, 6).join(',') : '없음'} playability=${player?.playabilityStatus?.status ?? '-'}`);
  return null;
}

const cacheDir = path.join(__dirname, '..', '.crawl-cache');
const datesFile = path.join(cacheDir, 'video-dates.json');
function readDates() {
  try { return JSON.parse(fs.readFileSync(datesFile, 'utf8')); } catch { return {}; }
}
function writeDates(dates) {
  fs.mkdirSync(cacheDir, { recursive:true });
  fs.writeFileSync(datesFile, JSON.stringify(dates));
}

async function crawlYoutube() {
  console.log('유튜브 전체 영상 모으는 중…');
  const page = await get(`https://www.youtube.com/playlist?list=${uploads}&hl=ko&gl=KR`);
  if (!page) throw new Error('업로드 목록을 받지 못했어요');
  const version = /"INNERTUBE_CLIENT_VERSION":"([^"]+)"/.exec(page)?.[1] ?? '2.20241201.00.00';
  const key = /"INNERTUBE_API_KEY":"([^"]+)"/.exec(page)?.[1];
  innertube = { version, key };
  let found = walk(initialData(page));
  const videos = [...found.videos];
  let token = found.tokens.at(-1);
  for (let round = 0; token && round < 60; round++) {
    const body = await get(`https://www.youtube.com/youtubei/v1/browse?prettyPrint=false${key ? `&key=${key}` : ''}`, {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ context:{ client:{ clientName:'WEB', clientVersion:version, hl:'ko', gl:'KR' } }, continuation:token })
    });
    found = walk(JSON.parse(body ?? '{}'));
    const fresh = found.videos.filter((video) => !videos.some((known) => known.id === video.id));
    if (!fresh.length) break;
    videos.push(...fresh);
    token = found.tokens.at(-1);
    await pause(400);
  }
  console.log(`  업로드 목록 ${videos.length}개`);
  if (videos.length < 10) throw new Error('영상 목록을 거의 받지 못했어요');

  // RSS(최근 15개)는 정확한 날짜와 설명이 있어 먼저 씁니다. 나머지는 영상 페이지에서 올린 날짜를 읽습니다.
  const rss = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`).then((xml) => (xml ? parseVideos(xml) : [])).catch(() => []);
  const fromRss = new Map(rss.map((item) => [item.id, item]));
  // 올린 날짜는 바뀌지 않으므로 지난번에 알아낸 날짜를 다시 씁니다(.crawl-cache, GitHub Actions 캐시에 보관).
  const known = readDates();
  const missing = videos.filter((video) => video.playable && !fromRss.has(video.id) && !known[video.id]).map((video) => video.id);
  console.log(`  올린 날짜를 새로 알아볼 영상 ${missing.length}개 (지난번에 알아 둔 것 ${Object.keys(known).length}개)`);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < missing.length) {
      const id = missing[next++];
      const value = await uploadDate(id);
      if (value) known[id] = value;
      done += 1;
      if (done % 100 === 0) { console.log(`  영상 날짜 ${done}/${missing.length}`); writeDates(known); }
      await pause(150);
    }
  };
  await Promise.all(Array.from({ length:8 }, worker));
  writeDates(known);
  console.log(`  날짜 알아낸 방법: ${JSON.stringify(method)}`);
  const records = [];
  let exact = 0;
  for (const [order, video] of videos.entries()) {
    if (!video.playable || !video.title) continue;
    const recent = fromRss.get(video.id);
    let published = recent?.published ?? known[video.id] ?? null;
    const dateApprox = !published;
    if (published) exact += 1; else published = fromAgo(video.ago);
    records.push({ id:video.id, title:decode(video.title).trim(), published, ...(dateApprox ? { dateApprox:true } : {}), description:recent?.description ?? '',
      requirements:recent?.requirements, duration:video.duration, order, firstSeen:0 });
  }
  console.log(`  정확한 올린 날짜 ${exact}개 / 전체 ${records.length}개`);
  records.sort((a, b) => (b.published ?? 0) - (a.published ?? 0));
  return records;
}

async function main() {
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const report = {};
  try {
    const blog = await crawlBlog();
    seed.blog = { records:blog, head:blog.slice(0, 30).map(({ id }) => id), checked:null, status:'seed', archiveChecked:null };
    report.blog = blog.length;
  } catch (error) { console.warn(`블로그를 모으지 못해 예전 목록을 씁니다: ${error.message}`); report.blog = `실패 (${seed.blog?.records?.length ?? 0}개 유지)`; }
  if (!onlyBlog) {
    try {
      const youtube = await crawlYoutube();
      seed.youtube = { records:youtube, head:youtube.slice(0, 30).map(({ id }) => id), checked:null, status:'seed' };
      report.youtube = youtube.length;
    } catch (error) { console.warn(`유튜브를 모으지 못해 예전 목록을 씁니다: ${error.message}`); report.youtube = `실패 (${seed.youtube?.records?.length ?? 0}개 유지)`; }
  }
  // 새 버전 없이 바꾸고 싶은 앱 설정(remote-config.json: 문제 알리기 폼 주소 등)을 목록에 함께 담습니다.
  try { seed.config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'remote-config.json'), 'utf8')); } catch { /* 없음 */ }
  seed.generated = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul' }).format(new Date());
  seed.crawled = { ...report, at:new Date().toISOString() };
  fs.writeFileSync(seedPath, JSON.stringify(seed));
  console.log(`기본 목록 저장: ${JSON.stringify(seed.crawled)}`);
  const oldest = seed.blog.records.at(-1);
  if (oldest) console.log(`  블로그 가장 오래된 글: ${new Date(oldest.published).toISOString().slice(0, 10)} ${oldest.title}`);
}

if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 0; });
module.exports = { categoryLinks, walk, fromAgo };
