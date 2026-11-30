import { DHSE_EXAM_CYCLES, getOfficialExamSchedule } from './dhse-exam-timetables.js';

export function getSetupExamOptions({ grade, stream, startDate, secondLanguage }) {
  if (stream === 'imp_only') return [];
  return Object.values(DHSE_EXAM_CYCLES).flatMap(cycle => {
    if (cycle.isTentativeSubjectOrder) {
      return cycle.endDate > startDate ? [{ ...cycle, date: cycle.endDate, papers: [] }] : [];
    }
    const papers = getOfficialExamSchedule({ grade, stream, examCycle: cycle.id, secondLanguage })
      .filter(paper => paper.date > startDate);
    if (!papers.length) return [];
    return [{
      ...cycle,
      date: papers.at(-1).date,
      papers,
    }];
  });
}
