import { buildIntelligentPlan, calculateDaysBetween, PLANNER_ENGINE_VERSION } from '../src/engine/planner.js';
import { getRemainingPlanTasks } from '../src/utils/plan-scope.js';

export function chapters({ grade, term }) {
  const result = new Map();
  for (const task of getRemainingPlanTasks({ grade, stream: 'cs', targetTerm: term })) {
    if (!result.has(task.chapId)) {
      result.set(task.chapId, { id: task.chapId, name: task.chapterName, subject: task.subject });
    }
  }
  return [...result.values()];
}

export function build({ grade, term, startDate, deadlineDate, examCycle, secondLanguage, chapterIds, dailyMinutes }) {
  const days = calculateDaysBetween(startDate, deadlineDate);
  if (!Number.isInteger(days) || days < 1 || days > 499) throw new RangeError('Choose an exam date within the next school year.');
  const tasks = getRemainingPlanTasks({ grade, stream: 'cs', targetTerm: term, studyChapterIds: chapterIds });
  if (!tasks.length) throw new RangeError('Choose at least one chapter.');
  const personalization = { dailyHours: dailyMinutes / 60 };
  const result = buildIntelligentPlan(deadlineDate, tasks, startDate, [], 'cs', {
    grade, intensity: 'balanced', personalization,
    startWithStudy: days <= 7 && tasks.every(task => task.subject === 'Computer Science'),
    secondLanguage, examCycle, useOfficialTimetable: true,
    alignToOfficialExamWindow: examCycle !== 'custom', includeExamEveTasks: true,
  });
  if (!result.planDays?.length || result.planDays.length > 500) throw new Error('Could not create a timetable for this date.');
  return {
    engineVersion: PLANNER_ENGINE_VERSION,
    grade, stream: 'cs', examCycle: result.examCycle || examCycle, secondLanguage,
    studyIntensity: 'balanced', personalization, startDate, deadlineDate, targetTerm: term,
    studyChapterIds: [...new Set(tasks.map(task => task.chapId))], completedChaptersOnInit: [],
    plan: result.planDays, revisionDaysCount: result.revisionDaysCount, totalConfiguredTasks: tasks.length,
    diagnostics: result.diagnostics,
  };
}
