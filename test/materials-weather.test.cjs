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
