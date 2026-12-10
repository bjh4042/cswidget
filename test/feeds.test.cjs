const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFeeds } = require('../feeds.cjs');
const { createLog } = require('../app-log.cjs');

test('연결 실패를 로그에 남기고, 시작·끝을 알리고, 기본 목록 기준일을 준다', async () => {
  const warnings = [];
  let changes = 0;
  const feeds = await createFeeds({
    seedPath: path.join(__dirname, '..', 'feed-seed.json'),
    fetcher: async () => { throw new Error('offline'); },
    log: { warn: (...parts) => warnings.push(parts.join(' ')) },
    onChange: () => { changes += 1; }
  });
  const before = feeds.snapshot();
  assert.equal(before.seedDate, '2026-12-08');
  assert.ok(before.blog.records.length > 0);
  await feeds.sync();
  feeds.close();
  assert.equal(changes, 2);
  const after = feeds.snapshot();
  assert.equal(after.blog.status, 'error');
  assert.ok(after.blog.records.length > 0, '실패해도 기본 목록은 남아 있어야 함');
  assert.ok(warnings.some((line) => line.includes('feed tools failed')));
});

test('로그 파일 기록과 최근 줄', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-'));
  const log = createLog(dir);
  log.info('hello');
  log.error('boom', new Error('bad'));
  assert.match(fs.readFileSync(log.file, 'utf8'), /\[info\] hello/);
  assert.ok(log.tail(5).some((line) => line.includes('bad')));
});
