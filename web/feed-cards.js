import { analyzeTitle, categorySeries, hashtagsIn, sameContent } from './title-analysis.js';
import { categoryInfo, OTHER } from './blog-categories.js';
const blogUrl = 'https://chamssaem.com/';
const day = 86400000;
const noClass = /모집|신청|구매|서평단|이벤트|출간|안내사항|마감|워크숍|연수|중등|유치원|곰곰놀이터|iPad|아이패드|태블릿|리뷰|활동 영상/i;
const holidays = [
  [/크리스마스|산타|성탄/, '크리스마스', {date:[12,25],lead:24,tail:2}],
  [/정월\s*대보름/, '정월대보름', {lunar:[1,15]}],
  [/설날|세뱃돈|세배/, '설날', {lunar:[1,1]}],
  [/추석|한가위/, '추석', {lunar:[8,15],lead:20}],
  [/어린이날/, '어린이날', {date:[5,5]}],
  [/한글날/, '한글날', {date:[10,9]}],
  [/독도의 날/, '독도의 날', {date:[10,25]}],
  [/농업인의 날/, '농업인의 날', {date:[11,11]}],
  [/6[·.\s]25|호국보훈/, '호국보훈', {months:[6]}],
  [/새 학기|새학기|신학기/, '새 학기', {months:[2,3]}],
  [/겨울방학|겨울\s*|동지/, '겨울', {months:[12,1,2]}],
  [/여름방학|여름\s*|물놀이/, '여름', {months:[6,7,8]}],
  [/가을|단풍|낙엽/, '가을', {months:[9,10,11]}],
  [/봄|벚꽃/, '봄', {months:[3,4,5]}],
  [/학기\s*말|학년\s*마무리|졸업|종업/, '학기말', {months:[7,12,1,2]}]
];
const subjects = [
  [/과학|실험|정전기|생물/, '과학'], [/수학|셈하기|분수/, '수학'], [/역사|독도|사회|안용복/, '사회'],
  [/환경|생태전환|생필품|토양/, '환경'], [/미술|아티버셜|오일파스텔|그리기|협동화/, '미술'],
  [/국어|한글|받아쓰기|그림책|다독다독|편지/, '국어'], [/음악|동요|장단/, '음악'],
  [/체육|줄넘기/, '체육'], [/급식|영양|참미료/, '영양']
];
const activity = /수업|교육|활동|활동지|만들기|자료|워크북|학습지|꾸미기|도안|그리기|관찰|실험/;

// 학교급: 유치원·중고등 자료를 가려냅니다(초등은 따로 적지 않음). '중학년'(초등 3·4학년)은 중등이 아닙니다.
const levelPatterns = [
  ['유치원', /유치원|누리과정|유아\s*(?:교육|놀이|활동|반)|만\s*[345]\s*세/],
  ['중고등', /중학교|중학생|중등|중\s*[123]\s*(?:학년|국어|수학|영어|과학|사회)|자유학기|고등학교|고등학생|고교|고\s*[123]\s*(?:학년|국어|수학|영어)|수능/]
];
export function schoolLevels(text, note = '') {
  const levels = levelPatterns.filter(([name, pattern]) => note === name || pattern.test(text)).map(([name]) => name);
  if (levels.length && /초등/.test(text)) levels.unshift('초등');
  return levels;
}

function classify(record) {
  const title = record.title;
  const group = record.categories?.[0] ?? '';
  const text = `${title} ${group}`;
  const special = holidays.find(([pattern]) => pattern.test(title));
  const calendar = /(?:(20\d{2})년\s*)?(\d{1,2})월\s*(환경달력|영양소식지)/.exec(title);
  const subject = subjects.find(([pattern]) => pattern.test(text))?.[1] ?? '통합';
  const grades = [...new Set([...title.matchAll(/(?:초등\s*)?(?<![\d년])([1-6])\s*학년/g)].map((m) => Number(m[1])))];
  const isClass = !noClass.test(text) && (Boolean(special || calendar) || activity.test(title) || subject !== '통합');
  const seasonal = calendar && Number(calendar[2]) >= 1 && Number(calendar[2]) <= 12
    ? { months:[Number(calendar[2])], ...(calendar[1] ? {year:Number(calendar[1])} : {}) }
    : (special?.[2] ?? {});
  const topic = special?.[1] ?? group ?? '참쌤스쿨';
  return {
    category: isClass ? (special || calendar ? '계기교육' : '교과교육') : '채널 소식',
    subject, grades, topic: topic || '참쌤스쿨', ...seasonal,
    levels: schoolLevels(title)
  };
}

// 제목·올린 날짜 분석 결과를 카드에 붙입니다. 원래 제목은 originalTitle로 남겨 검색에 씁니다.
function tidyFields(record, category = '', forced = null) {
  const info = analyzeTitle(record.title, record.published);
  // 블로그 글은 블로그 분류 이름을 말머리로 씁니다(forced). 영상은 제목의 말머리.
  const series = forced ?? (info.series || categorySeries(category));
  const variant = info.variant === 'Inst.' ? ' · 반주' : '';
  return {
    info, series, title:`${series ? `[${series}] ` : ''}${info.clean}${variant}`, originalTitle:record.title,
    part:info.part, lang:info.lang, notice:info.notice, variant:info.variant, subtitle:info.subtitle,
    hashtags:[...new Set([...info.hashtags, ...hashtagsIn(record.description)])].slice(0, 15)
  };
}

// 제목에 '11월호'처럼 달이 있으면 그 달 자료로 봅니다(따로 정한 기념일·시기가 없을 때만).
const classSeries = new Set(['에듀박스', '월계수', '도·시·락', '생필품', '참미료', '참고서', '다독다독', '아티버설']);
function withMonths(classified, fields) {
  const { info } = fields;
  const out = { ...classified };
  if (fields.notice) out.category = '채널 소식';
  if (!out.date && !out.lunar && !out.months && info.months.length && !fields.notice) {
    out.months = info.months;
    if (info.year && info.months.length === 1) out.year = info.year;
  }
  // 수업 자료 묶음(에듀박스·월계수·도·시·락·생필품·참미료·참고서)은 제목에 수업 낱말이 없어도 수업 자료로 봅니다.
  if (out.category === '채널 소식' && !fields.notice && classSeries.has(fields.series)) out.category = out.months ? '계기교육' : '교과교육';
  if (fields.lang === 'en' && fields.series === 'English') { out.subject = '영어'; if (out.category === '채널 소식' && !fields.notice) out.category = '교과교육'; }
  return out;
}

// 블로그 분류를 반영합니다: 소식·웹툰·굿즈는 추천에서 빼고, 분류의 교과·학년을 빈 칸에 채웁니다.
function withBlogCategory(classified, cat, fields) {
  const out = { ...classified, blogCategory:cat.top, blogName:cat.name };
  if (cat.kind === 'news') out.category = '채널 소식';
  else if (out.category === '채널 소식' && !fields.notice && cat.top !== OTHER) {
    out.category = out.date || out.lunar || out.months ? '계기교육' : '교과교육';
  }
  if (cat.subject && (!out.subject || out.subject === '통합')) out.subject = cat.subject;
  if (cat.grades.length && !out.grades?.length) out.grades = cat.grades;
  if (cat.note && !out.audience) out.audience = cat.note;
  const level = { 유치원:'유치원', 중등:'중고등' }[cat.note];
  if (level && !out.levels?.includes(level)) out.levels = [level, ...(out.levels ?? []).filter((item) => item !== '초등')];
  return out;
}

function blogCard(post) {
  const cat = categoryInfo(post.categories);
  const fields = tidyFields(post, post.categories?.[0], cat.name);
  const { info, ...shown } = fields;
  return {
    ...withBlogCategory(withMonths(classify(post), fields), cat, fields), ...shown, id:`blog-${post.id}`, description:post.description || '',
    source:new URL(post.id, blogUrl).href, published:post.published, origin:'블로그', thumbnail:post.thumbnail, requirements:post.requirements,
    video:post.videos?.[0], moreVideos:post.videos?.slice(1), clean:info.clean
  };
}

function youtubeCard(video, related) {
  const fields = tidyFields(video);
  const { info, ...shown } = fields;
  return {
    ...withMonths(classify(video), fields), ...shown, id:video.id, description:video.description || fields.subtitle || '',
    source:related ?? `https://www.youtube.com/watch?v=${video.id}`,
    origin:'공식 유튜브', video:video.id, published:video.published, dateApprox:video.dateApprox, duration:video.duration, requirements:video.requirements, clean:info.clean
  };
}

export function buildFeedCards(state, curated, today) {
  const blog = state.blog.records.map(blogCard);
  const linked = new Map();
  for (const post of blog) {
    for (const id of [post.video, ...(post.moreVideos ?? [])]) {
      if (id && !linked.has(id)) linked.set(id, post.source);
    }
  }
  const youtube = state.youtube.records.map((video) => youtubeCard(video, linked.get(video.id)));
  // 블로그 글에 영상이 들어 있지 않아도, 올린 날이 가깝고 제목이 같으면 같은 자료로 묶습니다.
  // 전체 글을 다 넣어도 빠르게: 날짜순으로 둔 블로그 글 중 앞뒤 12일 안의 글만 비교합니다.
  const byDate = blog.filter((post) => post.published).sort((a, b) => a.published - b.published);
  const near = (time) => {
    let low = 0, high = byDate.length;
    while (low < high) { const mid = (low + high) >> 1; if (byDate[mid].published < time - 12 * day) low = mid + 1; else high = mid; }
    const out = [];
    for (let index = low; index < byDate.length && byDate[index].published <= time + 12 * day; index++) out.push(byDate[index]);
    return out;
  };
  const postByVideo = new Map();
  for (const post of blog) for (const id of [post.video, ...(post.moreVideos ?? [])]) if (id && !postByVideo.has(id)) postByVideo.set(id, post);
  // 블로그 글과 짝인 영상은 그 글의 블로그 분류를 말머리로 씁니다.
  const adopt = (card, post) => {
    card.blogCategory = post.blogCategory;
    card.blogName = post.blogName;
    card.title = `[${post.blogName}] ${card.clean}${card.variant === 'Inst.' ? ' · 반주' : ''}`;
    card.series = post.blogName;
  };
  for (const card of youtube) {
    if (linked.has(card.video)) { card.paired = true; adopt(card, postByVideo.get(card.video)); continue; }
    const post = card.published ? near(card.published).find((entry) => sameContent(card, entry)) : null;
    if (!post) continue;
    card.paired = true;
    adopt(card, post);
    card.source = post.source;
    if (!post.video) post.video = card.video;
    else if (post.video !== card.video) post.moreVideos = [...(post.moreVideos ?? []), card.video];
  }
  // 영어판(같은 묶음의 한국어판이 있는 것)과 반주판(같은 곡의 음원판이 있는 것)은 추천에서 뺍니다.
  const koreanSeries = new Set([...blog, ...youtube].filter((item) => item.lang === 'ko' && item.series).map((item) => item.series));
  const vocal = new Set(youtube.filter((item) => item.variant && item.variant !== 'Inst.').map((item) => item.clean));
  const secondary = (item) => (item.lang === 'en' && koreanSeries.has(item.series)) || (item.variant === 'Inst.' && vocal.has(item.clean));
  const knownSourced = new Set(curated.map(({ source }) => source));
  const knownVideo = new Set(curated.flatMap(({ video }) => video ? [video] : []));
  // 블로그 전체 글을 넣었으므로 오래된 글도 후보로 둡니다. 시기가 맞는지는 날짜 추천(dateRecommendations)이 가립니다.
  const blogVideos = new Set(blog.flatMap((post) => [post.video, ...(post.moreVideos ?? [])]).filter(Boolean));
  const recommendations = [...curated];
  const knownTitle = new Set(curated.map((item) => item.title.replace(/\s+/g, '')));
  const feed = [...youtube, ...blog].sort((a,b) => (b.published ?? 0) - (a.published ?? 0));
  for (const item of feed) {
    if (item.category === '채널 소식') continue;
    if (secondary(item) || (item.origin === '공식 유튜브' && item.paired && blogVideos.has(item.video))) continue;
    if (item.video ? knownVideo.has(item.video) : knownSourced.has(item.source)) continue;
    // 해마다 같은 제목으로 다시 올린 글은 가장 최근 것 하나만 추천합니다.
    const titleKey = (item.clean ?? item.title).replace(/\s+/g, '');
    if (knownTitle.has(titleKey)) continue;
    knownTitle.add(titleKey);
    if (item.video) knownVideo.add(item.video);
    else knownSourced.add(item.source);
    recommendations.push(item);
  }
  return { blog, youtube, recommendations };
}
