// 블로그 글·유튜브 영상 제목과 올린 날짜를 읽어 정돈합니다.
// - 이모지, '| 부제', '(Inst.)', '3/5' 같은 군더더기를 떼어 짧은 제목으로
// - 맨 앞 [말머리]는 묶음 이름(에듀박스·월계수·생필품·도·시·락 …)으로 맞춰 한 개만 남김
// - '11월호', '26.12~1월', '2026년 12월'처럼 몇 월 자료인지, 올린 날짜로 몇 년 자료인지 알아냄
// - 영어판, 모집·신청 같은 소식, 같은 내용의 블로그 글과 영상을 가려냄

const emoji = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F3FB}-\u{1F3FF}]/gu;
const tagPattern = /^\s*[\[【<〈《(]([^\]】>〉》)]{1,40})[\]】>〉》)]\s*/;

// 말머리 → 묶음 이름. 앞에서부터 처음 맞는 것을 씁니다.
const seriesRules = [
  [/^(\d{1,2})월\s*도[·.\s]*시[·.\s]*락/, (m) => ({ series:'도·시·락', months:[Number(m[1])] })],
  [/do[·.\s]*si[·.\s]*rak/i, () => ({ series:'도·시·락', lang:'en' })],
  [/에듀박스/, () => ({ series:'에듀박스' })],
  [/월계수|비주얼씽킹/, () => ({ series:'월계수' })],
  [/^생필품$|^참쌤스쿨 생필품/, () => ({ series:'생필품' })],
  [/daily (necessities|essentials)/i, () => ({ series:'생필품', lang:'en' })],
  [/^참고서/, () => ({ series:'참고서' })],
  [/^playlist$/i, () => ({ series:'플레이리스트' })],
  [/^차곡차곡$/, () => ({ series:'차곡차곡' })],
  [/^마켓칼림$/, () => ({ series:'마켓칼림' })],
  [/arti(versal|vicial)|아티버(설|셜)/i, (m) => ({ series:'아티버설', ...(/[a-z]/i.test(m.input) && !/[가-힣]/.test(m.input) ? { lang:'en' } : {}) })],
  [/teacher cham'?s school|chamssaem school/i, () => ({ series:'English', lang:'en' })],
  [/연수|모집|신청|이벤트/, () => ({ notice:true })]
];
// 말머리가 없을 때 제목 낱말로 묶음을 알아냅니다.
const titleSeries = [[/왓츠인마이에코|환경달력/, '생필품'], [/영양소식지/, '참미료'], [/월\.?계\.?수/, '월계수'], [/^엔토리/, '엔토링']];
// 블로그 분류 이름 → 묶음 이름
export function categorySeries(category = '') {
  const rules = [[/에듀박스/, '에듀박스'], [/생필품/, '생필품'], [/참미료/, '참미료'], [/다독다독/, '다독다독'], [/비주얼씽킹/, '월계수'],
    [/엔토링/, '엔토링'], [/참고서/, '참고서'], [/교실레시피/, '교실레시피'], [/쌤샘정보통/, '에듀테크']];
  return rules.find(([pattern]) => pattern.test(category))?.[1] ?? '';
}
const noticeWords = /모집|신청하세요|신청 안내|참가자|구매 가능|구독하세요|이벤트|공모전|콘텐츠\s*축제|워크숍|서평단|당첨/;
const hangul = /[가-힣]/;

// '#한글날 #세종대왕' 같은 해시태그(제목에서는 떼고, 시기·주제를 알아보는 데 씁니다)
export function hashtagsIn(text) {
  return [...new Set([...String(text ?? '').matchAll(/(?:^|\s)#([^\s#,.!?]{1,20})/g)].map((match) => match[1]))]
    .filter((tag) => !/^(참쌤스쿨|chamssaem|shorts|쇼츠)$/i.test(tag));
}

function tidy(text) {
  return text.replace(emoji, ' ').replace(/(^|\s)#[^\s#]+/g, ' ').replace(/[ \t ]+/g, ' ').replace(/\s+([,.!?:])/g, '$1').trim()
    .replace(/^[-–·:,\s]+|[-–·:,\s]+$/g, '');
}

// 제목 안의 '몇 월' 자료 표시. 날짜(12월 25일)나 '12개월'은 빼고, '26.12~1월'처럼 걸친 달도 읽습니다.
function monthsIn(text) {
  const months = new Set();
  const range = /(?:(20\d{2})년\s*|(\d{2})\.)?(1[0-2]|[1-9])\s*(?:월)?\s*[~～–-]\s*(1[0-2]|[1-9])\s*월/.exec(text);
  let year = null;
  if (range) {
    year = range[1] ? Number(range[1]) : range[2] ? 2000 + Number(range[2]) : null;
    let month = Number(range[3]);
    const end = Number(range[4]);
    for (let guard = 0; guard < 12; guard++) { months.add(month); if (month === end) break; month = month % 12 + 1; }
  }
  for (const match of text.matchAll(/(?<![\d.])(?:(20\d{2})년\s*|(\d{2})\.)?(1[0-2]|[1-9])\s*월(?:호)?(?!\s*\d{1,2}\s*일)(?!\s*개)/g)) {
    months.add(Number(match[3]));
    if (!year && (match[1] || match[2])) year = match[1] ? Number(match[1]) : 2000 + Number(match[2]);
  }
  for (const [name, month] of [['January',1],['February',2],['March',3],['April',4],['May',5],['June',6],['July',7],['August',8],['September',9],['October',10],['November',11],['December',12]]) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(text)) months.add(month);
  }
  return { months:[...months], year };
}

// 올린 날짜로 자료의 해를 정합니다. 12월에 올린 '1월호'는 다음 해 1월 자료입니다.
function editionYear(month, published) {
  if (!published) return null;
  const date = new Date(published + 9 * 3600000);
  const year = date.getUTCFullYear();
  const postedMonth = date.getUTCMonth() + 1;
  if (month - postedMonth <= -6) return year + 1;
  if (month - postedMonth >= 6) return year - 1;
  return year;
}

export function analyzeTitle(raw, published) {
  const original = String(raw ?? '').normalize('NFC');
  let text = original.replace(emoji, ' ').replace(/\s+/g, ' ').trim();
  const hashtags = hashtagsIn(original);
  const info = { hashtags, series:'', lang:hangul.test(original) ? 'ko' : 'en', notice:noticeWords.test(original), months:[], year:null, subtitle:'', part:'', variant:'' };

  // '본제목 | 부제 | 묶음 3/5' → 본제목만 남기고 나머지는 부제·묶음으로
  const pieces = text.split(/\s*[|｜]\s*/).map(tidy).filter(Boolean);
  text = pieces.shift() ?? '';
  for (const piece of pieces) {
    const part = /^(.*?)\s*(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(piece);
    if (part) { info.subtitle = info.subtitle || part[1]; info.part = `${part[2]}/${part[3]}`; continue; }
    info.subtitle = info.subtitle ? `${info.subtitle} · ${piece}` : piece;
  }

  // 앞쪽 [말머리]들
  for (let guard = 0; guard < 3; guard++) {
    const match = tagPattern.exec(text);
    if (!match || match[0].length >= text.length) break;
    const label = tidy(match[1]);
    const rule = seriesRules.find(([pattern]) => pattern.test(label));
    const found = rule ? rule[1](Object.assign(rule[0].exec(label), { input:label })) : { series:label.length <= 10 ? label : '' };
    if (found.series && !info.series) info.series = found.series;
    if (found.lang) info.lang = found.lang;
    if (found.notice) info.notice = true;
    if (found.months) info.months.push(...found.months);
    text = text.slice(match[0].length);
  }
  // 말머리 없이 앞에 붙은 묶음 이름
  const bare = /^(참쌤스쿨\s*에듀박스|에듀박스|생필품)\s+/.exec(text);
  if (bare && !info.series) { info.series = bare[1].includes('생필품') ? '생필품' : '에듀박스'; text = text.slice(bare[0].length); }
  if (!info.series && /오해 해소/.test(info.subtitle)) info.series = info.subtitle;
  if (!info.series) info.series = titleSeries.find(([pattern]) => pattern.test(text))?.[1] ?? '';

  const variant = /\s*\((음원|inst\.?|MR|가사)\)\s*$/i.exec(text);
  if (variant) { info.variant = /inst|mr/i.test(variant[1]) ? 'Inst.' : variant[1]; text = text.slice(0, variant.index); }
  text = tidy(text.replace(/\s*\/\s*$/, '').replace(/\.{3}$/, '…'));

  const found = monthsIn(original);
  info.months = [...new Set([...info.months, ...found.months])];
  info.year = found.year ?? (info.months.length ? editionYear(info.months[0], published) : null);
  info.clean = text || tidy(original);
  info.title = info.series ? `[${info.series}] ${info.clean}` : info.clean;
  return info;
}

// 같은 내용을 블로그와 유튜브에 함께 올린 경우를 찾습니다: 올린 날이 가깝고 제목 낱말이 많이 겹치면 같은 자료.
const wordCache = new Map();
function words(text) {
  const key = String(text);
  const cached = wordCache.get(key);
  if (cached) return cached;
  if (wordCache.size > 20000) wordCache.clear();
  const made = wordsOf(key);
  wordCache.set(key, made);
  return made;
}
function wordsOf(text) {
  return new Set(String(text).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((word) => word.length >= 2 && !/^(만들기|활동|안내|수업|자료|참쌤스쿨|우리|함께|하기)$/.test(word)));
}

export function sameContent(a, b, days = 12) {
  if (!a?.published || !b?.published || Math.abs(a.published - b.published) > days * 86400000) return false;
  const left = words(a.clean ?? a.title);
  const right = words(b.clean ?? b.title);
  if (!left.size || !right.size) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared >= 2 && shared / Math.min(left.size, right.size) >= 0.5;
}

// 목록에 보이는 올린 날짜: 오늘·어제·n일 전(일주일 안), 그 뒤로는 '12월 7일', 해가 다르면 '2025년 6월'.
export function uploadedLabel(published, todayIso) {
  if (!published) return '';
  const day = new Date(published + 9 * 3600000).toISOString().slice(0, 10);
  const age = Math.round((Date.parse(todayIso) - Date.parse(day)) / 86400000);
  if (age <= 0) return '오늘 올림';
  if (age === 1) return '어제 올림';
  if (age < 7) return `${age}일 전`;
  const [year, month, date] = day.split('-').map(Number);
  return year === Number(todayIso.slice(0, 4)) ? `${month}월 ${date}일` : `${year}년 ${month}월`;
}
