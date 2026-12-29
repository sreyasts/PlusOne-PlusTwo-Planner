import { getSciencePapers } from '../data/science-exam-papers.js';
import { detectExamCycleForDeadline, getOfficialExamSchedule, DHSE_EXAM_CYCLES } from '../data/dhse-exam-timetables.js';
import { calculateDaysBetween } from '../engine/planner.js';

const SHORT_WINDOW_DAYS = 7;
const PAPER_MINUTES = 135;

export function getSciencePaperPractice({ grade, stream, today, target, cycle, term = 3, dailyHours, focusSubjects = [] } = {}) {
  if (stream !== 'cs' || !['+1', '+2'].includes(grade) || !target) return null;
  const scope = Number(term);
  const selectedCycle = cycle === 'onam' ? cycle : detectExamCycleForDeadline(target, cycle);
  const isOnamTarget = scope === 1 || /-0[89]-/.test(target);
  if (cycle === 'christmas' || (selectedCycle === 'custom' && scope === 2)) return null;
  const paperCycle = selectedCycle === 'custom'
    ? (isOnamTarget ? 'onam' : 'public')
    : selectedCycle;
  const daysToTarget = calculateDaysBetween(today, target);
  if (!Number.isFinite(daysToTarget) || daysToTarget < 0) return null;
  const exams = DHSE_EXAM_CYCLES[selectedCycle]?.isTentativeSubjectOrder ? []
    : getOfficialExamSchedule({ grade, stream, examCycle: selectedCycle, includeLanguages: false });
  const priorities = [...new Set(focusSubjects)];
  const priority = subject => priorities.includes(subject) ? priorities.indexOf(subject) : Infinity;
  const rows = Object.entries(getSciencePapers(grade, paperCycle)).map(([subject, paper]) => {
    const examDate = exams.find(event => event.subjects.includes(subject))?.date;
    const daysToExam = calculateDaysBetween(today, examDate);
    return { subject, paper, days: examDate ? Math.min(daysToExam, daysToTarget) : daysToTarget, examDate };
  }).filter(row => row.days >= 0)
    .sort((a, b) => a.days - b.days || priority(a.subject) - priority(b.subject));
  if (!rows.length) return null;

  const short = rows[0].days <= SHORT_WINDOW_DAYS;
  const upcoming = rows.filter(row => !row.examDate || row.examDate > today);
  const nextSteps = [];
  const dailyMinutes = Number(dailyHours) * 60;
  const quick = !dailyMinutes || dailyMinutes < 45;
  if (short && upcoming[0]?.days <= SHORT_WINDOW_DAYS) {
    const first = upcoming[0];
    const full = dailyMinutes >= PAPER_MINUTES && first.days > 1 && !first.paper.legacy;
    nextSteps.push({ ...first, when: 'today', full, quick });

    const next = upcoming.slice(1).find(row => row.days >= 2 && row.days <= SHORT_WINDOW_DAYS);
    if (!full && first.days >= 2 && first.days + 1 < (next?.days ?? Infinity)) {
      nextSteps.push({ ...first, when: 'tomorrow', continuation: true, quick });
    } else if (next) {
      nextSteps.push({ ...next, when: 'tomorrow', quick, full: dailyMinutes >= PAPER_MINUTES && next.days > 2 && !next.paper.legacy });
    }
  }
  const extras = rows.filter(row => !nextSteps.some(step => step.subject === row.subject));
  const alternateCycle = paperCycle === 'public' ? 'model' : paperCycle === 'model' ? 'public' : null;
  const alternatives = !short && alternateCycle
    ? Object.entries(getSciencePapers(grade, alternateCycle)).map(([subject, paper]) => ({ subject, paper }))
    : [];
  return { grade, short: nextSteps.length > 0, rows: extras, nextSteps, alternatives };
}

export function renderSciencePaperPractice(root, config, isMalayalam) {
  if (!root?.replaceChildren) return;
  root.replaceChildren();
  root.hidden = !config;
  if (!config) return;
  const { grade, rows, nextSteps, alternatives } = config;
  const label = isMalayalam ? (grade === '+1' ? 'പ്ലസ് വൺ' : 'പ്ലസ് ടു') : (grade === '+1' ? 'Plus One' : 'Plus Two');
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
  const subjects = { Physics: 'ഫിസിക്സ്', Mathematics: 'ഗണിതം', Chemistry: 'കെമിസ്ട്രി', 'Computer Science': 'കമ്പ്യൂട്ടർ സയൻസ്' };
  const formattedDate = date => new Intl.DateTimeFormat(isMalayalam ? 'ml-IN' : 'en-IN', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(date));

  function renderRow({ subject, paper, when, full, quick, continuation, examDate }, parent) {
    const row = add('div', '', parent, 'space-y-1 border-t py-2');
    const day = when === 'today' ? (isMalayalam ? 'ഇന്ന്' : 'Today') : (isMalayalam ? 'നാളെ' : 'Tomorrow');
    add('h3', `${when ? `${day} · ` : ''}${isMalayalam ? subjects[subject] : subject}`, row, 'font-semibold');
    const examLabel = isMalayalam ? 'പരീക്ഷ' : 'Exam';
    add('p', `${paper.title}${examDate ? ` · ${examLabel} ${formattedDate(examDate)}` : ''}`, row, 'text-sm');
    const links = add('div', '', row, 'flex flex-wrap items-center gap-x-4 gap-y-2');
    link(isMalayalam ? 'ചോദ്യപേപ്പർ' : 'Question paper', (isMalayalam && paper.malayalamPaperUrl) || paper.paperUrl, links);
    const keyLabel = paper.keyPath
      ? (isMalayalam ? 'ഉത്തരസൂചിക (HSS Planner)' : 'Answer key by HSS Planner')
      : (paper.officialKey ? (isMalayalam ? 'ഔദ്യോഗിക ഉത്തരസൂചിക' : 'Official answer key') : (isMalayalam ? 'അധ്യാപകരുടെ ഉത്തരസൂചിക' : 'Teacher’s answer key'));
    link(keyLabel, paper.keyUrl ?? `${import.meta.env.BASE_URL}${paper.keyPath}`, links);

    if (when) {
      let direction = isMalayalam ? 'ഒരു ഭാഗം ചെയ്ത് ഉത്തരങ്ങൾ പരിശോധിക്കുക.' : 'Try one section, then check the key.';
      if (quick) direction = isMalayalam ? 'കുറച്ച് ചോദ്യങ്ങൾ ചെയ്ത് ഉത്തരങ്ങൾ പരിശോധിക്കുക.' : 'Try a few questions, then check the key.';
      if (continuation) direction = isMalayalam ? 'ഇതേ പേപ്പറിലെ ബാക്കി ചോദ്യങ്ങളിൽ കുറച്ചെണ്ണം ചെയ്യുക.' : 'Continue with a few more questions from this paper.';
      if (full) direction = isMalayalam ? 'മുഴുവൻ പേപ്പർ ചെയ്യുക. വായനാ സമയം ഉൾപ്പെടെ 2 മണിക്കൂർ 15 മിനിറ്റ്.' : 'Try the full paper. Allow 2 hr 15 min including reading time.';
      add('p', direction, row, 'text-sm');
    }
    if (paper.legacy) {
      const note = isMalayalam ? 'പഴയ സിലബസ്. ഇപ്പോഴത്തെ പാഠഭാഗങ്ങളുമായി പൊരുത്തപ്പെടുന്ന ചോദ്യങ്ങൾ മാത്രം ചെയ്യുക.'
        : 'Older syllabus. Use the questions that match your current chapters.';
      add('p', paper.sharedQuestions ? `${note} ${paper.sharedQuestions}.` : note, row, 'text-sm');
    }
  }

  add('h2', `${label} ${isMalayalam ? 'ചോദ്യപേപ്പറുകൾ' : 'question papers'}`, root, 'font-serif text-lg font-bold');
  for (const step of nextSteps) renderRow(step, root);
  if (rows.length) {
    const details = add('details', '', root);
    const summary = nextSteps.length
      ? (isMalayalam ? 'മറ്റ് വിഷയങ്ങളുടെ പേപ്പറുകൾ' : 'Other subjects')
      : (isMalayalam ? 'വിഷയം തിരിച്ചുള്ള പേപ്പറുകളും ഉത്തരസൂചികകളും' : 'Papers and answer keys by subject');
    add('summary', summary, details, 'cursor-pointer font-semibold');
    for (const row of rows) renderRow(row, details);
    if (alternatives.length) {
      const extra = add('details', '', details);
      add('summary', isMalayalam ? 'കൂടുതൽ മുഴുവൻ സിലബസ് പേപ്പറുകൾ' : 'More full-syllabus papers', extra, 'cursor-pointer font-semibold');
      for (const row of alternatives) renderRow(row, extra);
    }
  }
}
