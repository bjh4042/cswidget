// 9번: 전체 화면 · 발표 중엔 조용히
// 윈도우가 알려 주는 '알림을 받을 수 있는 상태'(SHQueryUserNotificationState)를 10초마다 읽습니다.
// 파워포인트 슬라이드 쇼, 전체 화면 영상·게임, 발표 모드면 '바쁨'으로 보고 말풍선·알림음을 미룹니다.
// PowerShell 하나를 켜 두고 계속 읽으므로 매번 새 프로그램을 띄우지 않습니다. 실패하면 조용히 '바쁘지 않음'으로 둡니다.
const { spawn } = require('node:child_process');

// QUNS_BUSY(2): 전체 화면 앱 · QUNS_RUNNING_D3D_FULL_SCREEN(3): 전체 화면 게임·영상 · QUNS_PRESENTATION_MODE(4): 발표 모드
const busyStates = new Set([2, 3, 4]);

const script = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -Namespace CsLessonKit -Name Notify -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern int SHQueryUserNotificationState(out int state);'",
  'while ($true) { $s = 0; [void][CsLessonKit.Notify]::SHQueryUserNotificationState([ref]$s); [Console]::Out.WriteLine($s); [Console]::Out.Flush(); Start-Sleep -Seconds 10 }'
].join('; ');

function parseState(line) {
  const value = Number(String(line).trim());
  return Number.isInteger(value) ? value : 0;
}

function watchBusyScreen({ platform = process.platform, log = console, onChange = () => {} } = {}) {
  let state = 0;
  let child = null;
  let stopped = false;
  let restarts = 0;
  const start = () => {
    if (stopped || platform !== 'win32' || restarts > 3) return;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide:true, stdio:['ignore', 'pipe', 'ignore'] });
    } catch (error) { log.warn?.('busy screen watcher not started', error.message); return; }
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        const next = parseState(line);
        if (next && next !== state) {
          const wasBusy = busyStates.has(state);
          state = next;
          if (wasBusy !== busyStates.has(state)) onChange(busyStates.has(state));
        }
      }
    });
    child.on('error', (error) => log.warn?.('busy screen watcher failed', error.message));
    child.on('exit', () => {
      child = null;
      state = 0;
      if (!stopped) { restarts += 1; setTimeout(start, 60000).unref?.(); }
    });
  };
  start();
  return {
    busy:() => busyStates.has(state),
    state:() => state,
    stop() { stopped = true; try { child?.kill(); } catch { /* 이미 꺼짐 */ } }
  };
}

module.exports = { watchBusyScreen, busyStates, parseState };
