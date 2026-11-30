import { DHSE_EXAM_CYCLES, getOfficialExamSchedule } from './dhse-exam-timetables.js';

export function getSetupExamOptions({ grade, stream, startDate }) {
  if (stream === 'imp_only') return [];
  return Object.values(DHSE_EXAM_CYCLES).flatMap(cycle => {
    const papers = getOfficialExamSchedule({ grade, stream, examCycle: cycle.id, includeLanguages: false })
      .filter(paper => paper.date > startDate);
    if (!papers.length) return [];
    return [{
      ...cycle,
      date: cycle.isTentativeSubjectOrder ? cycle.endDate : papers.at(-1).date,
      papers,
    }];
  });
}
