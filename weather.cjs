// 날씨: 처음 안내에서 고른 학교 지역의 날씨를 Open-Meteo(키가 필요 없는 공개 날씨 서비스)에서 받습니다.
// 보내는 값은 지역 좌표(소수 둘째 자리, 약 1km 단위)뿐이고, 이름이나 IP를 따로 보내지 않습니다.
const { findRegions } = require('./regions-kr.cjs');
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

const labels = [
  [[0], '맑음'], [[1, 2], '구름 조금'], [[3], '흐림'], [[45, 48], '안개'],
  [[51, 53, 55, 56, 57], '이슬비'], [[61, 63, 65, 66, 67], '비'], [[71, 73, 75, 77], '눈'],
  [[80, 81, 82], '소나기'], [[85, 86], '눈 소나기'], [[95, 96, 99], '천둥 번개']
];

function describe(code) {
  return labels.find(([codes]) => codes.includes(code))?.[1] ?? '날씨';
}

const round = (value) => Math.round(Number(value) * 100) / 100;

function validRegion(region) {
  return Boolean(region && typeof region.label === 'string' && region.label.length <= 60
    && Number.isFinite(region.lat) && Math.abs(region.lat) <= 90 && Number.isFinite(region.lon) && Math.abs(region.lon) <= 180);
}

// 먼저 앱에 든 전국 시·군 목록에서 찾고(인터넷 없이, 한 글자·초성·'충남 천안'도 됨),
// 없을 때만 Open-Meteo 지명 검색으로 읍·면 같은 작은 지명을 찾습니다.
async function searchRegions(fetcher, query, { localOnly = false } = {}) {
  const name = String(query ?? '').trim().slice(0, 30);
  if (!name) return [];
  const local = findRegions(name);
  if (local.length || localOnly) return local;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=ko&format=json&countryCode=KR`;
  const response = await fetcher(url, { signal:AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const seen = new Set();
  return (data?.results ?? []).map((place) => {
    const parts = [place.name, place.admin2, place.admin1].filter((part, index, all) => part && all.indexOf(part) === index);
    return { label:parts.slice(0, 2).join(', ').slice(0, 60), detail:parts.slice(1).join(' · '), lat:round(place.latitude), lon:round(place.longitude) };
  }).filter((region) => validRegion(region) && !seen.has(region.label) && seen.add(region.label));
}

async function currentWeather(fetcher, region) {
  if (!validRegion(region)) throw new Error('No region');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${round(region.lat)}&longitude=${round(region.lon)}`
    + '&current=temperature_2m,weather_code,snowfall&timezone=Asia%2FSeoul';
  const response = await fetcher(url, { signal:AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const current = (await response.json())?.current;
  const code = Number(current?.weather_code);
  if (!Number.isFinite(code)) throw new Error('Invalid weather data');
  const temp = Number(current.temperature_2m);
  const snowfall = Number(current.snowfall);
  return {
    code, label:describe(code), temp:Number.isFinite(temp) ? Math.round(temp) : null,
    snowing:SNOW_CODES.has(code) || (Number.isFinite(snowfall) && snowfall > 0), checked:Date.now()
  };
}

module.exports = { searchRegions, currentWeather, describe, validRegion, SNOW_CODES };
