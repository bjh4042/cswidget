// 개선 7번: 새 버전 알림.
// package.json의 chamssaem.updateUrl에 아래 둘 중 하나를 넣으면 동작합니다. 비어 있으면 확인하지 않습니다.
//  1) GitHub 최신 릴리스 API  예) https://api.github.com/repos/<계정>/<저장소>/releases/latest
//  2) GitHub 최신 릴리스 페이지 예) https://github.com/<계정>/<저장소>/releases/latest
//     (API는 같은 학교 인터넷을 쓰는 PC가 많으면 시간당 60번 제한에 걸릴 수 있어, 이쪽을 씁니다.
//      이 주소는 최신 릴리스의 태그 주소(/releases/tag/v1.2.3)로 넘어가므로 그 태그를 버전으로 읽습니다.)
//  3) 직접 올린 JSON 파일     예) {"version":"0.9.2","url":"https://chamssaem.com/123","notes":"바뀐 점"}
function parseVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? '').trim());
  return match ? match.slice(1).map(Number) : null;
}

function isNewer(candidate, current) {
  const next = parseVersion(candidate);
  const now = parseVersion(current);
  if (!next || !now) return false;
  for (let index = 0; index < 3; index++) {
    if (next[index] !== now[index]) return next[index] > now[index];
  }
  return false;
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function readRelease(data, fallbackPage) {
  if (!data || typeof data !== 'object') return null;
  if (data.tag_name) {
    if (data.draft || data.prerelease) return null;
    return { version:String(data.tag_name).replace(/^v/, ''), url:safeLink(data.html_url) ?? fallbackPage,
      notes:String(data.name ?? '').slice(0, 200) };
  }
  if (data.version) {
    return { version:String(data.version).replace(/^v/, ''), url:safeLink(data.url) ?? fallbackPage,
      notes:String(data.notes ?? '').slice(0, 200) };
  }
  return null;
}

const githubLatest = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/latest\/?$/;

async function checkForUpdate({ fetcher, url, current, fallbackPage, resolveRedirect }) {
  if (!url) return { status:'disabled' };
  if (githubLatest.test(url)) {
    // resolveRedirect는 넘어갈 주소를 따라가지 않고 그 주소만 알려 줍니다(Electron net.fetch는 최종 주소를 주지 않음).
    const response = resolveRedirect ? await resolveRedirect(url)
      : await fetcher(url, { method:'HEAD', redirect:'follow', signal:AbortSignal.timeout(12000) });
    const tag = /\/releases\/tag\/([^/?#]+)/.exec(response.url ?? '');
    if (!tag) throw new Error(response.ok ? 'No release yet' : `HTTP ${response.status}`);
    const version = decodeURIComponent(tag[1]).replace(/^v/, '');
    if (!parseVersion(version)) throw new Error('Invalid update information');
    const release = { version, url:safeLink(response.url) ?? fallbackPage, notes:'' };
    return isNewer(version, current) ? { status:'available', ...release } : { status:'latest', version };
  }
  const response = await fetcher(url, { headers:{ Accept:'application/json' }, signal:AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const release = readRelease(await response.json(), fallbackPage);
  if (!release || !parseVersion(release.version)) throw new Error('Invalid update information');
  return isNewer(release.version, current) ? { status:'available', ...release } : { status:'latest', version:release.version };
}

module.exports = { checkForUpdate, isNewer, parseVersion, readRelease };
