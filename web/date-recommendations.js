import { koreaDate, seasonal } from './recommend.js';

const days = 86400000;
const fixed = (label, pattern, month, day, lead = 12, tail = 3) => ({
  label,pattern,window:{date:[month,day],lead,tail}
});
const lunar = (label, pattern, month, day, lead = 16, tail = 3) => ({
  label,pattern,window:{lunar:[month,day],lead,tail}
});
const occasions = [
  fixed('새해',/새해|신년|일출/,1,1,12,13),
  lunar('설날',/설날|설맞이|세뱃돈|복주머니|세배/,1,1),
  lunar('정월대보름',/정월\s*대보름/,1,15),
  fixed('삼일절',/삼일절|3[·.\s]1\s*(절|운동)/,3,1),
  fixed('세계 물의 날',/물의\s*날/,3,22),
  fixed('식목일',/식목일/,4,5),
  fixed('장애인의 날',/장애인의\s*날|장애\s*이해/,4,20),
  fixed('지구의 날',/지구의\s*날/,4,22),
  fixed('어린이날',/어린이날/,5,5),
  fixed('어버이날',/어버이날|카네이션/,5,8),
  fixed('스승의 날',/스승의\s*날/,5,15),
  fixed('환경의 날',/환경의\s*날/,6,5),
  fixed('현충일',/현충일/,6,6),
  fixed('6·25',/6[·.\s]25|한국전쟁/,6,25),
  fixed('제헌절',/제헌절/,7,17),
  fixed('광복절',/광복절|8[·.\s]15/,8,15),
  lunar('추석',/추석|한가위|송편/,8,15,20,4),
  fixed('개천절',/개천절/,10,3),
  fixed('한글날',/한글날|세종대왕\s*피규어|한글탐정단/,10,9),
  fixed('독도의 날',/독도|안용복/,10,25,18,4),
  fixed('농업인의 날',/농업인의\s*날|가래떡데이/,11,11),
  fixed('크리스마스',/크리스마스|성탄|산타\s*(우체통|마니또|할아버지)?/,12,25,24,2)
];
const routines = [
  { label:'학급 첫 만남', months:[3,8,9], pattern:/신학기|새\s*학기|첫\s*만남|개학|자기소개|명함 만들기|랜덤 짝뽑기|seat shuffle/i, score:76 },
  { label:'학기 마무리', months:[7,12,1,2], pattern:/학기\s*말|학년\s*마무리|학급 신문|한 해 돌아보기|종업|졸업|방학\s*계획/, score:73 },
  { label:'새봄 수업', months:[3,4,5], pattern:/봄\s*(꽃|날|미술|생태|관찰)|벚꽃|새싹/, score:59 },
  { label:'여름·방학 안전', months:[6,7,8], pattern:/물놀이|여름방학|폭염|여름\s*(안전|미술|입체)/, score:66 },
  { label:'가을 관찰·미술', months:[9,10,11], pattern:/가을|낙엽|단풍|허수아비/, score:61 },
  { label:'겨울·방학 생활', months:[12,1,2], pattern:/겨울|눈사람|동지|붕어빵/, score:66 },
  { label:'학기 마무리 교실놀이', months:[7,12,1,2], pattern:/^육목킹$|^오목(?:\s|$)|^Doodle ABC$/i, score:58 },
  { label:'야외·체육활동', months:[4,5,9,10], pattern:/바다쌤의 체육교실|체육대회|운동회|실외활동/, score:58 },
  { label:'호국보훈의 달', months:[6], pattern:/호국보훈/, score:60 }
];
const announcement = /서평단|연수\s*신청|참가자 모집|구매 가능|뉴스레터|수상 소식|회원 모집|참쌤스쿨\s*\d+기 모집/;

export function validLessonDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === value;
}

// 자료마다 날짜와 상관없는 사실(낱말·맞는 기념일·올린 날 등)은 한 번만 계산해 둡니다.
// 날짜별 추천을 여러 날(이번 주 5일, 다가오는 기념일)에 대해 부를 때 같은 계산을 되풀이하지 않게 합니다.
const factsOf = new WeakMap();
function facts(item) {
  let known = factsOf.get(item);
  if (!known) {
    // 제목·원래 제목·주제·해시태그(#한글날 #세종대왕)를 함께 봅니다.
    const words = [item.title,item.originalTitle,item.topic,...(item.aliases ?? []),...(item.hashtags ?? [])].filter(Boolean).join(' ');
    known = {
      words,
      eligible:!item.playlist && item.category !== '채널 소식' && !announcement.test(item.title),
      posted:item.published ? koreaDate(new Date(item.published)) : '',
      occasions:occasions.filter((entry) => entry.pattern.test(words)),
      routines:routines.filter((rule) => rule.pattern.test(words)),
      months:[...words.matchAll(/(?<!\d)(1[0-2]|[1-9])\s*월(?!\s*\d{1,2}\s*일)/g)].map((match) => Number(match[1])),
      second:/2\s*학기/.test(words), first:/1\s*학기/.test(words), autumnWinter:/가을(?:과|에서)\s*겨울/.test(words)
    };
    factsOf.set(item, known);
  }
  return known;
}

function isEligible(item, date) {
  const known = facts(item);
  return known.eligible && (!known.posted || known.posted <= date);
}

function issuedFor(item, year, month) {
  const dated = /(?:(20\d{2})년\s*|(\d{2})\.)(\d{1,2})(?:\s*[~～–-]\s*(\d{1,2}))?월?\s*(?:환경달력|영양소식지|소식지|달력)/.exec(item.title);
  if (dated) {
    const edition = Number(dated[1] ?? `20${dated[2]}`);
    const from = Number(dated[3]);
    const to = Number(dated[4] ?? dated[3]);
    const start = edition*12 + from;
    const end = (edition + Number(to < from))*12 + to;
    return { accepted:year*12 + month >= start && year*12 + month <= end, dated:true };
  }
  return { accepted:!item.year || item.year === year, dated:false };
}

// 오래된 글은 해가 갈수록 조금씩 뒤로: 같은 크리스마스 자료라면 올해 글이 먼저 나옵니다.
// 올린 날(월·일)이 추천하려는 날보다 며칠 앞·뒤인지(해는 무시, -182~182). 음수면 그 시기보다 먼저 올린 글.
function postedGap(item, iso) {
  const posted = facts(item).posted;
  const on = (value) => Date.UTC(2001, Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));
  let gap = Math.round((on(posted) - on(iso)) / days);
  if (gap > 182) gap -= 365;
  if (gap < -182) gap += 365;
  return gap;
}

// 시기 추천은 제목과 올린 날짜를 함께 봅니다.
// - 제목이 그 시기(기념일·계절·학기)를 가리키고, 그 무렵(두 달 전~3주 뒤)에 올린 글이면 더 앞으로
// - 제목은 맞지만 전혀 다른 때 올린 글(예: 8월에 올린 2학기 '개학' 글을 3월에)은 뒤로
// - 오래된 글은 해가 갈수록 조금씩 뒤로: 같은 크리스마스 자료라면 올해 글이 먼저
function choice(item, iso, year, month) {
  const match = choiceOf(item, iso, year, month);
  if (!match || !item.published) return match;
  let score = match.score;
  let timing = match.timing;
  const age = (Date.parse(iso) - item.published) / days;
  if (!item.dateApprox && match.dateKind !== '바로 쓰는 수업' && !/이맘때/.test(timing)) {
    const gap = postedGap(item, iso);
    if (gap >= -60 && gap <= 21) { score += 6; if (age > 300) timing = `${timing} · 해마다 이 무렵 올린 글`; }
    else if (age > 60 && (gap < -100 || gap > 45)) score -= 20;
  }
  const years = Math.floor(age / 365);
  if (years > 0) score -= Math.min(5, years) * 2;
  return { ...match, score, timing };
}

// 올린 날짜 분석: 몇 해 전 이맘때(앞뒤 3주) 올린 수업 자료는 그 시기에 쓰던 자료일 가능성이 높습니다.
function sameSeasonBefore(item, iso) {
  if (!item.published || item.dateApprox || item.category === '채널 소식') return null;
  const posted = facts(item).posted;
  const age = Math.round((Date.parse(iso) - Date.parse(posted)) / days);
  if (age < 300) return null;
  const years = Math.round(age / 365);
  const shifted = Math.abs(age - years * 365);
  return shifted <= 21 ? { score:46 - shifted / 7, timing:`${years}년 전 이맘때 올린 자료`, dateKind:'시기별 수업' } : null;
}

function choiceOf(item, iso, year, month) {
  const edition = issuedFor(item,year,month);
  if (!edition.accepted) return null;
  const known = facts(item);
  const matches = known.occasions;
  const events = matches.flatMap((entry) => {
    const match = seasonal(entry.window,iso);
    return match ? [{score:match.score + 30, timing:`${entry.label} · ${match.label}`, dateKind:'계기교육'}] : [];
  });
  if (events.length) return events.sort((a,b) => b.score-a.score)[0];
  if (matches.length) return null;
  if (item.date || item.lunar) {
    const match = seasonal(item,iso);
    if (match) return {score:match.score + 23,timing:`${item.topic} · ${match.label}`,dateKind:'계기교육'};
    return null;
  }
  if (edition.dated) return {score:82,timing:`${month}월 발행 자료`,dateKind:'시기별 수업'};
  if (known.second && month >= 3 && month <= 6) return null;
  if (known.first && ![2,3,4,5,6,7,8].includes(month)) return null;
  const months = known.months;
  if (months.length && !months.includes(month)) return null;
  if (known.autumnWinter) {
    return [11,12].includes(month) ? {score:69,timing:'가을에서 겨울로 넘어가는 때',dateKind:'시기별 수업'} : null;
  }
  const context = known.routines.filter((rule) => rule.months.includes(month))
    .sort((a,b) => b.score-a.score)[0];
  if (context) return {score:context.score,timing:context.label,dateKind:'시기별 수업'};
  if (item.months?.includes(month)) return {score:53,timing:`${month}월 수업 활용`,dateKind:'시기별 수업'};
  if (known.routines.length || item.months?.length) return null;
  const age = item.published ? Math.round((Date.parse(iso)-Date.parse(known.posted))/days) : Infinity;
  if (age >= 0 && age <= 30) return {score:40-age/3,timing:'최근 공개된 수업 자료',dateKind:'바로 쓰는 수업'};
  const before = sameSeasonBefore(item, iso);
  if (before) return before;
  // 1년 넘은 글은 시기가 맞을 때만 추천합니다(연중 자료로 마구 섞이지 않게).
  if ((item.category?.includes('교과') && age <= 365) || item.app) return {score:20,timing:'연중 활용 가능한 자료',dateKind:'바로 쓰는 수업'};
  return null;
}

function mediaType(item) {
  return item.app ? '앱' : item.video ? '영상' : '블로그';
}

export function dateRecommendations(items, iso, limit = 30) {
  if (!validLessonDate(iso)) return [];
  const [year,month] = iso.split('-').map(Number);
  const ranked = items.flatMap((item) => {
    if (!isEligible(item,iso)) return [];
    const match = choice(item,iso,year,month);
    return match ? [{ ...item,...match,mediaType:mediaType(item) }] : [];
  }).sort((a,b) => b.score-a.score || (b.published ?? 0) - (a.published ?? 0));

  // Within each recommendation level, bring different media forward when scores are close.
  const output = [];
  for (const kind of ['계기교육','시기별 수업','바로 쓰는 수업']) {
    const group = ranked.filter((item) => item.dateKind === kind);
    const used = new Set();
    while (group.length && output.length < limit) {
      const alternate = group.findIndex((item) => !used.has(item.mediaType) && group[0].score - item.score <= 8);
      if (alternate < 0) used.clear();
      const [item] = group.splice(Math.max(0,alternate),1);
      used.add(item.mediaType);
      output.push(item);
    }
  }
  return output;
}

// 개선(편의) 7번: 이번 주 달력에 그날이 기념일이면 이름을 보여 줍니다.
export function occasionOn(iso) {
  if (!validLessonDate(iso)) return '';
  const hit = occasions.find((entry) => seasonal({ ...entry.window, lead:0, tail:0 }, iso)?.label === '오늘');
  return hit?.label ?? '';
}

export function weekOf(iso) {
  if (!validLessonDate(iso)) return [];
  const time = Date.parse(iso);
  const weekday = (new Date(time).getUTCDay() + 6) % 7;
  return Array.from({ length:7 }, (_, index) => {
    const day = new Date(time + (index - weekday) * days).toISOString().slice(0, 10);
    return { iso:day, occasion:occasionOn(day) };
  });
}
