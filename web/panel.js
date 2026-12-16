const el = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('[data-tab]')];
const sectionButtons = [...document.querySelectorAll('[data-section]')];
const choices = [...document.querySelectorAll('[data-group]')];
const labels = new Map(tabs.map((button) => [button,button.textContent.trim()]));
const list = el('list');
const query = el('search');
const grade = el('grade');
// 내 학년 번호: 1~6 초등, 10 유치원, 11 중고등
const levelCodes = { 10:'유치원', 11:'중고등' };
const gradeName = (code) => levelCodes[code] ?? (code ? `${code}학년` : '');
// 학교급마다 먼저 보여 줄 블로그 분류(유치원 → 곰곰놀이터, 중고등 → 참고서)
const levelHome = { 유치원:'곰곰놀이터', 중고등:'참고서' };
function levelMatch(item, choice) {
  return Boolean(item.levels?.includes(choice)) || (levelHome[choice] !== undefined && item.blogCategory === levelHome[choice]);
}
function gradeFits(item, choice) {
  if (!choice) return true;
  // 유치원·중고등: 그 학교급 자료 + 학교급·학년이 따로 없는 자료(초등 학년이 정해진 자료는 뺌)
  if (/^(유치원|중고등)$/.test(choice)) return levelMatch(item, choice) || (!item.levels?.length && !item.grades?.length);
  // 초등 학년: 유치원·중고등만을 위한 자료는 빼고, 학년이 정해진 자료는 그 학년만
  if (item.levels?.length && !item.levels.includes('초등')) return false;
  const number = parseInt(choice, 10);
  return !item.grades?.length || item.grades.length >= 6 || item.grades.includes(number);
}
const purpose = el('purpose');
const source = el('source-filter');
const categoryFilter = el('category-filter');
const lessonDate = el('lesson-date');
const number = new Intl.NumberFormat('ko-KR');
const date = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric'});
const weekdays = ['월','화','수','목','금','토','일'];
// 편의 9번: 탭 10개를 '추천 / 자료 / 내 자료' 세 묶음으로 나눴습니다.
const sections = { rec:['week','date','계기교육','교과교육','all','newterm'], res:['blog','youtube','tools','songs'], mine:['basket','recent','favorites','alerts'] };
const sectionOf = (group) => Object.keys(sections).find((key) => sections[key].includes(group)) ?? 'rec';
const titles = {newterm:'새 학기 준비',basket:'수업 바구니',week:'이번 주 꾸러미',songs:'차곡차곡 노래',recent:'최근 사용',favorites:'즐겨찾기',alerts:'오늘 알림',all:'전체 검색',date:'날짜별 추천',
  계기교육:'계기교육',교과교육:'교과교육',blog:'블로그',youtube:'채널 영상',tools:'수업 앱'};
const expandedIds = new Set();
// 뚝딱 4번 참고: 고른 단추가 '쿵' 하고 눌립니다. 목록이 다시 그려져도 새 단추에 이어서 보여 줍니다.
let pendingThump = null;
function thump(element) {
  if (!element) return;
  element.classList.remove('thump');
  void element.offsetWidth;
  element.classList.add('thump');
  element.addEventListener('animationend',() => element.classList.remove('thump'),{once:true});
}
function thumpLater(selector) {
  pendingThump = { selector, time:Date.now() };
  thump(document.querySelector(selector));
}
// 뚝딱 3번 참고: 화면이 바뀔 때 단추와 줄이 차례로 톡톡 튀어나옵니다(앞의 12개만 순서대로).
function popIn(elements) {
  elements.forEach((element, index) => {
    element.style.setProperty('--i', String(Math.min(index, 12)));
    element.classList.remove('fresh');
    void element.offsetWidth;
    element.classList.add('fresh');
    element.addEventListener('animationend',() => element.classList.remove('fresh'),{once:true});
  });
}
let view;
let limit = 48;

function textNode(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function timestamp(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`;
}

// 편의 10번: "[에듀박스] 크리스마스 …"의 말머리를 떼어 작은 배지로 보여 줍니다.
function splitPrefix(title = '') {
  const tags = [];
  let rest = title.trim();
  for (let index = 0; index < 2; index++) {
    const match = /^[[【(〔]([^\]】)〕]{1,12})[\]】)〕]\s*/.exec(rest);
    if (!match || match[0].length >= rest.length) break;
    tags.push(match[1].trim());
    rest = rest.slice(match[0].length);
  }
  return { tags, rest };
}

function kindOf(item) {
  if (item.app) return 'app';
  if (item.song || item.playlist) return 'song';
  if (item.video) return 'video';
  return 'blog';
}

// 편의 12번: 줄마다 반복되던 '원본 자료 ↗' 같은 글을 아이콘으로 바꿨습니다(마우스를 올리면 설명).
function actionOf(item) {
  if (item.resume > 0) return ['▶', `${timestamp(item.resume)}부터 이어보기`];
  if (item.playlist) return ['▶', '연속 재생'];
  if (item.song) return ['♪', '듣기'];
  if (item.video) return ['▶', '영상 보기'];
  return item.app ? ['↗', '앱 실행(브라우저)'] : ['↗', '원본 자료 열기(브라우저)'];
}

function buttonText(item) {
  const [icon, text] = actionOf(item);
  return `${icon} ${text.replace(/\(브라우저\)/,'')}`;
}

// 편의 13번: 그림이 없는 자료는 종류별 색·기호로 구분합니다.
const kindGlyph = { app:'앱', song:'♪', video:'▶', blog:'글' };
// 최적화 6번: 60×40 칸에는 작은 그림이면 충분합니다.
// 유튜브는 120×90(default.jpg, 약 4KB), 티스토리 그림은 다음 썸네일 서비스로 120×80을 받고,
// 작은 그림을 못 받으면 원래 그림, 그것도 안 되면 종류별 색 타일로 넘어갑니다.
const kakaoHosts = /^(blog\.kakaocdn\.net|t1\.daumcdn\.net|tistory1\.daumcdn\.net|i1\.daumcdn\.net)$/;
function thumbnailSources(item) {
  if (item.thumbnail) {
    try {
      const url = new URL(item.thumbnail);
      if (kakaoHosts.test(url.hostname)) {
        return [`https://img1.daumcdn.net/thumb/C120x80/?fname=${encodeURIComponent(url.href)}`, url.href];
      }
    } catch { /* 원래 주소 사용 */ }
    return [item.thumbnail];
  }
  return item.video ? [`https://i.ytimg.com/vi/${item.video}/default.jpg`, `https://i.ytimg.com/vi/${item.video}/mqdefault.jpg`] : [];
}

function thumbnail(item) {
  const box = textNode('span',null,`thumbnail kind-${kindOf(item)}`);
  const sources = thumbnailSources(item);
  const url = sources.shift();
  const fallback = () => {
    box.replaceChildren(textNode('span',kindGlyph[kindOf(item)],'glyph'));
    box.classList.add('tile');
    if (item.duration) box.append(textNode('span',item.duration,'duration'));
  };
  if (!url) fallback();
  else {
    const art = textNode('img');
    art.alt = '';
    art.loading = 'lazy';
    art.referrerPolicy = 'no-referrer';
    if (url.includes('/default.jpg')) box.classList.add('yt-small');
    art.src = url;
    art.addEventListener('error',() => {
      const next = sources.shift();
      if (!next) { fallback(); return; }
      box.classList.remove('yt-small');
      art.src = next;
    });
    box.append(art);
    if (item.duration) box.append(textNode('span',item.duration,'duration'));
  }
  return box;
}

const svgPaths = {
  qr:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z',
  chevron:'M6 9l6 6 6-6',
  basket:'M4 10h16l-1.6 9.2a1 1 0 0 1-1 .8H6.6a1 1 0 0 1-1-.8zM8.5 10l3.5-6 3.5 6M10 14v3M14 14v3'
};
function svgIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',svgPaths[name]);
  svg.append(path);
  svg.classList.add(`i-${name}`);
  return svg;
}

function iconButton(text, className, label, onClick) {
  const button = textNode('button',null,`icon-btn ${className}`);
  if (svgPaths[text]) button.append(svgIcon(text)); else button.textContent = text;
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label',label);
  button.addEventListener('click',onClick);
  return button;
}

// 올린 날짜: 일주일 안이면 '오늘·어제·n일 전', 그 뒤로는 '12월 7일', 해가 다르면 '2025년 6월'.
function uploaded(published, approx) {
  if (!published || !view?.date) return '';
  if (approx) { const years = Math.round((Date.parse(view.date) - published) / (365 * 86400000)); return years >= 1 ? `약 ${years}년 전` : ''; }
  const day = new Date(published + 9 * 3600000).toISOString().slice(0, 10);
  const age = Math.round((Date.parse(view.date) - Date.parse(day)) / 86400000);
  if (age <= 0) return '오늘 올림';
  if (age === 1) return '어제 올림';
  if (age < 7) return `${age}일 전`;
  const [year, month, date] = day.split('-').map(Number);
  return year === Number(view.date.slice(0, 4)) ? `${month}월 ${date}일` : `${year}년 ${month}월`;
}

function itemRow(item) {
  const line = textNode('li');
  const button = textNode('button',null,'row');
  button.type = 'button';
  button.dataset.item = item.id;
  const [icon, actionText] = actionOf(item);
  const { tags, rest } = splitPrefix(item.title);
  const info = textNode('span',null,'row-info');
  const headline = textNode('span',null,'row-title');
  if (item.fresh) headline.append(textNode('span','새','new-pill'));
  // 6번: 수업에 쓴 자료(연 날)
  if (item.used && !['recent','alerts'].includes(view.group)) {
    const pill = textNode('span','✓ 씀','used-pill');
    pill.title = `${shortDay(item.used)}에 썼어요`;
    headline.append(pill);
  }
  if (item.favorite) headline.append(Object.assign(textNode('span','★','fav-pill'),{title:'즐겨찾기한 자료'}));
  for (const tag of tags) headline.append(textNode('span',tag,'tag-pill'));
  headline.append(textNode('strong',rest));
  const data = [item.timing,item.part ? `${item.part}편` : '',item.mediaType ?? item.subject,item.origin,
    uploaded(item.published,item.dateApprox),item.resume > 0 ? `${timestamp(item.resume)}부터` : ''];
  info.append(headline,textNode('small',[...new Set(data.filter(Boolean))].join(' · ')));
  const action = textNode('span',icon,'action');
  action.title = actionText;
  button.title = `${item.title} — ${actionText}`;
  button.setAttribute('aria-label',`${item.title}, ${actionText}`);
  button.append(thumbnail(item),info,action);
  button.addEventListener('click',() => window.lessonPanel.command('open',item.id));

  // 1.7: 카드 버튼은 [담기]와 [⋯] 둘만. 즐겨찾기·QR·미리보기·씀 지우기는 ⋯ 안에 있어요(단축키 F·Q·→는 그대로).
  const star = menuEntry(item.favorite ? '★ 즐겨찾기 빼기' : '☆ 즐겨찾기','star','F',
    () => window.lessonPanel.command('favorite',item.id));
  star.dataset.favorite = item.id;
  star.setAttribute('aria-pressed',String(Boolean(item.favorite)));
  const share = menuEntry('QR로 학생 기기에 보내기','share','Q',() => window.lessonPanel.command('share',item.id));
  share.dataset.share = item.id;
  // 7번: 수업 바구니 — 바구니 안에서는 빼기, 밖에서는 날짜를 골라 담기
  const inBasket = view.group === 'basket';
  const basketDays = item.basket ?? [];
  const chooser = textNode('div',null,'basket-pick');
  chooser.hidden = true;
  const basket = textNode('button',inBasket ? '빼기' : basketDays.length ? '담음' : '담기',`put-btn basket${basketDays.length || inBasket ? ' on' : ''}`);
  basket.type = 'button';
  basket.title = inBasket ? '바구니에서 빼기 (B)' : basketDays.length ? `바구니에 담음: ${basketDays.map(shortDay).join(', ')} (B)` : '수업 바구니에 담기 (B)';
  basket.prepend(svgIcon('basket'));
  basket.addEventListener('click',() => {
    if (inBasket) { window.lessonPanel.command('unbasket',item.id); return; }
    chooser.hidden = !chooser.hidden;
    if (!chooser.hidden) chooser.querySelector('button')?.focus();
  });
  basket.dataset.basket = item.id;
  if (!inBasket) {
    chooser.append(textNode('span','언제 쓸까요?','basket-ask'));
    // 2번: 교시를 고르면 그 교시 시작 5분 전에 알려 드려요
    const period = periodSelect('교시 없음');
    const tagged = (day) => period.value ? `${day}|P${period.value}|${item.id}` : `${day}|${item.id}`;
    chooser.append(period);
    for (const [label, day] of basketChoices()) {
      const chip = textNode('button',label,`chip${basketDays.includes(day) ? ' picked' : ''}`);
      chip.type = 'button';
      chip.title = basketDays.includes(day) ? `${shortDay(day)} 바구니에서 빼기` : `${shortDay(day)} 수업에 담기`;
      chip.addEventListener('click',() => { thumpLater(`.basket[data-basket="${CSS.escape(item.id)}"]`); window.lessonPanel.command('basket',tagged(day)); });
      chooser.append(chip);
    }
    const picker = textNode('input',null,'basket-date');
    picker.type = 'date';
    picker.min = view.date;
    picker.title = '다른 날짜';
    picker.setAttribute('aria-label','다른 수업 날짜');
    picker.addEventListener('change',() => { if (picker.value) window.lessonPanel.command('basket',tagged(picker.value)); });
    chooser.append(picker);
  }

  // 편의 11번: '미리보기' 줄을 없애고 오른쪽 ⌄ 버튼으로 펼칩니다.
  const details = textNode('div',null,'item-details');
  details.id = `details-${CSS.escape(item.id).replace(/[^\w-]/g,'_')}`;
  const open = expandedIds.has(item.id);
  details.hidden = !open;
  const more = menuEntry(open ? '자세히 접기' : '자세히 보기','more','→',() => {
    if (expandedIds.has(item.id)) expandedIds.delete(item.id); else expandedIds.add(item.id);
    const now = expandedIds.has(item.id);
    details.hidden = !now;
    more.setAttribute('aria-expanded',String(now));
    more.firstChild.textContent = now ? '자세히 접기' : '자세히 보기';
  });
  more.dataset.more = item.id;
  more.setAttribute('aria-expanded',String(open));
  more.setAttribute('aria-controls',details.id);
  const metadata = [item.dateKind ?? item.category,
    item.grade || (item.levels?.length ? item.levels.join('·') : item.grades?.length === 6 ? '초등 전 학년' : item.grades?.length ? `${item.grades.join('·')}학년` : ''),
    item.duration ? `재생 시간 ${item.duration}` : '',
    item.requirements?.access,
    item.requirements?.materials ? `준비물 ${item.requirements.materials}` : '',
    item.published ? date.format(new Date(item.published)) : ''].filter(Boolean);
  details.append(textNode('p',metadata.join(' · '),'metadata'));
  const description = item.description || (item.originalTitle !== item.title ? item.originalTitle : '');
  if (description) details.append(textNode('p',description));

  const top = textNode('div',null,'row-line');
  top.append(button);
  if (inBasket) {
    const period = periodSelect('교시');
    period.classList.add('row-period');
    period.value = item.basketPeriod ? String(item.basketPeriod) : '';
    period.title = '몇 교시에 쓸까요? 고르면 그 교시 5분 전에 알려 드려요';
    period.addEventListener('change',() => window.lessonPanel.command('basketPeriod',`${period.value || 0}|${item.id}`));
    top.append(period);
  }
  const menu = textNode('div',null,'row-menu');
  menu.hidden = true;
  menu.setAttribute('role','menu');
  menu.append(star,share,more);
  if (item.used) menu.append(menuEntry('✓ 씀 표시 지우기','unused','',() => window.lessonPanel.command('unused',item.id)));
  const dots = iconButton('⋯','dots','더 보기: 즐겨찾기 · QR · 자세히',(event) => {
    event.stopPropagation();
    const opening = menu.hidden;
    closeRowMenus();
    menu.hidden = !opening;
    dots.setAttribute('aria-expanded',String(opening));
    if (opening) menu.querySelector('button')?.focus();
  });
  dots.setAttribute('aria-haspopup','menu');
  dots.setAttribute('aria-expanded','false');
  top.append(basket,dots);
  line.append(top,menu,chooser,details);
  return line;
}

function menuEntry(text, className, key, onClick) {
  const button = textNode('button',null,`menu-entry ${className}`);
  button.type = 'button';
  button.setAttribute('role','menuitem');
  button.append(textNode('span',text));
  if (key) button.append(textNode('kbd',key));
  button.addEventListener('click',(event) => {
    // 단축키(F·Q·→)로 누를 때는 메뉴를 열지 않고 바로 움직입니다.
    onClick(event);
    if (!button.classList.contains('more')) closeRowMenus();
  });
  return button;
}
function closeRowMenus() {
  for (const box of document.querySelectorAll('.row-menu:not([hidden])')) box.hidden = true;
  for (const dots of document.querySelectorAll('.dots[aria-expanded=true]')) dots.setAttribute('aria-expanded','false');
}
document.addEventListener('click',(event) => { if (!event.target.closest?.('.row-menu')) closeRowMenus(); });

// 1.7 되돌리기 알림: "바구니에서 뺐어요 · 되돌리기" 5초
let toastToken = 0;
let toastTimer;
function renderToast() {
  const toast = el('undo-toast');
  const undo = view?.undo;
  if (!undo || view.mode === 'bubble') { if (!undo) { toast.hidden = true; toastToken = 0; } return; }
  if (undo.token === toastToken) return;
  toastToken = undo.token;
  el('undo-text').textContent = undo.text;
  toast.hidden = false;
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
}

function periodSelect(empty) {
  const select = textNode('select',null,'basket-period');
  select.setAttribute('aria-label','교시');
  select.append(new Option(empty,''));
  for (let period = 1; period <= (view.periodCount || 6); period++) select.append(new Option(`${period}교시`,String(period)));
  return select;
}

const weekdayNames = ['일','월','화','수','목','금','토'];
function shortDay(iso) {
  const day = new Date(`${iso}T00:00:00Z`);
  return `${day.getUTCMonth() + 1}/${day.getUTCDate()}(${weekdayNames[day.getUTCDay()]})`;
}
// 오늘 · 내일 · 다음 수업일(금·토면 월요일) 세 칩, 나머지는 날짜 칸
function basketChoices() {
  const today = view.date;
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const tomorrow = addDays(today, 1);
  const nextSchool = addDays(today, day === 5 ? 3 : day === 6 ? 2 : 1);
  const list = [['오늘', today]];
  if (nextSchool === tomorrow) list.push(['내일', tomorrow]);
  else list.push([`월요일`, nextSchool]);
  const monday = addDays(today, ((8 - day) % 7) || 7);
  if (!list.some(([, value]) => value === monday)) list.push(['다음 주 월', monday]);
  return list;
}

// 9번: 해시태그 칩 — 지금 보는 목록에서, 이 무렵(앞뒤 한 달)에 올린 글의 해시태그를 많이 쓰인 순으로
let activeTag = '';
function seasonalTags(items) {
  if (!view?.date) return [];
  const target = Date.UTC(2001, Number(view.date.slice(5, 7)) - 1, Number(view.date.slice(8, 10)));
  const counts = new Map();
  for (const item of items) {
    if (!item.hashtags?.length || !item.published) continue;
    const posted = new Date(item.published + 9 * 3600000);
    let gap = Math.abs(Date.UTC(2001, posted.getUTCMonth(), posted.getUTCDate()) - target) / 86400000;
    if (gap > 182) gap = 365 - gap;
    if (gap > 31) continue;
    for (const tag of item.hashtags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag]) => tag);
}
// 1번: 블로그 분류 둘러보기 — 분류마다 최근 글 그림과 글 수, 누르면 그 분류만
function renderCategoryCards() {
  const box = el('category-cards');
  const show = view.group === 'blog' && !categoryFilter.value && !query.value.trim() && view.categoryOrder?.length;
  box.hidden = !show;
  if (!show) return;
  const signature = `${view.version}|${grade.value}`;
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  const latest = new Map();
  const counts = new Map();
  for (const item of view.items) {
    if (!gradeFits(item, grade.value)) continue;
    counts.set(item.blogCategory, (counts.get(item.blogCategory) ?? 0) + 1);
    if (!latest.has(item.blogCategory) && item.thumbnail) latest.set(item.blogCategory, item);
  }
  const homeName = levelHome[grade.value];
  const order = homeName ? [homeName, ...view.categoryOrder.filter((name) => name !== homeName)] : view.categoryOrder;
  box.replaceChildren(...order.filter((name) => counts.get(name)).map((name) => {
    const card = textNode('button',null,'category-card');
    card.type = 'button';
    const cover = textNode('span',null,'category-cover');
    const pick = latest.get(name);
    if (pick?.thumbnail) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.src = pick.thumbnail;
      image.addEventListener('error',() => image.remove(),{once:true});
      cover.append(image);
    }
    card.append(cover,textNode('strong',name),textNode('small',`${counts.get(name)}개`));
    card.title = pick ? `최근 글: ${pick.title}` : name;
    card.addEventListener('click',() => { categoryFilter.value = name; limit = 48; renderList(); list.scrollTop = 0; });
    return card;
  }));
}

function renderTags(items) {
  const box = el('tag-chips');
  const tags = ['songs','tools','recent','favorites','basket','alerts'].includes(view.group) ? [] : seasonalTags(items);
  if (activeTag && !tags.includes(activeTag)) tags.unshift(activeTag);
  box.hidden = !tags.length;
  box.replaceChildren(...tags.map((tag) => {
    const chip = textNode('button',`#${tag}`,'tag-chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed',String(tag === activeTag));
    chip.addEventListener('click',() => { activeTag = activeTag === tag ? '' : tag; limit = 48; renderList(); list.scrollTop = 0; });
    return chip;
  }));
}

function normalize(input) {
  return String(input).normalize('NFKC').toLocaleLowerCase('ko').replace(/(\d)\s+학년/g,'$1학년').replace(/[^\p{L}\p{N}\s]/gu,' ');
}

function renderList() {
  if (!view) return;
  const words = normalize(query.value).split(/\s+/).filter(Boolean);
  // 5번: 학년 거르기는 학년이 정해진 자료에만. 학년 정보가 없거나 전 학년 자료는 그대로 둡니다. 내 자료는 거르지 않습니다.
  const gradeChoice = ['songs','basket','recent','favorites','alerts'].includes(view.group) ? '' : grade.value;
  const items = view.items.map((item) => {
    const title = normalize(item.title);
    const searchText = normalize([item.title,item.originalTitle,item.topic,item.subject,item.description,...(item.hashtags ?? []),item.origin,
      ...(item.aliases ?? []),...(item.levels ?? []),...(item.grades ?? []).map((value) => `${value}학년`)].filter(Boolean).join(' '));
    // 유치원을 고르면 곰곰놀이터, 중고등을 고르면 참고서 글이 맨 앞
    const home = /^(유치원|중고등)$/.test(gradeChoice) && levelMatch(item, gradeChoice) ? 50 : 0;
    const score = home + words.reduce((sum,word) => sum + (title.includes(word) ? 2 : 0),0);
    return {item,searchText,score};
  });
  renderTags(view.items);
  renderCategoryCards();
  const todayBasket = view.group === 'basket' ? view.items.filter((item) => item.basketDate === view.date).length : 0;
  el('basket-qr').hidden = todayBasket < 1;
  el('basket-play').hidden = (view.basketVideos ?? 0) < 1;
  el('basket-play').textContent = `▶ 오늘 바구니 영상 ${view.basketVideos ?? 0}개 이어서 틀기`;
  el('basket-qr').textContent = `오늘 바구니 자료 ${todayBasket}개 QR 한 화면에`;
  const rows = items.filter(({item,searchText}) => {
    return (!activeTag || item.hashtags?.includes(activeTag))
      && gradeFits(item, gradeChoice)
      && (view.group !== 'tools' || !purpose.value || purpose.value === item.category)
      && (view.group !== 'blog' || !categoryFilter.value || item.blogCategory === categoryFilter.value)
      && (!['all','date'].includes(view.group) || !source.value || item.sources?.includes(source.value))
      && words.every((word) => searchText.includes(word));
  }).sort((a,b) => b.score-a.score);
  const fragment = document.createDocumentFragment();
  for (const {item} of rows.slice(0,limit)) fragment.append(itemRow(item));
  const emptyText = words.length ? '조건에 맞는 자료가 없습니다.'
    : view.group === 'recent' ? '열거나 재생한 자료가 여기에 표시됩니다.'
    : view.group === 'favorites' ? '자료 옆 ☆를 누르면 여기에 모아 둡니다. 해마다 쓰는 자료를 담아 두세요.'
    : view.group === 'basket' ? '자료 옆 바구니를 누르고 수업 날짜를 고르면 여기에 모여요. 그날 아침에 알려 드려요.'
    : view.group === 'week' ? '이번 주에 맞춘 계기교육·시기별 자료가 아직 없어요. 날짜별 추천에서 찾아보세요.'
    : '조건에 맞는 자료가 없습니다.';
  if (!rows.length) fragment.append(textNode('li',emptyText,'empty'));
  el('reply').textContent = replyText(rows.length);
  el('you').textContent = words.length ? `‘${query.value.trim()}’ 찾아 줘` : (titles[view.group] ?? '자료');
  if (rows.length > limit) {
    const moreButton = textNode('button',`더 보기 · ${number.format(rows.length - limit)}개`,'quiet list-more');
    moreButton.type = 'button';
    moreButton.addEventListener('click',() => {
      const start = limit;
      const scrollTop = list.scrollTop;
      limit += 48;
      renderList();
      list.scrollTop = scrollTop;
      list.querySelectorAll('.row')[start]?.focus();
    });
    const tail = textNode('li');
    tail.append(moreButton);
    fragment.append(tail);
  }
  list.replaceChildren(fragment);
}

// 편의 7번: 날짜 빠른 선택과 이번 주 달력
function addDays(iso, days) {
  return new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0,10);
}

function shiftedDate(shift) {
  if (shift === 'monday') {
    const weekday = (new Date(Date.parse(view.date)).getUTCDay() + 6) % 7;
    return addDays(view.date, 7 - weekday);
  }
  return addDays(view.date, Number(shift));
}

function renderWeek() {
  const strip = el('week');
  strip.replaceChildren(...(view.week ?? []).map(({iso,occasion},index) => {
    const day = textNode('button',null,'day');
    day.type = 'button';
    day.dataset.iso = iso;
    day.setAttribute('aria-pressed',String(iso === view.lessonDate));
    if (iso === view.date) day.classList.add('is-today');
    if (index >= 5) day.classList.add('weekend');
    day.append(textNode('span',weekdays[index],'weekday'),textNode('strong',String(Number(iso.slice(8)))));
    if (occasion) day.append(textNode('small',occasion,'occasion'));
    day.title = occasion ? `${iso} · ${occasion}` : iso;
    day.addEventListener('click',() => { thumpLater(`.day[data-iso="${iso}"]`); window.lessonPanel.command('date',iso === view.date ? '' : iso); });
    return day;
  }));
  for (const chip of document.querySelectorAll('[data-shift]')) {
    const target = shiftedDate(chip.dataset.shift);
    chip.setAttribute('aria-pressed',String(target === view.lessonDate));
  }
}

// 시안 ①: 날짜 정보를 말로 바꿉니다. "크리스마스 · D-17" → "크리스마스까지 17일 남았어요."
function phrase(pick) {
  const timing = String(pick?.timing ?? '');
  const name = timing.split('·')[0].trim();
  const days = /D[-−](\d+)/.exec(timing);
  if (name && days) return `${name}까지 ${Number(days[1])}일 남았어요. 이 자료 어때요?`;
  if (name && /오늘/.test(timing)) return `오늘은 ${name}이에요! 이 자료 어때요?`;
  if (name && !/^(최근|연중)/.test(name)) return `${name}에 맞는 자료예요. 어때요?`;
  return '오늘의 추천이에요. 이 자료 어때요?';
}

function openLabel(item) {
  if (item.app) return '앱 열기';
  if (item.song || item.playlist) return '♪ 틀어 주세요';
  if (item.video) return item.resume > 0 ? '▶ 이어 볼래요' : '▶ 볼래요';
  return '열어 볼래요';
}

const kindNames = { app:'수업 앱', song:'차곡차곡', video:'영상', blog:'블로그' };

// 눈 내리는 효과: 눈송이 18개를 한 번만 만들어 두고 켜고 끕니다. 움직임 줄이기를 켠 PC에서는 멈춘 눈송이만 보입니다.
function fillSnow(box) {
  if (box.childElementCount) return;
  for (let index = 0; index < 18; index++) {
    const flake = document.createElement('i');
    flake.style.setProperty('--x', `${Math.round(Math.random() * 100)}%`);
    flake.style.setProperty('--s', `${(3 + Math.random() * 4).toFixed(1)}px`);
    flake.style.setProperty('--d', `${(5 + Math.random() * 6).toFixed(1)}s`);
    flake.style.setProperty('--delay', `${(-Math.random() * 10).toFixed(1)}s`);
    flake.style.setProperty('--drift', `${Math.round(Math.random() * 40 - 20)}px`);
    box.append(flake);
  }
}

function placeTail(target, info) {
  const tail = target.querySelector('.b-tail') ?? (() => {
    const made = textNode('span',null,'b-tail');
    made.setAttribute('aria-hidden','true');
    target.append(made);
    return made;
  })();
  for (const other of document.querySelectorAll('#bubble-stack .b-tail')) other.hidden = other !== tail;
  tail.hidden = false;
  if (info.direction === 'side') {
    tail.style.left = '';
    tail.style.top = `${Math.min(Math.max(info.tailAt - target.offsetTop - 7, 10), target.offsetHeight - 24)}px`;
  } else {
    tail.style.top = '';
    tail.style.left = `${Math.min(Math.max(info.tailAt - target.offsetLeft - 7, 14), target.offsetWidth - 28)}px`;
  }
}

let typingTimer;
// 알림음: 윈도우 경고음 대신 실로폰처럼 맑은 두 음(솔→도). 이 창에서 만들어 따로 파일이 없습니다.
let audio = null;
function playChime() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const start = audio.currentTime + 0.03;
    const master = audio.createGain();
    master.gain.value = 0.22;
    master.connect(audio.destination);
    [[783.99, 0], [1046.5, 0.16]].forEach(([frequency, delay]) => {
      for (const [ratio, level] of [[1, 1], [4, 0.12]]) {
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.type = 'sine';
        tone.frequency.value = frequency * ratio;
        const at = start + delay;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + (ratio === 1 ? 0.9 : 0.25));
        tone.connect(gain).connect(master);
        tone.start(at);
        tone.stop(at + 1);
      }
    });
  } catch { /* 소리를 낼 수 없는 PC */ }
}
let chimedSession = 0;
window.lessonPanel.chime(playChime);

function renderBubble(previous, newSession) {
  const stack = el('bubble-stack');
  const info = view.bubble ?? { direction:'up', align:'end', tail:'down', tailAt:300 };
  const root = document.documentElement;
  root.dataset.bdir = info.direction;
  root.dataset.balign = info.align;
  root.dataset.btail = info.tail;
  const pick = view.today;
  // 그날 처음 켜졌을 때는 인사 대신 '선생님의 한 마디'
  const greet = el('b-greet');
  greet.classList.toggle('word-bubble', Boolean(view.word));
  if (view.word) {
    greet.replaceChildren(textNode('small','선생님의 한 마디','word-cap'), document.createTextNode(view.word.text));
  } else greet.textContent = view.snowDay ? `${view.greeting} 밖에 눈이 와요!` : view.greeting;
  el('b-line').textContent = view.notice || (pick ? phrase(pick) : view.word ? `${view.greeting} 오늘 쓸 자료를 찾아볼까요?` : '오늘 쓸 자료를 찾아볼까요?');
  if (view.chime && view.chime !== chimedSession) { chimedSession = view.chime; playChime(); }
  // 새 버전 말풍선: 설치 · 나중에
  const ask = view.updateAsk;
  if (ask) {
    greet.classList.remove('word-bubble');
    greet.textContent = `새 버전 ${ask.version}이 나왔어요. 설치할까요?`;
    el('b-line').textContent = [...ask.notes.filter(Boolean).map((note) => `• ${note}`), '설치를 누르면 1~2분 뒤 저절로 다시 켜져요.'].join('\n');
  }
  el('b-line').classList.toggle('notes', Boolean(ask));
  const plain = Boolean(ask || view.updating);
  el('b-card').hidden = !pick || plain;
  if (pick) {
    if (pick.id !== previous?.today?.id) el('b-art').replaceChildren(thumbnail(pick));
    const { tags, rest } = splitPrefix(pick.title);
    el('b-tags').replaceChildren(...tags.map((tag) => textNode('span',tag,'tag-pill')));
    el('b-title').textContent = rest;
    const fits = view.myGrade && (pick.grades?.includes(view.myGrade) || pick.levels?.includes(levelCodes[view.myGrade])) ? `${gradeName(view.myGrade)}에 잘 맞아요` : '';
    el('b-meta').textContent = [kindNames[kindOf(pick)], pick.duration, fits].filter(Boolean).join(' · ');
    el('b-card').setAttribute('aria-label',`${pick.title} 열기`);
    el('b-open').textContent = openLabel(pick);
  }
  el('b-open').hidden = !(pick || ask) || view.updating;
  if (ask) el('b-open').textContent = '지금 설치';
  el('b-share').hidden = !pick || plain;
  el('b-next').hidden = plain || (view.pickCount ?? 0) < 2;
  el('b-action').hidden = !(view.bubbleAction || ask);
  el('b-action').textContent = ask ? '나중에' : view.bubbleAction?.label ?? '';
  el('b-snooze').hidden = plain;
  el('b-chips').hidden = Boolean(view.updating);
  el('b-snow').hidden = !view.snow;
  if (view.snow) fillSnow(el('b-snow'));
  // 꼬리는 로고에 가장 가까운 말풍선에 붙입니다: 위로 쌓이면 카드, 아래·옆이면 첫인사.
  const target = info.direction === 'up' && pick && !plain ? el('b-card') : el('b-greet');
  requestAnimationFrame(() => {
    placeTail(target, info);
    window.lessonPanel.command('size', Math.ceil(el('b-inner').offsetHeight + 16));
  });
  if (newSession) {
    // 시안 ⑤: 입력 중 점 → 말풍선 차례로 → 답장 단추 차례로
    clearTimeout(typingTimer);
    stack.classList.remove('reveal');
    stack.classList.add('typing-now');
    typingTimer = setTimeout(() => {
      stack.classList.remove('typing-now');
      void stack.offsetWidth;
      stack.classList.add('reveal');
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420);
  }
}

function replyText(count) {
  const words = query.value.trim();
  if (words) return count ? `‘${words}’ 자료를 ${count}개 찾았어요.` : `‘${words}’ 자료는 아직 없어요. 다른 낱말로 찾아볼까요?`;
  if (view.group === 'week') return count ? `이번 주에 쓸 자료 ${count}개를 골랐어요.` : '이번 주에 맞춘 자료가 아직 없어요.';
  if (view.group === 'recent') return count ? `최근에 연 자료 ${count}개예요.` : '아직 연 자료가 없어요.';
  if (view.group === 'basket') return count ? `수업 바구니에 담은 자료 ${count}개예요.` : '바구니가 비어 있어요. 자료 옆 바구니를 눌러 수업 날짜에 담아 보세요.';
  if (view.group === 'alerts') return count ? `오늘 말풍선으로 알려 드린 자료 ${count}개예요.` : '오늘은 아직 알려 드린 자료가 없어요.';
  if (view.group === 'favorites') return count ? `즐겨찾기한 자료 ${count}개예요.` : '아직 즐겨찾기가 없어요. 자료 옆 ☆를 눌러 보세요.';
  if (view.group === 'date' && view.lessonDate) {
    const [, month, day] = view.lessonDate.split('-').map(Number);
    return `${month}월 ${day}일 수업에 맞는 자료 ${count}개예요.`;
  }
  if (view.group === 'all') return `전체 자료 ${count}개예요. 위 칸에 낱말을 적어 찾아보세요.`;
  return `${titles[view.group] ?? '자료'} ${count}개를 모았어요.`;
}

function applyView(next) {
  const previous = view;
  // 목록이 그대로면 앱이 null을 보냅니다 — 가지고 있던 목록을 그대로 씁니다.
  if (next.items === null) next.items = previous?.items ?? [];
  view = next;
  const listing = view.mode === 'list';
  const menu = view.mode === 'menu';
  const bubble = view.mode === 'bubble';
  const newSession = !previous || view.session !== previous.session;
  const differentView = newSession || previous.mode !== view.mode || previous.group !== view.group;
  const changedDate = view.group === 'date' && view.lessonDate !== previous?.lessonDate;
  document.documentElement.dataset.theme = view.theme;
  document.querySelector('.panel').hidden = bubble;
  el('bubble-stack').hidden = !bubble;
  if (bubble) {
    renderBubble(previous, newSession || previous?.mode !== 'bubble');
    return;
  }
  // 시안 ②: 메뉴 첫 말풍선과 날씨
  el('greet-row').hidden = !menu;
  el('greet-text').textContent = view.snowDay ? '눈 오는 날이네요! 무엇을 찾아 드릴까요?' : '무엇을 찾아 드릴까요?';
  el('weather').hidden = !view.weather;
  el('weather').textContent = view.weather?.text ?? '';
  el('snow').hidden = !view.snow;
  if (view.snow) fillSnow(el('snow'));
  el('you').textContent = view.group === 'all' && query.value.trim() ? `‘${query.value.trim()}’ 찾아 줘` : (titles[view.group] ?? '자료');
  document.documentElement.dataset.side = view.side;
  document.documentElement.dataset.mode = view.mode;
  document.querySelector('.panel').style.setProperty('--arrow',`${view.arrow}px`);
  el('expanded').hidden = !listing;
  el('back').hidden = !listing;
  el('quick').hidden = !menu;
  el('today').hidden = listing;
  el('expand').hidden = !bubble;
  el('expand').textContent = view.bubbleAction?.label ?? '메뉴';
  // 선생님의 한 마디(하루에 하나)
  el('word').hidden = !menu || !view.word;
  if (view.word) {
    el('word-text').textContent = view.word.text;
    el('word-reason').textContent = view.word.reason ? ` · ${view.word.reason}` : '';
  }
  // 7·10번: 메뉴 위 알림 줄 — 오늘 바구니, 다가오는 기념일
  el('basket-line').hidden = !menu || !view.basketToday;
  el('basket-line').textContent = view.basketToday ? `오늘 수업 바구니 ${view.basketToday}개 ›` : '';
  const upcoming = view.upcoming;
  el('upcoming-line').hidden = !menu || !upcoming?.count;
  el('upcoming-line').textContent = upcoming ? `${upcoming.label} ${upcoming.days ? `D-${upcoming.days}` : '오늘'} · 자료 ${upcoming.count}개 ›` : '';
  // 4번: 새 학기·학년 마무리 시기에만 나오는 한 줄
  el('newterm-line').hidden = !menu || !view.newTerm;
  el('newterm-line').textContent = view.newTerm ? `${view.newTerm.label} 자료 ${view.newTerm.count}개 ›` : '';
  // 1.7 첫 화면: 새 자료 한 줄(가장 많이 올라온 곳으로)
  const newest = ['blog','youtube','tools','songs'].map((key) => [key, view.counts?.[key] ?? 0]).sort((a,b) => b[1]-a[1])[0];
  el('fresh-line').hidden = !menu || !view.newTotal;
  el('fresh-line').dataset.group = newest?.[0] ?? 'blog';
  el('fresh-line').textContent = view.newTotal ? `새로 올라온 자료 ${view.newTotal}개 ›` : '';
  renderMorePicks(menu);
  renderToast();
  el('alerts-line').hidden = !menu || !view.alertCount;
  el('alerts-line').textContent = view.alertCount ? `🔔 오늘 알림 ${view.alertCount}개 다시 보기 ›` : '';
  el('info-lines').hidden = !menu || (el('basket-line').hidden && el('fresh-line').hidden && el('upcoming-line').hidden && el('newterm-line').hidden && el('alerts-line').hidden);
  // 10번: 처음 둘러보기
  const tourText = ['오늘 날짜에 맞는 자료를 골라 두었어요. 카드를 누르거나 ▶를 눌러 바로 써 보세요.',
    '자료 옆 바구니를 누르고 수업 날짜를 고르면, 그날 아침에 알려 드려요. (내 자료 → 수업 바구니)',
    "영상 창의 '수업 화면'을 누르면 전자칠판·TV에 크게, 학생용 QR과 타이머가 함께 나와요. 로고를 두 번 누르면 바로 검색!"];
  el('tour').hidden = !menu || !(view.tourStep >= 0 && view.tourStep < 3);
  if (!el('tour').hidden) {
    el('tour-text').textContent = tourText[view.tourStep];
    el('tour-step').textContent = `${view.tourStep + 1} / 3`;
    el('tour-next').textContent = view.tourStep === 2 ? '시작하기' : '다음';
  }
  el('snooze').hidden = !bubble;
  applyMenuLayout(menu);
  el('search-open').querySelector('kbd').textContent = view.shortcut || 'Ctrl+Alt+K';
  el('pick-next').hidden = (view.pickCount ?? 0) < 2;
  const section = sectionOf(view.group);
  for (const button of sectionButtons) button.setAttribute('aria-pressed',String(button.dataset.section === section));
  for (const tab of tabs) tab.hidden = tab.dataset.in !== section;
  purpose.hidden = !listing || view.group !== 'tools';
  // 블로그 분류대로 고르기(블로그 순서, 분류 없는 글은 '기타')
  categoryFilter.hidden = !listing || view.group !== 'blog';
  if (listing && view.group === 'blog' && view.categoryOrder?.length) {
    const counts = new Map();
    for (const item of view.items) counts.set(item.blogCategory, (counts.get(item.blogCategory) ?? 0) + 1);
    const signature = view.categoryOrder.map((name) => `${name}:${counts.get(name) ?? 0}`).join('|');
    if (categoryFilter.dataset.signature !== signature) {
      const keep = categoryFilter.value;
      categoryFilter.replaceChildren(new Option('모든 분류',''), ...view.categoryOrder.filter((name) => counts.get(name))
        .map((name) => new Option(`${name} (${counts.get(name)})`, name)));
      categoryFilter.value = keep;
      categoryFilter.dataset.signature = signature;
    }
  }
  source.hidden = !listing || !['all','date'].includes(view.group);
  el('date-row').hidden = !listing || view.group !== 'date';
  if (view.lessonDate && lessonDate.value !== view.lessonDate) lessonDate.value = view.lessonDate;
  if (listing && view.group === 'date') renderWeek();
  grade.hidden = ['songs','basket','recent','favorites','alerts'].includes(view.group);
  el('song-timer').hidden = !listing || view.group !== 'songs';
  el('timer-minutes').value = String(view.timerMinutes ?? 0);
  el('label').textContent = listing ? (titles[view.group] ?? '자료 찾아보기') : '참쌤스쿨';

  const pick = view.today;
  if (pick?.id !== previous?.today?.id || pick?.title !== previous?.today?.title) {
    el('pick-art').replaceChildren(...(pick ? [thumbnail(pick)] : []));
  }
  const { tags, rest } = splitPrefix(pick?.title ?? '');
  const match = view.notice || (pick ? [pick.timing || pick.topic || '오늘의 추천', ...tags].join(' · ') : '수업에 맞는 자료를 찾아볼까요?');
  el('pick-match').textContent = match;
  el('pick-title').textContent = pick ? `오늘은 ‘${rest}’ 어때요?` : '';
  el('pick-title').title = pick?.title ?? '';
  el('pick-open').hidden = !pick;
  el('pick-share').hidden = !pick;
  el('pick-open').textContent = pick ? buttonText(pick) : '';

  // 편의 17번: 상태는 점 색과 짧은 글로, 자세한 내용은 마우스를 올리면 보입니다.
  const currentCount = view.group === 'all' ? (view.newTotal ?? 0) : (view.counts?.[view.group] ?? 0);
  const status = el('sync-status');
  status.dataset.level = view.statusLevel ?? 'ok';
  status.title = view.status;
  el('sync-text').textContent = currentCount ? `새 자료 ${currentCount}개 · ${view.statusShort}` : view.statusShort;
  el('mark-read').hidden = !currentCount;
  el('refresh').disabled = view.syncing;
  // 큰 탭: 자료에는 새 자료 수, 내 자료에는 오늘 바구니 수
  for (const button of choices) {
    const count = button.dataset.scope === 'res' ? ['blog','youtube','tools','songs'].reduce((sum,key) => sum + (view.counts?.[key] ?? 0),0)
      : button.dataset.scope === 'mine' ? (view.basketToday ?? 0) : 0;
    const strong = button.querySelector('strong');
    const badge = strong.querySelector('.count');
    if (count && !badge) strong.append(textNode('span',String(count),'count'));
    else if (count) badge.textContent = String(count);
    else badge?.remove();
  }
  for (const button of tabs) {
    const scope = button.dataset.tab;
    const count = scope === 'all' ? view.newTotal : scope === 'basket' ? view.basketToday : view.counts?.[scope];
    // 새 자료 개수는 글자 뒤 작은 빨간 숫자로 붙입니다.
    const text = labels.get(button);
    if (button.dataset.count !== String(count ?? 0) || button.firstChild?.textContent !== text) {
      button.replaceChildren(document.createTextNode(text), ...(count ? [textNode('span',String(count),'count')] : []));
      button.dataset.count = String(count ?? 0);
    }
    button.classList.toggle('has-new',Boolean(count));
  }
  if (newSession || differentView) activeTag = '';
  if (newSession) {
    query.value = '';
    // 5번: 처음에 고른 내 학년이 기본
    grade.value = gradeName(view.myGrade);
    purpose.value = '';
    source.value = '';
    categoryFilter.value = '';
    list.scrollTop = 0;
    expandedIds.clear();
  }
  // 메뉴로 돌아갔다가 다른 목록을 열면 앞서 적은 검색어는 지웁니다(탭끼리 옮길 때는 그대로 둠).
  if (listing && !newSession && previous?.mode !== 'list') query.value = '';
  if (typeof view.search === 'string') query.value = view.search;
  if (differentView || changedDate) limit = 48;
  if (listing && (differentView || typeof view.search === 'string' || view.version !== previous?.version
    || view.unreadVersion !== previous?.unreadVersion)) {
    const active = document.activeElement;
    const previousFocus = active?.dataset.item;
    const previousStar = active?.dataset.favorite;
    const previousMore = active?.dataset.more;
    const scrollTop = differentView || changedDate ? 0 : list.scrollTop;
    for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.tab === view.group));
    renderList();
    list.scrollTop = scrollTop;
    if (!differentView) {
      const target = (previousFocus && list.querySelector(`.row[data-item="${CSS.escape(previousFocus)}"]`))
        || (previousStar && list.querySelector(`.row[data-item="${CSS.escape(previousStar)}"]`))
        || (previousMore && list.querySelector(`.row[data-item="${CSS.escape(previousMore)}"]`));
      target?.focus({preventScroll:true});
    }
  }
  if (differentView && menu) popIn([...document.querySelectorAll('#quick button')]);
  if (differentView && listing) popIn([...list.querySelectorAll(':scope > li')].slice(0,14));
  if (pendingThump && Date.now() - pendingThump.time < 800) thump(document.querySelector(pendingThump.selector));
  if (listing && view.focusRequest) list.querySelector(`.row[data-item="${CSS.escape(view.focusRequest)}"]`)?.focus();
  else if (listing && (differentView || typeof view.search === 'string')) {
    const field = view.group === 'date' && typeof view.search !== 'string' ? lessonDate : query;
    field.focus();
    if (field === query) query.setSelectionRange(query.value.length,query.value.length);
  } else if (menu && differentView) (choices.find((button) => button.dataset.group === previous?.group && previous?.mode === 'list') ?? choices[0]).focus();
  // 메뉴는 내용 높이를 재서 창 크기를 맞춥니다. 글꼴을 다 받은 뒤 한 번 더 잽니다.
  if (menu) measureMenu();
}

// 1.7 첫 화면 '오늘': 추천 카드 아래에 다음 추천 두 개를 작은 줄로
function renderMorePicks(menu) {
  const box = el('more-picks');
  const picks = menu ? (view.morePicks ?? []) : [];
  box.hidden = !picks.length || el('today').hidden;
  const signature = picks.map((pick) => pick.id).join('|');
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  box.replaceChildren(...picks.map((pick) => {
    const button = textNode('button',null,'mini-pick');
    button.type = 'button';
    const { rest } = splitPrefix(pick.title);
    const info = textNode('span',null,'mini-info');
    info.append(textNode('strong',rest),textNode('small',[pick.timing || pick.topic, kindNames[kindOf(pick)]].filter(Boolean).join(' · ')));
    button.append(thumbnail(pick),info,textNode('span',actionOf(pick)[0],'action'));
    button.title = `${pick.title} — ${actionOf(pick)[1]}`;
    button.addEventListener('click',() => window.lessonPanel.command('open',pick.id));
    return button;
  }));
}

// 1.3 메뉴 순서·보이기(설정 → 메뉴): 한 마디 · 오늘 추천 · 알림 줄 · 큰 탭 · 검색창
function applyMenuLayout(menu) {
  const parts = { word:el('word'), today:el('today'), lines:el('info-lines'), tabs:document.querySelector('.big-tabs'), search:el('search-open') };
  const layout = view.menuLayout ?? [];
  layout.forEach(({ id, show }, index) => {
    const node = parts[id];
    if (!node) return;
    node.style.order = String(10 + index * 2);
    if (menu && !show) node.hidden = true;
  });
  // 처음 둘러보기는 오늘 추천 카드 바로 아래
  const today = layout.findIndex(({ id }) => id === 'today');
  el('tour').style.order = String(11 + Math.max(0, today) * 2);
  if (menu) document.querySelector('.big-tabs').hidden = !(layout.find(({ id }) => id === 'tabs')?.show ?? true);
  if (menu) el('search-open').hidden = !(layout.find(({ id }) => id === 'search')?.show ?? true);
}

function measureMenu() {
  const send = () => requestAnimationFrame(() => {
    if (view?.mode !== 'menu') return;
    const panel = document.querySelector('.panel');
    window.lessonPanel.command('size', Math.ceil(panel.getBoundingClientRect().height));
  });
  send();
  document.fonts?.ready.then(send);
}

for (const button of [...tabs,...choices]) {
  button.addEventListener('click',() => { thump(button); window.lessonPanel.command('browse',button.dataset.tab ?? button.dataset.group); });
}
for (const button of sectionButtons) {
  button.addEventListener('click',() => {
    thump(button);
    const section = button.dataset.section;
    if (sectionOf(view?.group) !== section) window.lessonPanel.command('browse',sections[section][0]);
  });
}
for (const control of [query,grade,purpose,source,categoryFilter]) {
  control.addEventListener(control === query ? 'input' : 'change',() => { limit = 48; renderList(); list.scrollTop = 0; });
}
for (const chip of document.querySelectorAll('[data-shift]')) {
  chip.addEventListener('click',() => {
    thump(chip);
    const target = shiftedDate(chip.dataset.shift);
    window.lessonPanel.command('date',target === view.date ? '' : target);
  });
}
el('timer-minutes').addEventListener('change',(event) => window.lessonPanel.command('timer',Number(event.target.value)));
lessonDate.addEventListener('change',() => {
  if (lessonDate.value) window.lessonPanel.command('date',lessonDate.value === view?.date ? '' : lessonDate.value);
  else lessonDate.value = view?.lessonDate ?? '';
});
el('mark-read').addEventListener('click',() => window.lessonPanel.command('read'));
el('close').addEventListener('click',() => window.lessonPanel.command('close'));
el('back').addEventListener('click',() => window.lessonPanel.command('back'));
el('expand').addEventListener('click',() => {
  if (view?.bubbleAction?.group) window.lessonPanel.command('browse',view.bubbleAction.group);
  else window.lessonPanel.command('expand');
});
el('basket-line').addEventListener('click',() => window.lessonPanel.command('browse','basket'));
el('upcoming-line').addEventListener('click',() => window.lessonPanel.command('upcoming'));
el('newterm-line').addEventListener('click',() => window.lessonPanel.command('browse','newterm'));
el('tour-next').addEventListener('click',() => window.lessonPanel.command('tour','next'));
el('tour-skip').addEventListener('click',() => window.lessonPanel.command('tour','done'));
el('basket-qr').addEventListener('click',() => window.lessonPanel.command('shareBasket',view?.date ?? ''));
el('basket-play').addEventListener('click',() => window.lessonPanel.command('playBasket',view?.date ?? ''));
el('alerts-line').addEventListener('click',() => window.lessonPanel.command('browse','alerts'));
el('fresh-line').addEventListener('click',(event) => window.lessonPanel.command('browse',event.currentTarget.dataset.group || 'blog'));
el('undo-button').addEventListener('click',() => { el('undo-toast').hidden = true; window.lessonPanel.command('undo'); });
el('undo-close').addEventListener('click',() => { el('undo-toast').hidden = true; });
el('search-open').addEventListener('click',() => window.lessonPanel.command('search',''));
el('refresh').addEventListener('click',() => window.lessonPanel.command('refresh'));
el('snooze').addEventListener('click',() => window.lessonPanel.command('snooze'));
el('pick-next').addEventListener('click',() => window.lessonPanel.command('next-pick'));
el('pick-share').addEventListener('click',() => { if (view?.today) window.lessonPanel.command('share',view.today.id); });
el('pick-open').addEventListener('click',() => { if (view?.today) window.lessonPanel.command('open',view.today.id); });


// 편의 5번: 키보드만으로 고르기 — ↑↓ 이동, Enter 열기, F 즐겨찾기, Q 공유, →/← 미리보기
function moveFocus(step) {
  const rows = [...list.querySelectorAll('.row')];
  if (!rows.length) return;
  const current = rows.indexOf(document.activeElement?.closest('.row-line')?.querySelector('.row'));
  const next = current < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, current + step));
  if (current === 0 && step < 0) { query.focus(); return; }
  rows[next].focus();
  rows[next].scrollIntoView({block:'nearest'});
}

window.addEventListener('keydown',(event) => {
  if (event.isComposing) return;
  const active = document.activeElement;
  const typing = active?.matches?.('input, select, textarea');
  if (event.key === 'Escape' && document.querySelector('.row-menu:not([hidden])')) {
    event.preventDefault();
    const line = document.querySelector('.row-menu:not([hidden])').closest('li');
    closeRowMenus();
    line?.querySelector('.dots')?.focus();
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    window.lessonPanel.command(view?.mode === 'list' ? 'back' : 'close');
    return;
  }
  if (view?.mode === 'list') {
    if (event.key === 'ArrowDown' && (active === query || active?.closest('#list'))) { event.preventDefault(); moveFocus(1); return; }
    if (event.key === 'ArrowUp' && active?.closest('#list')) { event.preventDefault(); moveFocus(-1); return; }
    const line = active?.closest('.row-line');
    if (line && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const key = event.key.toLowerCase();
      // ⋯ 안의 단추도 같은 줄(li) 안에 있어요.
      const item = line.closest('li');
      if (key === 'f') { event.preventDefault(); item.querySelector('.star')?.click(); return; }
      if (key === 'q') { event.preventDefault(); item.querySelector('.share')?.click(); return; }
      if (key === 'b') { event.preventDefault(); item.querySelector('.basket')?.click(); return; }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const more = item.querySelector('.more');
        if ((more.getAttribute('aria-expanded') === 'true') !== (event.key === 'ArrowRight')) more.click();
        event.preventDefault();
        return;
      }
    }
  }
  // 편의 4번: 패널에서 글자를 바로 치면 검색으로 갑니다. '/'는 언제나 검색창.
  if (typing || event.ctrlKey || event.altKey || event.metaKey) return;
  const printable = event.key === 'Process' || (event.key.length === 1 && event.key !== ' ');
  if (!printable) return;
  if (view?.mode === 'list') {
    if (event.key === '/') event.preventDefault();
    query.focus();
  } else if (view) {
    event.preventDefault();
    window.lessonPanel.command('search', event.key.length === 1 && event.key !== '/' ? event.key : '');
  }
});
el('b-card').addEventListener('click',() => { if (view?.today) window.lessonPanel.command('open',view.today.id); });
el('b-open').addEventListener('click',() => {
  if (view?.updateAsk) window.lessonPanel.command('update-install');
  else if (view?.today) window.lessonPanel.command('open',view.today.id);
});
el('b-next').addEventListener('click',() => window.lessonPanel.command('next-pick'));
el('b-share').addEventListener('click',() => { if (view?.today) window.lessonPanel.command('share',view.today.id); });
el('b-snooze').addEventListener('click',() => window.lessonPanel.command('snooze'));
el('b-action').addEventListener('click',() => {
  if (view?.updateAsk) window.lessonPanel.command('update-later');
  else if (view?.bubbleAction?.group) window.lessonPanel.command('browse',view.bubbleAction.group);
  else window.lessonPanel.command('expand');
});
window.lessonPanel.receive(applyView);
window.lessonPanel.command('ready');
