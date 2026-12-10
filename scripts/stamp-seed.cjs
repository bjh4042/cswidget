// 개선 15번: 내장 기본 목록(feed-seed.json)에 만든 날짜를 적습니다.
// 사용법
//   npm run stamp-seed                       → 오늘 날짜만 적기
//   npm run stamp-seed -- <캐시 파일 경로>    → 앱이 받아 둔 최신 목록으로 바꾸고 날짜 적기
//   (캐시 위치: %APPDATA%\ChamssaemLessonKit\blog-and-channel.json)
const fs = require('node:fs');
const path = require('node:path');
const seedPath = path.join(__dirname, '..', 'feed-seed.json');
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
const source = process.argv[2];
if (source) {
  const cache = JSON.parse(fs.readFileSync(source, 'utf8'));
  for (const key of ['blog', 'youtube', 'tools', 'songs']) {
    if (Array.isArray(cache[key]?.records) && cache[key].records.length) {
      seed[key] = { records:cache[key].records.slice(0, 40), head:cache[key].head ?? [], checked:null, status:'seed' };
    }
  }
}
seed.generated = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul' }).format(new Date());
fs.writeFileSync(seedPath, JSON.stringify(seed));
console.log(`feed-seed.json 기준일: ${seed.generated}`);
