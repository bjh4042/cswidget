// 개선 8번: 학교 PC에서 생긴 문제를 나중에 확인할 수 있도록 로그 파일을 남깁니다.
// 개인정보(이름, 연 자료 목록 등)는 적지 않고, 동작 오류와 연결 상태만 적습니다.
const fs = require('node:fs');
const path = require('node:path');

const maxBytes = 512 * 1024;
const recent = [];

function createLog(directory) {
  const file = path.join(directory, 'main.log');
  let ready = false;

  function prepare() {
    if (ready) return true;
    try {
      fs.mkdirSync(directory, { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.old`);
      ready = true;
    } catch { /* 로그를 못 쓰더라도 앱은 계속 동작해야 합니다. */ }
    return ready;
  }

  function write(level, ...parts) {
    const text = parts.map((part) => part instanceof Error ? (part.stack || part.message)
      : typeof part === 'string' ? part : JSON.stringify(part)).join(' ').slice(0, 2000);
    const line = `${new Date().toISOString()} [${level}] ${text}`;
    recent.push(line);
    if (recent.length > 200) recent.shift();
    if (prepare()) {
      try { fs.appendFileSync(file, `${line}\n`); } catch { /* 디스크 문제는 무시 */ }
    }
  }

  return {
    file, directory,
    info: (...parts) => write('info', ...parts),
    warn: (...parts) => write('warn', ...parts),
    error: (...parts) => write('error', ...parts),
    tail: (count = 30) => recent.slice(-count)
  };
}

module.exports = { createLog };
