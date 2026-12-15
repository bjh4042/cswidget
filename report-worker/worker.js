// 참쌤스쿨 수업서랍 → 패들렛 제보 중계 서버 (Cloudflare Workers)
// 패들렛 API 키는 이 서버의 비밀 값(PADLET_API_KEY)에만 있고, 설치 파일에는 들어가지 않습니다.
// 수업서랍이 보낸 제보를 검사(크기·종류·횟수)한 뒤 패들렛 보드에 글로 올립니다.
//
// 비밀 값·설정(env)
//   PADLET_API_KEY   패들렛 개발자 설정의 API 키 (비밀 값)
//   PADLET_BOARD_ID  보드 ID (패들렛 ⋯ → 개발자에서 확인, 16~22자)
//   ERROR_SECTION    '자동 오류'를 올릴 섹션 제목에 들어간 낱말 (기본: 오류)
//   IDEA_SECTION     '제보·개선'을 올릴 섹션 제목에 들어간 낱말 (기본: 제보)

const API = 'https://api.padlet.dev/v1';
const kinds = {
  auto:  { label:'🔴 자동 오류', color:'red',    section:'error' },
  bug:   { label:'🐞 오류 제보', color:'orange', section:'idea' },
  idea:  { label:'💡 개선 제안', color:'blue',   section:'idea' },
  other: { label:'💬 기타 의견', color:'green',  section:'idea' }
};

// 같은 Worker 인스턴스 안에서만 세는 간단한 횟수 제한(도배 막기). 앱도 따로 하루 횟수를 제한합니다.
const recent = new Map();
function allowed(ip, kind) {
  const now = Date.now();
  const key = `${ip}|${kind === 'auto' || kind === 'install' ? kind : 'user'}`;
  const list = (recent.get(key) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (list.length >= (kind === 'auto' ? 10 : 6)) return false;
  list.push(now);
  recent.set(key, list);
  if (recent.size > 5000) recent.clear();
  return true;
}

let sectionCache = null;
async function sections(env) {
  if (sectionCache && Date.now() - sectionCache.at < 10 * 60 * 1000) return sectionCache;
  const result = { at:Date.now(), error:null, idea:null };
  try {
    const response = await fetch(`${API}/boards/${env.PADLET_BOARD_ID}?include=sections`, { headers:{ 'X-API-KEY':env.PADLET_API_KEY, accept:'application/vnd.api+json' } });
    if (response.ok) {
      const data = await response.json();
      for (const entry of data.included ?? []) {
        if (entry.type !== 'section') continue;
        const title = String(entry.attributes?.title ?? '');
        if (!result.error && title.includes(env.ERROR_SECTION || '오류')) result.error = entry.id;
        else if (!result.idea && title.includes(env.IDEA_SECTION || '제보')) result.idea = entry.id;
      }
    }
  } catch { /* 섹션 없이 올림 */ }
  sectionCache = result;
  return result;
}

// ── 설치 통계(자동 업데이트는 세지 않음) ──────────────────────────
// /download  블로그 등에 거는 '내려받기' 링크. 횟수를 세고 GitHub 최신 설치 파일로 보냅니다.
// /installed 새로 설치한 수업서랍이 처음 켜질 때 한 번만 보냅니다(이름·번호 없이 버전만).
// /stats     날짜별 횟수(한국 날짜). 이름·주소 같은 개인정보는 저장하지 않습니다.
const DOWNLOAD_URL = 'https://github.com/bjh4042/cswidget/releases/latest/download/Chamssaem-Lesson-Kit-Setup.exe';
const linkPreview = /bot|crawl|spider|preview|scrap|facebookexternalhit|slack|discord|kakaotalk-scrap|daum|naver(?!.*whale)|yeti|curl|wget|python|go-http/i;
const koreaDay = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
async function bump(env, kind) {
  if (!env.STATS) return;
  const day = koreaDay();
  for (const key of [`${kind}:${day}`, `${kind}:total`]) {
    const count = Number(await env.STATS.get(key)) || 0;
    await env.STATS.put(key, String(count + 1));
  }
}
async function stats(env) {
  if (!env.STATS) return { downloads:{ total:0, days:{} }, installs:{ total:0, days:{} } };
  const out = {};
  for (const kind of ['dl', 'in']) {
    const list = await env.STATS.list({ prefix:`${kind}:` });
    const days = {};
    let total = 0;
    for (const { name } of list.keys) {
      const value = Number(await env.STATS.get(name)) || 0;
      if (name.endsWith(':total')) total = value; else days[name.slice(kind.length + 1)] = value;
    }
    out[kind === 'dl' ? 'downloads' : 'installs'] = { total, days };
  }
  return out;
}
function statsPage(data) {
  const days = [...new Set([...Object.keys(data.downloads.days), ...Object.keys(data.installs.days)])].sort().reverse().slice(0, 60);
  const rows = days.map((day) => `<tr><td>${day}</td><td>${data.downloads.days[day] ?? 0}</td><td>${data.installs.days[day] ?? 0}</td></tr>`).join('');
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>수업서랍 설치 통계</title>
<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:24px auto;padding:0 16px;color:#18241f}h1{font-size:20px}.big{display:flex;gap:12px}.big div{flex:1;background:#eaf5ee;border-radius:14px;padding:14px}.big b{display:block;font-size:30px;color:#1a5944}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{padding:8px;border-bottom:1px solid #e1ece6;text-align:right}td:first-child,th:first-child{text-align:left}small{color:#6b7d75}</style>
<h1>참쌤스쿨 수업서랍 설치 통계</h1><div class="big"><div>설치 파일 내려받기<b>${data.downloads.total}</b></div><div>새로 설치해 처음 켬<b>${data.installs.total}</b></div></div>
<table><tr><th>날짜(한국)</th><th>내려받기</th><th>새 설치</th></tr>${rows || '<tr><td colspan="3">아직 기록이 없어요</td></tr>'}</table>
<p><small>자동 업데이트는 세지 않아요. 내려받기는 /download 링크로 받은 횟수, 새 설치는 새로 깐 수업서랍이 처음 켜질 때 한 번씩 센 수예요.</small></p>`, { headers:{ 'content-type':'text/html; charset=utf-8', 'cache-control':'no-store' } });
}

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers:{ 'content-type':'application/json; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return json(200, { ok:true, service:'chamssaem-lesson-kit-report' });
    if (request.method === 'GET' && url.pathname === '/download') {
      // 링크 미리보기(카톡·블로그 봇)는 세지 않고 그대로 보냅니다.
      if (!linkPreview.test(request.headers.get('user-agent') ?? '')) await bump(env, 'dl');
      return Response.redirect(DOWNLOAD_URL, 302);
    }
    if (request.method === 'GET' && url.pathname === '/stats') {
      const data = await stats(env);
      return url.searchParams.has('json') ? json(200, data) : statsPage(data);
    }
    if (request.method === 'POST' && url.pathname === '/installed') {
      if (!/^ChamssaemLessonKit\/\d+\.\d+\.\d+/.test(request.headers.get('user-agent') ?? '')) return json(403, { ok:false });
      const ip = request.headers.get('cf-connecting-ip') ?? '';
      if (!allowed(ip, 'install')) return json(429, { ok:false });
      await bump(env, 'in');
      return json(200, { ok:true });
    }
    // 배포 확인용: 보드를 읽을 수 있는지와 찾은 섹션만 알려 줍니다(키·글 내용은 내보내지 않음).
    if (request.method === 'GET' && url.pathname === '/check') {
      if (!env.PADLET_API_KEY || !env.PADLET_BOARD_ID) return json(503, { ok:false, error:'not configured' });
      const response = await fetch(`${API}/boards/${env.PADLET_BOARD_ID}?include=sections`, { headers:{ 'X-API-KEY':env.PADLET_API_KEY, accept:'application/vnd.api+json' } });
      if (!response.ok) return json(502, { ok:false, error:`padlet ${response.status}` });
      sectionCache = null;
      const found = await sections(env);
      return json(200, { ok:true, errorSection:Boolean(found.error), ideaSection:Boolean(found.idea) });
    }
    if (request.method !== 'POST' || url.pathname !== '/report') return json(404, { ok:false });
    if (!env.PADLET_API_KEY || !env.PADLET_BOARD_ID) return json(503, { ok:false, error:'not configured' });
    if (!/^ChamssaemLessonKit\/\d+\.\d+\.\d+/.test(request.headers.get('user-agent') ?? '')) return json(403, { ok:false });
    if (Number(request.headers.get('content-length') ?? 0) > 12000) return json(413, { ok:false });
    let input;
    try { input = await request.json(); } catch { return json(400, { ok:false }); }
    const kind = kinds[input?.kind] ? input.kind : null;
    const text = clean(input?.text, 2000);
    if (!kind || text.length < 2) return json(400, { ok:false, error:'bad report' });
    const ip = request.headers.get('cf-connecting-ip') ?? '';
    if (!allowed(ip, kind)) return json(429, { ok:false, error:'too many' });

    const version = clean(input.version, 20);
    const system = clean(input.system, 80);
    const contact = clean(input.contact, 80);
    const details = clean(input.details, 3000);
    const subject = clean(`${kinds[kind].label} · ${kind === 'auto' ? text.split('\n')[0] : text.split('\n')[0]}`, 120);
    const body = [
      text,
      '',
      `버전 ${version || '?'} · ${system || 'Windows'}`,
      contact ? `연락처: ${contact}` : '',
      details ? `\n— 진단 정보 —\n${details}` : ''
    ].filter((line, index) => index < 2 || line).join('\n').slice(0, 5000);

    const section = await sections(env);
    const sectionId = kinds[kind].section === 'error' ? section.error : section.idea;
    const post = { data:{ type:'post', attributes:{ content:{ subject, body }, color:kinds[kind].color } } };
    if (sectionId) post.data.relationships = { section:{ data:{ id:sectionId } } };
    const response = await fetch(`${API}/boards/${env.PADLET_BOARD_ID}/posts`, {
      method:'POST',
      headers:{ 'X-API-KEY':env.PADLET_API_KEY, 'content-type':'application/vnd.api+json', accept:'application/vnd.api+json' },
      body:JSON.stringify(post)
    });
    if (!response.ok) return json(502, { ok:false, error:`padlet ${response.status}` });
    return json(200, { ok:true });
  }
};
