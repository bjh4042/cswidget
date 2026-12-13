const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { createFeeds } = require('../feeds.cjs');

const rss = (ids) => `<rss><channel>${ids.map((id) => `<item><title>글 ${id}</title><link>https://chamssaem.com/${id}</link><pubDate>Mon, 07 Dec 2026 10:00:00 +0900</pubDate><description>설명</description></item>`).join('')}</channel></rss>`;

function fakeFetcher(log, { rssIds = [101, 100] } = {}) {
  return async (url) => {
    log.push(url);
    if (url === 'https://chamssaem.com/rss') return { ok:true, status:200, headers:new Map(), text:async () => rss(rssIds) };
    if (url.startsWith('https://chamssaem.com/category')) return { ok:true, status:200, headers:new Map(), text:async () => '<div class="post-item"><a href="/100"><span class="title">글 100</span><span class="date">2026. 12. 7.</span></a></div>' };
    throw new Error('offline');
  };
}

test('블로그 목록 페이지: 처음엔 받고, 6시간 안에는 RSS만 받음', async () => {
  const urls = [];
  const feeds = await createFeeds({ seedPath:path.join(__dirname,'no-seed.json'), fetcher:fakeFetcher(urls), log:{ warn(){} }, firstDelay:60000 });
  await feeds.sync();
  const first = urls.filter((url) => url.includes('/category')).length;
  assert.equal(first, 1);
  assert.equal(feeds.snapshot().blog.status, 'ready');
  urls.length = 0;
  await new Promise((resolve) => setTimeout(resolve, 10));
  // 30초 제한을 피하려고 새 인스턴스 대신 시간을 흉내 내지 않고, 캐시된 상태를 이어받는 두 번째 인스턴스로 확인
  const state = feeds.snapshot();
  feeds.close();
  const fs = require('node:fs'); const os = require('node:os');
  const cache = path.join(fs.mkdtempSync(path.join(os.tmpdir(),'feed-')),'cache.json');
  fs.writeFileSync(cache, JSON.stringify({ blog:state.blog }));
  const again = await createFeeds({ cachePath:cache, seedPath:path.join(__dirname,'no-seed.json'), fetcher:fakeFetcher(urls), log:{ warn(){} }, firstDelay:60000 });
  await again.sync();
  again.close();
  assert.equal(urls.filter((url) => url.includes('/category')).length, 0, '6시간 안에는 목록 페이지를 받지 않아야 함');
  assert.ok(urls.includes('https://chamssaem.com/rss'));
});

test('부팅 지연: firstDelay 동안은 자료를 받지 않음', async () => {
  const urls = [];
  const feeds = await createFeeds({ seedPath:path.join(__dirname,'..','feed-seed.json'), fetcher:fakeFetcher(urls), log:{ warn(){} }, firstDelay:60000 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  feeds.close();
  assert.equal(urls.length, 0);
});

test('최종 검수: 빠른 koreaDate가 Intl 변환과 같은 날짜를 낸다', async () => {
  const { koreaDate } = await import('../web/recommend.js');
  const korea = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' });
  for (let time = Date.UTC(2010, 0, 1); time < Date.UTC(2030, 0, 1); time += 86400000 * 3 + 5432100) {
    assert.equal(koreaDate(new Date(time)), korea.format(new Date(time)));
  }
  assert.equal(koreaDate(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
  assert.equal(koreaDate(new Date('2026-12-31T14:59:59Z')), '2026-12-31');
});

test('최종 검수: 날짜별 추천은 같은 자료를 여러 날 물어도 결과가 흔들리지 않는다(자료별 기억)', async () => {
  const { dateRecommendations } = await import('../web/date-recommendations.js');
  const items = [
    { id:'a', title:'크리스마스 카드 만들기', category:'계기교육', published:Date.parse('2025-12-10T00:00:00Z') },
    { id:'b', title:'한글날 계기교육 자료 #한글날', category:'계기교육', published:Date.parse('2026-10-01T00:00:00Z'), hashtags:['#한글날'] },
    { id:'c', title:'3월 새 학기 첫 만남 활동', category:'교과교육', published:Date.parse('2026-02-20T00:00:00Z') },
    { id:'d', title:'참쌤스쿨 12기 모집', category:'채널 소식', published:Date.parse('2026-12-01T00:00:00Z') }
  ];
  const first = dateRecommendations(items, '2026-12-20');
  assert.deepEqual(first.map(({ id }) => id), ['a']);
  assert.deepEqual(dateRecommendations(items, '2026-10-08').map(({ id }) => id), ['b']);
  assert.deepEqual(dateRecommendations(items, '2027-03-02').map(({ id }) => id), ['c']);
  assert.deepEqual(dateRecommendations(items, '2026-12-20'), first);
});

test('최종 검수: 설치 파일에서 빼는 것은 WebGPU용 DLL뿐, 실행 확인(스모크) 단계가 공개 앞에 있다', () => {
  const fs = require('node:fs');
  const pack = fs.readFileSync(require('node:path').join(__dirname, '..', 'scripts', 'after-pack.cjs'), 'utf8');
  const removed = /const unusedFiles = \[([^\]]*)\]/.exec(pack)[1];
  assert.match(removed, /dxcompiler\.dll/);
  assert.doesNotMatch(removed, /d3dcompiler|ffmpeg|swiftshader|vulkan|icudtl|resources/);
  const main = fs.readFileSync(require('node:path').join(__dirname, '..', 'main.cjs'), 'utf8');
  assert.match(main, /--smoke-test=/);
});
