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
