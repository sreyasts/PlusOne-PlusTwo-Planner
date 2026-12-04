import { CS_EXAM_PAPERS } from '../data/cs-exam-papers.js';
import { detectExamCycleForDeadline, getOfficialExamSchedule, DHSE_EXAM_CYCLES } from '../data/dhse-exam-timetables.js';
import { calculateDaysBetween } from '../engine/planner.js';

export function getCsPaperPractice({ grade, stream, today, target, cycle, term = 3 } = {}) {
  const catalog = CS_EXAM_PAPERS[grade];
  if (stream !== 'cs' || !['+1', '+2'].includes(grade) || !target) return null;
  const scope = Number(term);
  const selectedCycle = cycle === 'onam' ? cycle : detectExamCycleForDeadline(target, cycle);
  const isOnamTarget = scope === 1 || /-0[89]-/.test(target);
  const paperCycle = selectedCycle === 'custom'
    ? (isOnamTarget ? 'onam' : scope === 2 ? 'christmas' : 'public')
    : selectedCycle;
  const paper = DHSE_EXAM_CYCLES[selectedCycle] && !DHSE_EXAM_CYCLES[selectedCycle].isTentativeSubjectOrder
    ? getOfficialExamSchedule({ grade, stream, examCycle: selectedCycle, includeLanguages: false })
      .find(event => event.subjects.includes('Computer Science'))
    : undefined;
  if (paper && paper.date < today) return null;
  const deadline = paper && paper.date < target ? paper.date : target;
  const days = calculateDaysBetween(today, deadline);
  if (!Number.isFinite(days) || days < 0) return null;
  return { grade, paper: catalog[paperCycle], short: days <= 7 };
}

export function renderCsPaperPractice(root, config, isMalayalam) {
  if (!root) return;
  root.replaceChildren();
  root.hidden = !config;
  if (!config) return;
  const { grade, short, paper } = config;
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
  add('h2', `${label} ${isMalayalam ? 'കമ്പ്യൂട്ടർ സയൻസ്' : 'Computer Science'}`, root, 'font-serif text-lg font-bold');
  add('p', paper.title);
  const links = add('div', '', root, 'flex flex-wrap items-center gap-x-4 gap-y-2');
  link(isMalayalam ? 'ചോദ്യപേപ്പർ' : 'Question paper',
    (isMalayalam && paper.malayalamPaperUrl) || paper.paperUrl, links);
  const keyLabel = paper.keyPath
    ? (isMalayalam ? 'ഉത്തരസൂചിക (HSS Planner)' : 'Answer key by HSS Planner')
    : (paper.officialKey ? (isMalayalam ? 'ഔദ്യോഗിക ഉത്തരസൂചിക' : 'Official answer key') : (isMalayalam ? 'അധ്യാപകരുടെ ഉത്തരസൂചിക' : 'Teacher’s answer key'));
  link(keyLabel, paper.keyUrl ?? `${import.meta.env.BASE_URL}${paper.keyPath}`, links);

  if (paper.legacy) {
    const note = isMalayalam ? 'പഴയ സിലബസ്. ഇപ്പോഴത്തെ പാഠഭാഗങ്ങളുമായി പൊരുത്തപ്പെടുന്ന ചോദ്യങ്ങൾ മാത്രം ചെയ്യുക.'
      : 'Older syllabus. Use the questions that match your current chapters.';
    add('p', paper.sharedQuestions ? `${note} ${paper.sharedQuestions}.` : note, root, 'text-sm');
  } else if (short) {
    const note = isMalayalam ? 'സമയം കുറവാണെങ്കിൽ ഒരു ഭാഗം മാത്രം ചെയ്ത് ഉത്തരങ്ങൾ പരിശോധിക്കുക.'
      : 'Short on time? Try one section, then check the key.';
    add('p', note, root, 'text-sm');
  }
}
