const test = require('node:test');
const assert = require('node:assert');
const { parseMaterials } = require('../materials.cjs');
const { searchRegions, currentWeather, describe } = require('../weather.cjs');

const html = `
<div class="contents_style">
<figure class="fileblock" data-ke-align="alignCenter"><a href="https://blog.kakaocdn.net/dna/B7f6L/dJMcaa1Oc5l/AAAA/%EC%83%9D%ED%95%84%ED%92%88.pdf?credential=x&amp;expires=1798729199&amp;signature=a%3D&amp;attach=1&amp;knm=tfile.pdf" class="">
<div class="image"></div><div class="desc"><div class="filename"><span class="name">생필품_왓츠인마이에코 11월호.pdf</span></div><div class="size">1.86MB</div></div></a></figure>
<p><a href="https://canva.link/7iw71ez0bnfhsfv" target="_blank">https://canva.link/7iw71ez0bnfhsfv</a></p>
<figure data-ke-type="opengraph"><a href="https://canva.link/7iw71ez0bnfhsfv"><div class="og-text"><p class="og-title">참쌤 에듀박스 _ 학급 신문 양식</p></div></a></figure>
<a href="https://www.youtube.com/@chamssaem">유튜브</a>
<a href="http://blog.kakaocdn.net/dna/x/y.pdf?attach=1">평문 링크</a>
<a href="https://blog.kakaocdn.net/dna/x/img.png">그림</a>
</div>`;

test('블로그 글에서 첨부파일과 자료 링크만 뽑음', () => {
  const list = parseMaterials(html);
  assert.equal(list.length, 2);
  assert.deepEqual({ ...list[0], url:undefined }, { kind:'file', name:'생필품_왓츠인마이에코 11월호.pdf', ext:'pdf', size:'1.86MB', url:undefined });
  assert.ok(list[0].url.includes('attach=1') && !list[0].url.includes('&amp;'));
  assert.equal(list[1].kind, 'link');
  assert.equal(list[1].name, '참쌤 에듀박스 _ 학급 신문 양식');
  assert.equal(list[1].detail, '캔바 템플릿');
});

test('날씨: 지역 검색과 눈 판정', async () => {
  const fetcher = (body) => async (url) => ({ ok:true, json:async () => body(url) });
  // 앱에 든 시·군 목록에 없는 작은 지명만 인터넷으로 찾습니다.
  const remote = await searchRegions(fetcher(() => ({ results:[{ name:'장승포동', admin2:'거제시', admin1:'경상남도', latitude:34.86583, longitude:128.72111 }] })), '장승포');
  assert.deepEqual(remote[0], { label:'장승포동, 거제시', detail:'거제시 · 경상남도', lat:34.87, lon:128.72 });
  const regions = await searchRegions(async () => { throw new Error('인터넷 없음'); }, '거제');
  assert.equal(regions[0].label, '거제시, 경상남도');
  assert.deepEqual(await searchRegions(async () => { throw new Error('x'); }, '없는곳', { localOnly:true }), []);
  let asked = '';
  const snow = await currentWeather(fetcher((url) => { asked = url; return { current:{ weather_code:73, temperature_2m:-1.4, snowfall:0.3 } }; }), regions[0]);
  assert.equal(snow.snowing, true);
  assert.equal(snow.temp, -1);
  assert.match(asked, /latitude=34\.88&longitude=128\.62/);
  const clear = await currentWeather(fetcher(() => ({ current:{ weather_code:0, temperature_2m:5, snowfall:0 } })), regions[0]);
  assert.equal(clear.snowing, false);
  assert.equal(describe(61), '비');
  await assert.rejects(currentWeather(fetcher(() => ({})), null));
});

test('자료 링크: 본문에 걸린 다른 사이트(네이버 블로그·비바샘·연수 등)도 담고, 유튜브·저작권 표시·본문 밖 링크는 뺀다', () => {
  const page = `
  <div class="sidebar"><a href="https://www.instagram.com/chamssaem">인스타</a><a href="https://drive.google.com/drive/folders/SIDEBAR">옆 메뉴 드라이브</a></div>
  <div class="tt_article_useless_p_margin contents_style">
    <p><a href="https://youtu.be/g7QnFN6GCnQ">https://youtu.be/g7QnFN6GCnQ</a></p>
    <p><a href="https://drive.google.com/drive/folders/12IrfQO?usp=sharing">https://drive.google.com/drive/folders/12IrfQO?usp=sharing</a></p>
    <figure data-ke-type="opengraph"><a href="https://drive.google.com/drive/folders/12IrfQO?usp=sharing"><div class="og-text"><p class="og-title">산타 우체통과 마니또(7기 박수빈) - Google Drive</p><p class="og-desc">이 브라우저 버전은 더 이상 지원되지 않습니다. 지원되는 브라우저로 업그레이드하세요.</p><p class="og-host">drive.google.com</p></div></a></figure>
    <p><a href="https://m.blog.naver.com/edu_boxc/224020527670">https:/blog.naver.com/edu_boxc/224020527670</a></p>
    <p><a href="https://samboard.vivasam.com/studentEntry/?brdId=brd-0RPWNBXA7S12Q">샘보드 참여하기</a></p>
    <p><a href="https://teacher.i-scream.co.kr/mobile/course/crs/creditView.do?crsCode=7364#tabHead2">연수 바로가기</a></p>
    <p><a href="https://example-school.kr/board/123">학교 누리집 자료실</a></p>
    <p><a href="https://chamssaem.com/516000">지난 글</a><a href="https://chamssaem.com/tag/크리스마스">#크리스마스</a></p>
  </div>
  <div class="container_postbtn #post_button_group"><a href="https://creativecommons.org/licenses/by/4.0/deed.ko">저작자표시</a></div>
  <div class="another_category"><a href="https://padlet.com/other/post">다른 글의 패들렛</a></div>`;
  const list = parseMaterials(page);
  assert.deepEqual(list.map(({ name, detail }) => `${name} | ${detail}`), [
    '산타 우체통과 마니또(7기 박수빈) - Google Drive | 구글 드라이브 자료',
    '네이버 블로그 | 네이버 블로그',
    '샘보드 참여하기 | 비바샘',
    '연수 바로가기 | 아이스크림',
    '학교 누리집 자료실 | 바로가기 · example-school.kr'
  ]);
  assert.equal(list.more, 0);
  assert.ok(list.every(({ kind, url }) => kind === 'link' && url.startsWith('https://')));
});

test('자료가 아주 많은 글: 파일은 40개까지, 링크는 파일이 많아도 빠지지 않는다', () => {
  const file = (n) => `<figure class="fileblock"><a href="https://blog.kakaocdn.net/dna/a/b${n}/AAAA/f${n}.pptx?attach=1"><span class="name">PPT_${n}차시.pptx</span><div class="size">1.2MB</div></a></figure>`;
  const page = `<div class="contents_style">${Array.from({ length:130 }, (_, n) => file(n + 1)).join('')}
    <p><a href="https://drive.google.com/drive/folders/1ZkYBx?usp=sharing">[배포용] 6학년 표현 PPT</a></p></div><div class="container_postbtn"></div>`;
  const list = parseMaterials(page);
  assert.equal(list.filter(({ kind }) => kind === 'file').length, 40);
  assert.equal(list.at(-1).name, '[배포용] 6학년 표현 PPT');
  assert.equal(list.more, 90);
});

test('본문 범위를 못 찾은 글은 잘 아는 자료 사이트만 담는다', () => {
  const list = parseMaterials('<a href="https://canva.link/abc">캔바</a><a href="https://unknown.example.com/x">모르는 곳</a>');
  assert.deepEqual(list.map(({ name }) => name), ['캔바']);
});
