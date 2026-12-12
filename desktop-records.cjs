const sources = { blog:'블로그', youtube:'유튜브', tools:'참코딩', songs:'차곡차곡' };
const koreaHours = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// 개선 13번: 조용한 시간을 분 단위(0~1440)로 받아 설정할 수 있게 했습니다. 기본 09:00–14:30.
function koreaMinutes(now = new Date()) {
  const [hours, minutes] = koreaHours.format(now).split(':').map(Number);
  return hours * 60 + minutes;
}

function quietTime(now = new Date(), start = 540, end = 870) {
  const minute = koreaMinutes(now);
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

function clockLabel(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2,'0')}:${String(minutes % 60).padStart(2,'0')}`;
}

// 개선 11번: 내 학년 자료를 앞으로. 학년 정보가 없는 자료(블로그 글 등)는 그다음, 다른 학년은 뒤로 보냅니다.
// 같은 순위 안에서는 원래 추천 순서를 그대로 유지합니다.
function preferGrade(items, grade) {
  // 학년을 정하지 않았으면 유치원·중등·고등만을 위한 자료를 뒤로 보냅니다.
  if (!grade) {
    const other = (item) => item.levels?.length && !item.levels.includes('초등');
    return items.some(other) ? [...items.filter((item) => !other(item)), ...items.filter(other)] : items;
  }
  // 10 유치원 · 11 중등 · 12 고등: 그 학교급 자료(유치원은 곰곰놀이터, 중등은 참고서 포함)를 먼저
  const level = { 10:'유치원', 11:'중등', 12:'고등' }[grade];
  const home = { 10:'곰곰놀이터', 11:'참고서' }[grade];
  const rank = level
    ? (item) => item.levels?.includes(level) || (home && item.blogCategory === home) ? 0 : item.levels?.length || item.grades?.length ? 2 : 1
    : (item) => item.levels?.length && !item.levels.includes('초등') ? 3 : item.grades?.includes(grade) ? 0 : item.grades?.length ? 2 : 1;
  return items.map((item, index) => ({ item, index, rank:rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index).map(({ item }) => item);
}

// 개선 12번: 즐겨찾기. 최근 사용 기록과 같은 모양으로 저장해 자료 목록이 바뀌어도 남아 있게 합니다.
function toggleFavorite(favorites, item, now = Date.now()) {
  const key = recordKey(item);
  if (favorites.some((entry) => entry.key === key)) return favorites.filter((entry) => entry.key !== key);
  return [{ ...historyEntry(item, null, now), added:now }, ...favorites].slice(0, 200);
}

function recordKey(item) {
  if (item.playlist) return `playlist:${item.playlist}`;
  if (item.video) return `video:${item.video}`;
  try {
    const source = new URL(item.source);
    if (source.hostname === 'chamssaem.com') return `blog:${source.pathname.replace(/\/$/,'')}`;
    return source.href;
  } catch { return item.id; }
}

function mergeSearch(groups) {
  const merged = new Map();
  for (const [source, records] of Object.entries(groups)) {
    for (const item of records) {
      const key = recordKey(item);
      const current = merged.get(key);
      const groups = [...new Set([...(current?.sources ?? []),source].filter((name) => name in sources))];
      const aliases = [...new Set([...(current?.aliases ?? []),item.title,item.originalTitle].filter(Boolean))];
      const preview = { thumbnail:current?.thumbnail ?? item.thumbnail, duration:current?.duration ?? item.duration,
        requirements:current?.requirements ?? item.requirements, description:current?.description || item.description,
        grades:current?.grades?.length ? current.grades : item.grades };
      merged.set(key,{ ...item, ...current, ...preview, sources:groups, aliases });
    }
  }
  return [...merged.values()];
}

// 새 자료: 아직 열지 않았고, 올린 지 45일이 안 된 것만 셉니다(전체 목록에 든 예전 글이 '새 자료'로 쌓이지 않게).
const unreadWindow = 45 * 24 * 60 * 60 * 1000;
function unreadSources(state, seen, now = Date.now()) {
  return Object.fromEntries(Object.keys(sources).map((source) => {
    const history = new Set(seen[source] ?? []);
    return [source,(state[source]?.records ?? []).filter(({id, published}) => !history.has(id)
      && (source === 'tools' || !published || now - published < unreadWindow)).map(({id}) => id)];
  }));
}

// 새 자료 표시용 열쇠: 블로그 글은 글 주소와 글에 든 영상, 앱은 주소, 영상·노래는 영상 번호.
function unreadKeysOf(type, record) {
  if (type === 'blog') return [`blog:/${record.id}`, ...(record.videos ?? []).map((video) => `video:${video}`)];
  if (type === 'tools') return [record.url];
  return [`video:${record.id}`];
}

// 자료 하나를 열면 그 자료만 '봤음'으로 바꿉니다. 바뀐 것이 없으면 null.
function seenAfterOpening(state, seen, key) {
  let changed = false;
  const next = { ...seen };
  for (const source of Object.keys(sources)) {
    const history = new Set(seen[source] ?? []);
    for (const record of state[source]?.records ?? []) {
      if (history.has(record.id) || !unreadKeysOf(source, record).includes(key)) continue;
      next[source] = [...(next[source] ?? seen[source] ?? []), record.id];
      changed = true;
    }
  }
  return changed ? next : null;
}

function historyEntry(item, previous, now = Date.now()) {
  const {id,title,originalTitle,category,topic,subject,grades,app,song,playlist,video,source,origin,description,grade,thumbnail,duration,requirements} = item;
  return { key:recordKey(item), opened:now, position:previous?.position ?? 0,
    item:{id,title,originalTitle,category,topic,subject,grades,app,song,playlist,video,source,origin,description,grade,thumbnail,duration,requirements} };
}

// 소비 15번: 학기 구분. 3~8월은 1학기, 9~2월은 2학기(1·2월은 앞 학년도 2학기).
function semesterKey(iso) {
  const [year, month] = iso.split('-').map(Number);
  if (month >= 3 && month <= 8) return `${year}-1`;
  return `${month <= 2 ? year - 1 : year}-2`;
}

function semesterLabel(key) {
  const [year, term] = key.split('-');
  return `${year}학년도 ${term}학기`;
}

function kindOf(item) {
  if (item.app) return 'app';
  if (item.song || item.playlist) return 'song';
  if (item.video) return 'video';
  return 'blog';
}

// '참쌤스쿨', '기타' 같은 일반 분류는 주제로 치지 않고, 기념일·시기 정보만 주제로 씁니다.
function topicOf(item) {
  const timing = String(item.timing ?? '').split('·')[0].trim();
  if (timing && !/^(최근|연중|\d+월)/.test(timing)) return timing;
  return item.category === '계기교육' ? String(item.topic ?? '').trim() : '';
}

function recordUsage(usage, item, iso) {
  const semester = semesterKey(iso);
  const current = usage?.semester === semester ? usage : { semester, opened:{blog:0,video:0,app:0,song:0}, topics:{}, days:[],
    past:[...(usage?.semester ? [{semester:usage.semester,opened:usage.opened,days:usage.days?.length ?? 0}] : []), ...(usage?.past ?? [])].slice(0,6) };
  const kind = kindOf(item);
  const topic = topicOf(item);
  const topics = { ...current.topics };
  if (topic && topic.length <= 20) topics[topic] = (topics[topic] ?? 0) + 1;
  const trimmed = Object.fromEntries(Object.entries(topics).sort((a,b) => b[1]-a[1]).slice(0,30));
  return { ...current, opened:{ ...current.opened, [kind]:(current.opened[kind] ?? 0) + 1 }, topics:trimmed,
    days:current.days.includes(iso) ? current.days : [...current.days, iso].slice(-200) };
}

// 소비 3번: 영상을 다 본 뒤 이어서 볼 자료. 같은 주제·기념일·낱말이 겹칠수록, 종류가 다를수록 앞으로 옵니다.
const stopWords = new Set(['활동','수업','자료','영상','만들기','함께','우리','에듀박스','참고서','참쌤스쿨','초등','학년']);
function words(item) {
  const text = [item.title, item.topic, item.timing].filter(Boolean).join(' ').replace(/\[[^\]]*\]|【[^】]*】/g,' ');
  // 한글과 영문을 나눠 자르고, 끝의 조사(은·는·이·가·을·를·의·에·로·와·과·도)는 떼어 냅니다.
  const tokens = (text.match(/[가-힣]{2,}|[A-Za-z0-9]{2,}/g) ?? [])
    .map((word) => /^[가-힣]{3,}$/.test(word) ? word.replace(/(은|는|이|가|을|를|의|에|로|와|과|도|으로|에서)$/, '') : word)
    .filter((word) => word.length >= 2 && !stopWords.has(word));
  return new Set(tokens.map((word) => word.toLowerCase()));
}

function relatedItems(item, pool, limit = 4) {
  const key = recordKey(item);
  const mine = words(item);
  const topic = topicOf(item);
  const kind = kindOf(item);
  const seen = new Set([key]);
  const scored = [];
  for (const other of pool) {
    const otherKey = recordKey(other);
    if (seen.has(otherKey)) continue;
    seen.add(otherKey);
    // 노래 재생목록은 노래를 듣던 중일 때만 이어서 권합니다.
    if (kind !== 'song' && kindOf(other) === 'song') continue;
    const otherTopic = topicOf(other);
    let score = 0;
    if (topic && otherTopic === topic) score += 4;
    for (const word of words(other)) if (mine.has(word)) score += 2;
    if (!score) continue;
    if (item.subject && other.subject === item.subject) score += 1;
    if (kindOf(other) !== kind) score += 1.5;
    scored.push({ other, score });
  }
  return scored.sort((a,b) => b.score - a.score).slice(0, limit).map(({other}) => other);
}

module.exports = { unreadKeysOf, seenAfterOpening, semesterKey, semesterLabel, kindOf, recordUsage, relatedItems, sources, quietTime, koreaMinutes, clockLabel, preferGrade, toggleFavorite, recordKey, mergeSearch, unreadSources, historyEntry };
