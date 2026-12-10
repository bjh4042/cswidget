const korea = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const moon = new Intl.DateTimeFormat('en-u-ca-dangi', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const dayMs = 86400000;
const lunarCache = new Map();

function parts(format, date) {
  return Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, value]));
}

export function koreaDate(now = new Date()) {
  const { year, month, day } = parts(korea, now);
  return `${year}-${month}-${day}`;
}

function lunarDay(year, month, day) {
  const key = `${year}-${month}-${day}`;
  if (!lunarCache.has(key)) {
    const end = Date.UTC(year + 1, 0, 1);
    let match = null;
    for (let time = Date.UTC(year, 0, 1); time < end; time += dayMs) {
      const date = parts(moon, new Date(time));
      if (date.month === String(month) && Number(date.day) === day) {
        match = time;
        break;
      }
    }
    lunarCache.set(key, match);
  }
  return lunarCache.get(key);
}

export function seasonal(item, iso) {
  const [year, month] = iso.split('-').map(Number);
  if (item.year && item.year !== year) return null;
  if (item.date || item.lunar) {
    const dates = [year - 1, year, year + 1].map((eventYear) => {
      if (item.lunar) return lunarDay(eventYear, ...item.lunar);
      return Date.UTC(eventYear, item.date[0] - 1, item.date[1]);
    }).filter((date) => date !== null);
    const time = Date.parse(iso);
    for (const date of dates) {
      const delta = (date - time) / dayMs;
      if (delta < -(item.tail ?? 2) || delta > (item.lead ?? 14)) continue;
      return { score: 100 - Math.abs(delta) + (delta >= 0 ? 12 : 0), label: delta === 0 ? '오늘' : delta > 0 ? `D−${delta}` : `D+${-delta}` };
    }
  }
  if (item.months?.includes(month)) return { score: item.year ? 65 : 52, label: `${month}월 추천` };
  return null;
}

export function rank(items, iso) {
  return items.map((item) => ({ item, timing: seasonal(item, iso) }))
    .sort((a, b) => (b.timing?.score ?? 0) - (a.timing?.score ?? 0)
      || (a.timing && b.timing ? (b.item.published ?? 0) - (a.item.published ?? 0) : 0));
}
