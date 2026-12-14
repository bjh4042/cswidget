import { catalog } from './catalog.js';
import { koreaDate, rank } from './recommend.js';
import { listenTimer } from './play-timer.js';
import { buildFeedCards } from './feed-cards.js';

const el = (id) => document.getElementById(id);
const dateInput = el('lesson-date');
const queryInput = el('query');
const gradeInput = el('grade');
const subjectInput = el('subject');
const videoInput = el('videos-only');
const watch = el('watch');
const area = el('player-area');
const tabs = [...document.querySelectorAll('[data-category]')];
const dateText = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'long' });
const updateText = new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' });
const emptyFeeds = { blog:{records:[]}, youtube:{records:[]} };
let feeds = emptyFeeds;
let items = buildFeedCards(feeds, catalog, koreaDate());
let feedVersion = '';
let countLimit = 36;
let nextFeedCheck;
let pendingFeed;
let category = '';
let selectedDate = koreaDate();
let useToday = true;
let player = null;
let playerLoad = null;
let playerTimeout;
let generation = 0;
let previousFocus = null;
let playbackMonitor;

dateInput.value = selectedDate;
for (const subject of [...new Set(catalog.map((item) => item.subject))].sort((a,b) => a.localeCompare(b,'ko'))) {
  subjectInput.add(new Option(subject, subject));
}

function node(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
}

function external(text, url, className) {
  const anchor = node('a', className, text);
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  return anchor;
}

function art(item, className, lazy) {
  const cover = node('div', className);
  const image = node('img', item.video ? '' : 'logo-tile');
  image.alt = '';
  if (lazy) image.loading = 'lazy';
  if (item.video) {
    image.addEventListener('error', () => {
      image.className = 'logo-tile';
      image.src = 'assets/logo.png';
    }, { once: true });
  }
  image.src = item.video ? `https://i.ytimg.com/vi/${item.video}/mqdefault.jpg` : 'assets/logo.png';
  cover.append(image);
  return cover;
}

function actions(item) {
  const row = node('div', 'actions');
  if (item.video) {
    const button = node('button', 'btn', '▶ 영상 보기');
    button.type = 'button';
    button.setAttribute('aria-label', `${item.title} 영상 보기`);
    button.addEventListener('click', () => openVideo(item));
    row.append(button);
    for (const [index, id] of (item.moreVideos ?? []).entries()) {
      const extra = node('button', 'btn', `영상 ${index + 2}`);
      extra.type = 'button';
      extra.addEventListener('click', () => openVideo({ ...item, title:`${item.title} · 영상 ${index + 2}`, video:id }));
      row.append(extra);
    }
    if (!item.source.includes('youtube.com/')) row.append(external('출처 ↗', item.source, 'secondary'));
  } else {
    row.append(external('원본 자료 열기 ↗', item.source, 'btn'));
  }
  return row;
}

function renderFeatured(ranked) {
  const target = el('featured');
  const pick = ranked.find(({ timing }) => timing);
  if (!pick) {
    target.replaceChildren(node('p', 'subscribe', '이 날짜에 맞춘 추천 자료가 없습니다. 아래에서 학년이나 교과로 찾아보세요.'));
    return;
  }
  const { item, timing } = pick;
  const article = node('article', 'feature');
  const copy = node('div', 'feature-copy');
  copy.append(node('span', 'tag', `${item.topic} · ${timing.label}`), node('h2', '', item.title), node('p', '', item.description), actions(item));
  article.append(copy, art(item, 'feature-art', false));
  target.replaceChildren(article);
}

function card({ item, timing }) {
  const article = node('article', 'card');
  const copy = node('div', 'card-content');
  const tags = node('div', 'tags');
  const grades = item.grades.length === 6 ? '전 학년' : item.grades.length ? `${item.grades.join('·')}학년` : '';
  tags.append(node('span', 'tag', item.category), node('span', 'tag', [item.subject, grades].filter(Boolean).join(' · ')));
  if (item.origin) tags.append(node('span', 'tag', item.origin));
  if (timing) tags.append(node('span', 'tag season', timing.label));
  copy.append(tags, node('h3', '', item.title), node('p', '', item.description));
  if (item.published) copy.append(node('p', '', koreaDate(new Date(item.published))));
  if (item.edition) copy.append(node('p', '', item.edition));
  copy.append(actions(item));
  article.append(art(item, 'card-image', true), copy);
  return article;
}

function renderResults() {
  const live = category === 'blog' || category === 'youtube';
  const available = live ? items[category] : items.recommendations;
  const words = queryInput.value.toLocaleLowerCase('ko').trim().split(/\s+/).filter(Boolean);
  const filtered = available.filter((item) => {
    const content = [item.title, item.topic, item.subject, item.category, item.description, ...item.grades.map((grade) => `${grade}학년`)].join(' ').toLocaleLowerCase('ko');
    return (live || !category || item.category === category)
      && (!gradeInput.value || item.grades.includes(Number(gradeInput.value)))
      && (!subjectInput.value || item.subject === subjectInput.value)
      && (!videoInput.checked || item.video)
      && words.every((word) => content.includes(word));
  });
  el('result-count').textContent = `자료 ${filtered.length}개`;
  const ranked = live ? filtered.map((item) => ({ item })) : rank(filtered, selectedDate);
  el('results').replaceChildren(...(filtered.length
    ? ranked.slice(0, countLimit).map(card)
    : [node('p', 'empty', '조건에 맞는 자료가 없습니다. 검색어나 필터를 바꿔 보세요.')]));
  el('load-more').hidden = ranked.length <= countLimit;
}

function renderDate() {
  el('date-label').textContent = dateText.format(new Date(selectedDate));
  el('reset-date').hidden = useToday;
  renderFeatured(rank(items.recommendations, selectedDate));
  renderResults();
}

function refreshToday() {
  const today = koreaDate();
  if (!useToday || selectedDate === today) return;
  dateInput.value = selectedDate = today;
  renderDate();
}

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    category = tab.dataset.category;
    countLimit = 36;
    for (const candidate of tabs) candidate.setAttribute('aria-pressed', String(candidate === tab));
    renderResults();
  });
}
for (const control of [queryInput, gradeInput, subjectInput, videoInput]) {
  control.addEventListener(control === queryInput ? 'input' : 'change', () => {
    countLimit = 36;
    renderResults();
  });
}
el('load-more').addEventListener('click', () => {
  const existing = el('results').childElementCount;
  countLimit += 36;
  renderResults();
  el('results').children[existing]?.querySelector('button, a')?.focus();
});
dateInput.addEventListener('change', () => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
    dateInput.value = selectedDate;
    return;
  }
  selectedDate = dateInput.value;
  useToday = selectedDate === koreaDate();
  renderDate();
});
el('reset-date').addEventListener('click', () => {
  dateInput.value = selectedDate = koreaDate();
  useToday = true;
  renderDate();
  dateInput.focus();
});
window.addEventListener('focus', refreshToday);
setInterval(refreshToday, 30000);

function feedSource(label, source) {
  if (source.status === 'error') return `${label} 연결 실패`;
  if (source.status === 'gap') return `${label} 일부 기간 확인 필요`;
  if (source.status === 'seed') return `${label} 기본 목록`;
  if (source.status === 'page') return `${label} 채널 페이지에서 확인`;
  return source.checked ? `${label} ${updateText.format(source.checked)} 확인` : `${label} 확인 대기`;
}

function renderFeeds(state) {
  const message = state.syncing ? '블로그와 유튜브 확인 중…'
    : [feedSource('블로그', state.blog), feedSource('유튜브', state.youtube)].join(' · ');
  const status = el('feed-status');
  if (status.textContent !== message) status.textContent = message;
  el('sync-feed').disabled = state.syncing;
  const version = JSON.stringify([state.blog.records,state.youtube.records]);
  if (version === feedVersion) return;
  feedVersion = version;
  feeds = state;
  items = buildFeedCards(feeds, catalog, koreaDate());
  const focus = document.activeElement;
  const target = focus?.closest('#results, #featured');
  // Keep reading and keyboard focus in place until the user leaves the list.
  if (target) target.addEventListener('focusout', () => setTimeout(() => {
    if (!target.contains(document.activeElement)) renderDate();
  }), { once:true });
  else renderDate();
}

function pollFeeds(manual = false) {
  if (pendingFeed) return pendingFeed;
  clearTimeout(nextFeedCheck);
  let delay = 60000;
  const options = manual ? { method:'POST', headers:{ 'X-Lesson-Refresh':'1' } } : {};
  pendingFeed = fetch('/api/feeds', options).then(async (response) => {
    if (!response.ok) throw new Error('Could not load feeds');
    const state = await response.json();
    renderFeeds(state);
    if (state.syncing) delay = 3500;
  }).catch(() => {
    el('feed-status').textContent = '새 글 확인에 연결할 수 없습니다. 이전 자료는 계속 볼 수 있습니다.';
    el('sync-feed').disabled = false;
  }).finally(() => {
    pendingFeed = null;
    nextFeedCheck = setTimeout(pollFeeds, delay);
  });
  return pendingFeed;
}
el('sync-feed').addEventListener('click', async () => {
  await pendingFeed;
  pollFeeds(true);
});

function loadPlayerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!playerLoad) {
    playerLoad = new Promise((resolve, reject) => {
      const script = node('script');
      let timeout;
      const fail = () => {
        clearTimeout(timeout);
        script.remove();
        playerLoad = null;
        reject(new Error('YouTube IFrame API unavailable'));
      };
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT);
      };
      script.src = 'https://www.youtube.com/iframe_api';
      script.addEventListener('error', fail, { once: true });
      timeout = setTimeout(fail, 12000);
      document.head.append(script);
    });
  }
  return playerLoad;
}

function stopPlayer() {
  generation += 1;
  el('big-timer').hidden = true;
  clearTimeout(playerTimeout);
  playbackMonitor?.close();
  playbackMonitor = null;
  if (player) {
    try { player.destroy(); } catch { /* the frame may already be gone */ }
    player = null;
  }
  area.replaceChildren();
}

function monitorPlayback(item, activePlayer) {
  const clock = item.minutes ? listenTimer(item.minutes * 60) : null;
  let finished = false;
  let played = false;
  let lastReport = 0;
  let volume;

  function report(ended = false) {
    if (finished || !item.token || !item.video || (!played && !ended)) return;
    const position = ended ? 0 : activePlayer.getCurrentTime?.();
    if (Number.isFinite(position)) window.lessonPlayback?.report(item.token,position,ended);
    finished = ended;
  }

  const timer = setInterval(() => {
    const now = performance.now();
    if (now - lastReport >= 8000) { report(); lastReport = now; }
    if (!clock) return;
    const remaining = clock.remaining();
    const seconds = Math.ceil(remaining);
    const clockText = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`;
    el('player-status').textContent = `남은 재생 ${clockText}`;
    // 편의 3번: 학생도 볼 수 있게 남은 시간을 크게 띄웁니다. 누르면 작게/크게 바뀝니다.
    const big = el('big-timer');
    big.hidden = false;
    big.textContent = clockText;
    big.classList.toggle('ending', seconds <= 30);
    if (remaining <= 6) {
      const level = activePlayer.getVolume?.();
      if (volume === undefined && Number.isFinite(level)) volume = level;
      if (volume !== undefined) activePlayer.setVolume?.(Math.round(volume * remaining / 6));
    }
    if (remaining === 0) {
      activePlayer.pauseVideo?.();
      message(item,'설정한 시간이 되어 음악을 멈췄습니다.',false);
    }
  }, 500);

  return {
    setPlaying(value) { if (value) played = true; clock?.setPlaying(value); if (!value) report(); },
    ended() { report(true); },
    close() {
      clearInterval(timer);
      report();
      if (volume !== undefined) activePlayer.setVolume?.(volume);
    }
  };
}

// 소비 3번: 영상이 끝나면 이어서 볼 자료를 보여 줍니다.
const kindLabel = { video:'영상', song:'노래', app:'수업 앱', blog:'블로그' };
function showRelated(item, pane) {
  if (!item.token || !window.lessonPlayback?.related) return;
  window.lessonPlayback.related(item.token, (list) => {
    if (!list.length || !pane.isConnected) return;
    const box = node('section', 'related');
    box.append(node('h3', '', '이어서 볼 만한 자료'));
    const grid = node('div', 'related-grid');
    for (const entry of list) {
      const card = node('button', 'related-card');
      card.type = 'button';
      const cover = node('span', `related-cover kind-${entry.kind}`);
      if (entry.thumbnail) {
        const image = node('img');
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.src = entry.thumbnail;
        image.addEventListener('error', () => image.remove(), { once:true });
        cover.append(image);
      }
      cover.append(node('span', 'related-kind', kindLabel[entry.kind] ?? ''));
      card.append(cover, node('strong', '', entry.title), node('small', '', entry.timing));
      card.addEventListener('click', () => window.lessonPlayback.open(entry.id));
      grid.append(card);
    }
    box.append(grid);
    pane.append(box);
  });
}

function message(item, text, isError) {
  stopPlayer();
  const pane = node('div', 'player-message');
  const replay = node('button', 'btn', isError ? '다시 연결' : '▶ 다시 보기');
  replay.type = 'button';
  replay.addEventListener('click', () => play(isError ? item : {...item,resume:0}));
  pane.append(node('p', '', text), replay);
  area.replaceChildren(pane);
  if (!isError) showRelated(item, pane);
  el('player-status').textContent = isError ? '인터넷 연결 또는 학교 네트워크의 재생 허용 여부를 확인해 주세요.' : '';
  replay.focus();
}

async function play(item) {
  stopPlayer();
  const current = generation;
  el('player-status').textContent = '영상 연결 중…';
  area.append(node('p', 'player-message', '영상을 불러오는 중입니다.'));
  try {
    const api = await loadPlayerApi();
    if (current !== generation) return;
    const iframe = node('iframe');
    const url = new URL(`https://www.youtube-nocookie.com/embed/${item.playlist ? 'videoseries' : item.video}`);
    url.search = new URLSearchParams({ enablejsapi:'1', origin:location.origin, rel:'0', playsinline:'1',
      ...(item.playlist ? {listType:'playlist',list:item.playlist} : {}),
      ...(item.minutes ? {loop:'1', ...(!item.playlist ? {playlist:item.video} : {})} : {}),
      ...(item.video && item.resume > 0 ? {start:String(item.resume)} : {}) });
    iframe.title = item.title;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    iframe.src = url.href;
    area.replaceChildren(iframe);
    playerTimeout = setTimeout(() => {
      if (current === generation) message(item, '영상 연결 시간이 초과됐습니다.', true);
    }, 19000);
    player = new api.Player(iframe, {
      events: {
        onReady() {
          if (current !== generation) return;
          clearTimeout(playerTimeout);
          playbackMonitor = monitorPlayback(item,player);
          el('player-status').textContent = item.resume ? '재생을 누르면 이전 위치에서 이어집니다.' : '플레이어의 재생 버튼을 눌러 주세요.';
        },
        onStateChange(event) {
          if (current !== generation) return;
          const playing = event.data === api.PlayerState.PLAYING;
          playbackMonitor?.setPlaying(playing);
          if (!item.playlist && !item.minutes && event.data === api.PlayerState.ENDED) {
            playbackMonitor?.ended();
            message(item,'영상이 끝났습니다.',false);
          }
          if (playing && !item.minutes) el('player-status').textContent = '';
        },
        onError(event) {
          if (current !== generation) return;
          message(item, [101, 150].includes(event.data)
            ? '게시자가 외부 앱에서의 재생을 제한한 영상입니다.'
            : '이 영상을 지금 재생할 수 없습니다.', true);
        }
      }
    });
  } catch {
    if (current === generation) message(item, '유튜브 플레이어에 연결할 수 없습니다.', true);
  }
}

function openVideo(item) {
  previousFocus = document.activeElement;
  el('watch-title').textContent = item.title;
  el('watch-source').href = item.source;
  // A YouTube-only source would open the watch page with its accompanying recommendations.
  el('watch-source').hidden = item.source.includes('youtube.com/');
  watch.showModal();
  el('close-watch').focus();
  play(item);
}

function fromDesktopMenu() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const video = params.get('video');
  const playlist = params.get('playlist');
  const title = params.get('title');
  const minutes = Number(params.get('minutes'));
  const resume = Math.round(Number(params.get('resume')));
  const screens = Number(params.get('screens'));
  const options = { music:params.get('kind') === 'music', screens:Number.isFinite(screens) ? screens : 1, token:params.get('token'), resume:Number.isFinite(resume) ? Math.max(0,Math.min(86400,resume)) : 0,
    minutes:[5,10,20].includes(minutes) ? minutes : 0 };
  try {
    const source = new URL(params.get('source'));
    if (!title || source.protocol !== 'https:') return null;
    if (/^[\w-]{11}$/.test(video ?? '')) return {video,title,source:source.href,...options};
    if (/^PL[\w-]{10,64}$/.test(playlist ?? '')) return {playlist,title,source:source.href,...options};
    return null;
  } catch { return null; }
}

function showDesktopVideo(item) {
  document.documentElement.classList.add('desktop-player');
  // 노래 창은 작게 띄우므로 머리 부분을 줄이고, 자료 칸은 쓰지 않습니다.
  document.documentElement.classList.toggle('music-player', Boolean(item.music));
  el('close-watch').firstChild.textContent = item.music ? '노래 끄기 ' : '메뉴로 돌아가기 ';
  if (item.music) document.title = `${item.title} · 차곡차곡 노래`;
  // 편의 1·2번: 영상 창에서도 QR 공유, 다른 화면으로 옮기기, 전체 화면
  const controls = window.lessonPlayback?.window;
  el('share-watch').hidden = !controls;
  el('present-watch').hidden = !controls || Boolean(item.music);
  el('mini-watch').hidden = !controls;
  if (item.token) window.lessonPlayback?.upnext?.(item.token, showUpNext);
  openVideo(item);
  if (!item.music) { showMaterials(item); showFollow(item); }
}

// 시안 ③: 영상 아래 '이 글의 자료'
const fileColors = { hwp:'hwp', hwpx:'hwp', pdf:'pdf', ppt:'ppt', pptx:'ppt', doc:'doc', docx:'doc', xls:'xls', xlsx:'xls', zip:'zip' };
// 2·3·6번: '이어서' 줄 — 수업 순서 다음 · 다음 편 · 같은 그림책. 수업 화면에서는 '다음 ›' 단추로.
// 3번: 바구니 영상 이어서 틀기 — 5초 세고 다음 영상
let upNextTimer = null;
function hideUpNext() {
  clearInterval(upNextTimer);
  upNextTimer = null;
  el('up-next').hidden = true;
}
function showUpNext(next) {
  hideUpNext();
  let left = 5;
  const go = () => { hideUpNext(); window.lessonPlayback.open(next.id); };
  el('up-next-title').textContent = next.title;
  const label = () => { el('up-next-label').textContent = `바구니 다음 영상 ${next.order} · ${left}초 뒤에 틀어요`; };
  label();
  el('up-next').hidden = false;
  el('up-next-go').onclick = go;
  el('up-next-stop').onclick = hideUpNext;
  upNextTimer = setInterval(() => { left -= 1; if (left <= 0) go(); else label(); }, 1000);
}

function showFollow(item) {
  const section = el('follow');
  section.hidden = true;
  el('present-next').hidden = true;
  if (!item.token || !window.lessonPlayback?.follow) return;
  window.lessonPlayback.follow(item.token, (list) => {
    if (!list.length) return;
    el('follow-list').replaceChildren(...list.map((entry) => {
      const card = node('button', 'follow-card');
      card.type = 'button';
      const cover = node('span', `related-cover kind-${entry.kind}`);
      if (entry.thumbnail) {
        const image = node('img');
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.src = entry.thumbnail;
        image.addEventListener('error', () => image.remove(), { once:true });
        cover.append(image);
      }
      card.append(cover, node('span', 'follow-text'));
      card.lastChild.append(node('small', '', entry.label), node('strong', '', entry.title));
      card.addEventListener('click', () => window.lessonPlayback.open(entry.id));
      return card;
    }));
    section.hidden = false;
    const first = list[0];
    if (/^수업 순서|^다음 편/.test(first.label)) {
      const next = el('present-next');
      next.textContent = `다음 › ${first.title}`;
      next.onclick = () => window.lessonPlayback.open(first.id);
      next.hidden = !document.documentElement.classList.contains('presenting');
      next.dataset.ready = '1';
    } else delete el('present-next').dataset.ready;
  });
}

function showMaterials(item) {
  const section = el('materials');
  section.hidden = true;
  el('watch').classList.remove('has-materials');
  if (!item.token || !window.lessonPlayback?.materials) return;
  const cards = new Map();
  let queue = [];
  let lastQueued = null;
  el('materials-all').hidden = true;
  el('materials-all').disabled = false;
  window.lessonPlayback.materials(item.token, (type, ...data) => {
    if (type === 'list') {
      const [list, postUrl, more = 0] = data;
      if (!list.length) return;
      const linkCount = list.filter((material) => material.kind === 'link').length;
      el('materials-title').textContent = `이 글의 자료 ${list.length}개${more ? ` (외 ${more}개는 블로그 글에서)` : ''}`;
      el('materials-say-text').textContent = linkCount === list.length ? '이 영상에 쓰는 자료가 있어요. 아래 링크를 누르면 자료가 있는 사이트로 가요!'
        : linkCount ? '이 영상에 쓰는 자료도 있어요. 파일은 바로 받고, ↗ 표시는 자료가 있는 사이트로 가요!'
        : '이 영상에 쓰는 자료도 있어요. 아래에서 바로 받으세요!';
      el('materials-post').href = postUrl;
      el('materials-list').replaceChildren(...list.map((material) => {
        const card = node('div', 'material');
        const main = node('button', 'material-main');
        main.type = 'button';
        const mark = node('span', `material-mark ${material.kind === 'link' ? 'link' : `file-${fileColors[material.ext] ?? 'etc'}`}`,
          material.kind === 'link' ? '↗' : (material.ext || '파일').toUpperCase().slice(0, 4));
        mark.setAttribute('aria-hidden', 'true');
        const text = node('span', 'material-text');
        const status = node('small', '', material.kind === 'link' ? `${material.detail} · 열기 ↗` : `${material.size ? `${material.size} · ` : ''}받기 ↓`);
        text.append(node('strong', '', material.name), status);
        main.append(mark, text);
        main.addEventListener('click', () => window.lessonPlayback.material(item.token, material.index));
        const extra = node('span', 'material-extra');
        extra.hidden = true;
        for (const [label, action] of [['열기', 'open'], ['폴더', 'folder']]) {
          const button = node('button', 'material-small', label);
          button.type = 'button';
          button.addEventListener('click', () => window.lessonPlayback.material(item.token, material.index, action));
          extra.append(button);
        }
        card.append(main, extra);
        cards.set(material.index, { card, status, extra, main, file:material.kind !== 'link', done:false });
        return card;
      }));
      // 8번: 파일이 둘 이상이면 '모두 받기' — 하나씩 차례로 받고, 다 받으면 받은 폴더를 엽니다.
      const files = list.filter((material) => material.kind !== 'link');
      el('materials-all').hidden = files.length < 2;
      el('materials-all').textContent = `모두 받기 (${files.length})`;
      el('materials-all').onclick = () => {
        queue = files.map((material) => material.index).filter((index) => !cards.get(index)?.done);
        if (!queue.length) { window.lessonPlayback.material(item.token, files.at(-1).index, 'folder'); return; }
        el('materials-all').disabled = true;
        el('materials-all').textContent = '받는 중…';
        lastQueued = queue.at(-1);
        window.lessonPlayback.material(item.token, queue.shift());
      };
      section.hidden = false;
      el('watch').classList.add('has-materials');
    }
    if (type === 'download') {
      const [index, state, detail] = data;
      const entry = cards.get(index);
      if (!entry) return;
      if (state === 'progress') entry.status.textContent = detail === null ? '받는 중…' : `받는 중… ${detail}%`;
      if (state === 'done') { entry.status.textContent = '받았어요 · 다운로드 폴더'; entry.extra.hidden = false; entry.card.classList.add('done'); entry.done = true; }
      if (state === 'failed') entry.status.textContent = '받지 못했어요 · 다시 누르기';
      if ((state === 'done' || state === 'failed') && lastQueued !== null) {
        if (queue.length) window.lessonPlayback.material(item.token, queue.shift());
        else {
          const all = el('materials-all');
          all.disabled = false;
          all.textContent = '받은 폴더 열기';
          const folderIndex = [...cards].find(([, value]) => value.done)?.[0];
          if (folderIndex !== undefined) window.lessonPlayback.material(item.token, folderIndex, 'folder');
          lastQueued = null;
        }
      }
    }
  });
}

el('close-watch').addEventListener('click', () => watch.close());
el('share-watch').addEventListener('click', () => window.lessonPlayback?.window('share'));
el('present-watch').addEventListener('click', () => window.lessonPlayback?.window('present'));
// 1번: 작게 띄우기
el('mini-watch').addEventListener('click', () => window.lessonPlayback?.window('mini'));
window.lessonPlayback?.mini?.((on) => {
  document.documentElement.classList.toggle('mini', on);
  el('mini-watch').textContent = on ? '크게' : '작게 띄우기';
  el('mini-watch').title = on ? '원래 크기로' : '화면 오른쪽 아래에 작게, 다른 창 위에 띄워요';
});
// 6번: 수업 화면 — 모서리 QR, 활동 타이머(벽시계로 세고, 끝나면 '끝!')
let activityTimer = null;
function stopActivity() {
  clearInterval(activityTimer);
  activityTimer = null;
  if (!document.documentElement.classList.contains('presenting') || !el('big-timer').dataset.activity) return;
  el('big-timer').hidden = true;
  delete el('big-timer').dataset.activity;
}
for (const button of document.querySelectorAll('#present-timer [data-minutes]')) {
  button.addEventListener('click', () => {
    stopActivity();
    const minutes = Number(button.dataset.minutes);
    if (!minutes) return;
    const end = Date.now() + minutes * 60000;
    const big = el('big-timer');
    big.dataset.activity = '1';
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      big.hidden = false;
      big.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '끝!';
      big.classList.toggle('ending', left <= 30);
      if (!left) { clearInterval(activityTimer); activityTimer = null; }
    };
    tick();
    activityTimer = setInterval(tick, 250);
  });
}
window.lessonPlayback?.present?.((on, qr) => {
  document.documentElement.classList.toggle('presenting', on);
  el('present-watch').textContent = on ? '수업 화면 끝내기' : '수업 화면';
  el('present-qr').hidden = !on || !qr;
  if (qr) el('present-qr').querySelector('img').src = qr;
  el('present-timer').hidden = !on;
  el('present-next').hidden = !on || !el('present-next').dataset.ready;
  if (!on) { clearInterval(activityTimer); activityTimer = null; if (el('big-timer').dataset.activity) { el('big-timer').hidden = true; delete el('big-timer').dataset.activity; } }
});
el('big-timer').addEventListener('click', () => el('big-timer').classList.toggle('small'));
window.addEventListener('keydown', (event) => {
  if (event.key === 'F11' && window.lessonPlayback?.window) { event.preventDefault(); window.lessonPlayback.window('present'); }
});
window.addEventListener('pagehide', () => playbackMonitor?.close());
// 수업 화면에서 Esc는 창을 닫지 않고 수업 화면만 끝냅니다.
watch.addEventListener('cancel', (event) => {
  if (document.documentElement.classList.contains('presenting')) { event.preventDefault(); window.lessonPlayback?.window('present'); }
});
watch.addEventListener('close', () => {
  stopPlayer();
  if (document.documentElement.classList.contains('desktop-player')) { window.close(); return; }
  if (previousFocus?.isConnected) previousFocus.focus();
});
const desktopVideo = fromDesktopMenu();
if (desktopVideo) {
  showDesktopVideo(desktopVideo);
  window.addEventListener('hashchange', () => {
    const next = fromDesktopMenu();
    if (next) showDesktopVideo(next);
  });
} else {
  renderDate();
  pollFeeds();
}
