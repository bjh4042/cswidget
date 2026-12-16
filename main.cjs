const { app, BrowserWindow, session:electronSession, clipboard, dialog, globalShortcut, ipcMain, nativeTheme, Menu, nativeImage, screen, shell, Tray, net, powerMonitor } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./server.cjs');
const { placePopup, placeBubble } = require('./popup-position.cjs');
const { playlist } = require('./feeds.cjs');
const { sources, quietTime, koreaMinutes, clockLabel, preferGrade, toggleFavorite, recordKey, mergeSearch, unreadSources, historyEntry, unreadKeysOf, seenAfterOpening,
  semesterKey, semesterLabel, recordUsage, relatedItems, kindOf } = require('./desktop-records.cjs');
const { createLog } = require('./app-log.cjs');
const { linkDecision, withUtm } = require('./external-links.cjs');
const { checkForUpdate, isNewer } = require('./update-check.cjs');
const { dockSide, dockedBounds } = require('./badge-dock.cjs');
const { roundedShape } = require('./window-shape.cjs');
const { searchRegions, currentWeather, validRegion } = require('./weather.cjs');
const { parseMaterials } = require('./materials.cjs');
const qrcode = require('qrcode-generator');
const packageInfo = require('./package.json');

const title = '참쌤스쿨 수업서랍';
const sizes = { small: 66, normal: 84, large: 106 };
const asset = (...parts) => path.join(__dirname, 'web', ...parts);
const allowedSources = new Set(['chamssaem.com', 'www.dolearn.ai']);
const appDirectory = path.resolve(__dirname);
const windows = process.platform === 'win32';
const appId = 'com.chamssaem.lessonkit';
const portablePath = app.isPackaged && windows && process.env.PORTABLE_EXECUTABLE_FILE;
// 최적화 2번: Windows 시작 때 켜진 것을 알 수 있게 --startup 인자를 붙여 등록합니다.
const loginCommand = { path:portablePath || process.execPath, args:app.isPackaged ? ['--startup'] : [appDirectory,'--startup'] };
const launchedAtLogin = process.argv.includes('--startup');
const loginDelay = launchedAtLogin ? 45000 : 0;
let badge, panel, tray, site, settingsPath, dragging, models;
const defaultShortcut = 'Control+Alt+K';
let searchShortcut = defaultShortcut;
const custom = require('./customize.cjs');
const { watchBusyScreen } = require('./busy-screen.cjs');
let busyScreen = null; // 9번: 전체 화면·발표 중인지(윈도우만)
// 테마 색(설정 → 화면). 모든 창의 <html data-color>에 붙여 colors.css가 강조색을 바꿉니다.
const colorThemes = [['green','초록 (기본)'],['blue','파랑'],['purple','보라'],['orange','주황'],['pink','분홍'],['gray','먹색'],['christmas','크리스마스 🎄']];
function applyColor(win) {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
  const color = JSON.stringify(settings.colorTheme || 'green');
  win.webContents.executeJavaScript(`document.documentElement.dataset.color = ${color}`).catch(() => {});
}
function applyColorAll() {
  for (const win of BrowserWindow.getAllWindows()) applyColor(win);
  drawPanel();
}
const fontScales = [[0.9,'작게'],[1,'보통'],[1.15,'크게'],[1.3,'아주 크게']];
// 아침 노래 시각: 시(6~17시)와 분(10분 단위)을 따로 고릅니다.
const morningHours = [6,7,8,9,10,11,12,13,14,15,16,17];
const morningMinutes = [0,10,20,30,40,50];
const validMorningTime = (value) => Number.isInteger(value) && morningHours.includes(Math.floor(value / 60)) && morningMinutes.includes(value % 60);
const quietStarts = [510, 520, 540];
const quietEnds = [730, 780, 830, 870, 890, 940, 990];
let settings = { schema:2, theme:'system', size:'normal', onTop:true, alertMode:'daily', quiet:false,
  quietStart:540, quietEnd:870, hideBadgeInQuiet:false, myGrade:0, seen:{}, history:[], favorites:[], trustedHosts:[],
  fontScale:1, playerDisplay:'same', dockEdges:true, dock:null, onboarded:false, snoozedDate:'',
  morningSong:{ enabled:false, time:520 }, lastMorning:'', lastWeekly:'', videoNotified:null, usage:null,
  region:null, snowEffect:true, basket:[], snoozedUntil:'', lastBubble:'', tourStep:0,
  used:[], alertLog:{ date:'', list:[] }, periodNotified:[], busyQuiet:true,
  chime:true, autoReport:true, installReported:false, colorTheme:'green', quietKind:'periods', timetable:{ ...custom.timetableDefaults }, categoryPrefs:{}, menuLayout:'', startView:'menu', shortcut:defaultShortcut };
let panelReady = false;
let badgeReady = false;
let mode = '';
let group = 'all';
let returnRoute;
let focusRequest;
let session = 0;
let bubbleTimer;
let notice = '';
let cache;
let sentItems = ''; // 패널에 마지막으로 보낸 목록(버전|묶음|새 자료). 같으면 다시 보내지 않습니다.
let serial = 0;
let quitting = false;
// 영상 창과 노래 창을 따로 둡니다. 차곡차곡 노래를 틀어 둔 채 다른 영상을 열어도 노래가 끊기지 않게 합니다.
const players = { video:{ win:null, playback:null }, music:{ win:null, playback:null } };
function slotOf(sender, frame) {
  return Object.values(players).find((slot) => slot.win && !slot.win.isDestroyed() && slot.win.webContents === sender
    && (!frame || frame === sender.mainFrame)) ?? null;
}
let playbackSerial = 0;
let unreadView;
let timerMinutes = 0;
let lessonDate = '';
let quietHidden = false;
let quietOverride = false;
let updateInfo = { status:'idle' };
let pickOffset = 0;
let pickDate = '';
let searchRequest = null;
let shareWindow;
let welcome;
let badgeDot = null;
let peekTimer;
let specialPick = null;
let bubbleHeight = 300;
let menuHeight = 0;
let weatherInfo = null;
let snowPreviewUntil = 0;
const materialsCache = new Map();
let bubbleAction = null;
let lastBadgeClick = 0;

// 배포 전 실행 확인(스모크 테스트): `수업서랍.exe --smoke-test=결과파일` 로 켜면 창이 뜨는지만 확인하고 스스로 꺼집니다.
// 설정·기록은 임시 폴더에 두어 쓰던 설정을 건드리지 않습니다. (GitHub Actions가 설치 파일을 공개하기 전에 실행)
const smokeFile = process.argv.find((arg) => arg.startsWith('--smoke-test='))?.slice('--smoke-test='.length) ?? '';

app.setName(title);
app.setPath('userData', smokeFile ? path.join(app.getPath('temp'), 'ChamssaemLessonKit-smoke') : path.join(app.getPath('appData'), 'ChamssaemLessonKit'));
if (windows) app.setAppUserModelId(appId);
const log = createLog(path.join(app.getPath('userData'), 'logs'));
let crashShown = false;
process.on('uncaughtException', (error) => {
  log.error('uncaught', error);
  try { autoReport('main', error); } catch { /* 보내기 실패는 무시 */ }
  try { flushSettings(); } catch { /* 설정 경로가 아직 없을 수 있음 */ }
  if (!crashShown && app.isReady()) {
    crashShown = true;
    dialog.showErrorBox(title, `예상하지 못한 오류가 생겼어요.\n오류 내용은 참쌤스쿨에 자동으로 알려 드렸어요. 더 알려 주실 내용은 로고 오른쪽 클릭 → 설정 → 문제 알리기로 보내 주세요.\n\n${error.message}`);
  }
});
process.on('unhandledRejection', (reason) => {
  log.error('unhandled rejection', reason instanceof Error ? reason : String(reason));
  try { autoReport('main', reason); } catch { /* 보내기 실패는 무시 */ }
});
app.on('render-process-gone', (_event, _contents, details) => log.error('renderer gone', details));
app.on('child-process-gone', (_event, details) => log.warn('child process gone', details));

// 개선 14번: 위치뿐 아니라 모든 설정이 들어 있으므로 settings.json으로 이름을 바꾸고 schema 번호를 붙였습니다.
// 0.9.0의 position.json이 있으면 한 번 옮겨 오고 지웁니다.
function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsPath, 'utf8')); }
  catch { /* 새 파일이 없으면 예전 파일을 확인 */ }
  const legacy = path.join(path.dirname(settingsPath), 'position.json');
  try {
    const old = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    old.migratedFrom = 'position.json';
    log.info('settings migrated from position.json');
    return old;
  } catch { return {}; }
}

function removeLegacySettings() {
  const legacy = path.join(path.dirname(settingsPath), 'position.json');
  try { if (fs.existsSync(settingsPath) && fs.existsSync(legacy)) fs.unlinkSync(legacy); }
  catch (error) { log.warn('Could not remove position.json:', error.message); }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    const temporary = `${settingsPath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(settings));
    fs.renameSync(temporary,settingsPath);
  } catch (error) {
    log.warn('Could not save launcher settings:', error.message);
  }
}

function theme() {
  return settings.theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') : settings.theme;
}

function logoIcon(currentTheme) {
  return nativeImage.createFromPath(asset('assets',currentTheme === 'dark' ? 'launcher-dark.png' : 'launcher.png'));
}

function positionBadge(x, y) {
  const width = sizes[settings.size];
  const { workArea } = screen.getDisplayMatching({ x, y, width, height:width });
  return {
    x: Math.min(Math.max(x, workArea.x), Math.max(workArea.x, workArea.x + workArea.width - width)),
    y: Math.min(Math.max(y, workArea.y), Math.max(workArea.y, workArea.y + workArea.height - width)),
    width, height:width
  };
}

// 최적화 1번: 맞춤법 검사를 끕니다. 켜져 있으면 Google 서버에서 사전을 내려받고 창마다 메모리를 더 씁니다.
function webWindowOptions(preload) {
  return { contextIsolation:true, sandbox:true, nodeIntegration:false, spellcheck:false, ...(preload ? { preload } : {}) };
}

function localWindow(win) {
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
}

// ── 7번 수업 바구니 ─────────────────────────────────────
const dayLabel = new Intl.DateTimeFormat('ko-KR', { timeZone:'UTC', month:'long', day:'numeric', weekday:'short' });
function basketLabel(day, today) {
  const diff = Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
  const when = diff === 0 ? '오늘' : diff === 1 ? '내일' : diff < 0 ? '지난' : '';
  return `${when ? `${when} · ` : ''}${dayLabel.format(new Date(`${day}T00:00:00Z`))} 수업`;
}
// 지난 수업은 일주일 뒤에 바구니에서 뺍니다. 한 사람이 담는 양은 100개까지.
function trimBasket(basket, today) {
  const cutoff = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  return basket.filter((entry) => entry && entry.key && entry.item && /^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? '') && entry.date >= cutoff).slice(0, 100);
}
// 바구니: 날짜 → 교시(없으면 맨 뒤) → 담은 순서
function sortBasket(list) {
  return [...list].sort((a,b) => a.date.localeCompare(b.date) || (a.period || 99) - (b.period || 99) || a.added - b.added);
}
function addDaysIso(iso, days) {
  return new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
}
// 4번: 오늘 말풍선 기록 → 자료 목록(같은 자료는 한 번, 최근 것부터)
function alertItems(all, today) {
  const log = settings.alertLog?.date === today ? settings.alertLog.list : [];
  const byKey = new Map(all.map((item) => [recordKey(item), item]));
  const seenKeys = new Set();
  const out = [];
  for (const entry of [...log].reverse()) {
    const item = entry.item ?? byKey.get(entry.key);
    if (!item || seenKeys.has(entry.key)) continue;
    seenKeys.add(entry.key);
    out.push({ ...item, id:`alert${out.length}`, timing:`${clockLabel(entry.minute)} · ${entry.message || '오늘의 추천'}` });
  }
  return out;
}
function logAlert(message, pick) {
  if (!pick) return;
  const today = models.koreaDate();
  const list = settings.alertLog?.date === today ? settings.alertLog.list : [];
  const key = recordKey(pick);
  const item = { ...historyEntry(pick, null).item, hashtags:pick.hashtags, published:pick.published };
  updateSettings({alertLog:{ date:today, list:[...list, { key, item, message:String(message ?? '').slice(0, 60), minute:koreaMinutes() }].slice(-20) }});
}
function markUsed(item) {
  const key = recordKey(item);
  updateSettings({used:[{ key, date:models.koreaDate() }, ...settings.used.filter((entry) => entry.key !== key)].slice(0, 1500)});
}
// 9번: 전체 화면(수업 화면 포함)·발표 중이면 말풍선을 미룹니다.
function screenBusy() {
  if (settings.busyQuiet === false) return false;
  if (Object.values(players).some((slot) => slot.win && !slot.win.isDestroyed() && slot.win.isFullScreen())) return true;
  return Boolean(busyScreen?.busy());
}

function basketToday(today) {
  return settings.basket.filter((entry) => entry.date === today);
}

// ── 4번 새 학기 준비 묶음 ─────────────────────────────────
const newTermWords = /학급\s*세우기|첫\s*만남|첫날|새\s*학기|새학기|신학기|자기\s*소개|학급\s*규칙|학급\s*운영|교실\s*환경|환경\s*구성|이름표|명렬표|시간표|학급\s*목표|1인\s*1역|개학|학년\s*마무리|학급\s*마무리|종업|수료/;
function newTermSeason(date) {
  const md = date.slice(5);
  if (md >= '02-10' && md <= '03-15') return '새 학기 준비';
  if (md >= '08-05' && md <= '09-10') return '2학기 준비';
  if (md >= '12-10' || md <= '01-05') return '학년 마무리';
  return '';
}
function newTermItems(all, date) {
  const season = newTermSeason(date);
  if (!season) return [];
  const wanted = season === '학년 마무리' ? /학년\s*마무리|학급\s*마무리|종업|수료|롤링\s*페이퍼|학년말|한 해|1년/ : newTermWords;
  const seen = new Set();
  return all.filter((item) => item.category !== '채널 소식' && (wanted.test(`${item.originalTitle ?? item.title} ${item.topic ?? ''}`) || (season !== '학년 마무리' && item.blogName === '교실 환경 자료')))
    .filter((item) => { const key = (item.clean ?? item.title).replace(/\s+/g, ''); if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => (b.published ?? 0) - (a.published ?? 0)).slice(0, 60)
    .map((item) => ({ ...item, timing:season }));
}

// 비 오는 날(이슬비·비·소나기 코드)엔 '우산 가져가' 한 마디
function todayWord(date) {
  const raining = Boolean(weatherInfo && [51,53,55,56,57,61,63,65,66,67,80,81,82].includes(weatherInfo.code));
  const word = models.wordOfDay?.(date, { raining });
  return word ? { text:word.text, reason:word.reason } : null;
}

// ── 10번 다음 기념일 한 줄 ─────────────────────────────────
// 오늘부터 30일 안의 가장 가까운 기념일과, 그날 쓸 자료 개수
function nextOccasion(today, recommend) {
  for (let offset = 0; offset <= 30; offset++) {
    const iso = new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    const label = models.occasionOn(iso);
    if (!label) continue;
    const count = recommend(iso, 60).filter((item) => String(item.timing ?? '').startsWith(label)).length;
    return { label, iso, days:offset, count };
  }
  return null;
}

// 자료 목록·날짜가 바뀔 때만 다시 만드는 무거운 바탕(카드 만들기·순위·날짜별 추천).
// 즐겨찾기·바구니·최근 사용처럼 자주 바뀌는 것은 todayView에서 이 바탕 위에 가볍게 얹습니다.
let base;
function baseView(state, date, slot) {
  const tools = state.tools?.records ?? [];
  const songs = state.songs?.records ?? [];
  if (base?.date === date && base.blog === state.blog.records && base.youtube === state.youtube.records
    && base.tools === tools && base.songs === songs && base.slot === slot) return base;
  const cards = models.buildFeedCards(state, models.catalog, date);
  const ranked = models.rank(cards.recommendations, date);
  const toolsCards = models.appCards(tools,date);
  const songCards = models.songMenu(songs,date,slot,playlist);
  const details = ({item,timing}) => ({ ...item, timing:timing?.label });
  const all = mergeSearch({recommended:ranked.map(details),blog:cards.blog,youtube:cards.youtube,tools:toolsCards,songs:songCards});
  // 같은 날의 추천은 한 번만 계산합니다(이번 주 꾸러미·오늘·고른 날·다가오는 기념일이 함께 씀).
  const byDay = new Map();
  const recommend = (iso, limit = 30) => {
    const key = `${iso}|${limit}`;
    if (!byDay.has(key)) {
      if (byDay.size >= 200) byDay.clear();
      byDay.set(key, models.dateRecommendations(all, iso, limit));
    }
    return byDay.get(key);
  };
  base = { date, blog:state.blog.records, youtube:state.youtube.records, tools, songs, slot,
    cards, ranked, toolsCards, songCards, details, all, recommend,
    newterm:newTermItems(all, date), upcoming:nextOccasion(date, recommend) };
  return base;
}

function todayView() {
  const date = models.koreaDate();
  const selectedDate = lessonDate || date;
  const state = site.feeds.snapshot();
  const slot = models.songSlot();
  const { cards, ranked, toolsCards, songCards, details, all, recommend, newterm, upcoming } = baseView(state, date, slot);
  if (cache?.base === base && cache.history === settings.history
    && cache.selectedDate === selectedDate && cache.favorites === settings.favorites && cache.myGrade === settings.myGrade
    && cache.basket === settings.basket && cache.categoryPrefs === settings.categoryPrefs
    && cache.used === settings.used && cache.alertLog === settings.alertLog) {
    return { ...cache.view, state };
  }
  const grade = settings.myGrade;
  // 소비 7번: 이번 주(월~금) 계기교육·시기별 자료를 한 꾸러미로 묶습니다.
  // 주말에는 다음 주, 평일에는 오늘부터 금요일까지를 봅니다. 날짜 표시는 오늘 기준으로 맞춥니다.
  const anchorDay = weekday(date) >= 5 ? new Date(Date.parse(date) + (7 - weekday(date)) * 86400000).toISOString().slice(0,10) : date;
  const weekDays = models.weekOf(anchorDay).slice(0,5).map(({iso}) => iso).filter((iso) => iso >= date);
  const dayNames = ['월','화','수','목','금'];
  const bundle = new Map();
  for (const kind of ['계기교육','시기별 수업']) {
    for (const day of weekDays) {
      for (const item of recommend(day,8)) {
        if (item.dateKind !== kind || bundle.has(recordKey(item))) continue;
        const label = day === date ? item.timing : `${dayNames[weekday(day)]}요일 수업 · ${String(item.timing ?? '').split('·')[0].trim()}`;
        bundle.set(recordKey(item),{ ...item, timing:label });
      }
    }
  }
  const dateItems = preferGrade(recommend(selectedDate),grade);
  const todayItems = selectedDate === date ? dateItems : preferGrade(recommend(date),grade);
  const groups = {
    week:preferGrade([...bundle.values()],grade).slice(0,8),
    all:preferGrade(all,grade),
    date:dateItems,
    계기교육:preferGrade(ranked.filter(({item}) => item.category === '계기교육').map(details),grade),
    교과교육:preferGrade(ranked.filter(({item}) => item.category === '교과교육').map(details),grade),
    blog:cards.blog,
    youtube:cards.youtube,
    tools:preferGrade(toolsCards,grade),
    songs:songCards,
    recent:settings.history.map(({item,position,opened}) => ({...item,resume:position,opened})),
    favorites:settings.favorites.map(({item,key}) => ({...item,resume:settings.history.find((entry) => entry.key === key)?.position ?? 0})),
    // 4번: 새 학기 준비 묶음(2월 중순~3월 중순, 8월 초~9월 초에 메뉴 한 줄로)
    newterm,
    // 7번: 수업 바구니 — 수업 날짜순, 날짜를 이름표로
    basket:sortBasket(settings.basket)
      .map(({item,date:day,key,period}) => ({...item,basketKey:key,basketDate:day,basketPeriod:period ?? 0,
        timing:`${basketLabel(day,date)}${period ? ` · ${period}교시` : ''}`})),
    // 4번: 오늘 뜬 말풍선의 자료를 다시 보기(최근 것부터)
    alerts:alertItems(all, date)
  };
  // 9번: 숨긴 분류는 빼고, 좋아하는 분류는 추천 묶음 맨 앞으로(내 자료 묶음은 그대로)
  const prefs = settings.categoryPrefs;
  for (const name of ['week','all','date','계기교육','교과교육','newterm']) groups[name] = custom.applyCategoryPrefs(groups[name], prefs, true);
  for (const name of ['blog','youtube']) groups[name] = custom.applyCategoryPrefs(groups[name], prefs, false);
  // 6번: 최근 반년 안에 쓴 자료는 추천 묶음에서 뒤로(쓴 날은 ✓로 표시)
  const usedOn = new Map(settings.used.map(({key, date:day}) => [key, day]));
  const recently = addDaysIso(date, -180);
  const fresh = (item) => !(usedOn.get(recordKey(item)) >= recently);
  for (const name of ['week','date','계기교육','교과교육','newterm']) groups[name] = [...groups[name].filter(fresh), ...groups[name].filter((item) => !fresh(item))];
  const favoriteKeys = new Set(settings.favorites.map(({key}) => key));
  const basketDates = new Map();
  for (const entry of settings.basket) basketDates.set(entry.key, [...(basketDates.get(entry.key) ?? []), entry.date]);
  const entry = ranked.find(({timing}) => timing) ?? ranked.find(({item}) => item.published) ?? ranked[0];
  // 편의 6번: 오늘의 추천 후보를 여러 개 두고 '다른 추천'으로 넘깁니다.
  const todayList = custom.applyCategoryPrefs(todayItems.length ? todayItems : entry ? [details(entry)] : [], prefs, true);
  const candidates = [...todayList.filter(fresh), ...todayList.filter((item) => !fresh(item))].slice(0,12)
    .map((item, index) => ({...item,id:`today:${index}`}));
  const items = new Map();
  for (const [group, entries] of Object.entries(groups)) {
    groups[group] = entries.flatMap((entry) => {
      const item = { ...entry, id:`${group}:${entry.id}`, sources:entry.sources ?? (group in sources ? [group] : []),
        favorite:favoriteKeys.has(recordKey(entry)), basket:basketDates.get(recordKey(entry)) ?? [], used:usedOn.get(recordKey(entry)) ?? '' };
      items.set(item.id, item);
      // A blog article can include several videos. Keep each playable in the compact menu.
      return [item, ...(item.moreVideos ?? []).map((video, index) => {
        const extra = { ...item, id:`${item.id}:${video}`, title:`${item.title} · 영상 ${index + 2}`, video };
        items.set(extra.id, extra);
        return extra;
      })];
    });
  }
  for (const candidate of candidates) {
    candidate.favorite = favoriteKeys.has(recordKey(candidate));
    candidate.basket = basketDates.get(recordKey(candidate)) ?? [];
    candidate.used = usedOn.get(recordKey(candidate)) ?? '';
    items.set(candidate.id, candidate);
  }
  const toolPick = groups.tools[0] ?? null;
  const week = models.weekOf(selectedDate);
  const view = { date, selectedDate, candidates, toolPick, groups, items, week, upcoming, version:++serial };
  cache = { view, base, selectedDate,
    history:settings.history, favorites:settings.favorites, myGrade:settings.myGrade, basket:settings.basket, categoryPrefs:settings.categoryPrefs,
    used:settings.used, alertLog:settings.alertLog };
  return { ...view, state };
}

function syncLabel(state) {
  if (state.syncing) return '새 자료와 앱 확인 중…';
  const labels = [];
  const failed = [];
  const seedOnly = [];
  for (const [key,name] of Object.entries(sources)) {
    const feed = state[key];
    if (!feed) continue;
    if (feed.status === 'error') {
      failed.push(name);
      if (!feed.checked) seedOnly.push(name);
    }
    else if (feed.status === 'gap') labels.push(`${name} 일부 기간 확인 필요`);
    else if (feed.checked) labels.push(`${name} ${new Intl.DateTimeFormat('ko-KR',{
      timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'
    }).format(feed.checked)} 확인`);
    else seedOnly.push(name);
  }
  // 개선 15번: 한 번도 새로 받지 못한 출처는 '최신'이 아니라 내장 기본 목록이라고 기준일과 함께 알립니다.
  if (failed.length) labels.unshift(`${failed.length === Object.keys(sources).length ? '자료' : failed.join('·')} 연결 실패`);
  const sameNames = seedOnly.length && seedOnly.every((name) => failed.includes(name));
  if (seedOnly.length) labels.push(`${sameNames ? '' : `${seedOnly.join('·')} `}기본 목록${state.seedDate ? `(${state.seedDate.replaceAll('-','.')} 기준)` : ''}`);
  return labels.join(' · ') || '저장된 자료';
}

function unseen(state) {
  if (unreadView && unreadView.seen === settings.seen
    && Object.keys(sources).every((name) => unreadView.sources[name] === state[name]?.records)) return unreadView.data;
  const ids = unreadSources(state,settings.seen);
  const counts = Object.fromEntries(Object.entries(ids).map(([key,list]) => [key,list.length]));
  const keys = new Set();
  for (const [type, entries] of Object.entries(ids)) {
    const incoming = new Set(entries);
    for (const item of state[type]?.records ?? []) {
      if (incoming.has(item.id)) for (const key of unreadKeysOf(type, item)) keys.add(key);
    }
  }
  const total = Object.values(counts).reduce((sum,count) => sum+count,0);
  const signature = Object.entries(ids).map(([type,list]) => `${type}:${[...list].sort().join(',')}`).join('|');
  const data = {ids,counts,keys,total,signature};
  unreadView = { data, seen:settings.seen, sources:Object.fromEntries(Object.keys(sources).map((name) => [name,state[name]?.records])) };
  return data;
}

function markSeen(selected) {
  const state = site.feeds.snapshot();
  const groups = selected === 'all' ? Object.keys(sources) : [selected];
  const seen = {...settings.seen};
  for (const type of groups) if (type in sources) seen[type] = (state[type]?.records ?? []).map(({id}) => id);
  updateSettings({seen});
  drawPanel();
  refreshBadgeDot();
}

// 편의 17번: 하단 상태를 점 색(초록·주황·빨강)과 짧은 글로 요약합니다. 자세한 내용은 마우스를 올리면 보입니다.
function statusInfo(state) {
  if (state.syncing) return { level:'busy', short:'확인 중…' };
  const feeds = Object.keys(sources).map((key) => state[key]).filter(Boolean);
  const failed = feeds.filter((feed) => feed.status === 'error').length;
  const checked = feeds.map((feed) => feed.checked).filter(Boolean);
  if (failed === feeds.length) return { level:'error', short:'연결 안 됨 · 기본 목록' };
  if (failed) return { level:'warn', short:'일부 연결 실패' };
  if (!checked.length) return { level:'warn', short:'기본 목록' };
  if (feeds.some((feed) => feed.status === 'gap')) return { level:'warn', short:'일부 기간 확인 필요' };
  return { level:'ok', short:`${new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'}).format(Math.max(...checked))} 확인` };
}

function shortDayLabel(iso) {
  const day = new Date(`${iso}T00:00:00Z`);
  return `${day.getUTCMonth() + 1}/${day.getUTCDate()}(${'일월화수목금토'[day.getUTCDay()]})`;
}
// 1.7 되돌리기: 바구니·즐겨찾기·씀 표시를 바꾸기 바로 전 값을 잠깐 기억해 둡니다.
let undoInfo = null;
function remember(key, text) { undoInfo = { key, value:settings[key], text, at:Date.now() }; }
function undoView() {
  return undoInfo && Date.now() - undoInfo.at < 6000 ? { text:undoInfo.text, token:undoInfo.at } : null;
}
// 1.7 첫 화면: 지금 추천 다음 두 개를 작게 더 보여 줍니다.
function morePicks(view) {
  if (specialPick || view.candidates.length < 2) return [];
  const pick = (index) => view.candidates[(pickOffset + index) % view.candidates.length];
  const out = [];
  for (let index = 1; index < Math.min(3, view.candidates.length); index++) {
    const item = pick(index);
    out.push({ id:item.id, title:item.title, video:item.video, thumbnail:item.thumbnail, duration:item.duration,
      timing:item.timing, topic:item.topic, app:item.app, song:item.song, playlist:item.playlist, resume:item.resume });
  }
  return out;
}

function currentPick(view) {
  if (pickDate !== view.date) { pickDate = view.date; pickOffset = 0; }
  return view.candidates.length ? view.candidates[pickOffset % view.candidates.length] : null;
}

// 시안 ①: 시간대에 맞는 첫인사
function greeting() {
  const minute = koreaMinutes();
  if (settings.colorTheme === 'christmas' && ['12-24','12-25'].includes(models.koreaDate().slice(5))) return '메리 크리스마스, 선생님!';
  if (minute < 11 * 60) return '좋은 아침이에요, 선생님!';
  if (minute < 17 * 60) return '오후도 힘내세요, 선생님!';
  return '오늘도 수고 많으셨어요, 선생님!';
}

// 날씨: 지역을 고른 경우에만 받아 오고, 눈이 오면 대화창에 눈을 내립니다.
function snowActive() {
  if (Date.now() < snowPreviewUntil) return true;
  // 크리스마스 테마는 날씨와 관계없이 메뉴에 눈이 내려요(눈 효과를 끄면 안 내림).
  if (settings.colorTheme === 'christmas' && settings.snowEffect) return true;
  return Boolean(settings.snowEffect && weatherInfo?.snowing && Date.now() - weatherInfo.checked < 3 * 60 * 60 * 1000);
}

function weatherView() {
  if (!settings.region || !weatherInfo) return null;
  const place = settings.region.label.split(',')[0];
  return { text:`${place} · ${weatherInfo.label}${weatherInfo.temp === null ? '' : ` ${weatherInfo.temp}°`}`, snowing:weatherInfo.snowing };
}

async function refreshWeather() {
  if (!validRegion(settings.region)) { weatherInfo = null; return; }
  try {
    const before = weatherInfo?.snowing;
    weatherInfo = await currentWeather((url, options) => net.fetch(url, options), settings.region);
    log.info(`weather ${weatherInfo.code}`);
    if (before !== weatherInfo.snowing || mode) drawPanel();
  } catch (error) {
    log.warn('weather failed:', error.message);
  }
}

// 알림음 켜면 한 번 들려 줍니다.
function previewChime() {
  if (panelReady && panel && !panel.isDestroyed()) panel.webContents.send('panel:chime');
}

function previewSnow() {
  snowPreviewUntil = Date.now() + 30000;
  showPanel('menu');
  setTimeout(() => drawPanel(), 30500);
}

// 6번: '수업 시간엔 조용히' — 교시 시간표(쉬는 시간·점심엔 알림) 또는 예전처럼 한 구간
const gradeLabel = (code) => ({ 10:'유치원', 11:'중고등' })[code] ?? (code ? `${code}학년` : '');
function quietActive() {
  if (!settings.quiet) return false;
  if (settings.quietKind === 'periods') return Boolean(custom.classNow(new Date(), settings.timetable));
  return quietTime(new Date(),settings.quietStart,settings.quietEnd);
}

function drawPanel() {
  if (!site || !panelReady || !mode || !badge.isVisible()) return;
  const anchor = badge.getBounds();
  const work = screen.getDisplayMatching(anchor).workArea;
  const placement = mode === 'bubble'
    ? placeBubble(anchor, work, bubbleHeight, settings.fontScale, settings.dock)
    : placePopup(anchor, work, mode, settings.fontScale, mode === 'menu' ? menuHeight : 0);
  const view = todayView();
  const unread = unseen(view.state);
  const status = statusInfo(view.state);
  updateBadgeDot(unread.total);
  const current = panel.getBounds();
  if (Object.keys(placement.bounds).some((key) => current[key] !== placement.bounds[key])) panel.setBounds(placement.bounds);
  // 목록(수천 개)은 바뀌었을 때만 보냅니다. 그대로면 null을 보내 패널이 가진 목록을 그대로 쓰게 합니다.
  const itemsKey = mode === 'list' ? `${view.version}|${group}|${unread.signature}` : '';
  const sameItems = mode === 'list' && itemsKey === sentItems;
  sentItems = itemsKey;
  panel.webContents.send('panel:view', {
    items:sameItems ? null : mode === 'list' ? view.groups[group].map((item) => ({...item, fresh:unread.keys.has(recordKey(item))})) : [],
    today:specialPick ?? currentPick(view), pickCount:specialPick ? 0 : view.candidates.length, bubbleAction,
    usageText:usageSummary(), toolPick:view.toolPick, version:view.version, timerMinutes,
    lessonDate:view.selectedDate, date:view.date, week:mode === 'list' && group === 'date' ? view.week : [],
    statusLevel:status.level, statusShort:status.short, search:searchRequest,
    counts:unread.counts,newTotal:unread.total,unreadVersion:unread.signature,notice,
    syncing:view.state.syncing, status:syncLabel(view.state),
    theme:theme(), mode, group, session, focusRequest, side:placement.side, arrow:placement.arrow,
    myGrade:settings.myGrade, favoriteCount:settings.favorites.length,
    bubble:mode === 'bubble' ? { direction:placement.direction, align:placement.align, tail:placement.tail, tailAt:placement.tailAt } : null,
    greeting:greeting(), weather:weatherView(), snow:snowActive(),
    snowDay:Boolean(weatherInfo?.snowing) || Date.now() < snowPreviewUntil,
    update:updateInfo.status === 'available' ? {version:updateInfo.version} : null,
    upcoming:view.upcoming, basketToday:basketToday(view.date).length, basketTotal:settings.basket.length,
    periodCount:settings.timetable.count, alertCount:view.groups.alerts.length,
    basketVideos:mode === 'list' && group === 'basket' ? basketVideos(view.date).length : 0,
    categoryOrder:mode === 'list' && group === 'blog' ? custom.orderCategories(models.categoryOrder, settings.categoryPrefs) : [],
    menuLayout:custom.parseMenuLayout(settings.menuLayout), shortcut:custom.shortcutLabel(searchShortcut),
    // 선생님의 한 마디(2021 참쌤스쿨 다이어리) — 하루에 하나, 요일·시기·비 오는 날에 맞춰
    word:mode === 'menu' || (mode === 'bubble' && bubbleWord) ? todayWord(view.date) : null,
    // 새 버전 말풍선(설치 · 나중에)과 알림음
    updateAsk:mode === 'bubble' && bubbleUpdate ? { version:updateInfo.version, notes:String(updateInfo.notes ?? '').split('\n• ').slice(0, 3) } : null,
    chime:mode === 'bubble' && bubbleChime ? session : 0,
    updating:mode === 'bubble' && updateInfo.status === 'downloading',
    newTerm:view.groups.newterm.length ? { label:newTermSeason(view.date), count:view.groups.newterm.length } : null,
    tourStep:settings.onboarded && settings.tourStep < 3 ? settings.tourStep : -1,
    morePicks:mode === 'menu' ? morePicks(view) : [], undo:undoView()
  });
  focusRequest = null;
  searchRequest = null;
}

// 편의 15번: 새 자료가 있으면 로고 모서리에 점을 띄웁니다(말풍선을 끈 사람도 알 수 있게).
// 로고 오른쪽 위 빨간 원에 새 자료 개수를 적습니다(0이면 숨김).
function updateBadgeDot(total) {
  const next = Math.max(0, Math.floor(Number(total) || 0));
  if (!badgeReady || next === badgeDot) return;
  badgeDot = next;
  sendBadge('badge:unread', next);
}

// 다시 만드는 중이거나 닫힌 로고 창에는 신호를 보내지 않습니다(뚝딱 13번 보완).
function sendBadge(channel, ...values) {
  if (badge && !badge.isDestroyed() && !badge.webContents.isDestroyed()) badge.webContents.send(channel, ...values);
}

function hidePanel() {
  clearTimeout(bubbleTimer);
  mode = '';
  specialPick = null;
  bubbleAction = null;
  if (panel && !panel.isDestroyed()) panel.hide();
  if (settings.dock) peekBadge(false);
  sendBadge('badge:expanded', false);
  sendBadge('badge:speaking', false);
}

function showPanel(next, message = '', extra = {}) {
  if (!badgeReady || quitting) return;
  specialPick = extra.pick ?? null;
  bubbleAction = extra.action ?? null;
  bubbleWord = next === 'bubble' && extra.word === true;
  bubbleUpdate = next === 'bubble' && extra.update === true;
  bubbleChime = next === 'bubble' && settings.chime !== false && (bubbleUpdate || bubbleWord || extra.chime === true);
  if (next === 'bubble' && extra.pick && !extra.update) logAlert(message, extra.pick);
  if (quietHidden) { quietHidden = false; quietOverride = true; }
  if (!badge.isVisible()) badge.showInactive();
  if (settings.dock) peekBadge(true);
  if (!mode) badgeMood(next === 'bubble' ? 'hop' : 'gulp');
  clearTimeout(bubbleTimer);
  if (!mode) session += 1;
  mode = next;
  notice = message;
  if (!panelReady) return;
  drawPanel();
  sendBadge('badge:expanded', next !== 'bubble');
  sendBadge('badge:speaking', next !== 'list');
  if (next !== 'bubble') {
    panel.show();
    panel.focus();
  } else {
    panel.showInactive();
    bubbleTimer = setTimeout(() => {
      if (mode !== 'bubble' || panel.isFocused()) return;
      // 업데이트 말풍선에 답이 없으면 2시간 뒤에 다시 물어요.
      if (bubbleUpdate) updateAskAfter = Date.now() + 2 * 60 * 60 * 1000;
      hidePanel();
    }, bubbleUpdate ? 60000 : bubbleWord ? 25000 : 15000);
  }
}

// 11번: 로고를 눌렀을 때 먼저 뜰 화면(메뉴 · 이번 주 추천 · 수업 바구니 · 검색)
function openStartView() {
  const start = settings.startView;
  if (start === 'search') return openSearch('');
  if (start === 'week' || start === 'basket') { group = start; return showPanel('list'); }
  showPanel('menu');
}
function togglePanel() {
  if (mode === 'menu' || mode === 'list') hidePanel();
  else openStartView();
}

// 12번: 단축키 바꾸기 — 다른 프로그램이 쓰고 있으면 예전 키로 되돌립니다.
function registerShortcut(next) {
  if (!custom.validShortcut(next)) return false;
  if (next === searchShortcut && globalShortcut.isRegistered(next)) return true;
  const previous = searchShortcut;
  if (globalShortcut.isRegistered(previous)) globalShortcut.unregister(previous);
  let ok = false;
  try { ok = globalShortcut.register(next, () => openSearch('')); } catch { ok = false; }
  if (!ok) {
    log.warn(`shortcut ${next} is used by another program`);
    if (previous !== next) { try { globalShortcut.register(previous, () => openSearch('')); } catch { /* 그대로 */ } }
    return false;
  }
  searchShortcut = next;
  return true;
}

function weekday(date) {
  return (new Date(Date.parse(date)).getUTCDay() + 6) % 7;
}

// 소비 6번: 평일 아침 정한 시각에 차곡차곡 아침 노래를 권합니다.
function morningDue(date) {
  const morning = settings.morningSong;
  if (!morning?.enabled || settings.lastMorning === date || weekday(date) > 4) return false;
  // 정한 시각부터 3시간 안에 컴퓨터를 쓰고 있으면 권합니다(그 뒤에는 그날은 넘어감).
  const minute = koreaMinutes();
  return minute >= morning.time && minute < morning.time + 180;
}

function morningPick(view, date) {
  const songs = view.groups.songs.filter((item) => item.video || item.playlist);
  const monday = weekday(date) === 0;
  return songs.find((item) => monday && /월요일/.test(`${item.title} ${item.topic}`))
    ?? songs.find((item) => /아침/.test(`${item.title} ${item.topic}`)) ?? songs[0] ?? null;
}

// 소비 8번: 말풍선 설정과 관계없이(끄기 제외) 새 영상은 썸네일과 함께 바로 알립니다.
function newVideoNotice(view) {
  // 올린 지 14일 안의 영상만 '새 영상'으로 셉니다(전체 목록에 든 예전 영상이 한꺼번에 '새 영상'이 되지 않게).
  const recent = Date.now() - 14 * 86400000;
  const records = (view.state.youtube?.records ?? []).filter((record) => record.published && !record.dateApprox && record.published >= recent);
  const known = new Set(settings.videoNotified ?? []);
  const fresh = records.filter(({id}) => !known.has(id));
  if (!fresh.length) return null;
  if (!settings.videoNotified?.length) { updateSettings({videoNotified:records.map(({id}) => id).slice(0,500)}); return null; }
  updateSettings({videoNotified:[...fresh.map(({id}) => id), ...(settings.videoNotified ?? [])].slice(0,500)});
  const newest = view.groups.youtube.find((item) => item.video === fresh[0].id);
  return newest ? { pick:newest, count:fresh.length } : null;
}

// 4번: 말풍선은 하루 한 번, 아침(7시~정오)에만 띄웁니다. '이번 주는 그만'을 누르면 그 주 일요일까지 쉽니다.
// 띄울 내용은 하나만 고릅니다: 오늘 바구니 → 아침 노래 → 월요일 꾸러미 → 새 영상 → 오늘의 추천
// 4번 + 선생님의 한 마디: 그날 처음 켜지면(윈도우를 켜고 수업서랍이 시작되면) 맨 먼저 '선생님의 한 마디' 말풍선.
// 같은 말풍선에 오늘 쓸 자료 하나를 함께 보여 주고, 그날은 말풍선을 더 띄우지 않습니다.
// 그날 처음 켠 뒤에는 아침(7시~정오)에 한 번만: 오늘 바구니 → 아침 노래 → 월요일 꾸러미 → 새 영상 → 오늘의 추천
let bubbleWord = false;
let bubbleUpdate = false;
let bubbleChime = false;
function bubbleChoice(view, date) {
  const basket = basketToday(date);
  if (basket.length) {
    const first = view.groups.basket.find((item) => item.basketDate === date);
    return { message:`오늘 바구니에 담아 둔 자료 ${basket.length}개예요`, pick:first, action:{label:'바구니 보기',group:'basket'} };
  }
  if (morningDue(date)) {
    const pick = morningPick(view, date);
    updateSettings({lastMorning:date});
    if (pick) return { message:'♪ 아침 노래 틀까요?', pick, action:{label:'노래 더 보기',group:'songs'} };
  }
  if (weekday(date) === 0 && settings.lastWeekly !== date && view.groups.week.length) {
    updateSettings({lastWeekly:date});
    return { message:`이번 주 꾸러미 ${view.groups.week.length}개가 준비됐어요`, pick:view.groups.week[0], action:{label:'꾸러미 보기',group:'week'} };
  }
  const video = newVideoNotice(view);
  if (video) return { message:video.count > 1 ? `새 영상 ${video.count}편이 올라왔어요` : '새 영상이 올라왔어요', pick:video.pick, action:{label:'영상 더 보기',group:'youtube'} };
  return { message:'', pick:null, action:null };
}

function notifyToday() {
  if (!site || !badgeReady || !badge.isVisible() || mode || screenBusy()) return;
  if (periodReminder()) return;
  if (players.video.win || quietActive()) return;
  const date = models.koreaDate();
  if (settings.snoozedDate === date || (settings.snoozedUntil && settings.snoozedUntil >= date)) return;
  // 아침 노래 시각이 되면, 그날 첫 말풍선을 이미 보았어도 노래는 따로 한 번 권합니다.
  if (settings.lastBubble === date) {
    if (!morningDue(date)) return;
    const view = todayView();
    const pick = morningPick(view, date);
    updateSettings({lastMorning:date});
    if (pick) showPanel('bubble', '♪ 아침 노래 틀까요?', { pick, action:{label:'노래 더 보기',group:'songs'} });
    return;
  }
  const firstToday = settings.lastWord !== date;
  const minute = koreaMinutes();
  if (!firstToday && (minute < 420 || minute >= 720)) return;
  const view = todayView();
  if (settings.alertMode === 'off' && !morningDue(date) && !basketToday(date).length) return;
  updateSettings({lastBubble:date, lastDaily:date, lastWord:date});
  const choice = bubbleChoice(view, date);
  showPanel('bubble', choice.message, { pick:choice.pick ?? undefined, action:choice.action ?? undefined, word:firstToday });
}

// 2번: 바구니에 교시를 정해 둔 자료 — 그 교시 시작 5분 전에 말풍선(쉬는 시간이므로 '수업 시간엔 조용히'와 겹치지 않음)
function periodReminder() {
  const date = models.koreaDate();
  if (weekday(date) > 4) return false;
  const entries = settings.basket.filter((entry) => entry.date === date && entry.period);
  if (!entries.length) return false;
  const minute = koreaMinutes();
  const periods = custom.classPeriods(settings.timetable);
  for (const period of [...new Set(entries.map((entry) => entry.period))].sort((a, b) => a - b)) {
    const start = periods[period - 1]?.start;
    const mark = `${date}|${period}`;
    if (start === undefined || minute < start - 5 || minute >= start + 2 || settings.periodNotified.includes(mark)) continue;
    const view = todayView();
    const items = view.groups.basket.filter((item) => item.basketDate === date && item.basketPeriod === period);
    updateSettings({periodNotified:[mark, ...settings.periodNotified].slice(0, 30)});
    if (!items.length) continue;
    const soon = start - minute;
    showPanel('bubble', `${soon > 0 ? `${soon}분 뒤 ` : '곧 '}${period}교시! 바구니 자료 ${items.length}개 준비됐어요`,
      { pick:items[0], action:{label:'바구니 보기',group:'basket'}, chime:true });
    return true;
  }
  return false;
}

function refresh() {
  site.feeds.sync();
  drawPanel();
}

function refreshBadgeDot() {
  if (site) updateBadgeDot(unseen(site.feeds.snapshot()).total);
}

function openVideo(item, resume, minutes) {
  const kind = item.song || item.playlist ? 'music' : 'video';
  const slot = players[kind];
  const url = new URL(site.url);
  const media = item.playlist ? {playlist:item.playlist} : {video:item.video};
  const token = String(++playbackSerial);
  slot.playback = { token, key:recordKey(item), video:item.video, item, share:{ title:item.title, url:shareUrl(item) } };
  url.hash = new URLSearchParams({...media,title:item.title,source:item.source,kind,
    token,resume:String(resume),minutes:String(minutes),screens:String(screen.getAllDisplays().length)}).toString();
  if (slot.win && !slot.win.isDestroyed()) {
    slot.win.loadURL(url.href).catch((error) => log.warn('player load failed', error.message));
    // 수업 화면(전체 화면)에서 '다음'으로 넘어가면 새 자료의 QR로 바꿔 수업 화면을 이어 갑니다.
    if (slot.win.isFullScreen()) {
      const win = slot.win;
      setTimeout(() => { if (!win.isDestroyed() && win.isFullScreen()) win.webContents.send('player:present', true, qrImage(shareUrl(item))); }, 900);
    }
    if (slot.win.isMinimized()) slot.win.restore();
    slot.win.show();
    slot.win.focus();
    return;
  }
  // 노래 창은 작게, 화면 왼쪽 아래에 띄워 다른 창과 겹치지 않게 합니다.
  const work = screen.getDisplayMatching(badge.getBounds()).workArea;
  const musicBounds = { width:Math.min(560, work.width), height:Math.min(440, work.height) };
  const current = new BrowserWindow({
    title:kind === 'music' ? `${title} · 차곡차곡 노래` : title, icon:logoIcon(theme()),
    ...(kind === 'music' ? { ...musicBounds, x:work.x + 24, y:work.y + work.height - musicBounds.height - 24 } : { width:1120, height:820 }),
    minWidth:390, minHeight:300, show:false, backgroundColor:'#111f1b', autoHideMenuBar:true,
    webPreferences:{...webWindowOptions(path.join(__dirname,'player-preload.cjs')),backgroundThrottling:false}
  });
  slot.win = current;
  current.webContents.on('will-navigate', (event) => event.preventDefault());
  current.webContents.setWindowOpenHandler(({ url:address, referrer }) => {
    try {
      const target = new URL(address);
      if (new URL(referrer.url).origin === new URL(site.url).origin && target.protocol === 'https:'
        && !target.port && !target.username && !target.password && allowedSources.has(target.hostname)) {
        shell.openExternal(withUtm(target.href,'player')).catch((error) => log.warn('open failed', error.message));
      }
    } catch { /* invalid navigation */ }
    return { action:'deny' };
  });
  current.webContents.on('did-finish-load', () => { if (slot.mini && !current.isDestroyed()) current.webContents.send('player:mini', true); });
  current.once('ready-to-show', () => {
    const other = otherDisplay();
    if (kind === 'video' && settings.playerDisplay === 'other' && other) placeOnDisplay(current, other, true);
    if (kind === 'music') current.showInactive(); else current.show();
  });
  current.on('closed', () => {
    if (slot.win !== current) return;
    slot.win = null;
    slot.playback = null;
    slot.mini = null;
    if (kind === 'video' && !quitting && badge?.isVisible()) {
      if (returnRoute?.group) {
        group = returnRoute.group;
        focusRequest = returnRoute.id;
        mode = 'list';
        showPanel('list');
      } else showPanel('menu');
    }
    if (kind === 'video') returnRoute = null;
  });
  current.loadURL(url.href).catch((error) => {
    log.error('player window failed', error.message);
    if (current.isDestroyed()) return;
    current.destroy();
    dialog.showErrorBox(title, error.message);
  });
}

// 편의 1번: 학생 기기로 보낼 수 있게 큰 QR 코드와 주소를 보여 줍니다. QR은 인터넷 없이 앱 안에서 만듭니다.
function shareUrl(item) {
  if (item.playlist) return `https://www.youtube.com/playlist?list=${item.playlist}`;
  if (item.video && (!item.source || item.source.includes('youtube.com/'))) return `https://www.youtube.com/watch?v=${item.video}`;
  try {
    const url = new URL(item.source);
    return url.protocol === 'https:' ? withUtm(url.href,'qr') : null;
  } catch { return null; }
}

// 소비 13번: 동료 선생님께 보낼 소개 문구
function colleagueText(itemTitle, url) {
  const link = withUtm(url.replace(/([?&])utm_[^&]+/g,'$1').replace(/[?&]+$/,'').replace('?&','?'),'colleague');
  const page = withUtm(packageInfo.chamssaem?.downloadPage ?? 'https://chamssaem.com/','colleague','app');
  return `[참쌤스쿨 수업자료] ${itemTitle}\n${link}\n\n참쌤스쿨 '수업서랍' 앱에서 찾았어요. 날짜·학년에 맞는 자료를 골라 줘요.\n앱 받기: ${page}`;
}

function qrImage(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const svg = code.createSvgTag({ cellSize:8, margin:3, scalable:true });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function openShare(itemTitle, url) {
  if (!url) return;
  const data = { title:itemTitle, url, qr:qrImage(url), colleague:colleagueText(itemTitle,url) };
  if (shareWindow && !shareWindow.isDestroyed()) {
    shareWindow.webContents.send('share:show', data);
    shareWindow.show();
    shareWindow.focus();
    return;
  }
  const video = players.video.win;
  const display = screen.getDisplayMatching(video && !video.isDestroyed() ? video.getBounds() : badge.getBounds());
  const height = Math.min(720, display.workArea.height - 40);
  shareWindow = new BrowserWindow({
    title:`${title} · QR 공유`, icon:logoIcon(theme()), width:Math.round(height * 0.82), height, minWidth:360, minHeight:440,
    x:Math.round(display.workArea.x + (display.workArea.width - height * 0.82) / 2), y:display.workArea.y + 20,
    show:false, autoHideMenuBar:true, backgroundColor:'#ffffff', alwaysOnTop:true,
    webPreferences:webWindowOptions(path.join(__dirname,'share-preload.cjs'))
  });
  localWindow(shareWindow);
  const current = shareWindow;
  current.webContents.once('did-finish-load', () => { current.webContents.send('share:show', data); current.show(); });
  current.on('closed', () => { if (shareWindow === current) shareWindow = null; });
  current.loadFile(asset('share.html')).catch((error) => log.error('share window failed', error.message));
}

function openShareMany(heading, items) {
  const many = items.map((item) => ({ title:item.title, url:shareUrl(item) })).filter(({ url }) => url)
    .map((entry) => ({ ...entry, qr:qrImage(entry.url) }));
  if (!many.length) return;
  const data = { title:heading, url:'', many };
  if (shareWindow && !shareWindow.isDestroyed()) { shareWindow.close(); shareWindow = null; }
  const display = screen.getDisplayMatching(badge.getBounds());
  shareWindow = new BrowserWindow({
    title:`${title} · QR 모아 보기`, icon:logoIcon(theme()), width:Math.min(1100, display.workArea.width - 80), height:Math.min(760, display.workArea.height - 40),
    minWidth:480, minHeight:440, show:false, autoHideMenuBar:true, backgroundColor:'#ffffff', alwaysOnTop:true,
    webPreferences:webWindowOptions(path.join(__dirname,'share-preload.cjs'))
  });
  localWindow(shareWindow);
  const current = shareWindow;
  current.webContents.once('did-finish-load', () => { current.webContents.send('share:show', data); current.center(); current.show(); });
  current.on('closed', () => { if (shareWindow === current) shareWindow = null; });
  current.loadFile(asset('share.html')).catch((error) => log.error('share window failed', error.message));
}

ipcMain.on('share:command', (event, action, value) => {
  if (!shareWindow || event.sender !== shareWindow.webContents) return;
  if (action === 'copy' && typeof value === 'string' && value.length < 2000) clipboard.writeText(value);
  if (action === 'copy-colleague' && typeof value === 'string' && value.length < 2000) clipboard.writeText(value);
  if (action === 'close') shareWindow.close();
  if (action === 'fullscreen') shareWindow.setFullScreen(!shareWindow.isFullScreen());
});

// 편의 8번: 처음 켤 때 내 학년 → 시작 프로그램·글자 크기 → 단축키를 3단계로 안내합니다.
ipcMain.handle('welcome:regions', async (event, query, live) => {
  if (!welcome || event.sender !== welcome.webContents) return [];
  try { return await searchRegions((url, options) => net.fetch(url, options), query, { localOnly:live === true }); }
  catch (error) { log.warn('region search failed:', error.message); return null; }
});

function openWelcome(only = '') {
  if (welcome && !welcome.isDestroyed()) welcome.close();
  welcome = new BrowserWindow({
    title:`${title} 시작하기`, icon:logoIcon(theme()), width:520, height:640, resizable:false, minimizable:false,
    maximizable:false, fullscreenable:false, show:false, autoHideMenuBar:true, backgroundColor:theme() === 'dark' ? '#161c1a' : '#ffffff',
    webPreferences:webWindowOptions(path.join(__dirname,'welcome-preload.cjs'))
  });
  localWindow(welcome);
  const current = welcome;
  let finished = false;
  current.webContents.once('did-finish-load', () => {
    current.webContents.send('welcome:setup', { theme:theme(), windows, myGrade:settings.myGrade, fontScale:settings.fontScale,
      startOnLogin:Boolean(settings.startOnLogin), portable:Boolean(portablePath), morningSong:settings.onboarded ? Boolean(settings.morningSong?.enabled) : true,
      only, region:settings.region });
    current.show();
  });
  current.on('closed', () => {
    if (welcome === current) welcome = null;
    if (!finished && !settings.onboarded && !only) {
      updateSettings({ onboarded:true });
      if (windows && !settings.startupAsked) updateSettings({ startupAsked:true, startOnLogin:false });
    }
  });
  current.loadFile(asset('welcome.html')).catch((error) => log.error('welcome failed', error.message));
  ipcMain.removeAllListeners('welcome:done');
  ipcMain.on('welcome:done', (event, choice) => {
    if (event.sender !== current.webContents || !choice || typeof choice !== 'object') return;
    finished = true;
    const grade = [0,1,2,3,4,5,6,10,11].includes(choice.myGrade) ? choice.myGrade : 0;
    const scale = fontScales.some(([value]) => value === choice.fontScale) ? choice.fontScale : 1;
    if (choice.only === 'region') {
      if (choice.region === null || validRegion(choice.region)) updateSettings({ region:choice.region ?? null });
      refreshWeather();
      finished = true;
      current.close();
      return;
    }
    updateSettings({ onboarded:true, myGrade:grade, morningSong:{ ...settings.morningSong, enabled:choice.morningSong === true },
      region:validRegion(choice.region) ? choice.region : settings.region });
    refreshWeather();
    setFontScale(scale);
    if (windows) setStartup(choice.startOnLogin === true);
    current.close();
    showPanel('menu');
  });
}

function setFontScale(value) {
  updateSettings({ fontScale:value });
  panel?.webContents.setZoomFactor(value);
  drawPanel();
}

function openSearch(text = '') {
  group = 'all';
  searchRequest = text;
  showPanel('list');
}

function openItem(id) {
  if (typeof id !== 'string') return;
  const item = todayView().items.get(id);
  if (!item) return;
  const key = recordKey(item);
  const previous = settings.history.find((entry) => entry.key === key);
  const resume = group === 'recent' && mode === 'list' ? (previous?.position ?? 0) : 0;
  updateSettings({history:[historyEntry(item,previous),...settings.history.filter((entry) => entry.key !== key)].slice(0,45),
    usage:recordUsage(settings.usage,item,models.koreaDate())});
  // 새 자료를 열면 그 자료의 '새' 표시와 로고 숫자가 줄어듭니다.
  markUsed(item);
  const opened = seenAfterOpening(site.feeds.snapshot(), settings.seen, key);
  if (opened) { updateSettings({seen:opened}); refreshBadgeDot(); }
  const minutes = group === 'songs' && mode === 'list' ? timerMinutes : 0;
  if (item.video || item.playlist) returnRoute = mode === 'list' ? {group,id} : null;
  const campaign = mode === 'list' ? ({계기교육:'occasion',교과교육:'subject'}[group] ?? group) : 'today';
  hidePanel();
  if (item.video || item.playlist) {
    openVideo(item,resume,minutes);
    return;
  }
  let source;
  try { source = new URL(item.source); } catch { return; }
  if (item.app) {
    openAppLink(withUtm(source.href,'desktop',campaign));
    return;
  }
  if (source.protocol === 'https:' && !source.username && !source.password && !source.port
    && allowedSources.has(source.hostname)) shell.openExternal(withUtm(source.href,'desktop',campaign)).catch((error) => log.warn('open failed', error.message));
}

// 개선 6번: 참코딩 앱 주소는 자주 쓰는 배포 도메인이면 바로, 처음 보는 도메인이면 한 번 묻고 엽니다.
async function openAppLink(href) {
  const decision = linkDecision(href, settings.trustedHosts);
  if (decision.action === 'block') {
    log.warn('blocked app link', href.slice(0,200));
    return;
  }
  if (decision.action === 'ask') {
    const { response, checkboxChecked } = await dialog.showMessageBox({
      type:'question', title, buttons:['열기','취소'], defaultId:0, cancelId:1, noLink:true,
      message:`처음 여는 사이트예요: ${decision.hostname}`,
      detail:'참코딩 앱 목록에 등록된 수업 앱입니다. 기본 브라우저에서 열까요?',
      checkboxLabel:'이 사이트는 다시 묻지 않기', checkboxChecked:false
    });
    if (response !== 0) return;
    if (checkboxChecked) updateSettings({trustedHosts:[...new Set([...settings.trustedHosts,decision.hostname])].slice(-200)});
  }
  shell.openExternal(href).catch((error) => log.warn('open failed', error.message));
}

// 편의 2번: 모니터가 두 대 이상이면 영상 창을 전자칠판·TV 쪽 화면에 전체 화면으로 띄웁니다.
function otherDisplay(from = badge?.getBounds()) {
  const displays = screen.getAllDisplays();
  if (displays.length < 2 || !from) return null;
  const mine = screen.getDisplayMatching(from);
  return displays.find((display) => display.id !== mine.id) ?? null;
}

function setMini(slot, on) {
  const win = slot.win;
  if (!win || win.isDestroyed()) return;
  if (on) {
    if (win.isFullScreen()) win.setFullScreen(false);
    slot.mini = win.getBounds();
    const work = screen.getDisplayMatching(slot.mini).workArea;
    const width = Math.min(420, work.width - 32);
    const height = Math.round(width * 9 / 16) + 44;
    win.setMinimumSize(280, 200);
    win.setBounds({ x:work.x + work.width - width - 16, y:work.y + work.height - height - 16, width, height });
    win.setAlwaysOnTop(true, 'floating');
  } else {
    win.setAlwaysOnTop(false);
    win.setMinimumSize(390, 300);
    if (slot.mini) win.setBounds(slot.mini);
    slot.mini = null;
  }
  win.webContents.send('player:mini', Boolean(on));
}

function placeOnDisplay(win, display, fullscreen) {
  if (win.isFullScreen()) win.setFullScreen(false);
  const { x, y, width, height } = display.workArea;
  win.setBounds({ x:x + 40, y:y + 40, width:Math.min(1120,width - 80), height:Math.min(820,height - 80) });
  if (fullscreen) win.setFullScreen(true);
}

ipcMain.on('player:window', (event, action) => {
  const slot = slotOf(event.sender, event.senderFrame);
  if (!slot) return;
  const library = slot.win, playback = slot.playback;
  if (action === 'fullscreen') library.setFullScreen(!library.isFullScreen());
  if (action === 'display') {
    const displays = screen.getAllDisplays();
    if (displays.length < 2) return;
    const mine = screen.getDisplayMatching(library.getBounds());
    const next = displays[(displays.findIndex(({id}) => id === mine.id) + 1) % displays.length];
    placeOnDisplay(library, next, true);
  }
  if (action === 'share' && playback?.share) openShare(playback.share.title, playback.share.url);
  // 1번: 작게 띄우기 — 화면 오른쪽 아래 작은 창, 다른 창 위에 늘 보이게
  if (action === 'mini') setMini(slot, !slot.mini);
  // 6번: 수업 화면 — 다른 화면(전자칠판·TV)이 있으면 그쪽으로, 전체 화면, 학생용 QR을 모서리에
  if (action === 'present') {
    if (library.isFullScreen()) { library.setFullScreen(false); return; }
    if (slot.mini) setMini(slot, false);
    const display = otherDisplay(library.getBounds()) ?? screen.getDisplayMatching(library.getBounds());
    placeOnDisplay(library, display, true);
    const url = playback?.share?.url;
    library.webContents.send('player:present', true, url ? qrImage(url) : '');
    library.once('leave-full-screen', () => { if (!library.isDestroyed()) library.webContents.send('player:present', false, ''); });
  }
});

// 2·3·6번: 영상 아래 '이어서' 줄 — 수업 바구니 다음 순서, 연재의 다음 편, 같은 그림책 자료
const bookPattern = /[『《]([^』》]{2,30})[』》]/;
function bookOf(item) {
  const match = bookPattern.exec(item?.originalTitle ?? item?.title ?? '');
  return match ? match[1].replace(/\s+/g, '') : '';
}
const commonWords = new Set(['그림책','활동','수업','자료','참쌤스쿨','다독다독','함께','읽기','독후','활동지','이야기','만들기','하기','우리','서평단','모집']);
function titleWords(item) {
  return new Set(String(item.clean ?? item.title ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((word) => word.length >= 2 && !commonWords.has(word)));
}
function followItems(item) {
  const view = todayView();
  const out = [];
  const used = new Set([recordKey(item)]);
  const push = (other, label) => {
    const key = recordKey(other);
    if (!other || used.has(key)) return;
    used.add(key);
    out.push({ id:other.id, title:other.title, kind:kindOf(other), timing:label, label,
      thumbnail:other.thumbnail ?? (other.video ? `https://i.ytimg.com/vi/${other.video}/mqdefault.jpg` : '') });
  };
  // 6번: 바구니에서 연 자료면, 같은 날 담아 둔 다음 자료(담은 순서)
  if (item.basketDate) {
    const lesson = view.groups.basket.filter((entry) => entry.basketDate === item.basketDate);
    const index = lesson.findIndex((entry) => entry.basketKey === (item.basketKey ?? recordKey(item)));
    const next = index >= 0 ? lesson[index + 1] : null;
    if (next) push(next, `수업 순서 ${index + 2}/${lesson.length}`);
  }
  // 2번: 연재(묶음 이름 + n/m편)의 다음 편
  const part = /^(\d+)\/(\d+)$/.exec(item.part ?? '');
  if (part && item.series) {
    const want = `${Number(part[1]) + 1}/${part[2]}`;
    const next = view.groups.all.find((other) => other.series === item.series && other.part === want);
    if (next) push(next, `다음 편 ${want}`);
  }
  // 3번: 같은 그림책으로 만든 다른 자료 — 『책 이름』이 같거나, 다독다독 글끼리 제목의 낱말이 두 개 이상 겹치면
  const book = bookOf(item);
  const picture = book || item.blogName === '다독다독';
  if (picture) {
    const mine = titleWords(item);
    const scored = [];
    for (const other of view.groups.all) {
      if (other === item || used.has(recordKey(other))) continue;
      if (book && bookOf(other) === book) { scored.push([other, 10]); continue; }
      if (other.blogName !== '다독다독' && !other.video) continue;
      let shared = 0;
      for (const word of titleWords(other)) if (mine.has(word)) shared += 1;
      if (shared >= 2) scored.push([other, shared]);
    }
    for (const [other] of scored.sort((a, b) => b[1] - a[1]).slice(0, 5)) push(other, book ? `같은 그림책 『${book}』` : '같은 그림책 자료');
  }
  return out;
}
ipcMain.on('player:follow', (event, token) => {
  const slot = slotOf(event.sender);
  if (!slot || slot.playback?.token !== token || !slot.playback.item) return;
  slot.win.webContents.send('player:follow', token, followItems(slot.playback.item));
});

// 소비 3번: 영상을 다 본 뒤 이어서 볼 자료를 영상 창에 보여 줍니다.
ipcMain.on('player:related', (event, token) => {
  const slot = slotOf(event.sender);
  const library = slot?.win, playback = slot?.playback;
  if (!slot || playback?.token !== token || !playback.item) return;
  const view = todayView();
  const found = relatedItems(playback.item, view.groups.all, 4);
  const used = new Set([recordKey(playback.item), ...found.map(recordKey)]);
  for (const item of view.groups.week) {
    if (found.length >= 4) break;
    if (!used.has(recordKey(item))) { used.add(recordKey(item)); found.push(item); }
  }
  const list = found.map((item) => ({
    id:item.id, title:item.title, kind:kindOf(item), timing:item.timing ?? item.topic ?? '',
    thumbnail:item.thumbnail ?? (item.video ? `https://i.ytimg.com/vi/${item.video}/mqdefault.jpg` : '')
  }));
  library.webContents.send('player:related', token, list);
});

// 3번: 바구니 영상 이어서 틀기 — 바구니에서 연 영상이 끝나면 같은 날 바구니의 다음 영상을 5초 뒤에 엽니다.
function basketVideos(day) {
  return todayView().groups.basket.filter((item) => item.basketDate === day && (item.video || item.playlist));
}
function nextBasketVideo(item) {
  if (!item?.basketDate) return null;
  const list = basketVideos(item.basketDate);
  const index = list.findIndex((entry) => entry.basketKey === item.basketKey);
  return index >= 0 ? { next:list[index + 1] ?? null, index, total:list.length } : null;
}
function sendUpNext(slot) {
  const found = nextBasketVideo(slot.playback?.item);
  if (!found?.next || !slot.win || slot.win.isDestroyed()) return;
  slot.win.webContents.send('player:upnext', slot.playback.token, { id:found.next.id, title:found.next.title, order:`${found.index + 2}/${found.total}` });
}

ipcMain.on('player:open', (event, id) => {
  if (!slotOf(event.sender) || typeof id !== 'string' || id.length > 300 || !todayView().items.has(id)) return;
  openItem(id);
});

// 시안 ③: 블로그 글 속 영상이면, 그 글의 첨부파일·자료 링크를 영상 아래에 보여 줍니다.
function postUrl(item) {
  try {
    const url = new URL(item?.source ?? '');
    return url.protocol === 'https:' && (url.hostname === 'chamssaem.com' || url.hostname === 'www.chamssaem.com') && /^\/\d+$/.test(url.pathname) ? url.href : null;
  } catch { return null; }
}

async function postMaterials(url) {
  const cached = materialsCache.get(url);
  if (cached && Date.now() - cached.time < 15 * 60 * 1000) return cached.list;
  const response = await net.fetch(url, { signal:AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const list = parseMaterials(await response.text());
  materialsCache.set(url, { time:Date.now(), list });
  return list;
}

ipcMain.on('player:materials', async (event, token) => {
  const slot = slotOf(event.sender);
  const library = slot?.win, playback = slot?.playback;
  if (!slot || playback?.token !== token) return;
  const url = postUrl(playback.item);
  if (!url) return;
  try {
    const list = await postMaterials(url);
    if (slot.playback !== playback || library.isDestroyed()) return;
    playback.materials = list;
    playback.downloads = {};
    library.webContents.send('player:materials', token, list.map(({kind, name, ext, size, detail}, index) => ({ index, kind, name, ext, size, detail })), withUtm(url,'player','materials'), list.more ?? 0);
  } catch (error) {
    log.warn('materials failed:', error.message);
  }
});

function safeFileName(name) {
  const cleaned = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'download';
  const folder = app.getPath('downloads');
  const ext = path.extname(cleaned);
  const stem = cleaned.slice(0, cleaned.length - ext.length);
  let candidate = cleaned;
  for (let index = 1; fs.existsSync(path.join(folder, candidate)) && index < 100; index++) candidate = `${stem} (${index})${ext}`;
  return path.join(folder, candidate);
}

ipcMain.on('player:material', (event, token, index, action) => {
  const slot = slotOf(event.sender);
  const library = slot?.win, playback = slot?.playback;
  if (!slot || playback?.token !== token) return;
  const material = playback.materials?.[index];
  if (!material) return;
  if (material.kind === 'link') { openAppLink(withUtm(material.url,'player','materials')); return; }
  const saved = playback.downloads?.[index];
  if (saved && action === 'open') { shell.openPath(saved).catch(() => {}); return; }
  if (saved && action === 'folder') { shell.showItemInFolder(saved); return; }
  if (playback.downloads[index] === null) return;
  playback.downloads[index] = null;
  const current = playback;
  const contents = library.webContents;
  electronSession.defaultSession.once('will-download', (_event, download, webContents) => {
    if (webContents !== contents) return;
    const target = safeFileName(material.name);
    download.setSavePath(target);
    download.on('updated', () => {
      const total = download.getTotalBytes();
      if (!contents.isDestroyed()) contents.send('player:download', token, index, 'progress', total ? Math.round(download.getReceivedBytes() / total * 100) : null);
    });
    download.once('done', (_done, state) => {
      if (state === 'completed') current.downloads[index] = target;
      else delete current.downloads[index];
      log.info(`download ${state} ${material.ext}`);
      if (!contents.isDestroyed()) contents.send('player:download', token, index, state === 'completed' ? 'done' : 'failed', path.basename(target));
    });
  });
  contents.downloadURL(material.url);
});

ipcMain.on('player:progress',(event,token,position,ended) => {
  const slot = slotOf(event.sender, event.senderFrame);
  const playback = slot?.playback;
  if (!slot || playback?.token !== token || !playback.video || !Number.isFinite(position)) return;
  if (ended) sendUpNext(slot);
  const current = settings.history.find((entry) => entry.key === playback.key);
  if (!current || (!ended && position < 4)) return;
  const next = ended ? 0 : Math.floor(Math.max(0,Math.min(position,86400)));
  if (next === current.position) return;
  updateSettings({history:settings.history.map((entry) => entry === current ? {...entry,position:next} : entry)});
});

function applyTheme() {
  sendBadge('badge:theme', theme());
  tray?.setImage(logoIcon(nativeTheme.shouldUseDarkColors ? 'dark' : 'light').resize({width:24,height:24}));
  drawPanel();
}

// 최적화 5번: 설정 저장을 1.5초씩 모아서 한 번에 씁니다(영상 이어보기 위치가 8초마다 바뀌기 때문). 끌 때는 바로 저장합니다.
let saveTimer = null;
function updateSettings(changes) {
  settings = { ...settings, ...changes };
  if (!saveTimer) saveTimer = setTimeout(flushSettings, 1500);
}

function flushSettings() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (settingsPath) saveSettings();
}

function startupStatus() {
  const status = app.getLoginItemSettings(loginCommand);
  const entry = status.launchItems?.find((item) => item.name === appId && item.scope === 'user');
  return { registered:status.openAtLogin, approved:entry?.enabled !== false };
}

function setStartup(enabled, approved = true) {
  const target = JSON.stringify(loginCommand);
  try {
    app.setLoginItemSettings({ ...loginCommand, name:appId, openAtLogin:enabled, enabled:approved });
    const confirmed = startupStatus().registered === enabled;
    updateSettings({ startOnLogin:enabled, startupAsked:true, startupTarget:confirmed ? target : null });
    log.info(`startup ${enabled ? 'on' : 'off'}${confirmed ? '' : ' (not confirmed)'}`);
  } catch (error) {
    log.warn('Could not configure Windows startup:',error.message);
  }
}

// 개선 1번: 묻지 않고 시작 프로그램에 넣지 않습니다. 이미 켜 둔 사람만 exe 위치가 바뀌었을 때 새 위치로 다시 등록합니다.
function configureStartup() {
  if (!windows || !settings.startupAsked || !settings.startOnLogin) return;
  if (settings.startupTarget !== JSON.stringify(loginCommand)) setStartup(true,startupStatus().approved);
}

async function askStartup() {
  if (!windows || settings.startupAsked || quitting) return;
  const portableNote = portablePath ? '\n\n포터블 버전은 exe 파일을 다른 폴더로 옮기면, 옮긴 뒤 한 번 실행할 때 새 위치로 다시 등록돼요.' : '';
  const { response } = await dialog.showMessageBox({
    type:'question', title, buttons:['함께 켜기','켜지 않기'], defaultId:0, cancelId:1, noLink:true,
    message:'Windows를 켤 때 수업서랍도 함께 켤까요?',
    detail:`나중에 로고 오른쪽 클릭 → 설정 → "Windows 켤 때 함께 켜기"에서 언제든 바꿀 수 있어요.${portableNote}`
  });
  setStartup(response === 0);
}

// 2번: 오른쪽 클릭 메뉴는 네 줄만. 나머지는 '설정' 창에 모았습니다.
function badgeMenu() {
  const update = updateInfo.status === 'ready' ? [
    { label:`새 버전 ${updateInfo.version} 지금 적용 (다시 시작)`, click:() => applyUpdateNow() },
    { type:'separator' }
  ] : updateInfo.status === 'downloading' ? [
    { label:`새 버전 ${updateInfo.version} 받는 중… ${updateInfo.percent ?? 0}%`, click:() => runUpdateCheck(true) },
    { type:'separator' }
  ] : updateInfo.status === 'available' ? [
    { label:`새 버전 ${updateInfo.version} 설치…`, click:() => (autoUpdater ? askToInstall(true) : openUpdatePage()) },
    { type:'separator' }
  ] : [];
  return Menu.buildFromTemplate([
    ...update,
    { label:'수업서랍 열기', accelerator:custom.shortcutLabel(searchShortcut), click:() => openStartView() },
    { label:'설정', click:() => openSettings() },
    { label:'업데이트 확인', click:() => runUpdateCheck(true) },
    { type:'separator' },
    { label:'끝내기', click:() => app.quit() }
  ]);
}

// ── 2번 설정 창 ──────────────────────────────────────────
let settingsWindow = null;
function settingsState() {
  const startup = windows ? startupStatus() : null;
  return {
    theme:theme(), windows, version:app.getVersion(), screens:screen.getAllDisplays().length, logoVisible:Boolean(badge?.isVisible()),
    values:{
      myGrade:settings.myGrade, alertMode:settings.alertMode === 'off' ? 'off' : 'daily',
      morningSong:Boolean(settings.morningSong?.enabled),
      morningHour:Math.floor(settings.morningSong.time / 60), morningMinute:settings.morningSong.time % 60,
      quiet:settings.quiet, quietStart:settings.quietStart, quietEnd:settings.quietEnd, hideBadgeInQuiet:settings.hideBadgeInQuiet, busyQuiet:settings.busyQuiet !== false,
      fontScale:settings.fontScale, size:settings.size, logoTheme:settings.theme, dockEdges:settings.dockEdges, onTop:settings.onTop,
      playerDisplay:settings.playerDisplay, snowEffect:settings.snowEffect, region:settings.region?.label ?? '',
      startup:startup ? startup.registered && startup.approved : null,
      quietKind:settings.quietKind, classStart:settings.timetable.start, classLength:settings.timetable.length,
      classRest:settings.timetable.rest, lunchAfter:settings.timetable.lunchAfter, lunchLength:settings.timetable.lunch,
      classCount:settings.timetable.count, startView:settings.startView, chime:settings.chime !== false, colorTheme:settings.colorTheme,
      autoReport:settings.autoReport !== false
    },
    options:{
      morningHours:morningHours.map((value) => [value, `${value < 12 ? '오전' : '오후'} ${value <= 12 ? value : value - 12}시`]),
      morningMinutes:morningMinutes.map((value) => [value, `${String(value).padStart(2, '0')}분`]), quietStarts:quietStarts.map((value) => [value, clockLabel(value)]),
      quietEnds:quietEnds.map((value) => [value, clockLabel(value)]), fontScales,
      classStart:custom.timetableChoices.start.map((value) => [value, clockLabel(value)]),
      classLength:custom.timetableChoices.length.map((value) => [value, `${value}분`]),
      classRest:custom.timetableChoices.rest.map((value) => [value, `${value}분`]),
      lunchAfter:custom.timetableChoices.lunchAfter.map((value) => [value, `${value}교시 뒤`]),
      lunchLength:custom.timetableChoices.lunch.map((value) => [value, `${value}분`]),
      classCount:custom.timetableChoices.count.map((value) => [value, `${value}교시`]),
      startViews:custom.startViews, menuParts:custom.menuParts, colorThemes,
      categories:(models?.categoryOrder ?? []).filter((name) => name !== '기타')
    },
    periods:custom.periodsLabel(settings.timetable),
    categoryPrefs:settings.categoryPrefs,
    menuLayout:custom.parseMenuLayout(settings.menuLayout),
    shortcut:custom.shortcutLabel(searchShortcut), shortcutError
  };
}

const settingHandlers = {
  myGrade:(value) => [0,1,2,3,4,5,6,10,11].includes(value) && updateSettings({myGrade:value}),
  alertMode:(value) => ['daily','off'].includes(value) && updateSettings({alertMode:value}),
  morningSong:(value) => updateSettings({morningSong:{...settings.morningSong, enabled:value === true}}),
  morningHour:(value) => setMorningTime(value * 60 + settings.morningSong.time % 60),
  morningMinute:(value) => setMorningTime(Math.floor(settings.morningSong.time / 60) * 60 + value),
  quiet:(value) => { updateSettings({quiet:value === true}); applyQuietBadge(); if (value && quietActive() && mode === 'bubble') hidePanel(); },
  quietStart:(value) => quietStarts.includes(value) && (updateSettings({quietStart:value}), applyQuietBadge()),
  quietEnd:(value) => quietEnds.includes(value) && (updateSettings({quietEnd:value}), applyQuietBadge()),
  hideBadgeInQuiet:(value) => { updateSettings({hideBadgeInQuiet:value === true}); quietOverride = false; applyQuietBadge(); },
  fontScale:(value) => fontScales.some(([scale]) => scale === value) && setFontScale(value),
  size:(value) => { if (!Object.hasOwn(sizes, value)) return; updateSettings({size:value}); placeBadge(); applyBadgeShape(); },
  logoTheme:(value) => ['system','light','dark'].includes(value) && (updateSettings({theme:value}), applyTheme()),
  dockEdges:(value) => { updateSettings({dockEdges:value === true}); if (!value && settings.dock) { updateSettings({dock:null}); placeBadge(); } },
  onTop:(value) => { updateSettings({onTop:value === true}); badge.setAlwaysOnTop(value === true); panel.setAlwaysOnTop(value === true); },
  playerDisplay:(value) => ['same','other'].includes(value) && updateSettings({playerDisplay:value}),
  snowEffect:(value) => updateSettings({snowEffect:value === true}),
  startup:(value) => windows && setStartup(value === true),
  quietKind:(value) => ['periods','range'].includes(value) && (updateSettings({quietKind:value}), applyQuietBadge()),
  classStart:(value) => setTimetable('start', value),
  classLength:(value) => setTimetable('length', value),
  classRest:(value) => setTimetable('rest', value),
  lunchAfter:(value) => setTimetable('lunchAfter', value),
  lunchLength:(value) => setTimetable('lunch', value),
  classCount:(value) => setTimetable('count', value),
  // 'name|first' · 'name|hide' · 'name|normal'
  categoryPref:(value) => {
    const [name, pref] = String(value).split('|');
    if (!models.categoryOrder.includes(name) || !['first','hide','normal'].includes(pref)) return;
    const next = { ...settings.categoryPrefs };
    if (pref === 'normal') delete next[name]; else next[name] = pref;
    updateSettings({categoryPrefs:next});
  },
  menuLayout:(value) => updateSettings({menuLayout:custom.menuLayoutText(custom.parseMenuLayout(value))}),
  colorTheme:(value) => { if (!colorThemes.some(([id]) => id === value)) return; updateSettings({colorTheme:value}); applyColorAll(); },
  chime:(value) => { updateSettings({chime:value === true}); if (value === true) previewChime(); },
  busyQuiet:(value) => updateSettings({busyQuiet:value === true}),
  autoReport:(value) => updateSettings({autoReport:value === true}),
  startView:(value) => custom.startViews.some(([id]) => id === value) && updateSettings({startView:value}),
  shortcut:(value) => {
    shortcutError = '';
    if (value === 'reset') value = defaultShortcut;
    if (!custom.validShortcut(value)) { shortcutError = 'Ctrl이나 Alt를 함께 누른 글자·숫자·F키로 정해 주세요.'; return; }
    if (!registerShortcut(value)) { shortcutError = `${custom.shortcutLabel(value)}는 다른 프로그램이 쓰고 있어요. 다른 키를 골라 주세요.`; return; }
    updateSettings({shortcut:value});
  }
};
let shortcutError = '';
function setMorningTime(time) {
  if (!validMorningTime(time)) return;
  // 시각을 바꾸면 오늘 아직 안 들었을 때 새 시각에 다시 권할 수 있게 합니다.
  updateSettings({morningSong:{ enabled:settings.morningSong.enabled, time }, lastMorning:settings.lastMorning === models.koreaDate() && koreaMinutes() < time ? '' : settings.lastMorning});
}
function setTimetable(key, value) {
  if (!custom.timetableChoices[key].includes(value)) return;
  updateSettings({timetable:custom.cleanTimetable({ ...settings.timetable, [key]:value })});
  applyQuietBadge();
}
const settingActions = {
  region:() => openWelcome('region'), snow:() => previewSnow(), logo:() => toggleClassMode(), usage:() => showUsage(),
  welcome:() => openWelcome(), diagnostics:() => copyDiagnostics(), logs:() => shell.openPath(log.directory),
  about:() => showAbout(), update:() => runUpdateCheck(true), report:() => openReport('bug'), idea:() => openReport('idea')
};

// ── 문제 알리기 · 의견 보내기(패들렛) ─────────────────────────────
// 제보는 중계 서버(reportEndpoint, Cloudflare Workers)를 거쳐 패들렛에 올라갑니다. 패들렛 API 키는 서버에만 있습니다.
// 서버 주소와 패들렛 주소는 remote-config.json → 매일 받는 목록(feed.json)으로 내려오므로 새 버전 없이 바꿀 수 있습니다.
let reportWindow = null;
function reportConfig() {
  const config = site?.feeds.config() ?? {};
  const endpoint = /^https:\/\/[a-z0-9.-]+\.workers\.dev\/report$/i.test(config.reportEndpoint ?? '') ? config.reportEndpoint : '';
  const board = /^https:\/\/padlet\.com\/[\w-]+\/[\w-]+$/i.test(config.reportBoardUrl ?? '') ? config.reportBoardUrl : '';
  return { endpoint, board };
}
// 진단 정보에서 컴퓨터 사용자 이름·파일 경로를 지웁니다.
function scrub(text) {
  return String(text ?? '')
    .replace(/[A-Z]:\\Users\\[^\\\s"']+/gi, 'C:\\Users\\…')
    .replace(/\/(Users|home)\/[^/\s"']+/g, '/$1/…')
    .replace(/file:\/\/\/[^\s"')]+/gi, (match) => `file:///…/${match.split(/[\\/]/).pop()}`)
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(메일 주소)');
}
// 설치 통계: 새로 설치한 수업서랍이 처음 켜질 때 한 번만 '설치됨'을 셉니다(버전만, 이름·번호 없음). 보내지 못하면 다음에 켤 때 다시.
function reportInstalled() {
  if (settings.installReported || smokeFile || !app.isPackaged) return;
  const { endpoint } = reportConfig();
  if (!endpoint) return;
  const request = net.request({ url:endpoint.replace(/\/report$/, '/installed'), method:'POST', redirect:'error' });
  request.setHeader('content-type', 'application/json');
  request.setHeader('user-agent', `ChamssaemLessonKit/${app.getVersion()} (Windows)`);
  request.on('response', (response) => {
    response.on('data', () => {});
    response.on('end', () => { if (response.statusCode === 200) { updateSettings({installReported:true}); log.info('install counted'); } });
  });
  request.on('error', () => {});
  request.end(JSON.stringify({ version:app.getVersion() }));
}
function postReport(report) {
  const { endpoint } = reportConfig();
  if (!endpoint) return Promise.resolve({ ok:false, status:0 });
  return new Promise((resolve) => {
    const body = JSON.stringify({ ...report, version:app.getVersion(), system:`Windows ${process.getSystemVersion?.() ?? ''} · ${process.arch}` });
    const request = net.request({ url:endpoint, method:'POST', redirect:'error' });
    const timer = setTimeout(() => { request.abort(); resolve({ ok:false, status:0 }); }, 15000);
    request.setHeader('content-type', 'application/json');
    request.setHeader('user-agent', `ChamssaemLessonKit/${app.getVersion()} (Windows)`);
    request.on('response', (response) => {
      response.on('data', () => {});
      response.on('end', () => { clearTimeout(timer); resolve({ ok:response.statusCode === 200, status:response.statusCode }); });
    });
    request.on('error', () => { clearTimeout(timer); resolve({ ok:false, status:0 }); });
    request.end(body);
  });
}
function openReport(kind = 'bug') {
  if (reportWindow && !reportWindow.isDestroyed()) { reportWindow.show(); reportWindow.focus(); return; }
  reportWindow = new BrowserWindow({
    title:`${title} 문제 알리기`, icon:logoIcon(theme()), width:520, height:640, minWidth:440, minHeight:520, minimizable:false,
    maximizable:false, fullscreenable:false, show:false, autoHideMenuBar:true, backgroundColor:theme() === 'dark' ? '#161c1a' : '#ffffff',
    webPreferences:webWindowOptions(path.join(__dirname,'report-preload.cjs'))
  });
  localWindow(reportWindow);
  const current = reportWindow;
  current.reportKind = kind;
  current.once('ready-to-show', () => current.show());
  current.on('closed', () => { if (reportWindow === current) reportWindow = null; });
  loadPage(current, 'report.html');
}
const fromReport = (event) => reportWindow && !reportWindow.isDestroyed() && event.sender === reportWindow.webContents;
ipcMain.handle('report:info', (event) => {
  if (!fromReport(event)) return null;
  const { endpoint, board } = reportConfig();
  return { ready:Boolean(endpoint), board:Boolean(board), kind:reportWindow.reportKind };
});
let lastManualReport = 0;
ipcMain.handle('report:send', async (event, report) => {
  if (!fromReport(event)) return { ok:false };
  const kind = ['bug','idea','other'].includes(report?.kind) ? report.kind : 'other';
  const text = String(report?.text ?? '').trim().slice(0, 2000);
  if (text.length < 5) return { ok:false, message:'다섯 글자 이상 적어 주세요.' };
  if (Date.now() - lastManualReport < 20000) return { ok:false, message:'방금 보냈어요. 잠시 뒤에 다시 보내 주세요.' };
  const result = await postReport({ kind, text, contact:String(report.contact ?? '').trim().slice(0, 80),
    details:kind === 'bug' && report.details === true ? scrub(diagnostics()).slice(-2800) : '' });
  if (result.ok) { lastManualReport = Date.now(); log.info(`report sent (${kind})`); return { ok:true }; }
  if (!reportConfig().endpoint) return { ok:false, message:'제보 받는 곳이 아직 준비되지 않았어요. 패들렛에서 직접 글을 써 주세요.' };
  if (result.status === 429) return { ok:false, message:'제보가 많이 몰렸어요. 잠시 뒤에 다시 보내 주세요.' };
  return { ok:false, message:'보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.' };
});
ipcMain.on('report:action', (event, name) => {
  if (!fromReport(event)) return;
  if (name === 'board') { const { board } = reportConfig(); if (board) shell.openExternal(board); }
  if (name === 'close') reportWindow.close();
});

// 오류는 자동으로: 같은 오류는 하루 한 번, 하루 최대 5건. 설정 → 도움에서 끌 수 있습니다.
const autoReported = new Set();
function autoReport(where, error) {
  if (settings?.autoReport === false || !app.isReady() || smokeFile || !app.isPackaged) return;
  const message = scrub(error?.stack ?? error?.message ?? String(error)).slice(0, 1500);
  if (!message || /net::ERR_|ERR_INTERNET_DISCONNECTED|ENOTFOUND|ETIMEDOUT|ECONNRESET|Failed to load resource/i.test(message)) return;
  const today = models?.koreaDate?.() ?? new Date().toISOString().slice(0, 10);
  const signature = `${today}|${where}|${message.split('\n')[0].replace(/\d+/g, '#').slice(0, 160)}`;
  const sentToday = [...autoReported].filter((entry) => entry.startsWith(today)).length;
  if (autoReported.has(signature) || sentToday >= 5) return;
  autoReported.add(signature);
  postReport({ kind:'auto', text:`[${where}] ${message}`, details:scrub(log.tail(15).join('\n')).slice(-2000) })
    .then((result) => log.info(`auto report ${result.ok ? 'sent' : `not sent (${result.status})`}`));
}
app.on('web-contents-created', (_event, contents) => {
  contents.on('render-process-gone', (_e, details) => { if (details.reason !== 'clean-exit' && details.reason !== 'killed') autoReport('screen', `화면이 멈췄어요: ${details.reason} (${details.exitCode})`); });
  contents.on('console-message', (event) => {
    const level = event.level ?? '';
    if (level !== 'error') return;
    const page = (() => { try { return new URL(contents.getURL()).pathname.split('/').pop(); } catch { return ''; } })();
    // 우리 화면(로컬 페이지)의 스크립트 오류만 보냅니다. 유튜브 등 바깥 페이지 오류는 보내지 않습니다.
    if (!/\.html$/.test(page) || /^https?:\/\/(?!127\.0\.0\.1|localhost)/.test(contents.getURL())) return;
    autoReport(page, `${event.message}${event.lineNumber ? ` (줄 ${event.lineNumber})` : ''}`);
  });
});

function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) { settingsWindow.show(); settingsWindow.focus(); return; }
  settingsWindow = new BrowserWindow({
    title:`${title} 설정`, icon:logoIcon(theme()), width:500, height:680, minWidth:440, minHeight:480, minimizable:false,
    maximizable:false, fullscreenable:false, show:false, autoHideMenuBar:true, backgroundColor:theme() === 'dark' ? '#161c1a' : '#ffffff',
    webPreferences:webWindowOptions(path.join(__dirname,'settings-preload.cjs'))
  });
  localWindow(settingsWindow);
  const current = settingsWindow;
  current.once('ready-to-show', () => current.show());
  current.on('closed', () => { if (settingsWindow === current) settingsWindow = null; });
  // 저장하지 않은 설정이 있으면 닫기 전에 묻습니다.
  current.webContents.on('will-prevent-unload', (event) => {
    if (quitting) { event.preventDefault(); return; } // 끝내는 중(자동 업데이트 포함)에는 묻지 않고 닫습니다.
    const choice = dialog.showMessageBoxSync(current, { type:'none', title, buttons:['저장하지 않고 닫기','계속 고치기'], defaultId:1, cancelId:1, noLink:true,
      message:'저장하지 않은 설정이 있어요.', detail:"바꾼 설정을 적용하려면 '계속 고치기'를 누른 뒤 아래 '저장'을 눌러 주세요." });
    if (choice === 0) event.preventDefault();
  });
  loadPage(current, 'settings.html');
}

function sendSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.webContents.send('settings:state', settingsState());
}

ipcMain.handle('settings:state', (event) => settingsWindow && event.sender === settingsWindow.webContents ? settingsState() : null);
ipcMain.on('settings:set', (event, key, value) => {
  if (!settingsWindow || event.sender !== settingsWindow.webContents || !Object.hasOwn(settingHandlers, key)) return;
  settingHandlers[key](value);
  drawPanel();
  sendSettings();
});
ipcMain.on('settings:action', (event, name) => {
  if (!settingsWindow || event.sender !== settingsWindow.webContents || !Object.hasOwn(settingActions, name)) return;
  settingActions[name]();
  setTimeout(sendSettings, 300);
});

// 소비 15번: 이번 학기 사용 기록 (이 PC에만 저장)
function usageSummary() {
  const usage = settings.usage;
  if (!usage || usage.semester !== semesterKey(models.koreaDate())) return '';
  const total = Object.values(usage.opened).reduce((sum, value) => sum + value, 0);
  return total ? `이번 학기 자료 ${total}개 활용` : '';
}

function usageReport() {
  const now = semesterKey(models.koreaDate());
  const usage = settings.usage?.semester === now ? settings.usage : { semester:now, opened:{blog:0,video:0,app:0,song:0}, topics:{}, days:[], past:settings.usage?.past ?? [] };
  const { blog = 0, video = 0, app:apps = 0, song = 0 } = usage.opened;
  const total = blog + video + apps + song;
  const topics = Object.entries(usage.topics ?? {}).slice(0,5).map(([name,count]) => `${name}(${count})`).join(', ');
  const lines = [
    `${semesterLabel(now)} 수업서랍 활용 기록`,
    `자료 ${total}개 활용 · 영상 ${video} · 블로그 ${blog} · 수업 앱 ${apps} · 노래 ${song}`,
    `활용한 날 ${usage.days?.length ?? 0}일 · 즐겨찾기 ${settings.favorites.length}개`,
    topics ? `많이 쓴 주제: ${topics}` : '',
    ...(usage.past ?? []).slice(0,3).map((past) => {
      const sum = Object.values(past.opened ?? {}).reduce((a, b) => a + b, 0);
      return `지난 기록 · ${semesterLabel(past.semester)}: 자료 ${sum}개, ${past.days ?? 0}일`;
    })
  ].filter(Boolean);
  return lines.join('\n');
}

async function showUsage() {
  const report = usageReport();
  const { response } = await dialog.showMessageBox({ type:'none', title, buttons:['닫기','기록 복사'], defaultId:0, cancelId:0, noLink:true,
    message:report.split('\n')[0], detail:`${report.split('\n').slice(1).join('\n')}\n\n이 기록은 이 PC에만 저장되고 어디로도 보내지 않아요.` });
  if (response === 1) clipboard.writeText(report);
}

// 개선 10번: 전자칠판·화면 공유 중 로고를 단축키(Ctrl+Alt+H)로 바로 숨기고 다시 보입니다.
function toggleClassMode() {
  if (!badge) return;
  if (badge.isVisible()) {
    hidePanel();
    badge.hide();
    quietOverride = false;
  } else {
    if (quietHidden) quietOverride = true;
    quietHidden = false;
    badge.showInactive();
  }
}

function applyQuietBadge() {
  if (!badge || !badgeReady) return;
  const shouldHide = settings.hideBadgeInQuiet && quietActive() && !quietOverride;
  if (shouldHide && badge.isVisible() && !mode) {
    badge.hide();
    quietHidden = true;
  } else if (!shouldHide && quietHidden) {
    quietHidden = false;
    badge.showInactive();
  }
  if (!quietActive()) quietOverride = false;
}

// 개선 8번: 학교 PC 문제를 원격으로 확인할 수 있게, 개인 자료 없이 상태만 모아 복사합니다.
function diagnostics() {
  const state = site?.feeds.snapshot() ?? {};
  const time = (value) => value ? new Date(value).toISOString() : '없음';
  const feeds = Object.entries(sources).map(([key,name]) => {
    const feed = state[key] ?? {};
    return `- ${name}: ${feed.status ?? '없음'} · 마지막 확인 ${time(feed.checked)} · ${feed.records?.length ?? 0}개${feed.error ? ` · 오류 ${feed.error}` : ''}`;
  });
  const startup = windows ? startupStatus() : null;
  return [
    `[${title} 문제 정보]`,
    `버전 ${app.getVersion()} · Electron ${process.versions.electron} · Chrome ${process.versions.chrome}`,
    `Windows ${process.getSystemVersion()} · ${process.arch} · ${portablePath ? '포터블' : app.isPackaged ? '설치형' : '개발 실행'}`,
    `만든 시각 ${new Date().toISOString()}`,
    `설정: 알림 ${settings.alertMode} · 조용히 ${settings.quiet ? `${clockLabel(settings.quietStart)}-${clockLabel(settings.quietEnd)}` : '끔'}`
      + ` · 학년 ${gradeLabel(settings.myGrade) || '없음'} · 항상 위 ${settings.onTop} · 시작 프로그램 ${startup ? `${startup.registered}/${startup.approved}` : '해당 없음'}`,
    `기본 목록 기준일 ${state.seedDate ?? '없음'} · 업데이트 ${updateInfo.status}${updateInfo.version ? ` ${updateInfo.version}` : ''}`,
    '자료 연결 상태:', ...feeds,
    '최근 기록:', ...log.tail(30)
  ].join('\n');
}

function copyDiagnostics() {
  clipboard.writeText(diagnostics());
  dialog.showMessageBox({ type:'none', title, buttons:['확인'], message:'문제 정보를 복사했어요.',
    detail:'메신저나 메일 창에 붙여 넣어(Ctrl+V) 보내 주세요. 이름이나 열어 본 자료 목록은 들어 있지 않아요.' });
}

// 개선 9번: 도입 심사·안내용 정보
function showAbout() {
  dialog.showMessageBox({ type:'none', title, buttons:['확인','저장 폴더 열기'], defaultId:0, noLink:true,
    message:`${title} ${app.getVersion()}`,
    detail:[
      '참쌤스쿨 블로그, 공식 유튜브, 참코딩 수업 앱, 차곡차곡 노래를 날짜와 학년에 맞춰 추천하는 교사용 도우미입니다.',
      '',
      '■ 개인정보: 이름·학교·연락처 등 개인정보를 모으거나 보내지 않습니다. 회원가입·로그인이 없습니다.',
      '■ 설치 통계: 새로 설치한 뒤 처음 켤 때 한 번만 "설치됨"(버전만)을 보내 설치 수를 셉니다. 이름·번호 등 컴퓨터를 알아볼 수 있는 값은 보내지 않습니다.',
      '■ 오류 알리기: 오류가 나면 버전·윈도우·오류 내용만 참쌤스쿨 패들렛에 보냅니다(이름·파일 경로는 지움). 설정 → 도움에서 끌 수 있습니다. 직접 보낸 제보는 적은 내용 그대로 패들렛에 올라갑니다.',
      '■ 통신하는 곳: chamssaem.com(블로그·첨부파일), www.chamssaem.kr(참코딩 앱 목록), YouTube(영상·재생목록)'
        + (settings.region ? ', Open-Meteo(고른 지역의 날씨, 시 단위 좌표만 보냄)' : '')
        + (packageInfo.chamssaem?.updateUrl ? `, 새 버전 확인 주소(${new URL(packageInfo.chamssaem.updateUrl).hostname})` : '') + '.',
      '■ 참쌤스쿨 사이트로 가는 링크에는 "수업서랍에서 옴" 표시(utm_source=lessonkit)가 붙어 사이트 방문 통계에 잡힙니다. 개인을 알아볼 수 있는 값은 없습니다.',
      '■ 이 PC에만 저장: 설정, 읽음 표시, 최근 사용·즐겨찾기, 학기 사용 기록, 자료 목록 캐시, 동작 기록(logs 폴더).',
      `   위치: ${app.getPath('userData')}`,
      '■ 영상은 youtube-nocookie.com 플레이어로 재생합니다.',
      '■ 프로그램을 지워도 위 폴더는 남습니다. 완전히 지우려면 폴더를 직접 삭제하세요.',
      '',
      '© 참쌤스쿨 · Electron(MIT)과 Chromium 라이선스는 프로그램 폴더의 LICENSE 파일을 참고하세요.'
    ].join('\n')
  }).then(({response}) => { if (response === 1) shell.openPath(app.getPath('userData')); });
}

// GitHub 최신 릴리스 주소가 어느 태그로 넘어가는지만 확인합니다(내용은 받지 않음).
function redirectTarget(target, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const request = net.request({ url:target, method:'HEAD', redirect:'manual' });
    const timer = setTimeout(() => { request.abort(); reject(new Error('timeout')); }, timeout);
    request.on('redirect', (status, _method, redirectUrl) => {
      clearTimeout(timer); request.abort(); resolve({ ok:true, status, url:new URL(redirectUrl, target).href });
    });
    request.on('response', (response) => {
      clearTimeout(timer); response.on('data', () => {}); resolve({ ok:response.statusCode < 400, status:response.statusCode, url:target });
    });
    request.on('error', (error) => { clearTimeout(timer); reject(error); });
    request.end();
  });
}

// 자동 업데이트(설치형, 0.12.5부터): GitHub 릴리스(bjh4042/cswidget)에서 새 버전을 뒤에서 받아 두고,
// 앱을 끌 때 저절로 설치합니다. 받아 둔 뒤 아무도 쓰지 않는 시간(수업 전·후, 창이 다 닫혀 있을 때)이면 바로 다시 시작해 적용합니다.
let autoUpdater = null;
let manualCheck = false;
// 1.0: 새 버전이 있으면 먼저 묻습니다 — "새 버전이 있어요. 설치할까요?" [설치] [나중에]
// '설치'를 누르면 받는 대로 설치하고 다시 켜지고, 켜진 뒤 '업데이트 내역' 창을 띄웁니다.
// '나중에'를 누르면 그날은 다시 묻지 않습니다. 영상·노래를 보는 중이거나 수업 시간(조용히)이면 끝난 뒤에 묻습니다.
function setupAutoUpdater() {
  if (!app.isPackaged || process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_DIR) return;
  try { ({ autoUpdater } = require('electron-updater')); } catch (error) { log.warn('electron-updater unavailable', error.message); return; }
  autoUpdater.logger = { info:(...a) => log.info('[updater]', ...a), warn:(...a) => log.warn('[updater]', ...a), error:(...a) => log.warn('[updater]', ...a), debug:() => {} };
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.on('update-available', (info) => {
    updateInfo = { status:refreshingUpdate ? 'downloading' : 'available', version:info.version, notes:releaseSummary(info.releaseNotes), checked:Date.now(), percent:0 };
    if (refreshingUpdate) return; // 설치 직전 다시 확인한 것: 묻지 않고 그대로 받습니다.
    const manual = manualCheck;
    manualCheck = false;
    askToInstall(manual);
  });
  autoUpdater.on('download-progress', (progress) => {
    if (updateInfo.status === 'downloading') updateInfo.percent = Math.floor(progress.percent ?? 0);
  });
  autoUpdater.on('update-not-available', () => {
    if (refreshingUpdate) return; // 설치 직전 다시 확인: 찾아 둔 버전을 그대로 받습니다.
    updateInfo = { status:'latest', version:app.getVersion(), checked:Date.now() };
    if (manualCheck) dialog.showMessageBox({ type:'none', title, buttons:['확인'], message:'최신 버전을 쓰고 있어요.', detail:`지금 버전: ${app.getVersion()}` });
    manualCheck = false;
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateInfo = { status:'ready', version:info.version, checked:Date.now() };
    log.info(`update downloaded ${info.version}`);
    applyUpdateNow();
  });
  autoUpdater.on('error', (error) => {
    const wasDownloading = updateInfo.status === 'downloading';
    updateInfo = { status:'error', error:error?.message ?? String(error) };
    log.warn('auto update failed:', updateInfo.error);
    if (manualCheck || wasDownloading) dialog.showMessageBox({ type:'none', title, buttons:['확인'], message:'업데이트를 받지 못했어요.', detail:'인터넷 연결을 확인한 뒤 로고 오른쪽 클릭 → 업데이트 확인을 다시 눌러 주세요.' });
    manualCheck = false;
  });
}

// GitHub 릴리스 설명(HTML)에서 앞쪽 몇 줄만 글자로 뽑아 '설치할까요?' 창에 보여 줍니다.
function releaseSummary(notes) {
  const text = Array.isArray(notes) ? notes.map((entry) => entry.note ?? '').join('\n') : String(notes ?? '');
  const lines = text.replace(/<\/(li|p|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map((line) => line.replace(/^[-*#\s]+/, '').replace(/\*\*/g, '').trim()).filter(Boolean);
  return lines.filter((line) => !/^참쌤스쿨 수업서랍 \d/.test(line)).slice(0, 7).join('\n• ');
}

let askOpen = false;
function updateBusy() {
  return Object.values(players).some((slot) => slot.win && !slot.win.isDestroyed()) || quietActive() || screenBusy() || Boolean(mode && mode !== 'bubble');
}
async function askToInstall(manual = false) {
  if (askOpen || updateInfo.status !== 'available') return;
  const today = models.koreaDate();
  if (!manual && settings.updateLater?.version === updateInfo.version && settings.updateLater?.date === today) return;
  if (!manual && updateBusy()) return; // 30분마다 다시 봅니다.
  if (!manual && Date.now() < updateAskAfter) return;
  if (mode === 'bubble' && bubbleUpdate) return;
  // 윈도우 경고음이 나는 알림 창 대신, 로고 옆 말풍선으로 묻습니다(부드러운 알림음).
  if (mode === 'bubble') hidePanel();
  showPanel('bubble', '', { update:true });
}
let updateAskAfter = 0;
let refreshingUpdate = false;
async function installUpdate() {
  if (updateInfo.status !== 'available') return;
  hidePanel();
  updateInfo = { ...updateInfo, status:'downloading', percent:0 };
  // 받기 직전에 한 번 더 확인해 가장 최신 버전을 받습니다(예전에 찾은 버전보다 더 새 것이 올라왔을 때).
  refreshingUpdate = true;
  try { await autoUpdater.checkForUpdates(); } catch (error) { log.warn('update recheck failed:', error.message); }
  refreshingUpdate = false;
  showPanel('bubble', `새 버전 ${updateInfo.version}을 받고 있어요. 다 받으면 저절로 다시 켜져요.`);
  try { await autoUpdater.downloadUpdate(); } catch (error) { log.warn('download failed:', error.message); }
}
function laterUpdate() {
  if (updateInfo.version) updateSettings({updateLater:{version:updateInfo.version, date:models.koreaDate()}});
  hidePanel();
}

function applyUpdateNow() {
  if (!autoUpdater || updateInfo.status !== 'ready') return;
  quitting = true;
  updateSettings({updatedFrom:app.getVersion()});
  flushSettings();
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
}

// '나중에'를 누르지 않았는데 영상을 보는 중이라 못 물었던 경우, 끝난 뒤에 묻습니다.
function installWhenIdle() {
  if (updateInfo.status === 'available') askToInstall(false);
}

// ── 업데이트 내역 창: 새 버전으로 처음 켜졌을 때 한 번 ─────────────
let whatsNewWindow = null;
function releaseNotesLines() {
  try {
    const text = fs.readFileSync(path.join(__dirname, 'RELEASE-NOTES.md'), 'utf8');
    return text.split(/\r?\n/).map((line) => {
      if (/^##\s+/.test(line)) return { type:'title', text:line.replace(/^##\s+/, '') };
      if (/^###\s+/.test(line)) return { type:'h', text:line.replace(/^###\s+/, '') };
      if (/^\s*[-*]\s+/.test(line)) return { type:'li', text:line.replace(/^\s*[-*]\s+/, '') };
      return line.trim() ? { type:'p', text:line.trim() } : null;
    }).filter(Boolean).slice(0, 80);
  } catch { return [{ type:'p', text:'이번 버전에서 바뀐 점을 불러오지 못했어요.' }]; }
}
function showWhatsNew() {
  if (whatsNewWindow && !whatsNewWindow.isDestroyed()) { whatsNewWindow.focus(); return; }
  whatsNewWindow = new BrowserWindow({
    title:`${title} ${app.getVersion()} 업데이트 내역`, icon:logoIcon(theme()), width:520, height:600, minimizable:false, maximizable:false,
    fullscreenable:false, show:false, autoHideMenuBar:true, backgroundColor:theme() === 'dark' ? '#161c1a' : '#ffffff',
    webPreferences:webWindowOptions(path.join(__dirname,'whatsnew-preload.cjs'))
  });
  localWindow(whatsNewWindow);
  const current = whatsNewWindow;
  current.once('ready-to-show', () => current.show());
  current.on('closed', () => { if (whatsNewWindow === current) whatsNewWindow = null; });
  loadPage(current, 'whatsnew.html');
}
ipcMain.handle('whatsnew:notes', (event) => whatsNewWindow && event.sender === whatsNewWindow.webContents
  ? { version:app.getVersion(), from:settings.updatedFrom ?? '', theme:theme(), lines:releaseNotesLines() } : null);
ipcMain.on('whatsnew:close', (event) => { if (whatsNewWindow && event.sender === whatsNewWindow.webContents) whatsNewWindow.close(); });

// 개선 7번: 새 버전 알림. package.json의 chamssaem.updateUrl이 비어 있으면 자동 확인을 하지 않습니다.
async function runUpdateCheck(manual = false) {
  if (autoUpdater) {
    if (updateInfo.status === 'ready') { applyUpdateNow(); return; }
    if (updateInfo.status === 'downloading') {
      if (manual) dialog.showMessageBox({ type:'none', title, buttons:['확인'], message:`새 버전 ${updateInfo.version}을 받는 중이에요 (${updateInfo.percent ?? 0}%).`, detail:'다 받으면 저절로 설치하고 다시 켜져요.' });
      return;
    }
    // 찾아 둔 새 버전이 10분 넘게 지났으면 다시 확인합니다(그사이 더 새 버전이 올라왔을 수 있음).
    if (updateInfo.status === 'available' && Date.now() - (updateInfo.checked ?? 0) < 10 * 60 * 1000) { askToInstall(manual); return; }
    manualCheck = manual;
    try { await autoUpdater.checkForUpdates(); } catch (error) { log.warn('update check failed:', error.message); }
    return;
  }
  const url = packageInfo.chamssaem?.updateUrl;
  const fallbackPage = packageInfo.chamssaem?.downloadPage ?? 'https://chamssaem.com/';
  if (!url) {
    if (manual) {
      const { response } = await dialog.showMessageBox({ type:'none', title, buttons:['배포 페이지 열기','닫기'], defaultId:0, cancelId:1,
        message:'자동 업데이트 확인이 설정되지 않은 버전이에요.', detail:`지금 버전: ${app.getVersion()}\n배포 페이지에서 최신 버전을 확인해 주세요.` });
      if (response === 0) shell.openExternal(fallbackPage).catch(() => {});
    }
    return;
  }
  try {
    const result = await checkForUpdate({ fetcher:(target,options) => net.fetch(target,options), resolveRedirect:redirectTarget, url, current:app.getVersion(), fallbackPage });
    updateInfo = { ...result, checked:Date.now() };
    log.info(`update check: ${result.status} ${result.version ?? ''}`);
    if (result.status === 'available') {
      if (manual) openUpdatePage();
      else if (settings.updateNotified !== result.version) {
        updateSettings({updateNotified:result.version});
        if (!quietActive()) showPanel('bubble',`새 버전 ${result.version}이 나왔어요 · 로고 오른쪽 클릭 → 업데이트 확인`);
      }
    } else if (manual) {
      dialog.showMessageBox({ type:'none', title, buttons:['확인'], message:'최신 버전을 쓰고 있어요.', detail:`지금 버전: ${app.getVersion()}` });
    }
  } catch (error) {
    updateInfo = { status:'error', error:error.message };
    log.warn('update check failed:', error.message);
    if (manual) dialog.showMessageBox({ type:'warning', title, buttons:['확인'], message:'업데이트 정보를 받지 못했어요.', detail:'인터넷 연결을 확인한 뒤 다시 시도해 주세요.' });
  }
}

async function openUpdatePage() {
  if (updateInfo.status !== 'available') return;
  const { response } = await dialog.showMessageBox({ type:'none', title, buttons:['내려받기 페이지 열기','나중에'], defaultId:0, cancelId:1,
    message:`새 버전 ${updateInfo.version}이 나왔어요.`, detail:[`지금 버전: ${app.getVersion()}`, updateInfo.notes].filter(Boolean).join('\n') });
  if (response === 0 && updateInfo.url) shell.openExternal(updateInfo.url).catch((error) => log.warn('open failed', error.message));
}

// 뚝딱 13번 참고: 창 화면이 오류로 죽으면 새로 만듭니다. 10분 안에 세 번 넘게 죽으면 되풀이를 막으려고 멈춥니다.
const crashTimes = {};
function reviveOnCrash(win, name, rebuild) {
  win.webContents.on('render-process-gone', (_event, details) => {
    log.error(`${name} renderer gone`, details);
    if (quitting || details.reason === 'clean-exit') return;
    const now = Date.now();
    crashTimes[name] = [...(crashTimes[name] ?? []).filter((time) => now - time < 10 * 60 * 1000), now];
    if (crashTimes[name].length > 3) { log.error(`${name} keeps crashing; not reviving`); return; }
    setTimeout(() => {
      if (quitting) return;
      try { if (!win.isDestroyed()) win.destroy(); } catch { /* 이미 닫힘 */ }
      log.info(`${name} revived`);
      rebuild();
    }, 800);
  });
}

// 뚝딱 12번 참고: 로고 창을 버튼 모양(둥근 네모)으로 잘라 투명한 둘레는 클릭이 지나가게 합니다.
function applyBadgeShape() {
  if (!badge || badge.isDestroyed()) return;
  try { badge.setShape(roundedShape(sizes[settings.size])); }
  catch (error) { log.warn('badge shape unavailable:', error.message); }
}

// 뚝딱 1번 참고: 로고 기분 — 'gulp'(눌렀을 때), 'hop'(말풍선이 저절로 뜰 때), 'sway'(잠깐 흔들기)
function badgeMood(name) {
  if (badgeReady && badge && !badge.isDestroyed()) sendBadge('badge:mood', name);
}

// 화면 파일을 불러오다 실패하면 두 번 더 시도하고, 그래도 안 될 때만 알립니다.
// 다시 만드는 중이라 닫힌 창의 실패는 조용히 넘어갑니다.
function loadPage(win, file, tries = 0) {
  win.loadFile(asset(file)).catch((error) => {
    if (quitting || win.isDestroyed()) return;
    log.error(`${file} load failed (try ${tries + 1})`, error.message);
    if (tries < 2) { setTimeout(() => { if (!win.isDestroyed()) loadPage(win, file, tries + 1); }, 700); return; }
    dialog.showErrorBox(title, `화면을 불러오지 못했어요. 프로그램을 끄고 다시 실행해 주세요.\n\n${error.message}`);
  });
}

function makePanel() {
  panelReady = false;
  sentItems = '';
  ipcMain.removeAllListeners('panel:command');
  panel = new BrowserWindow({
    title, width:420, height:480, icon:logoIcon(theme()), show:false, frame:false, transparent:true,
    skipTaskbar:true, alwaysOnTop:settings.onTop, resizable:false, minimizable:false, maximizable:false, fullscreenable:false,
    // 말풍선 알림음은 누르지 않아도 소리가 나야 해서 자동 재생을 허용합니다(이 창만).
    webPreferences:{ ...webWindowOptions(path.join(__dirname,'panel-preload.cjs')), autoplayPolicy:'no-user-gesture-required' }
  });
  localWindow(panel);
  reviveOnCrash(panel, 'panel', () => { mode = ''; makePanel(); });
  panel.on('blur', () => {
    const isOpen = () => mode === 'menu' || mode === 'list';
    if (isOpen()) setTimeout(() => { if (isOpen() && !panel.isFocused()) hidePanel(); }, 180);
  });
  ipcMain.on('panel:command', (event, action, id) => {
    if (event.sender !== panel.webContents || event.senderFrame !== panel.webContents.mainFrame) return;
    if (action === 'ready') {
      panelReady = true;
      sentItems = '';
      if (mode) showPanel(mode,notice);
    }
    if (action === 'close') hidePanel();
    if (action === 'expand') showPanel('menu');
    if (action === 'back') showPanel('menu');
    if (action === 'browse' && Object.hasOwn(todayView().groups,id)) {
      group = id;
      showPanel('list');
    }
    if (action === 'open') openItem(id);
    if (action === 'refresh') refresh();
    if (action === 'read' && (group === 'all' || group in sources)) markSeen(group);
    if (action === 'timer' && [0,5,10,20].includes(id)) { timerMinutes = id; drawPanel(); }
    if (action === 'next-pick') { pickOffset += 1; drawPanel(); }
    if (action === 'size' && mode === 'bubble' && Number.isFinite(id)) {
      const next = Math.min(720, Math.max(80, Math.ceil(id * settings.fontScale)));
      if (Math.abs(next - bubbleHeight) > 2) { bubbleHeight = next; drawPanel(); }
    }
    // 메뉴 창도 내용 높이를 재서 맞춥니다(글꼴이 PC마다 달라도 잘리지 않게).
    if (action === 'size' && mode === 'menu' && Number.isFinite(id)) {
      const next = Math.min(900, Math.max(240, Math.ceil(id * settings.fontScale)));
      if (Math.abs(next - menuHeight) > 2) { menuHeight = next; drawPanel(); }
    }
    if (action === 'usage') { hidePanel(); showUsage(); }
    if (action === 'snooze') {
      const today = models.koreaDate();
      const sunday = new Date(Date.parse(today) + (6 - weekday(today)) * 86400000).toISOString().slice(0, 10);
      updateSettings({snoozedUntil:sunday});
      hidePanel();
    }
    // 7번: 바구니에 담기('날짜|항목') / 빼기
    // '날짜|항목' 또는 '날짜|P3|항목'(3교시). 이미 담긴 날을 다시 누르면 빼고, 교시만 다르면 교시를 바꿉니다.
    if (action === 'basket' && typeof id === 'string') {
      const [day, ...rest] = id.split('|');
      const period = /^P([1-9])$/.exec(rest[0] ?? '') ? Number(rest.shift().slice(1)) : 0;
      const item = todayView().items.get(rest.join('|'));
      if (item && models.validLessonDate(day)) {
        const key = recordKey(item);
        const existing = settings.basket.find((entry) => entry.key === key && entry.date === day);
        const next = existing && period && existing.period !== period
          ? settings.basket.map((entry) => entry === existing ? { ...entry, period } : entry)
          : existing ? settings.basket.filter((entry) => entry !== existing)
          : [{ key, date:day, added:Date.now(), ...(period ? { period } : {}), item:{ ...historyEntry(item, null).item, hashtags:item.hashtags, published:item.published } }, ...settings.basket];
        const when = shortDayLabel(day);
        remember('basket', existing && !(period && existing.period !== period) ? `${when} 바구니에서 뺐어요` : existing ? `${when} ${period}교시로 바꿨어요` : `${when}${period ? ` ${period}교시` : ''} 바구니에 담았어요`);
        updateSettings({basket:trimBasket(next, models.koreaDate())});
        drawPanel();
        setTimeout(() => { if (undoInfo && !undoView()) drawPanel(); }, 6100);
      }
    }
    // 2번: 바구니 안에서 교시 바꾸기('교시|항목', 0이면 교시 없음)
    if (action === 'basketPeriod' && typeof id === 'string') {
      const [value, ...rest] = id.split('|');
      const period = Number(value);
      const item = todayView().items.get(rest.join('|'));
      if (item?.basketKey && Number.isInteger(period) && period >= 0 && period <= 9) {
        updateSettings({basket:settings.basket.map((entry) => entry.key === item.basketKey && entry.date === item.basketDate
          ? (period ? { ...entry, period } : (({ period:_drop, ...rest }) => rest)(entry)) : entry)});
        drawPanel();
      }
    }
    // 3번: 그날 바구니 영상을 순서대로 이어서 틀기(첫 영상부터)
    if (action === 'playBasket') {
      const day = typeof id === 'string' && models.validLessonDate(id) ? id : models.koreaDate();
      const first = basketVideos(day)[0];
      if (first) openItem(first.id);
    }
    if (action === 'unbasket' && typeof id === 'string') {
      const item = todayView().items.get(id);
      if (item?.basketKey) {
        remember('basket', `${shortDayLabel(item.basketDate)} 바구니에서 뺐어요`);
        setTimeout(() => { if (undoInfo && !undoView()) drawPanel(); }, 6100);
        updateSettings({basket:settings.basket.filter((entry) => !(entry.key === item.basketKey && entry.date === item.basketDate))});
        drawPanel();
      }
    }
    // 10번: 다음 기념일 한 줄을 누르면 그날 쓸 자료(날짜별 추천)
    if (action === 'upcoming') {
      const upcoming = todayView().upcoming;
      if (upcoming) { group = 'date'; lessonDate = upcoming.iso === models.koreaDate() ? '' : upcoming.iso; showPanel('list'); }
    }
    if (action === 'settings') { hidePanel(); openSettings(); }
    if (action === 'update-install' && bubbleUpdate) installUpdate();
    if (action === 'update-later' && bubbleUpdate) laterUpdate();
    // 7번: 오늘(또는 고른 날) 바구니 자료를 QR 한 화면에
    if (action === 'shareBasket') {
      const day = typeof id === 'string' && models.validLessonDate(id) ? id : models.koreaDate();
      const entries = todayView().groups.basket.filter((item) => item.basketDate === day && item.source).slice(0, 9);
      if (entries.length) openShareMany(`${basketLabel(day, models.koreaDate()).replace(/ 수업$/, '')} 수업 자료`, entries);
    }
    // 10번: 처음 둘러보기 — 다음 단계 / 그만 보기
    if (action === 'tour') { updateSettings({tourStep:id === 'done' ? 3 : Math.min(3, (settings.tourStep ?? 0) + 1)}); drawPanel(); }
    if (action === 'search' && typeof id === 'string' && id.length <= 40) openSearch(id);
    if (action === 'share' && typeof id === 'string') {
      const item = todayView().items.get(id);
      if (item) { hidePanel(); openShare(item.title, shareUrl(item)); }
    }
    if (action === 'favorite' && typeof id === 'string') {
      const item = todayView().items.get(id);
      if (item) {
        remember('favorites', item.favorite ? '즐겨찾기에서 뺐어요' : '즐겨찾기에 넣었어요');
        setTimeout(() => { if (undoInfo && !undoView()) drawPanel(); }, 6100);
        updateSettings({favorites:toggleFavorite(settings.favorites,item)});
        drawPanel();
      }
    }
    // 1.7 '✓ 씀' 표시 지우기
    if (action === 'unused' && typeof id === 'string') {
      const item = todayView().items.get(id);
      if (item?.used) {
        const key = recordKey(item);
        remember('used', '씀 표시를 지웠어요');
        setTimeout(() => { if (undoInfo && !undoView()) drawPanel(); }, 6100);
        updateSettings({used:settings.used.filter((entry) => entry.key !== key)});
        drawPanel();
      }
    }
    // 1.7 되돌리기(알림이 뜬 뒤 15초 안)
    if (action === 'undo' && undoInfo && Date.now() - undoInfo.at < 15000) {
      const { key, value } = undoInfo;
      undoInfo = null;
      if (['basket','favorites','used'].includes(key) && Array.isArray(value)) updateSettings({[key]:value});
      drawPanel();
    }
    if (action === 'date' && group === 'date' && (id === '' || models.validLessonDate(id))) {
      lessonDate = id;
      drawPanel();
    }
  });
  panel.webContents.on('did-finish-load', () => panel.webContents.setZoomFactor(settings.fontScale));
  loadPage(panel, 'panel.html');
}

function dockedFor(y, peek = false) {
  const width = sizes[settings.size];
  const work = screen.getDisplayMatching({ x:settings.dock === 'left' ? (settings.x ?? 0) : (settings.x ?? 0), y, width, height:width }).workArea;
  return dockedBounds(settings.dock, y, width, work, peek);
}

function placeBadge() {
  if (!badge || badge.isDestroyed()) return;
  sendBadge('badge:dock', settings.dock);
  const { x, y } = badge.getBounds();
  if (settings.dock) badge.setBounds(dockedFor(Number.isSafeInteger(settings.y) ? settings.y : y));
  else {
    const adjusted = positionBadge(Number.isSafeInteger(settings.x) ? settings.x : x, Number.isSafeInteger(settings.y) ? settings.y : y);
    badge.setBounds(adjusted);
  }
}

function peekBadge(out) {
  if (!badge || badge.isDestroyed() || !settings.dock || dragging) return;
  badge.setBounds(dockedFor(settings.y ?? badge.getBounds().y, out));
}

let badgeCreated = false;
let screenHooked = false;
function makeBadge() {
  const first = !badgeCreated;
  badgeCreated = true;
  badgeReady = false;
  badgeDot = null;
  ipcMain.removeAllListeners('badge:gesture');
  const width = sizes[settings.size];
  const work = screen.getPrimaryDisplay().workArea;
  const x = Number.isSafeInteger(settings.x) ? settings.x : work.x + work.width - width - 22;
  const y = Number.isSafeInteger(settings.y) ? settings.y : work.y + work.height - width - 24;
  badge = new BrowserWindow({
    title, icon:logoIcon(theme()), ...(settings.dock ? dockedFor(y) : positionBadge(x,y)), transparent:true, frame:false, resizable:false,
    minimizable:false, maximizable:false, fullscreenable:false, alwaysOnTop:settings.onTop, skipTaskbar:true, show:false,
    webPreferences:webWindowOptions(path.join(__dirname,'badge-preload.cjs'))
  });
  localWindow(badge);
  reviveOnCrash(badge, 'badge', () => { hidePanel(); makeBadge(); });
  badge.once('ready-to-show', () => {
    badgeReady = true;
    applyTheme();
    applyBadgeShape();
    badge.showInactive();
    applyQuietBadge();
    refreshBadgeDot();
    sendBadge('badge:dock', settings.dock);
    badgeMood('sway');
    if (!first) return;
    // 부팅 직후에는 PC가 가장 바쁘므로 말풍선·안내를 45초 늦춥니다.
    setTimeout(notifyToday, 650 + loginDelay);
    if (smokeFile) return; // 실행 확인 중에는 처음 안내 창을 띄우지 않습니다.
    setTimeout(() => { if (!settings.onboarded) openWelcome(); else askStartup(); }, 1500 + loginDelay);
  });
  loadPage(badge, 'badge.html');
  if (!screenHooked) {
    screenHooked = true;
    for (const event of ['display-removed','display-metrics-changed']) {
      screen.on(event, () => {
        placeBadge();
        drawPanel();
      });
    }
  }
  ipcMain.on('badge:gesture', (event, action) => {
    if (event.sender !== badge.webContents || event.senderFrame !== badge.webContents.mainFrame) return;
    if (action === 'open') togglePanel();
    if (action === 'close') hidePanel();
    if (action === 'menu') { hidePanel(); badgeMenu().popup({window:badge}); }
    if (action === 'hover' && settings.dock && !dragging) { clearTimeout(peekTimer); peekBadge(true); }
    if (action === 'leave' && settings.dock && !dragging && !mode) {
      clearTimeout(peekTimer);
      peekTimer = setTimeout(() => { if (!mode && !dragging) peekBadge(false); }, 500);
    }
    if (action === 'start') {
      const position = settings.dock ? dockedFor(badge.getBounds().y, true) : badge.getBounds();
      dragging = { pointer:screen.getCursorScreenPoint(), position, moved:false };
    }
    if (action === 'move' && dragging) {
      const pointer = screen.getCursorScreenPoint();
      const dx = pointer.x - dragging.pointer.x;
      const dy = pointer.y - dragging.pointer.y;
      dragging.moved ||= Math.hypot(dx,dy) >= 4;
      if (dragging.moved) {
        if (mode) hidePanel();
        badge.setBounds(positionBadge(dragging.position.x + dx,dragging.position.y + dy));
      }
    }
    if ((action === 'end' || action === 'cancel') && dragging) {
      if (dragging.moved) {
        const bounds = badge.getBounds();
        const current = screen.getDisplayMatching(bounds);
        const side = settings.dockEdges ? dockSide(bounds, current, screen.getAllDisplays()) : null;
        updateSettings({x:bounds.x, y:bounds.y, dock:side});
        if (side) badge.setBounds(dockedFor(bounds.y));
        sendBadge('badge:dock', side);
      } else if (action === 'end') {
        // 3번: 한 번 누르면 오늘 추천(메뉴), 빠르게 두 번 누르면 검색
        const now = Date.now();
        if (now - lastBadgeClick < 420 && mode === 'menu') { lastBadgeClick = 0; openSearch(''); }
        else { lastBadgeClick = now; togglePanel(); }
      }
      dragging = null;
    }
  });
}

async function runSmokeTest() {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const result = { ok:false, version:app.getVersion(), electron:process.versions.electron };
  try {
    for (let tries = 0; tries < 180 && !(badgeReady && panelReady); tries++) await wait(250);
    result.badge = badgeReady;
    result.panel = panelReady;
    const view = todayView();
    result.items = view.items.size;
    result.today = Boolean(view.candidates.length);
    showPanel('menu');
    await wait(2000);
    result.menuButtons = await panel.webContents.executeJavaScript("document.querySelectorAll('.big-tabs button').length");
    result.menuDrawn = await panel.webContents.executeJavaScript("document.documentElement.dataset.mode === 'menu' && document.getElementById('greet-text').textContent.length > 0");
    result.word = Boolean(todayWord(view.date));
    result.ok = result.badge && result.panel && result.items > 0 && result.menuButtons >= 3 && result.menuDrawn;
  } catch (error) { result.error = String(error?.stack ?? error); }
  try { fs.writeFileSync(smokeFile, JSON.stringify(result, null, 1)); } catch (error) { log.error('smoke result not written', error.message); }
  quitting = true;
  app.exit(result.ok ? 0 : 1);
}

// 버전 넘겨받기: 새 버전을 실행했는데 옛 버전이 켜져 있으면, 옛 버전이 스스로 꺼지고 새 버전이 이어받습니다.
// (예전에는 새 버전이 그냥 꺼지고 옛 버전이 남았습니다.)
function acquireInstance(tries = 0) {
  if (app.requestSingleInstanceLock({ version:app.getVersion() })) { startApp(); return; }
  if (tries >= 8) { app.quit(); return; }
  setTimeout(() => acquireInstance(tries + 1), 600);
}
acquireInstance();

function startApp() {
  app.on('second-instance', (_event, _argv, _cwd, data) => {
    if (isNewer(data?.version, app.getVersion())) {
      log.info(`newer version ${data.version} started; handing over`);
      quitting = true;
      flushSettings();
      app.quit();
      return;
    }
    showPanel('menu');
  });
  app.whenReady().then(async () => {
    const [catalog,dates,feeds,tools,songs,recommendations,blogCategories,teacherWords] = await Promise.all([
      import('./web/catalog.js'), import('./web/recommend.js'), import('./web/feed-cards.js'),
      import('./web/tool-cards.js'), import('./web/song-cards.js'), import('./web/date-recommendations.js'), import('./web/blog-categories.js'), import('./web/teacher-words.js')
    ]);
    models = { ...catalog, ...dates, ...feeds, ...tools, ...songs, ...recommendations, ...blogCategories, ...teacherWords };
    electronSession.defaultSession.setSpellCheckerEnabled(false);
    electronSession.defaultSession.setSpellCheckerLanguages([]);
    settingsPath = path.join(app.getPath('userData'),'settings.json');
    log.info(`start ${app.getVersion()} ${portablePath ? 'portable' : app.isPackaged ? 'installed' : 'dev'}`);
    const saved = readSettings();
    // 새로 설치: 설정 파일이 처음 생기는 컴퓨터. 예전부터 쓰던 컴퓨터(업데이트)는 새 설치로 세지 않습니다.
    const freshInstall = Object.keys(saved).length === 0;
    settings = { ...settings, ...saved, schema:2 };
    if (!freshInstall && saved.installReported === undefined) settings.installReported = true;
    delete settings.migratedFrom;
    if (!['daily','changes','off'].includes(saved.alertMode)) settings.alertMode = saved.daily === false ? 'off' : 'daily';
    // 0.13: 말풍선은 '아침 한 번' 아니면 '끄기'만 둡니다.
    if (settings.alertMode === 'changes') settings.alertMode = 'daily';
    if (!Array.isArray(settings.basket)) settings.basket = [];
    if (!Array.isArray(settings.used)) settings.used = [];
    if (!Array.isArray(settings.periodNotified)) settings.periodNotified = [];
    if (!settings.alertLog || !Array.isArray(settings.alertLog.list)) settings.alertLog = { date:'', list:[] };
    settings.basket = trimBasket(settings.basket, models.koreaDate());
    if (!Array.isArray(settings.history)) settings.history = [];
    if (!settings.seen || typeof settings.seen !== 'object') settings.seen = {};
    if (!Object.hasOwn(sizes,settings.size)) settings.size = 'normal';
    if (!['system','light','dark'].includes(settings.theme)) settings.theme = 'system';
    if (!Array.isArray(settings.favorites)) settings.favorites = [];
    if (!Array.isArray(settings.trustedHosts)) settings.trustedHosts = [];
    if (settings.myGrade === 12) settings.myGrade = 11; // 1.3.2의 '고등'은 '중고등'으로
    if (![0,1,2,3,4,5,6,10,11].includes(settings.myGrade)) settings.myGrade = 0;
    if (!quietStarts.includes(settings.quietStart)) settings.quietStart = 540;
    if (!quietEnds.includes(settings.quietEnd)) settings.quietEnd = 870;
    settings.hideBadgeInQuiet = settings.hideBadgeInQuiet === true;
    if (!fontScales.some(([value]) => value === settings.fontScale)) settings.fontScale = 1;
    // 1.3: 예전에 '수업 시간엔 조용히'를 켜 둔 분은 예전 방식(한 구간) 그대로, 처음 켜는 분은 교시 시간표로
    if (!['periods','range'].includes(saved.quietKind)) settings.quietKind = saved.quiet === true ? 'range' : 'periods';
    settings.timetable = custom.cleanTimetable(settings.timetable);
    settings.categoryPrefs = custom.cleanCategoryPrefs(settings.categoryPrefs, models.categoryOrder);
    settings.menuLayout = custom.menuLayoutText(custom.parseMenuLayout(settings.menuLayout));
    if (!custom.startViews.some(([id]) => id === settings.startView)) settings.startView = 'menu';
    if (!custom.validShortcut(settings.shortcut)) settings.shortcut = defaultShortcut;
    if (!colorThemes.some(([id]) => id === settings.colorTheme)) settings.colorTheme = 'green';
    app.on('browser-window-created', (_event, win) => win.webContents.on('dom-ready', () => applyColor(win)));
    if (!['same','other'].includes(settings.playerDisplay)) settings.playerDisplay = 'same';
    if (!['left','right',null].includes(settings.dock)) settings.dock = null;
    settings.dockEdges = settings.dockEdges !== false;
    if (!validRegion(settings.region)) settings.region = null;
    settings.snowEffect = settings.snowEffect !== false;
    delete settings.acrylic; // 0.12의 반투명 설정(지금은 쓰지 않음)
    if (!settings.morningSong || typeof settings.morningSong !== 'object' || !validMorningTime(settings.morningSong.time)) {
      settings.morningSong = { enabled:Boolean(settings.morningSong?.enabled), time:520 };
    }
    configureStartup();
    // 새 버전으로 처음 켜졌으면 '업데이트 내역' 창을 한 번 띄웁니다(처음 설치한 사람에게는 띄우지 않음).
    const previousVersion = settings.lastVersion;
    const freshUpdate = previousVersion !== app.getVersion() && (previousVersion ? isNewer(app.getVersion(), previousVersion) : settings.onboarded);
    if (previousVersion !== app.getVersion()) updateSettings({lastVersion:app.getVersion()});
    if (freshUpdate) setTimeout(showWhatsNew, 2500 + loginDelay);
    site = await startServer(0, {
      cachePath:path.join(app.getPath('userData'),'blog-and-channel.json'),
      fetcher:(url,options) => net.fetch(url,options),
      log,
      onChange:() => { drawPanel(); notifyToday(); refreshBadgeDot(); },
      firstDelay:loginDelay,
      remoteUrl:packageInfo.chamssaem?.feedUrl ?? ''
    });
    const initial = site.feeds.snapshot();
    const baseline = {...settings.seen};
    for (const type of Object.keys(sources)) {
      if (!Array.isArray(baseline[type])) baseline[type] = (initial[type]?.records ?? []).map(({id}) => id);
    }
    updateSettings({seen:baseline});
    // 처음 실행할 때 이미 있던 영상은 '새 영상'으로 알리지 않습니다.
    if (!Array.isArray(settings.videoNotified)) updateSettings({videoNotified:(initial.youtube?.records ?? []).map(({id}) => id).slice(0,500)});
    flushSettings();
    removeLegacySettings();
    Menu.setApplicationMenu(null);
    makeBadge();
    makePanel();
    nativeTheme.on('updated',applyTheme);
    powerMonitor.on('resume',refresh);
    try {
      tray = new Tray(logoIcon(nativeTheme.shouldUseDarkColors ? 'dark' : 'light').resize({width:24,height:24}));
      tray.setToolTip(title);
      tray.on('click',() => openStartView());
      tray.on('right-click',() => tray.popUpContextMenu(badgeMenu()));
    } catch (error) {
      log.warn('Tray unavailable:',error.message);
    }
    if (!registerShortcut(settings.shortcut) && settings.shortcut !== defaultShortcut) {
      updateSettings({shortcut:defaultShortcut});
      registerShortcut(defaultShortcut);
    }
    // 개선 16번: 3.5초마다 화면을 다시 계산하던 것을, 1분마다 날짜·시간대·조용한 시간이 바뀌었는지만 확인하도록 바꿨습니다.
    // 자료가 새로 들어오면 onChange가 바로 화면을 갱신합니다.
    let tickState = '';
    const timer = setInterval(() => {
      const quiet = quietActive();
      applyQuietBadge();
      const signature = `${models.koreaDate()}|${models.songSlot()}|${quiet}`;
      if (signature !== tickState) {
        tickState = signature;
        if (mode) drawPanel();
      }
      if (!mode) notifyToday();
    }, 60000);
    if (smokeFile) { runSmokeTest(); return; }
    setTimeout(reportInstalled, 20000);
    busyScreen = watchBusyScreen({ log, onChange:(busy) => { if (!busy && !mode) notifyToday(); } });
    app.once('will-quit', () => busyScreen?.stop());
    setupAutoUpdater();
    // 켜지자마자(윈도우 시작 후 잠시 뒤) 오늘의 첫 말풍선: 선생님의 한 마디
    setTimeout(() => { if (!mode) notifyToday(); }, 3500 + loginDelay);
    setTimeout(() => runUpdateCheck(false), 20000 + loginDelay);
    // 새 버전을 찾았는데 영상·수업 중이라 못 물었으면 2분마다 한가한 때인지 봅니다.
    const idleTimer = setInterval(installWhenIdle, 2 * 60 * 1000);
    app.once('will-quit', () => clearInterval(idleTimer));
    setTimeout(refreshWeather, 3000 + loginDelay);
    const weatherTimer = setInterval(refreshWeather, 60 * 60 * 1000);
    app.once('will-quit', () => clearInterval(weatherTimer));
    // GitHub에 새 버전이 올라오면 바로 알 수 있게 10분마다, 그리고 절전·잠금에서 돌아올 때 확인합니다.
    const updateTimer = setInterval(() => runUpdateCheck(false), 10 * 60 * 1000);
    for (const name of ['resume', 'unlock-screen']) powerMonitor.on(name, () => setTimeout(() => runUpdateCheck(false), 15000));
    app.once('will-quit',() => { clearInterval(timer); clearInterval(updateTimer); globalShortcut.unregisterAll(); });
  }).catch((error) => {
    log.error('startup failed', error);
    dialog.showErrorBox(title,error.message);
    app.quit();
  });
  app.on('before-quit', () => { quitting = true; clearTimeout(bubbleTimer); flushSettings(); site?.server.close(); });
  app.on('will-quit', flushSettings);
  powerMonitor.on('shutdown', flushSettings);
}
