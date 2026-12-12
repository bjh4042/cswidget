const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createFeeds } = require('./feeds.cjs');

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/play-timer.js', ['play-timer.js', 'text/javascript; charset=utf-8']],
  ['/catalog.js', ['catalog.js', 'text/javascript; charset=utf-8']],
  ['/feed-cards.js', ['feed-cards.js', 'text/javascript; charset=utf-8']],
  ['/title-analysis.js', ['title-analysis.js', 'text/javascript; charset=utf-8']],
  ['/blog-categories.js', ['blog-categories.js', 'text/javascript; charset=utf-8']],
  ['/recommend.js', ['recommend.js', 'text/javascript; charset=utf-8']],
  ['/assets/logo.png', ['assets/logo.png', 'image/png']],
  ['/colors.css', ['colors.css', 'text/css; charset=utf-8']],
  ['/assets/santa-hat.svg', ['assets/santa-hat.svg', 'image/svg+xml']],
  ['/fonts/PretendardVariable.woff2', ['fonts/PretendardVariable.woff2', 'font/woff2']]
]);
const policy = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com",
  "frame-src https://www.youtube-nocookie.com",
  "img-src 'self' data: https://i.ytimg.com https://blog.kakaocdn.net https://t1.daumcdn.net https://tistory1.daumcdn.net https://i1.daumcdn.net https://www.chamssaem.kr https://chamssaem.kr https://ivraxclebyfkyimirole.supabase.co",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'"
].join('; ');

async function startServer(port = 0, { cachePath, fetcher, log, onChange, firstDelay = 0, remoteUrl = '' } = {}) {
  const feeds = await createFeeds({ cachePath, fetcher, log, onChange, firstDelay, remoteUrl, seedPath: path.join(__dirname, 'feed-seed.json') });
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      if (request.headers.host !== `127.0.0.1:${server.address().port}`) {
        response.writeHead(421).end();
        return;
      }
      if (request.url === '/api/feeds' && ['GET', 'HEAD', 'POST'].includes(request.method)) {
        if (request.method === 'POST') {
          if (request.headers['x-lesson-refresh'] !== '1') return response.writeHead(403).end();
          void feeds.sync();
        }
        return response.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        }).end(request.method === 'HEAD' ? undefined : JSON.stringify(feeds.snapshot()));
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const entry = publicFiles.get(request.url);
      if (!entry) {
        response.writeHead(404).end();
        return;
      }
      const [file, type] = entry;
      try {
        const content = await fs.readFile(path.join(__dirname, 'web', file));
        response.writeHead(200, {
          'Content-Type': type,
          'Content-Length': content.length,
          'Content-Security-Policy': policy,
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'X-Content-Type-Options': 'nosniff'
        }).end(request.method === 'HEAD' ? undefined : content);
      } catch {
        response.writeHead(500).end();
      }
    });
    server.once('error', (error) => { feeds.close(); reject(error); });
    server.once('close', feeds.close);
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, feeds, url: `http://127.0.0.1:${server.address().port}/` });
    });
  });
}

module.exports = { startServer };

if (require.main === module) {
  const cachePath = path.join(os.homedir(), '.chamssaem-lesson-kit', 'blog-and-channel.json');
  startServer(Number(process.env.LESSON_PORT ?? 8765), { cachePath }).then(({ url }) => {
    console.log(`참쌤스쿨 수업서랍  ${url}`);
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
