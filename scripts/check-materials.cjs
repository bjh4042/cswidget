// 점검용: 영상이 든 블로그 글을 모두 읽어 '이 글의 자료'(첨부파일·다른 사이트 링크)가 잘 뽑히는지 확인합니다.
// GitHub Actions(materials-check)에서 실행합니다. 결과는 실행 기록에 표로 남습니다.
const { parseMaterials, articleBody } = require('../materials.cjs');

async function main() {
  const feedUrl = require('../package.json').chamssaem.feedUrl;
  const feed = await (await fetch(feedUrl)).json();
  const { buildFeedCards } = await import('../web/feed-cards.js');
  const { catalog } = await import('../web/catalog.js');
  const cards = buildFeedCards({ blog:{ records:feed.blog.records }, youtube:{ records:feed.youtube.records } }, catalog, new Date().toISOString().slice(0, 10));
  const posts = cards.blog.filter((item) => item.video && /^https:\/\/chamssaem\.com\/\d+$/.test(item.source));
  console.log(`영상이 든 블로그 글 ${posts.length}개`);
  const hosts = new Map();
  const rows = [];
  let noBody = 0, failed = 0;
  const queue = [...posts];
  await Promise.all(Array.from({ length:4 }, async () => {
    for (let post = queue.shift(); post; post = queue.shift()) {
      try {
        const response = await fetch(post.source, { headers:{ 'User-Agent':'Mozilla/5.0 (ChamssaemLessonKit materials check)' }, signal:AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        const body = articleBody(html);
        if (!body) noBody += 1;
        const list = parseMaterials(html);
        const links = list.filter(({ kind }) => kind === 'link');
        for (const { host } of links) hosts.set(host, (hosts.get(host) ?? 0) + 1);
        // 본문 안의 다른 사이트 링크(유튜브·블로그 안쪽 제외) 수를 따로 세어, 뽑은 링크 수와 견줍니다.
        const raw = new Set([...String(body ?? '').matchAll(/<a\b[^>]*?\bhref\s*=\s*["'](https:\/\/[^"']+)["']/gi)].map((m) => m[1])
          .filter((href) => !/youtu\.?be|chamssaem\.com|tistory\.com|kakaocdn|daumcdn|kakao\.com|creativecommons/.test(href))
          .map((href) => { try { const u = new URL(href.replace(/&amp;/g, '&')); return u.hostname + u.pathname; } catch { return href; } }));
        rows.push({ id:post.source.split('/').pop(), body:Boolean(body), files:list.length - links.length, links:links.length, rawLinks:raw.size, more:list.more,
          title:post.title.slice(0, 34), names:links.map(({ name, detail }) => `${name.slice(0, 30)} <${detail}>`).join(' / ') });
      } catch (error) { failed += 1; rows.push({ id:post.source.split('/').pop(), error:error.message, title:post.title.slice(0, 34) }); }
    }
  }));
  rows.sort((a, b) => Number(b.id) - Number(a.id));
  for (const row of rows) {
    console.log(row.error ? `${row.id} 실패 ${row.error} | ${row.title}`
      : `${row.id} ${row.body ? '본문' : '본문없음'} 파일 ${row.files} 링크 ${row.links}/${row.rawLinks}${row.more ? ` 넘침 ${row.more}` : ''} | ${row.title}${row.names ? ` | ${row.names}` : ''}`);
  }
  const ok = rows.filter((row) => !row.error);
  console.log('---');
  console.log(`읽은 글 ${ok.length} · 실패 ${failed} · 본문 범위를 못 찾은 글 ${noBody}`);
  console.log(`자료가 하나라도 있는 글 ${ok.filter((row) => row.files + row.links > 0).length} · 파일 있는 글 ${ok.filter((row) => row.files).length} · 링크 있는 글 ${ok.filter((row) => row.links).length}`);
  console.log(`본문 링크를 덜 뽑은 글 ${ok.filter((row) => row.links < row.rawLinks).length} · 넘쳐서 줄인 글 ${ok.filter((row) => row.more).length}`);
  console.log('링크 사이트:', [...hosts].sort((a, b) => b[1] - a[1]).map(([host, count]) => `${host} ${count}`).join(', '));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
