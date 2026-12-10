const schoolHour = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hourCycle:'h23'});
const preferences = {
  F7pw50ncrvQ:{title:'자습 시간에 집중하는 음악',topic:'자습·집중'},
  OaocvCAX9Qs:{title:'수업 전 마음을 가라앉히는 음악',topic:'수업 준비'},
  g0adfcr63uE:{title:'아침활동에 어울리는 밝은 음악',topic:'아침활동'},
  OaU0honB4y0:{title:'월요일 아침에 듣는 차분한 음악',topic:'월요일 아침'}
};
export function songSlot(now = new Date()) {
  return Number(schoolHour.format(now)) < 10 ? 'morning' : 'class';
}

export function songMenu(records, date, slot, playlist) {
  const songCards = records.map((record) => {
    const advice = preferences[record.id];
    return {
      id:`song-${record.id}`, title:advice?.title ?? record.title, originalTitle:record.title,
      topic:advice?.topic ?? '음악 감상', subject:'음악', category:'노래', origin:'차곡차곡',
      grades:[], video:record.id, duration:record.duration, song:true, source:`https://www.youtube.com/playlist?list=${playlist}`
    };
  });
  const monday = new Date(date).getUTCDay() === 1;
  const preferred = slot === 'morning' ? (monday ? 'OaU0honB4y0' : 'g0adfcr63uE') : 'F7pw50ncrvQ';
  const recommended = songCards.find((item) => item.video === preferred) ?? songCards[0];
  const full = {
    id:'chagok-playlist', title:'차곡차곡 전체 재생목록', topic:'연속 재생', subject:'음악', origin:'차곡차곡',
    grades:[], playlist, song:true, category:'노래', source:`https://www.youtube.com/playlist?list=${playlist}`,
    thumbnail:recommended ? `https://i.ytimg.com/vi/${recommended.video}/mqdefault.jpg` : undefined
  };
  return [...(recommended ? [{ ...recommended, timing:'오늘 추천' }] : []),
    full,...songCards.filter((item) => item !== recommended)];
}
