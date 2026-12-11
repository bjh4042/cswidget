// 참쌤스쿨 블로그 분류(블로그 왼쪽 분류 목록 그대로, 2026-12 기준).
// 앱에서는 짧은 이름(name)으로 보여 주고, 분류가 없는 글은 '기타'로 묶습니다.
// kind: 'news'는 소식·웹툰처럼 수업 자료가 아닌 분류(추천에서 뺌)
// grades: 분류 이름에 학년이 있으면 그 학년(아래 분류 '3, 4학년' 등)
export const blogCategories = [
  { path:'참쌤스쿨 이야기', name:'참쌤스쿨 이야기', kind:'news', children:[
    { path:'참쌤스쿨 소개', name:'소개', kind:'news' },
    { path:'참쌤스쿨 소식', name:'소식', kind:'news' },
    { path:'참쌤스쿨 웹툰', name:'웹툰', kind:'news' }
  ] },
  { path:'참쌤스쿨 교육 자료', name:'교육 자료', children:[
    { path:'참쌤스쿨 수업 자료', name:'수업 자료' },
    { path:'참쌤스쿨 자투리 자료', name:'자투리 자료' },
    { path:'참쌤스쿨 교실 환경 자료', name:'교실 환경 자료' }
  ] },
  { path:'음악과생활 5, 6학년 수업 자료', name:'음악과생활', subject:'음악', grades:[5, 6] },
  { path:'참쌤스쿨 곰곰놀이터 (유치원)', name:'곰곰놀이터', note:'유치원' },
  { path:'참쌤스쿨 교실레시피', name:'교실레시피', children:[
    { path:'참쌤스쿨 알쓸신비', name:'알쓸신비' }
  ] },
  { path:'참쌤스쿨 그림놀이터', name:'그림놀이터', subject:'미술' },
  { path:'참쌤스쿨&미래엔 엔토링', name:'엔토링' },
  { path:'참쌤스쿨 문장참견소', name:'문장참견소', subject:'국어' },
  { path:'참쌤스쿨&아침나라 미술 수업 자료', name:'아침나라 미술', subject:'미술' },
  { path:'참쌤스쿨&아침나라 음악 수업 자료', name:'아침나라 음악', subject:'음악', children:[
    { path:'3, 4학년', name:'아침나라 음악', grades:[3, 4] },
    { path:'5, 6학년', name:'아침나라 음악', grades:[5, 6] }
  ] },
  { path:'참쌤스쿨&체육과건강 수업 자료', name:'체육과건강', subject:'체육', children:[
    { path:'3, 4학년', name:'체육과건강', grades:[3, 4] },
    { path:'5, 6학년', name:'체육과건강', grades:[5, 6] }
  ] },
  { path:'참쌤스쿨 비주얼씽킹', name:'비주얼씽킹', children:[
    { path:'2015 교육과정 정리 영상', name:'비주얼씽킹' }
  ] },
  { path:'참쌤스쿨 다독다독 (그림책)', name:'다독다독', note:'그림책' },
  { path:'참쌤스쿨 사바사바 (역사)', name:'사바사바', subject:'사회', note:'역사' },
  { path:'참쌤스쿨 생필품(생태전환교육)', name:'생필품', note:'생태전환교육' },
  { path:'참쌤스쿨 쌤샘정보통(에듀테크)', name:'쌤샘정보통', note:'에듀테크' },
  { path:'참쌤스쿨 스쿨무비 (영화교육)', name:'스쿨무비', note:'영화교육' },
  { path:'참쌤스쿨 아티버셜 (미술)', name:'아티버셜', subject:'미술', children:[
    { path:'2015개정 미술과생활 5,6학년', name:'아티버셜', grades:[5, 6] }
  ] },
  { path:'참쌤스쿨 에듀박스', name:'에듀박스', children:[
    { path:'환경자료 나눔', name:'에듀박스' },
    { path:'수업자료 나눔', name:'에듀박스' },
    { path:'굿즈 모음', name:'에듀박스', kind:'news' },
    { path:'림듀박스', name:'에듀박스' },
    { path:'시시콜콜', name:'에듀박스' },
    { path:'안말뚝쌤이 그리는 클립아트', name:'에듀박스' }
  ] },
  { path:'참쌤스쿨 이게뭘과학 (과학)', name:'이게뭘과학', subject:'과학' },
  { path:'참쌤스쿨 차곡차곡 (음악)', name:'차곡차곡', subject:'음악' },
  { path:'참쌤스쿨 차밍글리쉬 (영어)', name:'차밍글리쉬', subject:'영어' },
  { path:'참쌤스쿨 참고서 (중등)', name:'참고서', note:'중등' },
  { path:'참쌤스쿨 참미료 (영양)', name:'참미료', note:'영양' },
  { path:'참쌤스쿨 특산품 (특수·통합교육)', name:'특산품', note:'특수·통합교육' },
  { path:'참쌤스쿨 온기 (온라인 수업)', name:'온기', note:'온라인 수업' },
  { path:'참쌤동네', name:'참쌤동네' }
];

export const OTHER = '기타';
const clean = (text) => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

// 'A/B' 전체 경로와, 이름만 있는 경우(RSS의 분류 이름) 모두 찾을 수 있게 표를 만듭니다.
const byFull = new Map();
const byLeaf = new Map();
for (const top of blogCategories) {
  const topInfo = { top:top.name, name:top.name, kind:top.kind ?? 'class', subject:top.subject ?? '', grades:top.grades ?? [], note:top.note ?? '' };
  byFull.set(clean(top.path), topInfo);
  if (!byLeaf.has(clean(top.path))) byLeaf.set(clean(top.path), topInfo);
  for (const child of top.children ?? []) {
    const info = { ...topInfo, name:child.name, kind:child.kind ?? topInfo.kind, grades:child.grades ?? topInfo.grades, sub:child.path };
    byFull.set(clean(`${top.path}/${child.path}`), info);
    // '3, 4학년'처럼 여러 분류에 같은 이름이 있는 아래 분류는 이름만으로는 찾지 않습니다.
    if (!/학년$/.test(child.path)) byLeaf.set(clean(child.path), info);
  }
}

// 글의 분류 경로 → { top(블로그 위 분류 짧은 이름), name(보여 줄 이름), kind, subject, grades }
export function categoryInfo(path) {
  const value = clean(Array.isArray(path) ? path[0] : path);
  if (!value) return { top:OTHER, name:OTHER, kind:'class', subject:'', grades:[], note:'' };
  const found = byFull.get(value) ?? byLeaf.get(value) ?? byLeaf.get(value.split('/').pop())
    ?? byFull.get(value.split('/')[0]);
  return found ?? { top:OTHER, name:OTHER, kind:'class', subject:'', grades:[], note:'' };
}

// 목록 위 분류 고르기 순서(블로그 순서, 기타는 맨 끝)
export const categoryOrder = [...new Set(blogCategories.map((top) => top.name)), OTHER];
