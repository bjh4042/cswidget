const fs = require('node:fs/promises');
const path = require('node:path');

const channelId = 'UCHwOQ9wD0XJLnCEYiHQM1jQ';
const blogFeed = 'https://chamssaem.com/rss';
const videoFeed = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
const videoPage = 'https://www.youtube.com/@CHAMSSAEM/videos';
const appFeed = 'https://www.chamssaem.kr/api/tools?action=apps';
const playlist = 'PL8H00LuHOPX0Pp3p1f7DHcTnv0jWd7v94';
const playlistPage = `https://www.youtube.com/playlist?list=${playlist}`;
const playlistFeed = `https://www.youtube.com/feeds/videos.xml?playlist_id=${playlist}`;
// 개선 4번: 3분마다 확인하던 것을 약 20분(15~25분 사이 무작위)으로 늘렸습니다.
// 학교마다 같은 시각에 몰리지 않게 간격을 흩어 두고, '지금 확인'은 그대로 바로 됩니다.
const interval = 20 * 60 * 1000;
const intervalJitter = 5 * 60 * 1000;
const channelPageInterval = 6 * 60 * 60 * 1000;
// 최적화 3번: 블로그 목록 페이지는 RSS가 실패했거나 빠진 기간이 있을 때, 아니면 6시간에 한 번만 받습니다.
const archiveInterval = 6 * 60 * 60 * 1000;
const archiveUrl = (page) => `https://chamssaem.com/category?page=${page}`;
const entities = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', middot:'·', ensp:' ', emsp:' ', thinsp:' ', ndash:'–', mdash:'—', hellip:'…',
  lsquo:'‘', rsquo:'’', ldquo:'“', rdquo:'”', sbquo:'‚', bdquo:'„', laquo:'«', raquo:'»', lsaquo:'‹', rsaquo:'›', zwj:'', zwnj:'',
  bull:'•', sdot:'⋅', times:'×', divide:'÷', plusmn:'±', deg:'°', copy:'©', reg:'®', trade:'™', sect:'§', para:'¶', prime:'′', Prime:'″',
  larr:'←', rarr:'→', uarr:'↑', darr:'↓', harr:'↔', lArr:'⇐', rArr:'⇒', hearts:'♥', spades:'♠', clubs:'♣', diams:'♦', loz:'◊',
  frac12:'½', frac14:'¼', frac34:'¾', sup1:'¹', sup2:'²', sup3:'³', micro:'µ', cent:'¢', pound:'£', yen:'¥', euro:'€', won:'₩',
  check:'✓', cross:'✗', star:'☆', starf:'★', phone:'☎', female:'♀', male:'♂', sharp:'♯', flat:'♭', natur:'♮', iexcl:'¡', iquest:'¿' };

// 제목에 '&amp;bull;'처럼 두 겹으로 감싼 특수문자도 와서, 한 번 더 풉니다. 모르는 이름은 그대로 둡니다.
function decodeOnce(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z0-9]*);/gi, (raw, entity) => {
    if (Object.hasOwn(entities, entity)) return entities[entity];
    if (!entity.startsWith('#')) return raw;
    const code = entity.startsWith('#x') ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

function decode(text) {
  const once = decodeOnce(text);
  return once !== text && /&(#x[\da-f]+|#\d+|[a-z][a-z0-9]*);/i.test(once) ? decodeOnce(once) : once;
}

function plain(markup, length = 180) {
  return decode(markup.replace(/<[^>]*>/g, ' '))
    .replace(/https?:\/\/[^\s<>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, length);
}

function fields(markup, tag, restore = (value) => value) {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  return [...markup.matchAll(pattern)].map((match) => restore(match[1]));
}

function documentFields(xml, container) {
  const values = [];
  const markup = xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, value) => `\uE000${values.push(value) - 1}\uE001`);
  const read = (text, key) => fields(text, key, (value) => decode(value).replace(/\uE000(\d+)\uE001/g, (_, index) => values[index] ?? ''));
  return { entries: fields(markup, container), read };
}

function blogId(url) {
  return /^(?:https:\/\/(?:www\.)?chamssaem\.com|https:\/\/chamssaem\.tistory\.com)?\/(\d{1,9})(?:[/?#]|$)/.exec(url.trim())?.[1];
}

function youtubeIds(html) {
  const ids = new Set();
  for (const match of decode(html).matchAll(/(?:https?:)?\/\/(?:www\.|m\.)?(youtube(?:-nocookie)?\.com|youtu\.be)\/[^"'\s<>]+/gi)) {
    try {
      const url = new URL(match[0], 'https://chamssaem.com');
      const id = url.hostname.endsWith('youtu.be') ? url.pathname.slice(1)
        : url.searchParams.get('v') || /^\/(?:embed|shorts|live)\/([\w-]{11})(?:\/|$)/.exec(url.pathname)?.[1];
      if (/^[\w-]{11}$/.test(id ?? '')) ids.add(id);
    } catch { /* invalid link */ }
  }
  return [...ids].slice(0, 30);
}

const imageHosts = new Set(['blog.kakaocdn.net','t1.daumcdn.net','tistory1.daumcdn.net',
  'i1.daumcdn.net','www.chamssaem.kr','chamssaem.kr','ivraxclebyfkyimirole.supabase.co','i.ytimg.com']);

function safeThumbnail(value, base = 'https://chamssaem.com/') {
  if (typeof value !== 'string' || !value || value.length > 1600) return;
  try {
    const url = new URL(decode(value),base);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && imageHosts.has(url.hostname)) return url.href;
  } catch { /* malformed image URL */ }
}

function imageIn(markup) {
  for (const image of markup.matchAll(/<img\b[^>]*>/gi)) {
    const url = /\s(?:src|data-src)=["']([^"']+)["']/i.exec(image[0])?.[1];
    const safe = safeThumbnail(url);
    if (safe) return safe;
  }
}

function previewRequirements(markup) {
  const text = decode(String(markup ?? '').replace(/<\/(?:p|div|li)>|<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,' '));
  const materials = /(?:준비물|필요한 재료)\s*[:：]\s*([^\n<]{2,100})/.exec(text)?.[1]?.trim();
  const access = /로그인\s*(?:없이|불필요|필요\s*없)|회원가입\s*없이/.test(text) ? '로그인 없이 이용'
    : /로그인\s*(?:후|필수|필요)|로그인이\s*필요|계정\s*필수/.test(text) ? '로그인 필요' : undefined;
  return materials || access ? {materials,access} : undefined;
}

function videoDuration(video, lockup) {
  const text = video?.lengthText?.simpleText
    ?? lockup?.contentImage?.thumbnailViewModel?.overlays
      ?.flatMap((overlay) => overlay.thumbnailBottomOverlayViewModel?.badges ?? [])
      .map((badge) => badge.thumbnailBadgeViewModel?.text).find((value) => /^\d{1,3}:\d{2}(?::\d{2})?$/.test(value ?? ''));
  return /^\d{1,3}:\d{2}(?::\d{2})?$/.test(text ?? '') ? text : undefined;
}

function parseBlog(xml) {
  const { entries, read } = documentFields(xml, 'item');
  return entries.flatMap((entry) => {
    const id = blogId(read(entry,'link')[0] ?? '');
    const title = plain(read(entry,'title')[0] ?? '', 230);
    const published = Date.parse(read(entry,'pubDate')[0]);
    const description = read(entry,'description')[0] ?? '';
    return id && title && Number.isFinite(published) ? [{
      id, title, published, categories: read(entry,'category').map((category) => plain(category, 95)),
      description: plain(description), videos: youtubeIds(description), thumbnail:imageIn(description),
      requirements:previewRequirements(description)
    }] : [];
  });
}

function parseBlogArchive(html) {
  return [...html.matchAll(/<div class="post-item">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].flatMap(([, href, card]) => {
    const id = blogId(href);
    const title = plain(/<span class="title">([\s\S]*?)<\/span>/.exec(card)?.[1] ?? '', 230);
    const date = /<span class="date">\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\./.exec(card);
    if (!id || !title || !date) return [];
    const koreaDay = `${date[1]}-${date[2].padStart(2,'0')}-${date[3].padStart(2,'0')}`;
    const excerpt = /<span class="excerpt">([\s\S]*?)<\/span>/.exec(card)?.[1] ?? '';
    return [{ id, title, published: Date.parse(`${koreaDay}T00:00:00+09:00`), dateOnly:true,
      description: plain(excerpt), categories: [], videos: youtubeIds(excerpt), thumbnail:imageIn(card) }];
  });
}

function parseVideos(xml, requiredChannel = channelId) {
  const { entries, read } = documentFields(xml, 'entry');
  return entries.flatMap((entry) => {
    const id = read(entry,'yt:videoId')[0];
    const title = plain(read(entry,'title')[0] ?? '', 230);
    const published = Date.parse(read(entry,'published')[0]);
    if (!/^[\w-]{11}$/.test(id ?? '') || !title || !Number.isFinite(published)) return [];
    const publisher = read(entry,'yt:channelId')[0];
    if (requiredChannel && publisher !== requiredChannel) return [];
    const description = read(entry,'media:description')[0] ?? '';
    return [{id,title,published,description:plain(description),requirements:previewRequirements(description)}];
  });
}

function youtubePageData(html) {
  const data = /<script[^>]*id="yt-initial-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1]
    ?? /(?:var ytInitialData = |window\["ytInitialData"\] = )(\{.*?\});\s*<\/script>/s.exec(html)?.[1];
  return data ? JSON.parse(data) : {};
}

function parseVideoPage(html) {
  const parsed = youtubePageData(html);
  const publisher = parsed.metadata?.channelMetadataRenderer?.externalId;
  if (publisher && publisher !== channelId) return [];
  const tabs = parsed.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
  const grid = tabs.find(({ tabRenderer }) => tabRenderer?.selected)?.tabRenderer.content?.richGridRenderer;
  return (grid?.contents ?? []).flatMap((item, order) => {
    const video = item.richItemRenderer?.content?.videoRenderer;
    const lockup = item.richItemRenderer?.content?.lockupViewModel;
    const id = video?.videoId ?? lockup?.contentId;
    const title = plain(video?.title?.runs?.map(({ text }) => text).join('') ?? video?.title?.simpleText
      ?? lockup?.metadata?.lockupMetadataViewModel?.title?.content ?? '', 230);
    return /^[\w-]{11}$/.test(id ?? '') && title ? [{ id, title, published:null, order, description:'', duration:videoDuration(video,lockup) }] : [];
  });
}

function parsePlaylistPage(html) {
  const data = youtubePageData(html);
  const browse = data.contents?.twoColumnBrowseResultsRenderer;
  const selected = browse?.tabs?.find(({tabRenderer}) => tabRenderer?.selected)?.tabRenderer;
  const sections = selected?.content?.sectionListRenderer?.contents ?? [];
  const items = sections.flatMap(({itemSectionRenderer}) => itemSectionRenderer?.contents ?? []);
  const entries = items.flatMap((row) => row.playlistVideoListRenderer?.contents ?? [row]);
  return entries.flatMap((row, order) => {
    const legacy = row.playlistVideoRenderer;
    const lockup = row.lockupViewModel;
    const id = legacy?.videoId ?? lockup?.contentId;
    const title = plain(legacy?.title?.runs?.map(({text}) => text).join('')
      ?? lockup?.metadata?.lockupMetadataViewModel?.title?.content ?? '', 220);
    if (!/^[\w-]{11}$/.test(id ?? '') || !title || legacy?.isPlayable === false
      || (lockup && lockup.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO')) return [];
    return [{id,title,order,published:null,description:'',duration:videoDuration(legacy,lockup)}];
  });
}

function createReader(fetcher) {
  const cache = new Map();
  return async function read(url) {
    const previous = cache.get(url);
    const headers = {};
    if (previous?.etag) headers['If-None-Match'] = previous.etag;
    if (previous?.modified) headers['If-Modified-Since'] = previous.modified;
    const response = await fetcher(url, { headers, signal:AbortSignal.timeout(12000), redirect:'follow', cache:'no-cache' });
    if (response.status === 304 && previous) return previous.body;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > 8_000_000) throw new Error('Unexpected response size');
    cache.set(url, { body, etag:response.headers.get('etag'), modified:response.headers.get('last-modified') });
    return body;
  };
}

async function collectBlog(previous, read) {
  const items = await read(blogFeed).then(parseBlog).catch(() => []);
  const known = new Set(previous.head);
  const rssGap = known.size > 0 && items.length > 0 && !items.some(({id}) => known.has(id));
  const needArchive = !items.length || rssGap || Date.now() - (previous.archiveChecked ?? 0) >= archiveInterval;
  const firstPage = needArchive ? await read(archiveUrl(1)).then(parseBlogArchive).catch(() => []) : [];
  if (!items.length && !firstPage.length) throw new Error('Blog listings are unavailable');
  const records = new Map(items.map((item) => [item.id, item]));
  for (const item of firstPage) if (!records.has(item.id)) records.set(item.id,item);
  const head = [...records.keys()];
  let gap = known.size && !head.some((id) => known.has(id));
  if (gap) {
    for (let page = firstPage.length ? 2 : 1; page <= 10 && gap; page++) {
      try {
        const entries = parseBlogArchive(await read(archiveUrl(page)));
        if (!entries.length) break;
        for (const item of entries) {
          if (known.has(item.id)) { gap = false; break; }
          if (!records.has(item.id)) records.set(item.id, item);
        }
      } catch { break; }
    }
  }
  return { records:[...records.values()], head:gap ? previous.head : head,
    archiveChecked:firstPage.length ? Date.now() : previous.archiveChecked,
    status:gap ? 'gap' : items.length ? 'ready' : 'page' };
}

async function collectVideos(previous, read) {
  const rss = await read(videoFeed).then(parseVideos).catch(() => []);
  const ids = rss.map((item) => item.id);
  const known = new Set(previous.head);
  if (rss.length && ids.some((id) => known.has(id)) && Date.now() - (previous.pageChecked ?? 0) < channelPageInterval) {
    return { records:rss, head:ids, status:'ready', pageChecked:previous.pageChecked };
  }
  const page = await read(videoPage).then(parseVideoPage).catch(() => []);
  if (!rss.length && !page.length) throw new Error('Channel feed and channel page unavailable');
  const combined = new Map(page.map((item) => [item.id,item]));
  for (const item of rss) combined.set(item.id,{...combined.get(item.id),...item});
  const complete = !previous.head.length || [...combined.keys()].some((id) => previous.head.includes(id));
  return { records:[...combined.values()], head:complete ? (ids.length ? ids : [...combined.keys()]) : previous.head,
    pageChecked:page.length ? Date.now() : previous.pageChecked,
    status:complete ? (rss.length ? 'ready' : 'page') : 'gap' };
}

async function collectSongs(previous, read) {
  const xml = await read(playlistFeed).catch(() => '');
  const songs = xml.includes(`<id>yt:playlist:${playlist}</id>`) ? parseVideos(xml,null) : [];
  if (songs.length && Date.now() - (previous.pageChecked ?? 0) < channelPageInterval) {
    return {records:songs,head:songs.map(({id}) => id),status:'ready',pageChecked:previous.pageChecked};
  }
  const page = await read(playlistPage).then(parsePlaylistPage).catch(() => []);
  if (!songs.length && !page.length) throw new Error('Playlist unavailable');
  const entries = new Map(page.map((item) => [item.id,item]));
  for (const song of songs) entries.set(song.id,{ ...entries.get(song.id), ...song });
  return {records:[...entries.values()],head:songs.map(({id}) => id),status:songs.length ? 'ready' : 'page',
    pageChecked:page.length ? Date.now() : previous.pageChecked};
}

function parseApps(response) {
  const data = JSON.parse(response);
  if (!Array.isArray(data.apps)) throw new Error('Invalid app catalog');
  const records = new Map();
  for (const app of data.apps) {
    if (!app || app.status !== 'approved' || app.is_example) continue;
    if (!/^[\w-]{1,80}$/.test(app.id ?? '') || typeof app.name !== 'string' || !app.name.trim()) continue;
    try {
      const url = new URL(app.web_url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port
        || !/^[\w-]+(?:\.[\w-]+)*\.[a-z][a-z\d-]{1,}$/i.test(url.hostname)
        || /\.(?:local|internal)$/i.test(url.hostname)) continue;
      records.set(url.href, {
        id:app.id, title:plain(app.name,140), url:url.href,
        category:plain(String(app.category ?? ''),30), grade:plain(String(app.grade ?? ''),42),
        subjects:Array.isArray(app.subjects) ? app.subjects.filter((item) => typeof item === 'string').map((item) => plain(item,30)) : [],
        description:plain(String(app.short ?? ''),160),
        thumbnail:safeThumbnail(app.screenshots?.[0]?.url,'https://www.chamssaem.kr/'),
        requirements:previewRequirements(`${app.short ?? ''}\n${app.description ?? ''}`),
        published:Date.parse(app.created_at) || null
      });
    } catch { /* skip invalid app links */ }
  }
  if (data.apps.length && !records.size) throw new Error('Could not read app links');
  return [...records.values()].slice(0,1000);
}

const blank = () => ({ records: [], head: [], checked: null, status: 'waiting' });
const storageDate = (item) => item.dateOnly
  ? Math.min(item.firstSeen, item.published + 86400000 - 1)
  : (item.published ?? 0);

function mergeRecords(previous, incoming, now) {
  const records = new Map(previous.map((item) => [item.id, item]));
  for (const item of incoming) {
    const old = records.get(item.id);
    // Archive and channel page listings sometimes lack dates, categories, and video links.
    records.set(item.id, {
      ...old, ...item,
      published: item.dateOnly || item.published === null ? (old?.published ?? item.published) : item.published,
      dateOnly:Boolean(item.dateOnly && (!old?.published || old.dateOnly)),
      categories: item.categories?.length ? item.categories : old?.categories,
      videos: item.dateOnly && old?.videos ? [...new Set([...item.videos, ...old.videos])] : item.videos,
      title: item.published === null && old?.published ? old.title : item.title,
      description: item.description || old?.description || '',
      thumbnail:item.thumbnail ?? old?.thumbnail,
      duration:item.duration ?? old?.duration,
      requirements:item.requirements ?? old?.requirements,
      firstSeen: old?.firstSeen ?? now - (item.order ?? 0) * 1000,
      // 대강 센 날짜('3년 전')는 RSS에서 정확한 날짜가 오면 지웁니다.
      dateApprox: item.published && !item.dateOnly && !item.dateApprox ? undefined : (item.dateApprox ?? old?.dateApprox)
    });
  }
  return [...records.values()].sort((a,b) => (storageDate(b) - storageDate(a)) || (b.firstSeen - a.firstSeen)).slice(0, 6000);
}

// 9번: 매일 새벽 GitHub에서 블로그·유튜브 전체 목록을 새로 모아 둡니다(feed 가지의 feed.json).
// 앱은 하루에 한 번 이 목록을 받아, 새 글은 더하고 분류·날짜가 바뀐 글은 고칩니다.
function mergeRemote(records = [], remote = []) {
  const byId = new Map(records.map((record) => [record.id, record]));
  for (const item of remote) {
    if (!item?.id || typeof item.title !== 'string') continue;
    const known = byId.get(item.id);
    if (!known) { byId.set(item.id, { ...item, dateOnly:true, firstSeen:0 }); continue; }
    byId.set(item.id, { ...known, title:item.title || known.title,
      categories:item.categories?.length ? item.categories : known.categories,
      published:known.published && !known.dateOnly && !known.dateApprox ? known.published : (item.published ?? known.published),
      dateApprox:item.published && !item.dateApprox ? undefined : known.dateApprox,
      thumbnail:known.thumbnail ?? item.thumbnail });
  }
  return [...byId.values()].sort((a, b) => (b.published ?? 0) - (a.published ?? 0)).slice(0, 6000);
}

async function createFeeds({ cachePath, seedPath, fetcher = globalThis.fetch, log = console, onChange = () => {}, firstDelay = 0, remoteUrl = '' } = {}) {
  const read = createReader(fetcher);
  async function readState(file) {
    if (!file) return {};
    try { return JSON.parse(await fs.readFile(file, 'utf8')); }
    catch { return {}; }
  }
  const cached = await readState(cachePath);
  const seed = await readState(seedPath);
  // 예전 버전이 특수문자를 풀지 못하고 저장한 제목(&bull; 등)을 여기서 다시 풉니다.
  for (const source of [cached, seed]) {
    for (const key of ['blog', 'youtube', 'tools', 'songs']) {
      for (const record of source[key]?.records ?? []) {
        if (typeof record.title === 'string' && record.title.includes('&')) record.title = decode(record.title);
        if (typeof record.description === 'string' && record.description.includes('&')) record.description = decode(record.description);
      }
    }
  }
  // 새 버전에 든 전체 목록(seed)과 이 PC가 모아 둔 목록(cache)을 합칩니다. 같은 글은 이 PC에 있는 것이 우선입니다.
  const combine = (key) => {
    const merged = { ...blank(), ...seed[key], ...cached[key] };
    if (key !== 'tools' && seed[key]?.records?.length && cached[key]?.records?.length) {
      merged.records = mergeRecords(seed[key].records.map((record) => ({ ...record, dateOnly:true })), cached[key].records, 0);
    }
    return merged;
  };
  let state = { blog:combine('blog'), youtube:combine('youtube'), tools:combine('tools'), songs:combine('songs'), remote:cached.remote ?? null };
  let active = null;
  let lastAttempt = 0;

  async function refreshRemote() {
    if (!remoteUrl || Date.now() - (state.remote?.checked ?? 0) < 20 * 60 * 60 * 1000) return;
    try {
      const response = await fetcher(remoteUrl, { signal:AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = JSON.parse(await response.text());
      const generated = String(data.crawled?.at ?? data.generated ?? '');
      if (generated && generated !== state.remote?.generated) {
        if (Array.isArray(data.blog?.records) && data.blog.records.length > 100) state.blog = { ...state.blog, records:mergeRemote(state.blog.records, data.blog.records) };
        if (Array.isArray(data.youtube?.records) && data.youtube.records.length > 100) state.youtube = { ...state.youtube, records:mergeRemote(state.youtube.records, data.youtube.records) };
        log.info?.(`remote feed list ${generated}: blog ${data.blog?.records?.length ?? 0}, youtube ${data.youtube?.records?.length ?? 0}`);
      }
      // 앱 설정 몇 가지(문제 알리기 폼 주소 등)도 매일 목록과 함께 받습니다. 새 버전 없이 바꿀 수 있게.
      const config = data.config && typeof data.config === 'object' ? data.config : state.remote?.config;
      state.remote = { generated:generated || state.remote?.generated, checked:Date.now(), config };
    } catch (error) {
      log.warn('remote feed list failed:', error.message);
      state.remote = { ...state.remote, checked:Date.now() - 18 * 60 * 60 * 1000 }; // 2시간 뒤 다시
    }
  }

  async function refresh() {
    await refreshRemote();
    const run = async (key, collect) => {
      const previous = state[key];
      try {
        const result = await collect(previous, read);
        return { head:result.head, pageChecked:result.pageChecked, archiveChecked:result.archiveChecked,
          records:mergeRecords(previous.records, result.records, Date.now()),
          checked: Date.now(), status:result.status };
      } catch (error) {
        log.warn(`feed ${key} failed:`, error.message);
        return { ...previous, status:'error', error:error.message };
      }
    };
    const catalogue = async () => {
      try {
        const records = parseApps(await read(appFeed));
        return { records, checked:Date.now(), status:'ready' };
      } catch (error) {
        log.warn('feed tools failed:', error.message);
        return { ...state.tools, status:'error', error:error.message };
      }
    };
    const [blog,youtube,tools,songs] = await Promise.all([
      run('blog',collectBlog),run('youtube',collectVideos),catalogue(),run('songs',collectSongs)
    ]);
    state = {blog,youtube,tools,songs,remote:state.remote};
    if (cachePath) {
      try {
        await fs.mkdir(path.dirname(cachePath), { recursive: true });
        await fs.writeFile(`${cachePath}.tmp`, JSON.stringify(state));
        await fs.rename(`${cachePath}.tmp`, cachePath);
      } catch (error) {
        log.warn('Could not write the feed cache:', error.message);
      }
    }
  }

  function sync() {
    if (active || Date.now() - lastAttempt < 30000) return active ?? Promise.resolve();
    lastAttempt = Date.now();
    // 개선 16번: 화면이 3.5초마다 상태를 물어보지 않도록, 확인이 시작되고 끝날 때 알려 줍니다.
    active = refresh().finally(() => { active = null; onChange(); });
    onChange();
    return active;
  }
  let timer;
  let closed = false;
  const schedule = () => {
    if (closed) return;
    timer = setTimeout(() => { sync(); schedule(); }, interval + Math.round((Math.random() * 2 - 1) * intervalJitter));
    timer.unref?.();
  };
  schedule();
  // 개선 15번: 내장 기본 목록이 언제 만들어졌는지 함께 알려 줍니다.
  const seedDate = typeof seed.generated === 'string' ? seed.generated : null;
  const start = () => sync();
  if (firstDelay > 0) { const delayed = setTimeout(start, firstDelay); delayed.unref?.(); } else start();
  return { snapshot: () => ({ ...state, seedDate, syncing: Boolean(active) }), config: () => ({ ...(seed.config ?? {}), ...(state.remote?.config ?? {}) }), sync,
    close: () => { closed = true; clearTimeout(timer); } };
}

module.exports = { mergeRemote, createFeeds, interval, playlist, parseBlog, parseVideos, parseVideoPage, parseBlogArchive, parseApps, parsePlaylistPage, decode };
