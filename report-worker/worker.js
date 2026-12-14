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
  const key = `${ip}|${kind === 'auto' ? 'auto' : 'user'}`;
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

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers:{ 'content-type':'application/json; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return json(200, { ok:true, service:'chamssaem-lesson-kit-report' });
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
