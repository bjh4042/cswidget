const test = require('node:test');
const assert = require('node:assert/strict');
const { decode } = require('../feeds.cjs');
const { placePopup } = require('../popup-position.cjs');

test('RSS 제목의 &bull; 같은 문자가 제대로 바뀝니다', () => {
  assert.equal(decode('[12월 도&bull;시&bull;락]'), '[12월 도•시•락]');
  assert.equal(decode('A &amp;bull; B'), 'A • B');
  assert.equal(decode('&laquo;책&raquo; &hellip;'), '«책» …');
});

test('메뉴 창은 잰 내용 높이에 맞추고 화면 안에 둡니다', () => {
  const work = { x:0, y:0, width:1600, height:900 };
  const anchor = { x:1500, y:800, width:84, height:84 };
  const placed = placePopup(anchor, work, 'menu', 1, 471);
  assert.equal(placed.bounds.height, 471);
  assert.ok(placed.bounds.y + placed.bounds.height <= 900);
  const tall = placePopup(anchor, work, 'menu', 1, 2000);
  assert.ok(tall.bounds.height <= 900);
});

test('GitHub 최신 릴리스 페이지의 태그로 새 버전을 알아냅니다', async () => {
  const { checkForUpdate } = require('../update-check.cjs');
  const page = 'https://github.com/bjh4042/cswidget/releases/latest';
  const fetcher = async () => ({ ok:true, status:200, url:'https://github.com/bjh4042/cswidget/releases/tag/v0.13.0' });
  const found = await checkForUpdate({ fetcher, url:page, current:'0.12.3', fallbackPage:'https://chamssaem.com/' });
  assert.equal(found.status, 'available');
  assert.equal(found.version, '0.13.0');
  assert.equal(found.url, 'https://github.com/bjh4042/cswidget/releases/tag/v0.13.0');
  const same = await checkForUpdate({ fetcher, url:page, current:'0.13.0' });
  assert.equal(same.status, 'latest');
  const none = async () => ({ ok:true, status:200, url:'https://github.com/bjh4042/cswidget/releases' });
  await assert.rejects(checkForUpdate({ fetcher:none, url:page, current:'0.12.3' }));
});

test('새 자료를 하나 열면 그 자료만 봤음으로 바뀝니다', () => {
  const { seenAfterOpening } = require('../desktop-records.cjs');
  const state = {
    blog:{ records:[{ id:'1', videos:['v1'] }, { id:'2' }] },
    youtube:{ records:[{ id:'v1' }, { id:'v2' }] },
    tools:{ records:[{ id:'t', url:'https://a.example/' }] }
  };
  const seen = { blog:[], youtube:[], tools:[] };
  const afterBlog = seenAfterOpening(state, seen, 'blog:/2');
  assert.deepEqual(afterBlog.blog, ['2']);
  assert.deepEqual(afterBlog.youtube, []);
  // 블로그 글에 든 영상을 열면 그 글과 채널 영상 둘 다 봤음
  const afterVideo = seenAfterOpening(state, seen, 'video:v1');
  assert.deepEqual(afterVideo.blog, ['1']);
  assert.deepEqual(afterVideo.youtube, ['v1']);
  assert.equal(seenAfterOpening(state, afterVideo, 'video:v1'), null);
  assert.deepEqual(seenAfterOpening(state, seen, 'https://a.example/').tools, ['t']);
});

test('지역 찾기: 서울, 한 글자, 초성, 시도+시', () => {
  const { findRegions } = require('../regions-kr.cjs');
  assert.equal(findRegions('서울')[0].label, '서울특별시');
  assert.equal(findRegions('서울시')[0].label, '서울특별시');
  assert.equal(findRegions('천')[0].label, '천안시, 충청남도');
  assert.equal(findRegions('천아')[0].label, '천안시, 충청남도');
  assert.ok(findRegions('ㅊㅇ').some((region) => region.label === '천안시, 충청남도'));
  assert.equal(findRegions('충남 천안')[0].label, '천안시, 충청남도');
  assert.equal(findRegions('경기 광주')[0].label, '광주시, 경기도');
  assert.equal(findRegions('분당')[0].label, '성남시, 경기도');
  assert.equal(findRegions('해운대구')[0].label, '해운대구, 부산광역시');
  assert.ok(findRegions('충남').length >= 5);
});

test('제목 정돈: 이모지·부제·말머리·달 읽기', async () => {
  const { analyzeTitle, sameContent } = await import('../web/title-analysis.js');
  const dec = Date.parse('2026-12-01T00:00:00Z');
  assert.equal(analyzeTitle('[참쌤스쿨 에듀박스]🍁오일파스텔 낙엽 액자 만들기🍁').title, '[에듀박스] 오일파스텔 낙엽 액자 만들기');
  const ipad = analyzeTitle('무료 앱인 Apple 교실을 사용한 직관적인 학급 제어 | | iPad 오해 해소 3/5');
  assert.equal(ipad.clean, '무료 앱인 Apple 교실을 사용한 직관적인 학급 제어');
  assert.equal(ipad.part, '3/5');
  const song = analyzeTitle('[9월 도·시·락🍱] 더도말고 덜도말고 한가위만 같아라(Inst.)');
  assert.deepEqual([song.series, song.months, song.variant], ['도·시·락', [9], 'Inst.']);
  const news = analyzeTitle('26.12~1월 영양소식지(12월 제철 식재료)', dec);
  assert.deepEqual([news.series, news.months, news.year], ['참미료', [12, 1], 2026]);
  assert.equal(analyzeTitle('2026년 1월 환경달력', dec).year, 2026);
  assert.equal(analyzeTitle('왓츠인마이에코 1월호', dec).year, 2027);
  assert.equal(analyzeTitle('참쌤스쿨 13기 모집').notice, true);
  assert.equal(analyzeTitle("[Teacher Cham's School] Word Scramble").lang, 'en');
  const a = { ...analyzeTitle('[에듀박스] 오일파스텔 낙엽 액자 만들기'), published:dec };
  const b = { ...analyzeTitle('[참쌤스쿨 에듀박스]🍁오일파스텔 낙엽 액자 만들기🍁'), published:dec + 86400000 };
  assert.equal(sameContent(a, b), true);
  assert.equal(sameContent(a, { ...b, published:dec + 40 * 86400000 }), false);
});

test('추천 목록: 블로그·영상 같은 자료는 하나만, 영어판·반주판은 빼고, 소식은 추천에서 제외', async () => {
  const { buildFeedCards } = await import('../web/feed-cards.js');
  const day = Date.parse('2026-12-05T00:00:00Z');
  const state = {
    blog:{ records:[
      { id:'1', title:'[에듀박스] 오일파스텔 낙엽 액자 만들기', published:day, categories:['참쌤스쿨 에듀박스'] },
      { id:'2', title:'참쌤스쿨 13기 모집', published:day, categories:['참쌤스쿨 교육 자료'] }
    ] },
    youtube:{ records:[
      { id:'v1', title:'[참쌤스쿨 에듀박스]🍁오일파스텔 낙엽 액자 만들기🍁', published:day + 3600000 },
      { id:'v2', title:'[12월 도·시·락🍱] 눈사람 노래(음원)', published:day },
      { id:'v3', title:'[12월 도·시·락🍱] 눈사람 노래(Inst.)', published:day },
      { id:'v4', title:'[December Do·Si·Rak] Snowman Song', published:day }
    ] }
  };
  const cards = buildFeedCards(state, [], '2026-12-09');
  const keys = cards.recommendations.map((item) => item.video ?? item.source);
  assert.equal(cards.blog[0].video, 'v1');
  assert.equal(keys.filter((key) => key === 'v1').length, 1);
  assert.ok(keys.includes('v2'));
  assert.ok(!keys.includes('v3'));
  assert.ok(!keys.includes('v4'));
  assert.ok(!cards.recommendations.some((item) => item.title.includes('13기')));
  assert.equal(cards.youtube[2].title, '[도·시·락] 눈사람 노래 · 반주');
});

test('영상·노래 창 페이지가 불러오는 모든 스크립트를 내부 서버가 내어 줍니다', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const web = path.join(__dirname, '..', 'web');
  const served = new Set([...fs.readFileSync(path.join(__dirname, '..', 'server.cjs'), 'utf8').matchAll(/\['\/([\w./-]+)',/g)].map((m) => m[1]));
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(served.has(file), `${file}을 서버가 내어 주지 않아요`);
    const code = fs.readFileSync(path.join(web, file), 'utf8');
    for (const m of code.matchAll(/(?:import|from)\s*\(?\s*['"]\.\/([\w.-]+\.js)['"]/g)) visit(m[1]);
  };
  visit('app.js');
  assert.ok(seen.has('title-analysis.js'));
});

test('전체 글 모으기: 분류 주소, 유튜브 목록 읽기, n년 전 날짜', () => {
  const { categoryLinks, walk, fromAgo } = require('../scripts/crawl-all.cjs');
  const links = categoryLinks('<a href="/category/%EC%B0%B8%EC%8C%A4%EC%8A%A4%EC%BF%A8%20%EC%97%90%EB%93%80%EB%B0%95%EC%8A%A4">에듀박스</a><a href="/category/%EC%B0%B8%EC%8C%A4%EC%8A%A4%EC%BF%A8%20%EC%97%90%EB%93%80%EB%B0%95%EC%8A%A4/%ED%98%91%EB%8F%99%EB%AF%B8%EC%88%A0">협동미술</a>');
  assert.deepEqual(links.map(([, name]) => name), ['참쌤스쿨 에듀박스', '참쌤스쿨 에듀박스/협동미술']);
  const found = walk({ a:[{ playlistVideoRenderer:{ videoId:'abcdefghijk', title:{ runs:[{ text:'눈사람' }] }, videoInfo:{ runs:[{ text:'조회수 1천회' }, { text:' • ' }, { text:'2년 전' }] } } },
    { continuationItemRenderer:{ continuationEndpoint:{ continuationCommand:{ token:'NEXT' } } } }] });
  assert.equal(found.videos[0].title, '눈사람');
  assert.deepEqual(found.tokens, ['NEXT']);
  const now = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(Math.round((now - fromAgo(found.videos[0].ago, now)) / 31536e6), 2);
});

test('시기 추천: 몇 해 전 이맘때 올린 글, 오래된 크리스마스 글은 올해 것 뒤로', async () => {
  const { dateRecommendations } = await import('../web/date-recommendations.js');
  const at = (iso) => Date.parse(`${iso}T03:00:00Z`);
  const items = [
    { id:'a', title:'눈 결정 관찰 활동', category:'교과교육', subject:'과학', grades:[], published:at('2023-12-12'), source:'https://chamssaem.com/1' },
    { id:'b', title:'봄꽃 관찰 활동', category:'교과교육', subject:'과학', grades:[], published:at('2023-04-12'), source:'https://chamssaem.com/2' },
    { id:'c', title:'크리스마스 카드 만들기', category:'계기교육', subject:'미술', grades:[], published:at('2021-12-01'), source:'https://chamssaem.com/3' },
    { id:'d', title:'크리스마스 트리 꾸미기', category:'계기교육', subject:'미술', grades:[], published:at('2026-12-01'), source:'https://chamssaem.com/4' }
  ];
  const picks = dateRecommendations(items, '2026-12-10');
  const ids = picks.map((item) => item.id);
  assert.ok(ids.includes('a'));
  assert.match(picks.find((item) => item.id === 'a').timing, /3년 전 이맘때/);
  assert.ok(!ids.includes('b'));
  assert.ok(ids.indexOf('d') < ids.indexOf('c'));
});

test('시기 추천은 제목과 올린 날짜를 함께 봄: 같은 제목이라도 그 무렵 올린 글이 앞', async () => {
  const { dateRecommendations } = await import('../web/date-recommendations.js');
  const { analyzeTitle } = await import('../web/title-analysis.js');
  assert.equal(analyzeTitle('[월계수] 한글날과 세종대왕 #참쌤스쿨 #한글날 #세종대왕').clean, '한글날과 세종대왕');
  const at = (iso) => Date.parse(`${iso}T03:00:00Z`);
  const items = [
    { id:'spring', title:'개학 첫날 학급 세우기 활동', category:'계기교육', grades:[], published:at('2025-02-24'), source:'https://chamssaem.com/1' },
    { id:'autumn', title:'개학 첫날 학급 다시 세우기 활동', category:'계기교육', grades:[], published:at('2025-08-18'), source:'https://chamssaem.com/2' }
  ];
  const picks = dateRecommendations(items, '2027-03-02');
  assert.equal(picks[0]?.id, 'spring');
  assert.match(picks[0].timing, /해마다 이 무렵/);
});

test('해시태그로 시기를 알아봄: 제목에 없고 해시태그에만 #한글날', async () => {
  const { dateRecommendations } = await import('../web/date-recommendations.js');
  const { buildFeedCards } = await import('../web/feed-cards.js');
  const at = (iso) => Date.parse(`${iso}T03:00:00Z`);
  const cards = buildFeedCards({ blog:{ records:[] }, youtube:{ records:[
    { id:'abcdefghijk', title:'세종대왕 입체 카드 만들기 #한글날 #세종대왕', published:at('2025-10-03') }
  ] } }, [], '2026-10-07');
  const card = cards.youtube[0];
  assert.equal(card.title, '세종대왕 입체 카드 만들기');
  assert.deepEqual(card.hashtags, ['한글날', '세종대왕']);
  const picks = dateRecommendations([{ ...card, category:'계기교육', grades:[] }], '2026-10-07');
  assert.match(picks[0]?.timing ?? '', /한글날/);
});

test('블로그 분류대로: 짧은 이름, 아래 분류의 학년, 소식은 추천 제외, 분류 없으면 기타', async () => {
  const { categoryInfo, categoryOrder } = await import('../web/blog-categories.js');
  const { buildFeedCards } = await import('../web/feed-cards.js');
  assert.equal(categoryInfo('참쌤스쿨 이게뭘과학 (과학)').name, '이게뭘과학');
  assert.deepEqual(categoryInfo('참쌤스쿨&아침나라 음악 수업 자료/3, 4학년').grades, [3, 4]);
  assert.equal(categoryInfo('참쌤스쿨 에듀박스/수업자료 나눔').name, '에듀박스');
  assert.equal(categoryInfo('수업자료 나눔').top, '에듀박스');
  assert.equal(categoryInfo('').name, '기타');
  assert.equal(categoryOrder.at(-1), '기타');
  const at = Date.parse('2026-12-01T03:00:00Z');
  const cards = buildFeedCards({ blog:{ records:[
    { id:'1', title:'[12월 도·시·락] 시기별 교육 자료 모음', published:at, categories:['참쌤스쿨 교육 자료/참쌤스쿨 수업 자료'] },
    { id:'2', title:'참쌤스쿨 13기 활동 후기', published:at, categories:['참쌤스쿨 이야기/참쌤스쿨 소식'] },
    { id:'3', title:'겨울 관찰 활동지', published:at, categories:[] }
  ] }, youtube:{ records:[] } }, [], '2026-12-05');
  assert.equal(cards.blog[0].title, '[수업 자료] 시기별 교육 자료 모음');
  assert.deepEqual(cards.blog[0].months, [12]);
  assert.equal(cards.blog[1].category, '채널 소식');
  assert.equal(cards.blog[2].blogCategory, '기타');
  assert.ok(!cards.recommendations.some((item) => item.id === 'blog-2'));
});

test('매일 목록: 새 글은 더하고, 분류는 고치고, 이 PC의 정확한 날짜는 지킴', () => {
  const { mergeRemote } = require('../feeds.cjs');
  const mine = [{ id:'10', title:'겨울 활동', published:Date.parse('2026-12-01T03:00:00Z'), categories:['참쌤스쿨 수업 자료'] }];
  const remote = [
    { id:'10', title:'겨울 활동', published:Date.parse('2026-12-01T00:00:00Z'), categories:['참쌤스쿨 교육 자료/참쌤스쿨 수업 자료'] },
    { id:'11', title:'새 글', published:Date.parse('2026-12-10T00:00:00Z'), categories:[] }
  ];
  const merged = mergeRemote(mine, remote);
  assert.equal(merged[0].id, '11');
  assert.deepEqual(merged[1].categories, ['참쌤스쿨 교육 자료/참쌤스쿨 수업 자료']);
  assert.equal(merged[1].published, Date.parse('2026-12-01T03:00:00Z'));
});

test('선생님의 한 마디: 정해진 날·시기·비 오는 날, 이름 없음, 한 해 동안 거의 겹치지 않음', async () => {
  const { wordOfDay, teacherWords } = await import('../web/teacher-words.js');
  assert.ok(teacherWords.every((word) => !('name' in word) && !('school' in word)));
  assert.ok(!teacherWords.some((word) => /죽을지|칼퇴|포기하면 편해요|놀랬죠|기다릴게요|초등학교 선생님!!|모두 능력자/.test(word.text)));
  assert.ok(teacherWords.some((word) => /재력을 얻으세요/.test(word.text)));
  assert.equal(wordOfDay('2027-03-02').text, '교사가 최고의 콘텐츠다.');
  assert.match(wordOfDay('2027-05-15').text, /존경/);
  assert.match(wordOfDay('2026-03-16').text, /내일은 17일/);
  assert.match(wordOfDay('2026-03-17').text, /17일만 같아라/);
  assert.match(wordOfDay('2026-10-16').text, /17일은 주말/);
  assert.match(wordOfDay('2027-07-07', { raining:true }).text, /우산/);
  assert.match(wordOfDay('2027-03-05').text, /2027|일년|만남|설렘|준비|희망|꿈|결심|과거/);
  const seen = new Set();
  for (let day = 0; day < 365; day++) seen.add(wordOfDay(new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10)).id);
  assert.ok(seen.size > teacherWords.length * 0.85);
});
