import items from '../data/cs-paper-practice.json';
import { getOfficialExamSchedule, DHSE_EXAM_CYCLES } from '../data/dhse-exam-timetables.js';
import { calculateDaysBetween } from '../engine/planner.js';

const boardPaper = 'https://www.educationobserver.com/forum/attachment.php?aid=71240';
const boardKey = 'https://drive.google.com/file/d/1i6NDLa4zZm-KmFsg1tTt59jgXpGxLhbT/view';
const mock = 'https://www.hsslive.in/2026/11/plusone-cs-question-builder.html';

export function getCsPaperPractice({ grade, stream, today, target, cycle, term = 3 } = {}) {
  if (stream !== 'cs' || !['+1', '+2'].includes(grade) || !target) return null;
  const paper = DHSE_EXAM_CYCLES[cycle] && !DHSE_EXAM_CYCLES[cycle].isTentativeSubjectOrder
    ? getOfficialExamSchedule({ grade, stream, examCycle: cycle, includeLanguages: false })
      .find(event => event.subjects.includes('Computer Science'))
    : undefined;
  if (paper && paper.date < today) return null;
  const deadline = paper && paper.date < target ? paper.date : target;
  const days = calculateDaysBetween(today, deadline);
  if (!Number.isFinite(days) || days < 0) return null;
  const scope = Number(term) || 3;
  return { grade, days, paperDate: paper?.date, target, scope, short: days <= 7 };
}

export function renderCsPaperPractice(root, config) {
  if (!root) return;
  root.replaceChildren();
  root.hidden = !config;
  if (!config) return;
  const { grade, days, short, paperDate, target, scope } = config;
  const label = grade === '+1' ? 'Plus One' : 'Plus Two';
  const add = (tag, value, parent = root, className = '') => {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = className;
    parent.append(node);
    return node;
  };
  function link(label, url, parent) {
    const anchor = add('a', label, parent, 'font-semibold underline underline-offset-2');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  add('h2', `${label} Computer Science · ${short ? 'Start with practice' : 'Question papers'}`, root, 'font-serif text-lg font-bold');
  add('p', `${days === 0 ? 'Today' : `${days} ${days === 1 ? 'day' : 'days'} left`}${paperDate ? ` · CS paper ${paperDate}` : ` · Study target ${target}`}`);
  const details = add('details', '', root, 'space-y-2');
  details.open = short;
  add('summary', 'Choose practice time', details, 'cursor-pointer font-semibold');
  const controls = add('div', '', details, 'flex flex-wrap items-center gap-2');
  const time = add('label', 'Minutes available ', controls);
  const input = add('input', '', time, 'ml-1 min-h-[44px] w-24 rounded-lg border px-2');
  Object.assign(input, { type: 'number', min: '1', max: '1440', step: '1', required: true, value: days <= 3 ? '15' : short ? '30' : '60' });
  const body = add('div', '', details, 'space-y-3');
  const pool = items.filter(entry => entry.grade === grade && entry.term <= scope);
  const eligible = [...pool].sort((a, b) => (b.practice.marks || 0) - (a.practice.marks || 0));
  function update() {
    body.replaceChildren();
    if (!input.validity.valid) {
      add('p', 'Enter a whole number from 1 to 1,440.', body);
      return;
    }
    const minutes = input.valueAsNumber;
    if (minutes >= 135 && grade === '+2' && scope === 3) {
      add('p', 'Try the full March 2026 board paper. Allow 15 minutes to read and 120 minutes to write. Use the key afterward.', body);
      link('Open March 2026 paper (SY-230)', boardPaper, add('div', '', body));
      const keys = add('details', '', body);
      add('summary', 'Check the paper after attempting it', keys);
      link('Open matching answer key', boardKey, keys);
      return;
    }
    const chosen = [];
    let remaining = minutes;
    const covered = new Set();
    for (const entry of eligible) {
      if (covered.has(entry.chapterNumber) || entry.practice.minutes > remaining) continue;
      chosen.push(entry);
      covered.add(entry.chapterNumber);
      remaining -= entry.practice.minutes;
    }
    if (!chosen.length) add('p', 'Allow at least a few minutes to answer one question and check it.', body);
    else add('p', `${chosen.length} questions · about ${minutes - remaining} min. Answer first, then check your work.`, body);
    for (const { practice, title } of chosen) {
      const question = add('div', '', body, 'space-y-1 border-t pt-2');
      add('h3', title, question, 'font-semibold');
      add('p', practice.question, question, 'whitespace-pre-wrap');
      if (practice.reference) add('p', practice.reference, question, 'text-xs');
      else add('p', 'Practice question', question, 'text-xs');
      const answer = add('details', '', question);
      add('summary', 'Check answer', answer, 'cursor-pointer font-medium');
      add('p', practice.answer, answer, 'whitespace-pre-wrap');
      if (practice.sourceUrl) link('Original paper', practice.sourceUrl, add('div', '', answer));
      if (practice.answerKeyUrl) link('Matching answer key', practice.answerKeyUrl, add('div', '', answer));
    }
    if (grade === '+1' && scope >= 2) {
      const extra = add('div', '', body);
      link('ACT Kerala Term 2 mock and generated answer key', mock, extra);
      add('p', 'Teacher-created mock for the revised syllabus.', extra, 'text-xs');
    }
    const archive = add('details', '', body);
    add('summary', 'More papers and answer keys', archive, 'cursor-pointer font-medium');
    const papers = new Map();
    for (const { practice } of pool) {
      if (practice.origin === 'pyq' && practice.sourceUrl && practice.answerKeyUrl) {
        papers.set(practice.sourceUrl, practice);
      }
    }
    if (grade === '+1') add('p', 'The March 2026 paper uses the older syllabus. Use it for matching theory questions only.', archive);
    for (const practice of papers.values()) {
      const row = add('div', '', archive, 'flex flex-wrap gap-3 py-1');
      const name = practice.reference.split(',').slice(0, 2).join(',');
      link(`${name} paper`, practice.sourceUrl, row);
      link('Answer key', practice.answerKeyUrl, row);
    }
  }
  input.addEventListener('input', update);
  update();
}
