import { seasonal } from './recommend.js';

const eventTimings = [
  [/독도/, '독도의 날', {date:[10,25],lead:14,tail:3}],
  [/한글날/, '한글날', {date:[10,9]}],
  [/크리스마스|성탄/, '크리스마스', {date:[12,25],lead:21}],
  [/어린이날/, '어린이날', {date:[5,5]}],
  [/추석/, '추석', {lunar:[8,15]}],
  [/설날/, '설날', {lunar:[1,1]}]
];
const gradeNumbers = [1,2,3,4,5,6];

function elementaryGrades(label) {
  if (/^\s*(?:중학교|고등학교|중등|고등|유치원)/.test(label)) return [];
  if (label.replace(/\s/g,'').includes('전학년')) return gradeNumbers;
  const range = /([1-6])\s*[-~–]\s*([1-6])\s*학년/.exec(label);
  if (range) return gradeNumbers.filter((grade) => grade >= Number(range[1]) && grade <= Number(range[2]));
  return [...new Set([...label.matchAll(/([1-6])(?=\s*(?:학년|[,·]))/g)].map((match) => Number(match[1])))];
}

export function appCards(records, date) {
  const day = Math.floor(Date.parse(date) / 86400000);
  return records.map((record,index) => {
    const event = eventTimings.find(([pattern]) => pattern.test(record.title));
    const timing = event && seasonal(event[2], date);
    const rotation = ((index - day) % records.length + records.length) % records.length;
    const grades = elementaryGrades(record.grade);
    return {
      ...record, id:`tool-${record.id}`, source:record.url, app:true,
      origin:'참코딩', subject:record.subjects.join(' · '), grades, topic:event?.[1] ?? record.category,
      timing:timing?.label, priority:(timing?.score ?? 0) + (grades.length ? 8 : 0),
      rotation
    };
  }).sort((a,b) => b.priority - a.priority || a.rotation - b.rotation)
    .map(({priority,rotation,...item}) => item);
}
