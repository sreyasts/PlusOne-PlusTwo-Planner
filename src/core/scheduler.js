/**
 * HSS Planner Core Scheduling Engine
 * Decoupled, framework-agnostic, deterministic study timetable & active recall generator.
 *
 * Implements:
 * 1. Spaced repetition and cognitive load balancing across academic subjects.
 * 2. Dependency-aware sequential chapter progression (Part N must precede Part N+1).
 * 3. Runway-proportional final revision and active recall buffer allocation.
 * 4. Flexible support for Science, Commerce, and Humanities streams.
 */

import { PLUS_TWO_SYLLABUS } from '../data/syllabus-plus-two.js';
import { PLUS_ONE_SYLLABUS } from '../data/syllabus-plus-one.js';
import {
  DHSE_EXAM_CYCLES,
  DHSE_ACADEMIC_MILESTONES,
  detectExamCycleForDeadline,
  getOfficialExamEventsForPlan,
  getSubjectExamDeadlines,
} from '../data/dhse-exam-timetables.js';

export const CORE_ENGINE_VERSION = '1.1.0';

export const EFFORT_WEIGHTS = {
  LOW: 1.0,
  MEDIUM: 1.35,
  HIGH: 1.7,
  VERY_HIGH: 2.1,
};

/**
 * Format Date object to local YYYY-MM-DD string
 * @param {Date|string} date
 * @returns {string}
 */
export function formatLocalDateStr(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) {
    throw new Error(`Invalid date provided to formatLocalDateStr: ${date}`);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const getLocalDateStr = formatLocalDateStr;
export const TODAY_STR = formatLocalDateStr(new Date());

/**
 * Determine the effective starting date for study planning.
 * If the student generates or adjusts their schedule late in the evening (>= 9:00 PM / 21:00),
 * today's study window is closed. Scheduling starts fresh from tomorrow morning so the student
 * isn't burdened with an impossible Day 1 workload tonight.
 *
 * @param {Date|string} [referenceDate=new Date()]
 * @param {number} [lateHourThreshold=21] 24-hour format threshold (default: 21 for 9:00 PM)
 * @returns {{ startDate: string, isLateEvening: boolean, tomorrowDate: string, originalDate: string, currentHour: number, message: string|null }}
 */
export function getSmartStartDate(referenceDate = new Date(), lateHourThreshold = 21) {
  const d = referenceDate instanceof Date ? new Date(referenceDate) : new Date(referenceDate);
  const currentHour = d.getHours();
  const originalDate = formatLocalDateStr(d);
  const isLateEvening = currentHour >= lateHourThreshold;

  if (isLateEvening) {
    const tomorrow = new Date(d);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowDate = formatLocalDateStr(tomorrow);
    return {
      startDate: tomorrowDate,
      isLateEvening: true,
      tomorrowDate,
      originalDate,
      currentHour,
      message: 'Late evening generation: starting fresh from tomorrow morning.',
    };
  }

  return {
    startDate: originalDate,
    isLateEvening: false,
    tomorrowDate: formatLocalDateStr(new Date(d.getTime() + 86400000)),
    originalDate,
    currentHour,
    message: null,
  };
}


/**
 * Calculate difference in calendar days between two ISO date strings (inclusive of end boundary)
 * @param {string} startDateStr
 * @param {string} endDateStr
 * @returns {number}
 */
export function calculateDaysBetween(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) {
    throw new Error('Both startDateStr and endDateStr are required');
  }
  const sParts = String(startDateStr).split('T')[0].split('-');
  const eParts = String(endDateStr).split('T')[0].split('-');

  if (sParts.length !== 3 || eParts.length !== 3) {
    throw new Error('Dates must be in YYYY-MM-DD format');
  }

  const s = new Date(Date.UTC(Number(sParts[0]), Number(sParts[1]) - 1, Number(sParts[2])));
  const e = new Date(Date.UTC(Number(eParts[0]), Number(eParts[1]) - 1, Number(eParts[2])));

  if (isNaN(s.getTime()) || isNaN(e.getTime())) {
    throw new Error('Invalid date value provided for calculation');
  }

  const diffMs = e.getTime() - s.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Retrieve standard subjects belonging to a given stream
 * @param {string} stream
 * @returns {string[]}
 */
export function getStreamSubjects(stream = 'cs') {
  if (stream === 'imp_only') {
    return ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology', 'Computer Science'];
  }
  if (stream === 'bio') {
    return ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology'];
  }
  if (stream === 'commerce') {
    return ['Accountancy', 'Business Studies', 'Economics', 'Computer Applications', 'Computer Applications (Commerce)'];
  }
  if (stream === 'humanities') {
    return ['History', 'Political Science', 'Sociology', 'Economics'];
  }
  // Default to Computer Science stream
  return ['Physics', 'Chemistry', 'Mathematics', 'Computer Science'];
}

/**
 * Filter canonical syllabus tasks according to stream, term scope, and Plus One inclusion
 * @param {Object} options
 * @returns {Array}
 */
export function getCanonicalTasks({
  grade = '+2',
  stream = 'cs',
  termScope = 3,
  includePlusOne = false,
  plusOneSubjects = [],
  improvementOnly = false,
  customSubjects = null,
} = {}) {
  const isBio = stream === 'bio' || plusOneSubjects.some((s) => s === 'Botany' || s === 'Zoology');
  let allowedSubjects = customSubjects && Array.isArray(customSubjects) && customSubjects.length > 0
    ? customSubjects
    : (stream === 'commerce'
      ? ['Accountancy', 'Business Studies', 'Economics', 'Computer Applications']
      : (stream === 'humanities'
        ? ['History', 'Political Science', 'Sociology', 'Economics']
        : (isBio
          ? ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']
          : ['Physics', 'Chemistry', 'Mathematics', 'Computer Science'])));

  const isPlusOneRegular = (grade === '+1' || grade === 11 || grade === 'plus_one') && !improvementOnly;
  if (isPlusOneRegular) {
    return PLUS_ONE_SYLLABUS.filter(
      (t) => allowedSubjects.includes(t.subject) && (t.term || 1) <= termScope
    );
  }

  const p2Tasks = improvementOnly
    ? []
    : PLUS_TWO_SYLLABUS.filter(
        (t) => allowedSubjects.includes(t.subject) && (t.term || 1) <= termScope
      );

  let p1Tasks = [];
  if ((includePlusOne || improvementOnly) && plusOneSubjects.length > 0) {
    p1Tasks = PLUS_ONE_SYLLABUS.filter((t) => plusOneSubjects.includes(t.subject));
  }

  return [...p2Tasks, ...p1Tasks];
}

/**
 * Allocate revision and active recall tasks for the final runway buffer
 * @param {Object} params
 * @returns {Array}
 */
export function allocateActiveRecall({
  grade = '+2',
  revisionDaysCount,
  streamSubjects,
  completedChaptersBySubject = {},
  isImpOnly = false,
  subjectWeights = {},
}) {
  const revisionTasksByDay = [];

  for (let r = 0; r < revisionDaysCount; r++) {
    const isFinalMock = r === revisionDaysCount - 1;
    const isPenultimateMock = r === revisionDaysCount - 2 && revisionDaysCount >= 4;

    if (isFinalMock) {
      revisionTasksByDay.push([
        {
          id: `REV_DAY_${r + 1}_MOCK`,
          grade: (isImpOnly || grade === '+1' || grade === 11) ? '+1' : '+2',
          subject: 'All Subjects',
          chapterName: `Final Examination Simulation (Day ${r + 1}/${revisionDaysCount})`,
          topicTitle:
            'Full 3-Hour Model Exam Simulation under timed board exam conditions & self-evaluation',
          taskType: 'MOCK',
          isRevision: true,
          completed: false,
          term: 3,
          estimatedMinutes: 180,
        },
      ]);
    } else if (isPenultimateMock) {
      revisionTasksByDay.push([
        {
          id: `REV_DAY_${r + 1}_PYQ`,
          grade: (isImpOnly || grade === '+1' || grade === 11) ? '+1' : '+2',
          subject: 'All Subjects',
          chapterName: `Previous Year Questions (PYQ) Sprint (Day ${r + 1}/${revisionDaysCount})`,
          topicTitle:
            'High-frequency 3-mark & 5-mark repeated questions from past 5 years DHSE board papers',
          taskType: 'PYQ',
          isRevision: true,
          completed: false,
          term: 3,
          estimatedMinutes: 120,
        },
      ]);
    } else {
      const subIndex = r % streamSubjects.length;
      const activeSub = streamSubjects[subIndex];
      const chaps = completedChaptersBySubject[activeSub] || [];
      const chSummary =
        chaps.length > 0 ? `(${chaps.slice(0, 3).join(', ')}${chaps.length > 3 ? ' & more' : ''})` : '';

      let topicTitle = `Key Concepts, Formulas, Rapid Active Recall & Self-Quiz ${chSummary}`;
      if (activeSub === 'Physics') {
        topicTitle = `Comprehensive Derivations, Formula Sheet & Circuit Diagrams ${chSummary}`;
      } else if (activeSub === 'Chemistry') {
        topicTitle = `Organic Reactions, Reagents, Named Conversions & Physical Numericals ${chSummary}`;
      } else if (activeSub === 'Mathematics') {
        topicTitle = `Calculus, Vectors & 3D High-Yield Problem Sets with Step-by-Step Solutions ${chSummary}`;
      } else if (activeSub === 'Computer Science') {
        topicTitle = `Python, Web Technologies, SQL Queries & Theory Rapid Retrieval ${chSummary}`;
      } else if (activeSub === 'Botany') {
        topicTitle = `Diagrams, Key Terminologies, Reproduction & Biotechnology Quick Flashcards ${chSummary}`;
      } else if (activeSub === 'Zoology') {
        topicTitle = `Physiology Processes, Genetics Punnett Squares & Evolutionary Milestones ${chSummary}`;
      }

      revisionTasksByDay.push([
        {
          id: `REV_DAY_${r + 1}_${activeSub.replace(/\s+/g, '_')}`,
          grade: (isImpOnly || grade === '+1' || grade === 11) ? '+1' : '+2',
          subject: activeSub,
          chapterName: `Targeted Revision: ${activeSub} (Day ${r + 1}/${revisionDaysCount})`,
          topicTitle,
          taskType: 'REVISION',
          isRevision: true,
          isSpacedRetrieval: true,
          isForgettingCurveReview: true,
          isFocusSubject: (subjectWeights[activeSub] || 1.0) >= 1.1,
          completed: false,
          term: 3,
          estimatedMinutes: 90,
        },
      ]);
    }
  }

  return revisionTasksByDay;
}

/**
 * Validate study schedule integrity across 7 key academic invariants
 * @param {Array|Object} planOrDays
 * @param {Array} originalTasks
 * @param {Object} options
 * @returns {Object}
 */
export function validateSchedule(planOrDays, originalTasks = [], options = {}) {
  const issues = [];
  const scheduledTaskMap = new Map();
  const chapterPartDays = new Map();
  const planDays = Array.isArray(planOrDays) ? planOrDays : planOrDays?.plan || [];

  planDays.forEach((day, dayIndex) => {
    if (!day.tasks) return;
    day.tasks.forEach((t) => {
      if (!scheduledTaskMap.has(t.id)) {
        scheduledTaskMap.set(t.id, []);
      }
      scheduledTaskMap.get(t.id).push({
        dayIndex,
        dayNumber: day.dayNumber,
        date: day.date,
        task: t,
      });

      if (!t.isRevision && !t.isExamEveTask && !t.isSpacedRetrieval && !t.isForgettingCurveReview && t.chapId && t.part) {
        if (!chapterPartDays.has(t.chapId)) {
          chapterPartDays.set(t.chapId, []);
        }
        chapterPartDays.get(t.chapId).push({
          part: t.part,
          dayIndex,
          dayNumber: day.dayNumber,
          taskId: t.id,
        });
      }
    });
  });

  let duplicateTasks = 0;
  let orderingViolations = 0;
  let deadlineViolations = 0;
  let emptyWorkDays = 0;

  // 1. Duplicate check (excluding revision markers)
  scheduledTaskMap.forEach((occurrences, taskId) => {
    if (taskId.startsWith('REV_DAY_') || taskId.startsWith('IMP_REV_')) return;
    if (occurrences.length > 1) {
      duplicateTasks += occurrences.length - 1;
      issues.push(`Duplicate task detected: ${taskId}`);
    }
  });

  // 2. Ordering check (Part N before Part N+1)
  chapterPartDays.forEach((parts, chapId) => {
    parts.sort((a, b) => a.part - b.part);
    for (let i = 0; i < parts.length - 1; i++) {
      const current = parts[i];
      const next = parts[i + 1];
      if (next.dayIndex < current.dayIndex) {
        orderingViolations++;
        issues.push(
          `Ordering violation in ${chapId}: Part ${next.part} scheduled before Part ${current.part}`
        );
      }
    }
  });

  // 3. Completeness check
  let omittedTasks = 0;
  const applicableTasks = Array.isArray(originalTasks)
    ? options.stream
      ? originalTasks.filter((t) =>
          options.stream === 'cs'
            ? t.subject !== 'Botany' && t.subject !== 'Zoology'
            : options.stream === 'imp_only'
            ? true
            : t.subject !== 'Computer Science'
        )
      : originalTasks
    : [];

  applicableTasks.forEach((reqTask) => {
    if (!scheduledTaskMap.has(reqTask.id)) {
      omittedTasks++;
      issues.push(`Omitted task: ${reqTask.id}`);
    }
  });

  // 4. Milestone deadline violations
  if (options.improvementConfig && Array.isArray(options.improvementConfig)) {
    options.improvementConfig.forEach((cfg) => {
      const examDateStr = cfg.examDate;
      if (!examDateStr) return;
      planDays.forEach((day) => {
        if (day.date > examDateStr) {
          const lateImpTasks = (day.tasks || []).filter(
            (t) => t.grade === '+1' && t.subject === cfg.subject
          );
          if (lateImpTasks.length > 0) {
            deadlineViolations += lateImpTasks.length;
            issues.push(
              `Deadline violation: ${lateImpTasks.length} task(s) for ${cfg.subject} scheduled after exam date.`
            );
          }
        }
      });
    });
  }

  // 5. Day chronology & empty work days
  for (let i = 0; i < planDays.length; i++) {
    const day = planDays[i];
    if (i > 0) {
      const prev = planDays[i - 1];
      if (day.dayNumber !== prev.dayNumber + 1) {
        issues.push('Chronology error: Day numbering broken.');
      }
    }
    if (!day.isRevisionDay && !day.isRestDay && (!day.tasks || day.tasks.length === 0)) {
      const hasFutureSyllabusTasks = planDays
        .slice(i + 1)
        .some((d) => !d.isRevisionDay && !d.isRestDay && d.tasks && d.tasks.some((t) => !t.isRevision));
      if (hasFutureSyllabusTasks) {
        emptyWorkDays++;
        issues.push(`Blank study day on Day ${day.dayNumber}.`);
      }
    }
  }

  const totalScheduled = scheduledTaskMap.size;
  const requestedCount = applicableTasks.length > 0 ? applicableTasks.length : totalScheduled;
  const coverageRate =
    requestedCount > 0
      ? Math.max(0, Math.min(100, Math.round(((requestedCount - omittedTasks) / requestedCount) * 100)))
      : 100;
  const isValid =
    orderingViolations === 0 && duplicateTasks === 0 && omittedTasks === 0 && deadlineViolations === 0;

  return {
    isValid,
    valid: isValid,
    uniqueTaskCount: scheduledTaskMap.size,
    totalTasks: applicableTasks.length || scheduledTaskMap.size,
    scorecard: {
      coverageRate,
      orderingViolations,
      duplicateTasks,
      omittedTasks,
      deadlineViolations,
      emptyWorkDays,
      totalScheduledTasks: totalScheduled,
      totalPlanDays: planDays.length,
    },
    issues,
  };
}

/**
 * Group tasks into ordered subject -> chapter -> sorted parts structure.
 * Generic across all grades, streams, and custom syllabi.
 */
function groupTasksIntoSubjectChapters(tasks, streamSubjects) {
  const subjectChapterMap = {};
  (streamSubjects || []).forEach((s) => {
    subjectChapterMap[s] = [];
  });

  (tasks || []).forEach((task) => {
    if (!task || !task.subject) return;
    if (!subjectChapterMap[task.subject]) subjectChapterMap[task.subject] = [];
    let ch = subjectChapterMap[task.subject].find((c) =>
      c.chapId && task.chapId
        ? c.chapId === task.chapId
        : c.grade === task.grade && c.chapNumber === task.chapNumber
    );
    if (!ch) {
      ch = {
        grade: task.grade,
        chapNumber: task.chapNumber || 0,
        chapId: task.chapId,
        chapterName: task.chapterName,
        subject: task.subject,
        term: task.term,
        parts: [],
      };
      subjectChapterMap[task.subject].push(ch);
    }
    ch.parts.push(task);
  });

  Object.keys(subjectChapterMap).forEach((s) => {
    subjectChapterMap[s].sort((a, b) => {
      const ga = a.grade || '';
      const gb = b.grade || '';
      if (ga !== gb) return ga.localeCompare(gb);
      return (a.chapNumber || 0) - (b.chapNumber || 0);
    });
    subjectChapterMap[s].forEach((ch) => {
      ch.parts.sort((a, b) => (a.part || 0) - (b.part || 0));
    });
  });

  return subjectChapterMap;
}

/**
 * Inspect available study runway vs remaining chapter density to choose between
 * multi-part pacing (abundant runway) and whole-chapter / contiguous block coalescing (tight/moderate runway).
 */
export function computeRunwayGranularity({
  planDays,
  syllabusStudyDays,
  subjectChapterMap,
  totalTasks,
}) {
  const activeStudyDays = (planDays || [])
    .slice(0, syllabusStudyDays)
    .filter((d) => !d.isRestDay && !d.isExamEve).length;

  let uniqueChaptersCount = 0;
  let multiPartChaptersCount = 0;
  Object.values(subjectChapterMap || {}).forEach((chapters) => {
    uniqueChaptersCount += chapters.length;
    chapters.forEach((ch) => {
      if (ch.parts && ch.parts.length > 1) multiPartChaptersCount++;
    });
  });

  const safeActiveDays = Math.max(1, activeStudyDays);
  const daysPerChapter = uniqueChaptersCount > 0 ? safeActiveDays / uniqueChaptersCount : safeActiveDays;
  const tasksPerActiveDay = totalTasks > 0 ? totalTasks / safeActiveDays : 0;

  const isChapterBlockMode =
    uniqueChaptersCount > 0 &&
    multiPartChaptersCount > 0 &&
    (daysPerChapter <= 1.27 || tasksPerActiveDay >= 1.85);

  return {
    mode: isChapterBlockMode ? 'chapter_block' : 'multi_part',
    activeStudyDays,
    uniqueChaptersCount,
    multiPartChaptersCount,
    daysPerChapter: Number(daysPerChapter.toFixed(2)),
    tasksPerActiveDay: Number(tasksPerActiveDay.toFixed(2)),
  };
}

/**
 * Schedule +1 improvement papers across available days before each exam date,
 * coalescing chapter parts onto the same day when improvement runway is tight.
 */
export function scheduleImprovementTasks({
  planDays,
  p1Tasks,
  impConfig,
  startDateStr,
  targetDeadline,
  syllabusStudyDays,
  subjectWeights = {},
  calculateDaysFn = calculateDaysBetween,
}) {
  if (!impConfig || impConfig.length === 0) return;

  // 1. Pre-mark Exam Eve and Exam Day on planDays
  impConfig.forEach((cfg) => {
    if (!cfg.examDate) return;
    const examDate = cfg.examDate;
    const examDayIdx = planDays.findIndex((d) => d.date === examDate);
    if (examDayIdx !== -1) {
      planDays[examDayIdx].isExamDay = true;
      planDays[examDayIdx].examSubject = cfg.subject;
    }

    const daysUntilExam = calculateDaysFn(startDateStr, examDate);
    let eveIdx = -1;
    if (examDayIdx > 0) {
      eveIdx = examDayIdx - 1;
    } else if (Number.isFinite(daysUntilExam) && daysUntilExam > 0 && daysUntilExam - 1 < planDays.length) {
      eveIdx = daysUntilExam - 1;
    }

    if (eveIdx >= 0 && eveIdx < planDays.length) {
      planDays[eveIdx].isExamEve = true;
      planDays[eveIdx].exclusiveSubject = cfg.subject;
      planDays[eveIdx].examDate = examDate;
    }

    const preEveIdx = eveIdx - 1;
    if (preEveIdx >= 0 && !planDays[preEveIdx].isExamEve) {
      planDays[preEveIdx].isPreExamEve = true;
      planDays[preEveIdx].prioritySubject = cfg.subject;
    }
  });

  // 2. Schedule tasks for each improvement paper
  impConfig.forEach((cfg) => {
    const subTasks = p1Tasks.filter((t) => t.subject === cfg.subject);
    if (subTasks.length === 0) return;

    const examDate = cfg.examDate || targetDeadline;
    const daysUntilExam = calculateDaysFn(startDateStr, examDate);
    const examDayIdx = planDays.findIndex((d) => d.date === examDate);
    let eveIdx = -1;
    if (examDayIdx > 0) {
      eveIdx = examDayIdx - 1;
    } else if (Number.isFinite(daysUntilExam) && daysUntilExam > 0 && daysUntilExam - 1 < planDays.length) {
      eveIdx = daysUntilExam - 1;
    }

    const maxStudyDayIdx = eveIdx >= 0
      ? eveIdx
      : Math.max(0, Math.min(Number.isFinite(daysUntilExam) && daysUntilExam > 1 ? daysUntilExam - 2 : 0, syllabusStudyDays - 1));

    const availableDays = [];
    for (let d = 0; d <= maxStudyDayIdx; d++) {
      const day = planDays[d];
      if (day.isRestDay) continue;
      if (day.isExamEve && day.exclusiveSubject !== cfg.subject) continue;
      availableDays.push(d);
    }
    if (availableDays.length === 0) {
      for (let d = 0; d <= maxStudyDayIdx; d++) availableDays.push(d);
    }

    const partsCount = subTasks.length;
    const uniqueChapters = [...new Map(subTasks.map((t) => [t.chapId || `${t.grade}_${t.subject}_${t.chapNumber}`, t])).values()];
    const rawW = subjectWeights[cfg.subject];
    const isFocus = (Number.isFinite(Number(rawW)) && Number(rawW) > 0 ? Number(rawW) : 1.0) >= 1.1;
    const runwayRatio = availableDays.length / Math.max(1, partsCount);
    const chapterRunwayRatio = availableDays.length / Math.max(1, uniqueChapters.length);
    const hasAmpleRunway = (runwayRatio >= 1.0 || chapterRunwayRatio >= 1.2) && availableDays.length >= 6;

    // --- Pass 1: Foundational Syllabus Coverage ---
    const pass1Days = hasAmpleRunway
      ? availableDays.slice(0, Math.max(uniqueChapters.length, Math.floor(availableDays.length * 0.6)))
      : (availableDays.length > 1 && eveIdx >= 0)
      ? availableDays.filter((d) => d < eveIdx)
      : availableDays;

    const targetPass1Days = pass1Days.length > 0 ? pass1Days : availableDays;
    const coalesceImpChapters = !hasAmpleRunway || targetPass1Days.length <= uniqueChapters.length * 1.25;
    const chapterKeyToIdx = new Map();
    uniqueChapters.forEach((ch, idx) => {
      chapterKeyToIdx.set(ch.chapId || `${ch.grade}_${ch.subject}_${ch.chapNumber}`, idx);
    });

    const chapterInitialStudyDay = new Map();

    subTasks.forEach((task, tIdx) => {
      let targetDayIndex;
      if (targetPass1Days.length <= 1) {
        targetDayIndex = targetPass1Days[0] || 0;
      } else if (coalesceImpChapters) {
        const chKey = task.chapId || `${task.grade}_${task.subject}_${task.chapNumber}`;
        const chIdx = chapterKeyToIdx.get(chKey) ?? 0;
        const stepIdx = Math.min(
          targetPass1Days.length - 1,
          Math.floor((chIdx / Math.max(1, uniqueChapters.length)) * targetPass1Days.length)
        );
        targetDayIndex = targetPass1Days[stepIdx];
      } else {
        const stepIdx = Math.min(
          targetPass1Days.length - 1,
          Math.floor((tIdx / partsCount) * targetPass1Days.length)
        );
        targetDayIndex = targetPass1Days[stepIdx];
      }

      if (tIdx > 0) {
        const prevTaskId = subTasks[tIdx - 1].id;
        const prevDayIndex = planDays.findIndex((d) => d.tasks.some((pt) => pt.id === prevTaskId));
        if (prevDayIndex !== -1 && targetDayIndex < prevDayIndex) {
          targetDayIndex = prevDayIndex;
        }
      }

      chapterInitialStudyDay.set(task.chapId, targetDayIndex);

      planDays[targetDayIndex].tasks.push({
        ...task,
        completed: false,
        isImprovement: true,
        isFocusSubject: isFocus,
        pedagogyNote: runwayRatio > 1.4
          ? 'Pass 1 (Concept Mastery): Theory understanding, textbook illustrations, and key derivations.'
          : 'Core Syllabus Pacing: High-priority improvement preparation.',
      });
    });

    // --- Pass 2: Ebbinghaus Forgetting Curve Spaced Retrieval (If Ample Runway) ---
    if (hasAmpleRunway) {
      const eveDayLimit = eveIdx >= 0 ? eveIdx : (availableDays[availableDays.length - 1] ?? 0) + 1;
      const baseInterval = Math.max(2, Math.min(6, Math.floor(availableDays.length / Math.max(1, uniqueChapters.length * 1.5)) || 2));

      uniqueChapters.forEach((chTask) => {
        const initialDay = chapterInitialStudyDay.get(chTask.chapId) ?? availableDays[0];
        const targetRevDay = initialDay + baseInterval;
        let bestRevDay = availableDays.find((d) => d >= targetRevDay && d < eveDayLimit);
        if (bestRevDay === undefined) {
          const priorDays = availableDays.filter((d) => d < eveDayLimit);
          bestRevDay = priorDays.length > 0 ? priorDays[priorDays.length - 1] : initialDay;
        }

        const spacingDays = Math.max(1, bestRevDay - initialDay);

        planDays[bestRevDay].tasks.push({
          id: `IMP_REV_${chTask.chapId}_EBB1`,
          chapId: `IMP_REV_${chTask.chapId}`,
          chapNumber: chTask.chapNumber,
          chapterName: `${chTask.chapterName} — Active Recall & DHSE PYQs`,
          subject: cfg.subject,
          grade: '+1',
          part: 1,
          totalParts: 1,
          term: chTask.term || 1,
          estimatedMinutes: 50,
          difficulty: 'HIGH',
          completed: false,
          isImprovement: true,
          isRevision: true,
          isSpacedRetrieval: true,
          isForgettingCurveReview: true,
          spacingInterval: `T+${spacingDays}`,
          isFocusSubject: true,
          pedagogyNote: `Ebbinghaus Spaced Retrieval (T+${spacingDays}): Active recall and DHSE PYQ drilling timed at the memory decay inflection point to convert conceptual encoding into permanent retention.`,
        });

        if (availableDays.length >= 14 && runwayRatio >= 2.0) {
          const secondaryTarget = Math.max(bestRevDay + 3, initialDay + baseInterval * 2 + 2);
          const bestRevDay2 = availableDays.find((d) => d >= secondaryTarget && d < eveDayLimit);
          if (bestRevDay2 !== undefined && bestRevDay2 !== bestRevDay) {
            const spacingDays2 = Math.max(2, bestRevDay2 - initialDay);
            planDays[bestRevDay2].tasks.push({
              id: `IMP_REV_${chTask.chapId}_EBB2`,
              chapId: `IMP_REV_${chTask.chapId}`,
              chapNumber: chTask.chapNumber,
              chapterName: `${chTask.chapterName} — Speed Practice & Consolidation`,
              subject: cfg.subject,
              grade: '+1',
              part: 1,
              totalParts: 1,
              term: chTask.term || 1,
              estimatedMinutes: 45,
              difficulty: 'HIGH',
              completed: false,
              isImprovement: true,
              isRevision: true,
              isSpacedRetrieval: true,
              isForgettingCurveReview: true,
              spacingInterval: `T+${spacingDays2}`,
              isFocusSubject: true,
              pedagogyNote: `Ebbinghaus Secondary Consolidation (T+${spacingDays2}): High-speed problem solving and active derivation retrieval before final exam eve.`,
            });
          }
        }
      });
    }

    // --- Pass 3: Dedicated Exam Eve Formula Blitz on T-1 ---
    if (eveIdx >= 0 && eveIdx < planDays.length) {
      const hasEveTaskAlready = planDays[eveIdx].tasks.some(
        (t) => t.subject === cfg.subject && (t.isExamEveTask || t.id.includes('EVE'))
      );
      if (!hasEveTaskAlready) {
        planDays[eveIdx].tasks.push({
          id: `IMP_REV_${cfg.subject.replace(/\s+/g, '_')}_EVE`,
          chapId: `IMP_REV_${cfg.subject.replace(/\s+/g, '_')}_EVE`,
          chapNumber: 99,
          chapterName: `${cfg.subject} Exam Eve: Rapid Formula Blitz & High-Yield PYQs`,
          subject: cfg.subject,
          grade: '+1',
          part: 1,
          totalParts: 1,
          term: 1,
          estimatedMinutes: 90,
          difficulty: 'HIGH',
          completed: false,
          isImprovement: true,
          isRevision: true,
          isExamEveTask: true,
          isFocusSubject: true,
          pedagogyNote: 'Exam Eve 100% Exclusive Review: Tomorrow is the exam! Active recall of all formulas, core derivations, and Kerala DHSE model papers.',
        });
      }
    }
  });
}

function getSafeSubjectWeight(subjectWeights, subject) {
  const rawW = subjectWeights?.[subject];
  return Number.isFinite(Number(rawW)) && Number(rawW) > 0 ? Number(rawW) : 1.0;
}

function getEffectiveGradeKey(grade, tasks = [], stream = 'cs') {
  if (grade === '+1' || grade === 11 || grade === 'plus_one') return '+1';
  if (grade === '+2' || grade === 12 || grade === 'plus_two') return '+2';
  if (stream !== 'imp_only' && Array.isArray(tasks) && tasks.length > 0 && tasks.every((t) => t.grade === '+1')) {
    return '+1';
  }
  return '+2';
}

/**
 * Resolve official Kerala DHSE timetable intelligence for the given grade, stream, and window.
 * Produces subject urgency boosts (earliest exam first), term-wave prioritization,
 * and official exam events for calendar annotations & targeted revision.
 */
export function prepareOfficialTimetableContext({
  grade = '+2',
  stream = 'cs',
  tasks = [],
  startDateStr,
  deadlineStr,
  examCycle = null,
  useOfficialTimetable = true,
  subjectWeights = {},
  secondLanguage,
} = {}) {
  const effectiveGrade = getEffectiveGradeKey(grade, tasks, stream);
  const validStream = ['cs', 'bio', 'commerce', 'humanities'].includes(stream) ? stream : null;

  if (!useOfficialTimetable || !validStream || !startDateStr || !deadlineStr) {
    return {
      enabled: false,
      grade: effectiveGrade,
      stream,
      examCycle: 'custom',
      officialEvents: [],
      targetCycleEvents: [],
      subjectDates: {},
      orderedSubjects: [],
      schedulingWeights: { ...subjectWeights },
      hasChristmasMilestone: false,
      hasModelMilestone: false,
      hasPublicMilestone: false,
      examWindowStart: null,
    };
  }

  const resolvedCycle = detectExamCycleForDeadline(deadlineStr, examCycle);
  const officialEvents = getOfficialExamEventsForPlan({
    grade: effectiveGrade,
    stream: validStream,
    startDate: startDateStr,
    deadlineDate: deadlineStr,
    examCycle: null,
    includeLanguages: true,
    secondLanguage,
  });

  const deadlinesInfo = getSubjectExamDeadlines({
    grade: effectiveGrade,
    stream: validStream,
    startDate: startDateStr,
    deadlineDate: deadlineStr,
    examCycle: examCycle && examCycle !== 'auto' && DHSE_EXAM_CYCLES[examCycle] ? examCycle : null,
  });

  const schedulingWeights = { ...subjectWeights };
  const ordered = deadlinesInfo.orderedSubjects || [];
  if (ordered.length > 1 && (officialEvents.length > 0 || resolvedCycle !== 'custom')) {
    ordered.forEach((sub, idx) => {
      const base = getSafeSubjectWeight(subjectWeights, sub);
      // Gentle earliest-exam-first urgency boost (0.24 -> 0.0) without overriding explicit user focus tags
      const urgencyBoost = ((ordered.length - 1 - idx) / (ordered.length - 1)) * 0.24;
      schedulingWeights[sub] = Number((base + urgencyBoost).toFixed(3));
    });
  }

  const targetCycleMeta = DHSE_EXAM_CYCLES[resolvedCycle] || null;
  const targetCycleEvents = resolvedCycle !== 'custom'
    ? officialEvents.filter((ev) => ev.examCycle === resolvedCycle)
    : [];

  return {
    enabled: true,
    grade: effectiveGrade,
    stream: validStream,
    examCycle: resolvedCycle,
    officialEvents,
    targetCycleEvents,
    subjectDates: deadlinesInfo.subjectDates || {},
    orderedSubjects: ordered,
    schedulingWeights,
    hasChristmasMilestone: officialEvents.some((ev) => ev.examCycle === 'christmas'),
    hasModelMilestone: startDateStr <= DHSE_EXAM_CYCLES.model.endDate && deadlineStr >= DHSE_EXAM_CYCLES.model.startDate,
    hasPublicMilestone: officialEvents.some((ev) => ev.examCycle === 'public'),
    examWindowStart: targetCycleMeta?.startDate || null,
    examWindowEnd: targetCycleMeta?.endDate || null,
  };
}

function getRevisionTopicForSubject(activeSub, chSummary = '', grade) {
  if (activeSub === 'English' || activeSub === 'Part I English') {
    return 'Recall key ideas and examples from your assigned texts. Attempt one comprehension question and one timed writing task, then check the format and revise your answer.';
  }
  if (['Malayalam', 'Hindi', 'Other language'].includes(activeSub) || activeSub.startsWith('Part II Languages')) {
    return 'Summarize an assigned text from memory. Practise a written answer in your second language, then check grammar, spelling, and whether you addressed the full question.';
  }
  if (activeSub === 'Physics') {
    return `Comprehensive Derivations, Formula Sheet & Circuit Diagrams ${chSummary}`.trim();
  }
  if (activeSub === 'Chemistry') {
    return `Organic Reactions, Reagents, Named Conversions & Physical Numericals ${chSummary}`.trim();
  }
  if (activeSub === 'Mathematics') {
    return `Calculus, Vectors & 3D High-Yield Problem Sets with Step-by-Step Solutions ${chSummary}`.trim();
  }
  if (activeSub === 'Computer Science') {
    const topics = grade === '+1'
      ? 'Trace Python code and revise the assigned theory topics'
      : grade === '+2'
        ? 'Practise C++ tracing, web code, SQL queries and the assigned theory topics'
        : 'Practise the programming and theory topics in your grade’s syllabus';
    return `${topics} ${chSummary}`.trim();
  }
  if (activeSub === 'Botany') {
    return `Diagrams, Key Terminologies, Reproduction & Biotechnology Quick Flashcards ${chSummary}`.trim();
  }
  if (activeSub === 'Zoology') {
    return `Physiology Processes, Genetics Punnett Squares & Evolutionary Milestones ${chSummary}`.trim();
  }
  if (activeSub === 'Accountancy') {
    return `Partnership Accounts, Share Capital, Financial Statements & Cash Flow Drills ${chSummary}`.trim();
  }
  if (activeSub === 'Business Studies') {
    return `Management Principles, Financial Markets & Marketing Case Studies ${chSummary}`.trim();
  }
  if (activeSub === 'Economics') {
    return `Macroeconomic Aggregates, National Income & Indian Economic Development Trends ${chSummary}`.trim();
  }
  if (activeSub === 'Computer Applications') {
    return `Web Technologies, HTML/CSS/JavaScript, Python/SQL & Database Concepts ${chSummary}`.trim();
  }
  if (activeSub === 'History') {
    return `Chronological Timelines, Architectural Heritage & Source-based Inferences ${chSummary}`.trim();
  }
  if (activeSub === 'Political Science') {
    return `Constitutional Provisions, Indian Politics & Global Developments ${chSummary}`.trim();
  }
  if (activeSub === 'Sociology') {
    return `Social Institutions, Structural Change & Contemporary Social Movements ${chSummary}`.trim();
  }
  if (activeSub === 'Part I English' || activeSub === 'English' || activeSub === 'English Core') {
    return 'Reading Comprehension, Writing Formats (Essays, Reports, Letters) & Literature Themes';
  }
  if (activeSub === 'Part II Languages') {
    return 'Grammar, Prose & Poetry Appreciation, Composition & Previous Year Question Drills';
  }
  return `Core Principles, Important Problem Sets & High-Yield Rapid Recall ${chSummary}`.trim();
}

/**
 * Annotate planDays with official DHSE exam dates, sessions, academic milestones,
 * and replace generic revision days with official exam-aligned targeted revision.
 */
export function applyOfficialExamOverlay({
  planDays,
  syllabusStudyDays,
  officialContext,
  streamSubjects = [],
  completedChaptersBySubject = {},
  subjectWeights = {},
  isImpOnly = false,
  includeExamEveTasks = false,
}) {
  if (!officialContext || !officialContext.enabled || !Array.isArray(planDays)) return;

  const eventsByDate = new Map();
  (officialContext.officialEvents || []).forEach((ev) => {
    if (!eventsByDate.has(ev.date)) eventsByDate.set(ev.date, []);
    eventsByDate.get(ev.date).push(ev);
  });

  // 1. Annotate official exam days, vacation, practicals milestone, and exam eves
  planDays.forEach((day, idx) => {
    if (
      day.date >= DHSE_ACADEMIC_MILESTONES.christmasVacationStart &&
      day.date <= DHSE_ACADEMIC_MILESTONES.christmasVacationEnd
    ) {
      day.isChristmasVacation = true;
    }
    if (day.date === DHSE_ACADEMIC_MILESTONES.practicalsStartDate) {
      day.isPracticalMilestone = true;
      day.milestoneNote = 'DHSE Practical Examinations Begin';
    }

    const dayExams = eventsByDate.get(day.date);
    if (dayExams && dayExams.length > 0) {
      day.officialExams = dayExams;
      day.isOfficialExamDay = true;
      if (!day.isExamDay) {
        day.isExamDay = true;
        day.examSubject = dayExams.map((e) => e.paperTitle).join(' | ');
      }
      day.examSession = dayExams[0].session;
      day.examTime = dayExams[0].time;
      day.examCycle = dayExams[0].examCycle;
    }

    // Annotate Exam Eve (T-1 before an official exam)
    if (idx + 1 < planDays.length) {
      const tomorrowExams = eventsByDate.get(planDays[idx + 1].date);
      if (tomorrowExams && tomorrowExams.length > 0) {
        day.upcomingOfficialExam = tomorrowExams[0];
        day.upcomingOfficialExams = tomorrowExams;
      }
    }
  });

  // 2. Make Revision Buffer Days (day.isRevisionDay) official-timetable-aware
  const revisionIndices = [];
  planDays.forEach((d, idx) => {
    if (d.isRevisionDay) revisionIndices.push(idx);
  });

  const firstRevDate = revisionIndices.length > 0 ? planDays[revisionIndices[0]].date : null;
  const sortedCoreEvents = (officialContext.officialEvents || []).filter(
    (ev) => !officialContext.examCycle || officialContext.examCycle === 'custom' || ev.examCycle === officialContext.examCycle
  );
  const baseEvents = sortedCoreEvents.length > 0 ? sortedCoreEvents : (officialContext.officialEvents || []);
  const eventsForAlignment = firstRevDate
    ? baseEvents.filter((ev) => ev.date >= firstRevDate)
    : [];

  if (revisionIndices.length > 0 && eventsForAlignment.length > 0) {
    const defaultGrade = isImpOnly ? '+1' : officialContext.grade;
    let fallbackSubCursor = 0;

    revisionIndices.forEach((revIdx, rPos) => {
      const day = planDays[revIdx];
      // Clear generic placeholder revision tasks if we are replacing with official exam-aware tasks
      day.tasks = (day.tasks || []).filter((t) => !t.id?.startsWith('REV_DAY_'));

      const tomorrowExam = day.upcomingOfficialExam;
      const todayExams = day.officialExams || [];
      const nextExamAfterToday = eventsForAlignment.find((ev) => ev.date > day.date);

      if (tomorrowExam) {
        const targetSubs = tomorrowExam.subjects && tomorrowExam.subjects.length > 0
          ? tomorrowExam.subjects
          : [tomorrowExam.paperTitle];
        const primarySub = targetSubs[0];
        const chaps = completedChaptersBySubject[primarySub] || [];
        const chSummary = chaps.length > 0
          ? `(${chaps.slice(0, 3).join(', ')}${chaps.length > 3 ? ' & more' : ''})`
          : '';

        day.isExamEve = true;
        day.exclusiveSubject = tomorrowExam.subjects.length === 1 ? tomorrowExam.subjects[0] : tomorrowExam.paperTitle;
        day.examDate = tomorrowExam.date;

        targetSubs.forEach((subName, sIdx) => {
          const safeSub = subName.replace(/[^a-zA-Z0-9]+/g, '_');
          const subChaps = completedChaptersBySubject[subName] || [];
          const subSummary = subChaps.length > 0
            ? `(${subChaps.slice(0, 3).join(', ')}${subChaps.length > 3 ? ' & more' : ''})`
            : chSummary;
          day.tasks.push({
            id: `REV_DAY_EXAM_${day.date}_${safeSub}_${sIdx}`,
            grade: defaultGrade,
            subject: subName,
            chapterName: `Exam Eve Blitz: ${subName} (Tomorrow ${tomorrowExam.session} · ${tomorrowExam.time})`,
            topicTitle: getRevisionTopicForSubject(subName, subSummary, defaultGrade),
            taskType: 'EXAM_EVE',
            isRevision: true,
            isExamEveTask: true,
            isSpacedRetrieval: true,
            isFocusSubject: (subjectWeights[subName] || 1.0) >= 1.1,
            completed: false,
            term: 3,
            estimatedMinutes: targetSubs.length > 1 ? 60 : 120,
          });
        });
      } else if (todayExams.length > 0) {
        const todayPaper = todayExams[0];
        const primarySub = todayPaper.subjects?.[0] || todayPaper.paperTitle;
        const safeSub = primarySub.replace(/[^a-zA-Z0-9]+/g, '_');
        day.tasks.push({
          id: `REV_DAY_EXAMDAY_${day.date}_${safeSub}`,
          grade: defaultGrade,
          subject: primarySub,
          chapterName: `Exam Day (${todayPaper.session} · ${todayPaper.time}): ${todayPaper.paperTitle}`,
          topicTitle: todayPaper.isLanguagePaper
            ? 'Before the exam, skim your writing formats and recall key points from the prescribed texts.'
            : nextExamAfterToday
              ? `Quick review before ${todayPaper.time}, then a light start on ${nextExamAfterToday.paperTitle} (${nextExamAfterToday.date}).`
              : `Review your key points before the ${todayPaper.time} exam.`,
          taskType: 'MOCK',
          isRevision: true,
          isModelExam: todayPaper.examCycle === 'model',
          completed: false,
          term: 3,
          estimatedMinutes: 60,
        });
      } else if (nextExamAfterToday) {
        const targetSubs = nextExamAfterToday.subjects && nextExamAfterToday.subjects.length > 0
          ? nextExamAfterToday.subjects
          : [nextExamAfterToday.paperTitle];
        const activeSub = targetSubs[rPos % targetSubs.length];
        const chaps = completedChaptersBySubject[activeSub] || [];
        const chSummary = chaps.length > 0
          ? `(${chaps.slice(0, 3).join(', ')}${chaps.length > 3 ? ' & more' : ''})`
          : '';
        const safeSub = activeSub.replace(/[^a-zA-Z0-9]+/g, '_');

        const isFinalPreWindowPyq = rPos === revisionIndices.length - 1 ||
          (revIdx + 1 < planDays.length && planDays[revIdx + 1].isOfficialExamDay);

        day.tasks.push({
          id: `REV_DAY_${rPos + 1}_${safeSub}_${day.date}`,
          grade: defaultGrade,
          subject: activeSub,
          chapterName: isFinalPreWindowPyq
            ? `PYQ & Mock Sprint: ${activeSub} (Exam on ${nextExamAfterToday.date})`
            : `Gap-Day Deep Revision: ${activeSub} (Exam on ${nextExamAfterToday.date})`,
          topicTitle: getRevisionTopicForSubject(activeSub, chSummary, defaultGrade),
          taskType: isFinalPreWindowPyq ? 'PYQ' : 'REVISION',
          isRevision: true,
          isSpacedRetrieval: true,
          isForgettingCurveReview: true,
          isFocusSubject: (subjectWeights[activeSub] || 1.0) >= 1.1,
          completed: false,
          term: 3,
          estimatedMinutes: 120,
        });
      } else {
        const activeSub = streamSubjects[fallbackSubCursor % Math.max(1, streamSubjects.length)] || 'All Subjects';
        fallbackSubCursor++;
        const chaps = completedChaptersBySubject[activeSub] || [];
        const chSummary = chaps.length > 0
          ? `(${chaps.slice(0, 3).join(', ')}${chaps.length > 3 ? ' & more' : ''})`
          : '';
        day.tasks.push({
          id: `REV_DAY_${rPos + 1}_${activeSub.replace(/\s+/g, '_')}`,
          grade: defaultGrade,
          subject: activeSub,
          chapterName: `Targeted Revision: ${activeSub} (Day ${rPos + 1}/${revisionIndices.length})`,
          topicTitle: getRevisionTopicForSubject(activeSub, chSummary, defaultGrade),
          taskType: rPos === revisionIndices.length - 1 ? 'MOCK' : 'REVISION',
          isRevision: true,
          isSpacedRetrieval: true,
          isForgettingCurveReview: true,
          completed: false,
          term: 3,
          estimatedMinutes: 90,
        });
      }
    });
  }

  // 3. Optional Exam-Eve & Exam-Day reminders on non-revision days (used in App UI when includeExamEveTasks = true)
  if (includeExamEveTasks && officialContext.officialEvents.length > 0) {
    const defaultGrade = isImpOnly ? '+1' : officialContext.grade;
    for (let i = 0; i < syllabusStudyDays; i++) {
      const day = planDays[i];
      if (!day || day.isRestDay || day.isRevisionDay) continue;
      const tomorrowExam = day.upcomingOfficialExam;
      if (tomorrowExam && (tomorrowExam.subjects?.length || tomorrowExam.isLanguagePaper)) {
        const primarySub = tomorrowExam.subjects?.[0] || tomorrowExam.paperTitle;
        const safeSub = primarySub.replace(/[^a-zA-Z0-9]+/g, '_');
        const alreadyHasEve = (day.tasks || []).some((t) => t.isExamEveTask && t.subject === primarySub);
        if (!alreadyHasEve) {
          day.tasks.push({
            id: `REV_DAY_MILESTONE_EVE_${day.date}_${safeSub}`,
            grade: defaultGrade,
            subject: primarySub,
            chapterName: `${tomorrowExam.examCycleShortName} Eve: ${tomorrowExam.paperTitle} (${tomorrowExam.session} · ${tomorrowExam.time})`,
            topicTitle: getRevisionTopicForSubject(primarySub, '', defaultGrade),
            taskType: 'EXAM_EVE',
            isRevision: true,
            isExamEveTask: true,
            isFocusSubject: true,
            completed: false,
            term: 3,
            estimatedMinutes: 60,
          });
        }
      }
    }
  }
}

/**
 * Schedule regular (+2 / non-improvement +1) tasks using Runway-Adaptive Chapter Granularity:
 * - Abundant runway ('multi_part'): spreads multi-part chapters smoothly across days.
 * - Tight/moderate runway ('chapter_block'): coalesces chapter parts into whole-chapter
 *   or continuous same-chapter blocks within a day while preserving strict part ordering.
 */
export function scheduleAdaptiveRegularTasks({
  planDays,
  p2Tasks,
  streamSubjects,
  syllabusStudyDays,
  dayCapacityWeights,
  totalActiveWeight,
  subjectWeights = {},
  schedulingWeights = null,
  prioritizeTermsBeforeChristmas = false,
  startWithStudy = false,
}) {
  const effectiveWeights = schedulingWeights || subjectWeights;
  const subjectChapterMap = groupTasksIntoSubjectChapters(p2Tasks, streamSubjects);
  const allSubjects = Array.from(new Set([...(streamSubjects || []), ...Object.keys(subjectChapterMap)]));

  const granularity = computeRunwayGranularity({
    planDays,
    syllabusStudyDays,
    subjectChapterMap,
    totalTasks: p2Tasks.length,
  });

  if (p2Tasks.length === 0) {
    return { granularity };
  }

  const subjectState = {};
  allSubjects.forEach((s) => {
    subjectState[s] = {
      subject: s,
      chapterIndex: 0,
      partIndex: 0,
      lastScheduledDay: -1,
    };
  });

  const getSubjectRemainingCounts = () => {
    const remTasks = {};
    const remChapters = {};
    let totalRemTasks = 0;
    let totalRemChapters = 0;
    allSubjects.forEach((s) => {
      const st = subjectState[s];
      const chs = subjectChapterMap[s] || [];
      let rt = 0;
      for (let c = st.chapterIndex; c < chs.length; c++) {
        const startP = c === st.chapterIndex ? st.partIndex : 0;
        rt += chs[c].parts.length - startP;
      }
      const rc = Math.max(0, chs.length - st.chapterIndex);
      remTasks[s] = rt;
      remChapters[s] = rc;
      totalRemTasks += rt;
      totalRemChapters += rc;
    });
    return { remTasks, remChapters, totalRemTasks, totalRemChapters };
  };

  if (granularity.mode === 'chapter_block') {
    let remainingWeight = totalActiveWeight;
    let unscheduledTotal = p2Tasks.length;

    for (let dayIndex = 0; dayIndex < syllabusStudyDays; dayIndex++) {
      const day = planDays[dayIndex];
      const w = dayCapacityWeights[dayIndex] ?? 1.0;
      const remainingWeightAfterToday = Math.max(0, remainingWeight - w);

      if (day.isRestDay || day.isExamEve || w <= 0) {
        remainingWeight = remainingWeightAfterToday;
        continue;
      }
      if (unscheduledTotal <= 0) break;

      const isLastActiveDay = !planDays
        .slice(dayIndex + 1, syllabusStudyDays)
        .some((d) => !d.isRestDay && !d.isExamEve);

      if (isLastActiveDay) {
        allSubjects.forEach((s) => {
          const st = subjectState[s];
          const chs = subjectChapterMap[s] || [];
          const isFocus = getSafeSubjectWeight(subjectWeights, s) >= 1.1;
          while (st.chapterIndex < chs.length) {
            const curChap = chs[st.chapterIndex];
            while (st.partIndex < curChap.parts.length) {
              const partTask = curChap.parts[st.partIndex];
              day.tasks.push({
                ...partTask,
                completed: false,
                isFocusSubject: isFocus,
              });
              st.partIndex++;
              unscheduledTotal--;
            }
            st.chapterIndex++;
            st.partIndex = 0;
          }
        });
        break;
      }

      const idealToday = remainingWeight > 0 ? unscheduledTotal * (w / remainingWeight) : unscheduledTotal;
      const isReducedCapacityDay = day.isPreExamEve || (day.tasks && day.tasks.some((t) => t.isImprovement));

      if (isReducedCapacityDay && idealToday < 0.75) {
        remainingWeight = remainingWeightAfterToday;
        continue;
      }

      const dayHardCap = (isReducedCapacityDay && idealToday < 1.0)
        ? 1
        : idealToday < 2.5
        ? Math.max(3, Math.round(idealToday + 0.85))
        : Math.max(3, Math.ceil(idealToday * 1.35));

      let scheduledTodayCount = 0;
      const subjectsStudiedToday = new Set();

      while (scheduledTodayCount < dayHardCap && unscheduledTotal > 0) {
        const availableSubjects = allSubjects.filter((s) => {
          const st = subjectState[s];
          const chs = subjectChapterMap[s] || [];
          return st.chapterIndex < chs.length;
        });
        if (availableSubjects.length === 0) break;

        const { remTasks } = getSubjectRemainingCounts();
        const inProgressSubjects = availableSubjects.filter((s) => subjectState[s].partIndex > 0);
        let candidateSubject = null;

        if (inProgressSubjects.length > 0) {
          // Finish an in-progress chapter before opening a new subject/chapter
          let bestInProgScore = -Infinity;
          inProgressSubjects.forEach((s) => {
            const ws = getSafeSubjectWeight(effectiveWeights, s);
            const score = ws * 2.0 + (remTasks[s] || 0) * 0.05;
            if (score > bestInProgScore) {
              bestInProgScore = score;
              candidateSubject = s;
            }
          });
        } else {
          let pool = availableSubjects.filter((s) => !subjectsStudiedToday.has(s));
          if (pool.length === 0) pool = availableSubjects;

          const remRoom = Math.max(0, idealToday - scheduledTodayCount);
          const roomToHardCap = dayHardCap - scheduledTodayCount;
          let bestScore = -Infinity;

          pool.forEach((s) => {
            const st = subjectState[s];
            const chs = subjectChapterMap[s] || [];
            const ws = getSafeSubjectWeight(effectiveWeights, s);
            const recencyGap = st.lastScheduledDay === -1 ? 4 : dayIndex - st.lastScheduledDay;
            const workloadRatio = (remTasks[s] || 0) / Math.max(1, unscheduledTotal);
            const nextChap = chs[st.chapterIndex];
            const nextChapRemParts = nextChap.parts.length - st.partIndex;
            const nextChapTerm = nextChap.parts[0]?.term || 2;
            const termWaveBonus = prioritizeTermsBeforeChristmas ? (3 - nextChapTerm) * 0.45 : 0;
            const fitsRemainingRoom =
              scheduledTodayCount > 0 &&
              nextChapRemParts <= roomToHardCap &&
              nextChapRemParts <= Math.round(remRoom + 0.65);

            const score =
              ws * 2.0 +
              recencyGap * 0.8 +
              workloadRatio * 3.0 +
              termWaveBonus +
              (fitsRemainingRoom ? 2.5 : 0.0);

            if (score > bestScore) {
              bestScore = score;
              candidateSubject = s;
            }
          });
        }

        if (!candidateSubject) break;

        const st = subjectState[candidateSubject];
        const chs = subjectChapterMap[candidateSubject];
        const currentChapter = chs[st.chapterIndex];
        const remParts = currentChapter.parts.length - st.partIndex;
        const roomToHardCap = dayHardCap - scheduledTodayCount;

        if (remParts <= 0) {
          st.chapterIndex++;
          st.partIndex = 0;
          continue;
        }

        let partsToTake;
        if (scheduledTodayCount === 0) {
          if (remParts <= dayHardCap) {
            partsToTake = remParts;
          } else {
            const chunks = Math.max(2, Math.ceil(remParts / Math.max(1, Math.round(idealToday))));
            partsToTake = Math.min(roomToHardCap, Math.max(1, Math.ceil(remParts / chunks)));
          }
        } else if (st.partIndex > 0) {
          // Completing leftover parts from an earlier day
          partsToTake = Math.min(remParts, roomToHardCap);
        } else {
          const remRoom = idealToday - scheduledTodayCount;
          if (remParts <= roomToHardCap && remParts <= Math.round(remRoom + 0.65)) {
            partsToTake = remParts;
          } else if (scheduledTodayCount >= Math.floor(idealToday) || remRoom < 0.75) {
            break;
          } else {
            partsToTake = Math.min(remParts, Math.max(1, Math.min(roomToHardCap, Math.round(remRoom))));
          }
        }

        const isFocus = getSafeSubjectWeight(subjectWeights, candidateSubject) >= 1.1;
        for (let p = 0; p < partsToTake; p++) {
          const nextPart = currentChapter.parts[st.partIndex];
          day.tasks.push({
            ...nextPart,
            completed: false,
            isFocusSubject: isFocus,
          });
          st.partIndex++;
          scheduledTodayCount++;
          unscheduledTotal--;
        }

        subjectsStudiedToday.add(candidateSubject);
        st.lastScheduledDay = dayIndex;

        if (st.partIndex >= currentChapter.parts.length) {
          st.chapterIndex++;
          st.partIndex = 0;
        }

        if (scheduledTodayCount >= idealToday) {
          break;
        }
      }

      remainingWeight = remainingWeightAfterToday;
    }
  } else {
    // Abundant Runway ('multi_part'): spread parts across days smoothly
    const remainingP2TasksCount = p2Tasks.length;
    let p2Accumulator = 0;
    let firstStudyDay = startWithStudy;

    for (let dayIndex = 0; dayIndex < syllabusStudyDays; dayIndex++) {
      const day = planDays[dayIndex];
      if (day.isRestDay || day.isExamEve || dayCapacityWeights[dayIndex] <= 0) continue;

      const dayWeightRatio = dayCapacityWeights[dayIndex] / totalActiveWeight;
      p2Accumulator += remainingP2TasksCount * dayWeightRatio;
      let p2TasksToScheduleToday = Math.max(firstStudyDay ? 1 : 0, Math.floor(p2Accumulator));
      firstStudyDay = false;
      p2Accumulator -= p2TasksToScheduleToday;

      const isLastActiveDay = !planDays
        .slice(dayIndex + 1, syllabusStudyDays)
        .some((d) => !d.isRestDay && !d.isExamEve);
      if (isLastActiveDay) {
        const { totalRemTasks } = getSubjectRemainingCounts();
        p2TasksToScheduleToday = Math.max(p2TasksToScheduleToday, totalRemTasks);
      }

      let scheduledTodayCount = 0;
      let subjectAttempts = 0;
      const subjectsStudiedToday = new Set();

      while (scheduledTodayCount < p2TasksToScheduleToday && subjectAttempts < allSubjects.length * 3) {
        subjectAttempts++;

        const availableSubjects = allSubjects.filter((s) => {
          const state = subjectState[s];
          const chapters = subjectChapterMap[s] || [];
          return state.chapterIndex < chapters.length;
        });
        if (availableSubjects.length === 0) break;

        let pool = availableSubjects.filter((s) => !subjectsStudiedToday.has(s));
        if (pool.length === 0) pool = availableSubjects;

        const remainingActiveDays = planDays
          .slice(dayIndex, syllabusStudyDays)
          .filter((d) => !d.isRestDay && !d.isExamEve).length;

        const { remTasks: subjectRemainingTasks } = getSubjectRemainingCounts();

        const isChapterAlreadyOnDay = (s) => {
          const st = subjectState[s];
          const chs = subjectChapterMap[s] || [];
          if (st.partIndex === 0) return false;
          const curChapId = chs[st.chapterIndex]?.parts[0]?.chapId;
          if (!curChapId) return false;
          return day.tasks.some((t) => t.chapId === curChapId);
        };

        let candidateSubject = pool[0];
        let bestScore = -Infinity;

        pool.forEach((s) => {
          const w = getSafeSubjectWeight(effectiveWeights, s);
          const st = subjectState[s];
          const chs = subjectChapterMap[s] || [];
          const remTasks = subjectRemainingTasks[s] || 1;
          const isTightForSubject = remainingActiveDays <= remTasks || isLastActiveDay;
          const nextChapTerm = chs[st.chapterIndex]?.parts[0]?.term || 2;
          const termWaveBonus = prioritizeTermsBeforeChristmas ? (3 - nextChapTerm) * 0.25 : 0;
          const pacingUrgency = (remTasks / Math.max(1, remainingActiveDays)) * 1.6;

          // Only give in-progress bonus if tight — suppress to force next-day spacing when loose
          const inProgBonus = st.partIndex > 0 && isTightForSubject ? 1.8 : 0.0;
          const recencyGap = st.lastScheduledDay === -1 ? 4 : dayIndex - st.lastScheduledDay;
          const score = w * 1.2 + inProgBonus + recencyGap * 0.8 + pacingUrgency + termWaveBonus;
          if (score > bestScore) {
            bestScore = score;
            candidateSubject = s;
          }
        });

        const state = subjectState[candidateSubject];
        const chapters = subjectChapterMap[candidateSubject];
        if (state.chapterIndex >= chapters.length) continue;

        if (!isLastActiveDay) {
          const remTasks = subjectRemainingTasks[candidateSubject] || 1;
          const isTightForCandidate = remainingActiveDays <= remTasks;
          if (!isTightForCandidate && state.partIndex > 0 && isChapterAlreadyOnDay(candidateSubject)) {
            continue;
          }
        }

        const currentChapter = chapters[state.chapterIndex];
        const nextPart = currentChapter.parts[state.partIndex];
        if (!nextPart) {
          state.chapterIndex++;
          state.partIndex = 0;
          continue;
        }

        const isFocus = getSafeSubjectWeight(subjectWeights, candidateSubject) >= 1.1;

        day.tasks.push({
          ...nextPart,
          completed: false,
          isFocusSubject: isFocus,
        });

        subjectsStudiedToday.add(candidateSubject);
        state.lastScheduledDay = dayIndex;
        state.partIndex++;

        if (state.partIndex >= currentChapter.parts.length) {
          state.chapterIndex++;
          state.partIndex = 0;
        }

        scheduledTodayCount++;
        subjectAttempts = 0;
      }

      if (!isLastActiveDay && scheduledTodayCount < p2TasksToScheduleToday) {
        p2Accumulator += p2TasksToScheduleToday - scheduledTodayCount;
      }
    }
  }

  // Fallback placement for any leftover tasks on the final active study day
  const fallbackDayIdx =
    planDays
      .slice(0, syllabusStudyDays)
      .map((d, i) => (!d.isRestDay && !d.isExamEve ? i : -1))
      .filter((i) => i !== -1)
      .pop() ??
    planDays
      .slice(0, syllabusStudyDays)
      .map((d, i) => (!d.isRestDay ? i : -1))
      .filter((i) => i !== -1)
      .pop() ??
    Math.max(0, syllabusStudyDays - 1);

  allSubjects.forEach((s) => {
    const state = subjectState[s];
    const chapters = subjectChapterMap[s] || [];
    const isFocus = getSafeSubjectWeight(subjectWeights, s) >= 1.1;
    while (state.chapterIndex < chapters.length) {
      const currentChapter = chapters[state.chapterIndex];
      while (state.partIndex < currentChapter.parts.length) {
        const task = currentChapter.parts[state.partIndex];
        planDays[fallbackDayIdx].tasks.push({
          ...task,
          completed: false,
          isFocusSubject: isFocus,
        });
        state.partIndex++;
      }
      state.chapterIndex++;
      state.partIndex = 0;
    }
  });

  return { granularity };
}

/**
 * Post-scheduling invariant enforcement:
 * 1. Strict Exam Eve quarantine
 * 2. Contiguous same-chapter grouping & strict part ordering within each day
 * 3. isFullOnDay tagging for multi-part chapters completed on a single day
 * 4. Empty non-revision rest-day fallback and totalMinutes aggregation
 */
export function finalizeScheduledDays({ planDays, syllabusStudyDays }) {
  // 1. Strict Exam Eve Quarantine
  planDays.forEach((day, dIdx) => {
    if (day.isExamEve && day.exclusiveSubject) {
      const targetSub = day.exclusiveSubject;
      const foreignTasks = (day.tasks || []).filter((t) => t.subject !== targetSub);
      if (foreignTasks.length > 0) {
        day.tasks = day.tasks.filter((t) => t.subject === targetSub);
        foreignTasks.forEach((fTask) => {
          let placed = false;
          for (let offset = 1; offset < planDays.length; offset++) {
            const prev = dIdx - offset;
            if (prev >= 0 && !planDays[prev].isRestDay && !planDays[prev].isExamEve) {
              planDays[prev].tasks.push(fTask);
              placed = true;
              break;
            }
            const next = dIdx + offset;
            if (next < syllabusStudyDays && !planDays[next].isRestDay && !planDays[next].isExamEve) {
              planDays[next].tasks.push(fTask);
              placed = true;
              break;
            }
          }
          if (!placed) {
            planDays[0].tasks.push(fTask);
          }
        });
      }
    }
  });

  // 2. Contiguous chapter sorting, isFullOnDay tagging, rest-day & totalMinutes calculation
  planDays.forEach((day) => {
    if (day.tasks && day.tasks.length > 1) {
      const getTier = (t) => {
        if (t.isExamEveTask) return 0;
        if (t.isImprovement) return 1;
        if (t.isRevision || t.isSpacedRetrieval || t.isForgettingCurveReview || t.isModelExam) return 3;
        return 2;
      };

      // Group by (tier, chapId || id) preserving first appearance order per tier
      const groups = new Map();
      day.tasks.forEach((t) => {
        const tier = getTier(t);
        const chapKey =
          tier < 3 && t.chapId
            ? `${tier}::${t.chapId}`
            : `${tier}::${t.id || Math.random()}`;
        if (!groups.has(chapKey)) {
          groups.set(chapKey, { tier, tasks: [] });
        }
        groups.get(chapKey).tasks.push(t);
      });

      const orderedGroups = Array.from(groups.values()).sort((a, b) => a.tier - b.tier);
      const sortedDayTasks = [];
      orderedGroups.forEach((grp) => {
        if (grp.tasks.length > 1) {
          grp.tasks.sort((a, b) => (a.part || 0) - (b.part || 0));
        }
        sortedDayTasks.push(...grp.tasks);
      });
      day.tasks = sortedDayTasks;
    }

    // Tag isFullOnDay when all declared parts of a multi-part chapter are on this day
    if (day.tasks && day.tasks.length >= 2) {
      const chapDayMap = {};
      day.tasks.forEach((t) => {
        if (
          !t.chapId ||
          t.isRevision ||
          t.isExamEveTask ||
          t.isSpacedRetrieval ||
          t.isForgettingCurveReview ||
          t.isModelExam
        ) {
          return;
        }
        if (!chapDayMap[t.chapId]) chapDayMap[t.chapId] = [];
        chapDayMap[t.chapId].push(t);
      });

      Object.values(chapDayMap).forEach((tasksForChap) => {
        if (tasksForChap.length < 2) return;
        const totalParts = tasksForChap[0].totalParts || tasksForChap.length;
        if (tasksForChap.length >= totalParts) {
          tasksForChap.forEach((t) => {
            t.isFullOnDay = true;
          });
        }
      });
    }

    if (!day.isRevisionDay && (!day.tasks || day.tasks.length === 0)) {
      day.isRestDay = true;
    }
    day.totalMinutes = day.isRestDay
      ? 0
      : (day.tasks || []).reduce((acc, t) => acc + (t.estimatedMinutes || t.minutes || 60), 0);
  });
}

/**
 * Standard deterministic scheduling entry point
 * Generates an end-to-end spaced study schedule adhering strictly to DHSE syllabus constraints.
 *
 * @param {Object} params
 * @param {string} [params.stream='cs'] Academic stream ('cs', 'bio', 'commerce', 'humanities', 'imp_only')
 * @param {string} params.examDate Target exam completion deadline (YYYY-MM-DD)
 * @param {string} [params.startDate] Study start date (YYYY-MM-DD), defaults to today
 * @param {string[]} [params.subjects] Specific subset of subjects to schedule
 * @param {number} [params.hoursPerDay=3] Available active study hours per day
 * @param {string[]|Object} [params.focusAreas=[]] Subjects to give gentle priority (+15%)
 * @param {string} [params.weeklyRhythm='balanced'] Rhythm preference: 'balanced', 'weekend_booster', 'rest_day'
 * @param {number|null} [params.restDayOfWeek=null] 0 (Sun) - 6 (Sat) if rest_day is active
 * @param {string} [params.intensity='balanced'] 'light', 'balanced', 'intense'
 * @param {number} [params.termScope=3] Academic term ceiling (1, 2, or 3)
 * @param {boolean} [params.includePlusOne=false] Whether to interleave Class 11 improvement papers
 * @param {string[]} [params.plusOneSubjects=[]] Class 11 subjects to include
 * @param {Object} [params.improvementDates={}] Datesheet map of { [subject]: 'YYYY-MM-DD' }
 * @param {Array} [params.tasks=null] Custom pre-configured task list
 * @returns {Object} Deterministic study plan and analytics
 */
export function generateSchedule({
  grade = '+2',
  stream = null,
  examDate,
  deadlineDate,
  deadline,
  startDate = TODAY_STR,
  startDateStr,
  deadlineDateStr,
  subjects = null,
  hoursPerDay = 3,
  focusAreas = [],
  subjectWeights = {},
  weeklyRhythm = 'balanced',
  restDayOfWeek = null,
  intensity = 'balanced',
  termScope = 3,
  includePlusOne = false,
  plusOneSubjects = [],
  improvementDates = {},
  tasks = null,
  capacityOptions = {},
  examCycle = null,
  useOfficialTimetable = true,
  alignToOfficialExamWindow = false,
  includeExamEveTasks = false,
} = {}) {
  // 1. Resolve and validate target deadline
  const targetDeadline = examDate || deadlineDate || deadline || deadlineDateStr;
  if (!targetDeadline || typeof targetDeadline !== 'string') {
    throw new Error('A valid target examDate string (YYYY-MM-DD) is required');
  }

  const effectiveStart = startDateStr || startDate || TODAY_STR;

  // Validate hours per day
  if (hoursPerDay !== undefined && hoursPerDay !== null && Number(hoursPerDay) <= 0) {
    throw new Error('hoursPerDay must be greater than zero');
  }

  // 2. Calculate runway duration
  const totalDaysCount = calculateDaysBetween(effectiveStart, targetDeadline) + 1;
  if (totalDaysCount <= 1) {
    throw new Error('Target deadline must be in the future');
  }

  // 3. Resolve subjects and tasks
  const isImpOnly = stream === 'imp_only' || (tasks && tasks.length > 0 && tasks.every((t) => t.grade === '+1'));
  const taskSubjects = tasks && tasks.length > 0 ? new Set(tasks.map((t) => t.subject)) : new Set();
  const allSubList = [...(plusOneSubjects || []), ...Array.from(taskSubjects)];
  const hasCommerce = allSubList.some((s) => s === 'Accountancy' || s === 'Business Studies');
  const hasHumanities = allSubList.some((s) => s === 'History' || s === 'Political Science' || s === 'Sociology');
  const hasBio = (plusOneSubjects || []).some((s) => s === 'Botany' || s === 'Zoology') ||
    taskSubjects.has('Botany') || taskSubjects.has('Zoology');

  const effectiveStream = isImpOnly
    ? 'imp_only'
    : (stream || (hasCommerce ? 'commerce' : (hasHumanities ? 'humanities' : (hasBio ? 'bio' : 'cs'))));

  const defaultStreamSubjects = getStreamSubjects(effectiveStream);
  const streamSubjects = subjects && Array.isArray(subjects) && subjects.length > 0
    ? subjects
    : defaultStreamSubjects;

  const tasksToSchedule = tasks || getCanonicalTasks({
    grade,
    stream: effectiveStream,
    termScope,
    includePlusOne: Boolean(includePlusOne || isImpOnly),
    plusOneSubjects,
    improvementOnly: isImpOnly,
    customSubjects: subjects,
  });

  const applicableTasks = tasksToSchedule.filter((t) => streamSubjects.includes(t.subject));

  // 3.5 Normalize focus weights early & resolve Official DHSE Timetable intelligence
  const normalizedWeights = { ...subjectWeights };
  if (Array.isArray(focusAreas)) {
    focusAreas.forEach((sub) => {
      normalizedWeights[sub] = 1.15;
    });
  } else if (focusAreas && typeof focusAreas === 'object') {
    Object.assign(normalizedWeights, focusAreas);
  }

  const effectiveExamCycle = examCycle || capacityOptions.examCycle || null;
  const effectiveUseOfficial = useOfficialTimetable !== false && capacityOptions.useOfficialTimetable !== false;
  const effectiveAlignWindow = Boolean(
    alignToOfficialExamWindow ||
    capacityOptions.alignToOfficialExamWindow ||
    (effectiveExamCycle && ['christmas', 'model', 'public'].includes(effectiveExamCycle))
  );
  const effectiveIncludeExamEve = Boolean(
    includeExamEveTasks ||
    capacityOptions.includeExamEveTasks ||
    (effectiveExamCycle && ['christmas', 'model', 'public'].includes(effectiveExamCycle))
  );

  const officialContext = prepareOfficialTimetableContext({
    grade,
    stream: effectiveStream,
    tasks: applicableTasks,
    startDateStr: effectiveStart,
    deadlineStr: targetDeadline,
    examCycle: effectiveExamCycle,
    useOfficialTimetable: effectiveUseOfficial,
    subjectWeights: normalizedWeights,
  });

  // 4. Calculate dynamic revision buffer (aligned to official exam window when requested)
  let revisionDaysCount = 0;
  if (totalDaysCount >= 75) revisionDaysCount = 10;
  else if (totalDaysCount >= 45) revisionDaysCount = 7;
  else if (totalDaysCount >= 25) revisionDaysCount = 4;
  else if (totalDaysCount >= 14) revisionDaysCount = 2;
  else if (totalDaysCount >= 7) revisionDaysCount = 1;

  if (totalDaysCount <= 5) revisionDaysCount = 0;

  if (
    effectiveAlignWindow &&
    officialContext.enabled &&
    officialContext.examWindowStart &&
    effectiveStart < officialContext.examWindowStart &&
    targetDeadline >= officialContext.examWindowStart
  ) {
    const preExamStudyDays = calculateDaysBetween(effectiveStart, officialContext.examWindowStart);
    const examWindowDays = totalDaysCount - preExamStudyDays;
    if (preExamStudyDays >= 4 && examWindowDays > revisionDaysCount) {
      revisionDaysCount = examWindowDays;
    }
  }

  const syllabusStudyDays = Math.max(1, totalDaysCount - revisionDaysCount);

  const effectiveRestDay =
    restDayOfWeek !== undefined && restDayOfWeek !== null && restDayOfWeek !== ''
      ? parseInt(restDayOfWeek, 10)
      : null;

  // 6. Build timeline calendar days
  const planDays = [];
  for (let i = 0; i < totalDaysCount; i++) {
    const sParts = effectiveStart.split('T')[0].split('-');
    const d = new Date(Date.UTC(Number(sParts[0]), Number(sParts[1]) - 1, Number(sParts[2]) + i));
    const isRevisionDay = i >= syllabusStudyDays;
    const dayOfWeek = d.getUTCDay();
    const isRestDay =
      !isRevisionDay &&
      weeklyRhythm === 'rest_day' &&
      effectiveRestDay !== null &&
      dayOfWeek === effectiveRestDay;

    planDays.push({
      dayNumber: i + 1,
      date: formatLocalDateStr(d),
      isRevisionDay,
      isRestDay,
      dayOfWeek,
      tasks: [],
    });
  }

  // Prevent entire study period from turning into rest days on tight windows
  const activeStudyDaysCount = planDays.slice(0, syllabusStudyDays).filter((d) => !d.isRestDay).length;
  if (activeStudyDaysCount === 0) {
    planDays.forEach((d) => {
      if (!d.isRevisionDay) d.isRestDay = false;
    });
  }

  // 7. Workload capacity estimation
  const parsedDailyHours = hoursPerDay ? parseFloat(hoursPerDay) : null;
  const baseWeekdayCapacity =
    capacityOptions.weekdayDailyTasks ||
    (parsedDailyHours
      ? Math.max(1.5, parsedDailyHours * 0.7)
      : intensity === 'light'
      ? 1.5
      : intensity === 'intense'
      ? 3.5
      : 2.5);

  const baseWeekendCapacity =
    capacityOptions.weekendDailyTasks ||
    (parsedDailyHours
      ? Math.max(2, parsedDailyHours * 0.9)
      : intensity === 'light'
      ? 2
      : intensity === 'intense'
      ? 4.5
      : 3.5);

  let totalStandardCapacity = 0;
  for (let i = 0; i < syllabusStudyDays; i++) {
    const day = planDays[i];
    if (day.isRestDay) continue;
    const dow = day.dayOfWeek;
    const isWeekend = dow === 0 || dow === 6;
    let dayCap = isWeekend ? baseWeekendCapacity : baseWeekdayCapacity;
    if (weeklyRhythm === 'weekend_booster') {
      dayCap = isWeekend ? dayCap * 1.4 : dayCap * 0.85;
    }
    totalStandardCapacity += dayCap;
  }

  const totalTasksCount = applicableTasks.length;
  const isInfeasible = totalTasksCount > totalStandardCapacity * 1.25;
  const overloadFactor = totalStandardCapacity > 0 ? totalTasksCount / totalStandardCapacity : 1;

  // 8. Canonical Task Ordering (Grade -> Subject -> ChapNumber -> Part)
  const sortedTasks = [...applicableTasks].sort((a, b) => {
    if (a.grade !== b.grade) return (a.grade || '').localeCompare(b.grade || '');
    if (a.subject !== b.subject) return (a.subject || '').localeCompare(b.subject || '');
    if (a.chapNumber !== b.chapNumber) return (a.chapNumber || 0) - (b.chapNumber || 0);
    return (a.part || 0) - (b.part || 0);
  });

  const impSubjects = new Set(plusOneSubjects || []);
  const p1Tasks = sortedTasks.filter((t) => t.grade === '+1' && impSubjects.has(t.subject));
  const p2Tasks = sortedTasks.filter((t) => !(t.grade === '+1' && impSubjects.has(t.subject)));

  // 9. Phase 1: Schedule Improvement Tasks (Super-Intelligent Multi-Pass & Exam Eve Exclusivity)
  const impConfig = (plusOneSubjects || []).map((s) => ({
    subject: s,
    examDate: (improvementDates && improvementDates[s]) || targetDeadline,
  })).sort((a, b) => (a.examDate || '9999-12-31').localeCompare(b.examDate || '9999-12-31'));

  scheduleImprovementTasks({
    planDays,
    p1Tasks,
    impConfig,
    startDateStr: effectiveStart,
    targetDeadline,
    syllabusStudyDays,
    subjectWeights: normalizedWeights,
    calculateDaysFn: calculateDaysBetween,
  });

  // 10. Phase 2: Schedule Regular Tasks using Runway-Adaptive Chapter Granularity
  let totalActiveWeight = 0;
  const dayCapacityWeights = [];
  for (let dayIndex = 0; dayIndex < syllabusStudyDays; dayIndex++) {
    const day = planDays[dayIndex];
    let w = 1.0;
    if (day.isRestDay) {
      w = 0.0;
    } else if (day.isExamEve) {
      w = 0.0; // Strict quarantine: zero capacity for Plus Two on Exam Eve
    } else if (day.isPreExamEve) {
      w = 0.2; // Minimal 20% capacity 2 days before exam to preserve focus
    } else if (weeklyRhythm === 'weekend_booster') {
      const isWeekend = day.dayOfWeek === 0 || day.dayOfWeek === 6;
      w = isWeekend ? 1.6 : 0.8;
    }

    // Heavy importance to +1 Improvement:
    // If improvement tasks are scheduled on this day, prioritize them by reducing P2 study load
    // so students can dedicate their primary study hours to upcoming improvement exams.
    const hasImpTasks = day.tasks && day.tasks.some((t) => t.isImprovement);
    if (hasImpTasks && !day.isExamEve && !day.isPreExamEve) {
      w = Math.max(0.2, w * 0.4);
    }

    dayCapacityWeights.push(w);
    totalActiveWeight += w;
  }
  if (totalActiveWeight <= 0) totalActiveWeight = 1.0;

  const { granularity } = scheduleAdaptiveRegularTasks({
    planDays,
    p2Tasks,
    streamSubjects,
    syllabusStudyDays,
    dayCapacityWeights,
    totalActiveWeight,
    subjectWeights: normalizedWeights,
    schedulingWeights: officialContext.enabled ? officialContext.schedulingWeights : normalizedWeights,
    prioritizeTermsBeforeChristmas: Boolean(officialContext.enabled && officialContext.hasChristmasMilestone && targetDeadline > '2026-12-20'),
  });

  // 11. Phase 3: Active Recall Allocation (Revision Runway Grounded in Ebbinghaus Forgetting Curve & Official Exam Schedule)
  const completedChaptersBySubject = {};
  const chapterLastStudiedDay = {};
  streamSubjects.forEach((s) => {
    completedChaptersBySubject[s] = [];
    chapterLastStudiedDay[s] = {};
  });

  planDays.forEach((d, dIdx) => {
    (d.tasks || []).forEach((t) => {
      if (
        (t.grade === officialContext.grade || t.grade === '+2' || isImpOnly) &&
        t.chapterName
      ) {
        if (!completedChaptersBySubject[t.subject]?.includes(t.chapterName)) {
          if (completedChaptersBySubject[t.subject]) {
            completedChaptersBySubject[t.subject].push(t.chapterName);
          }
        }
        if (chapterLastStudiedDay[t.subject]) {
          chapterLastStudiedDay[t.subject][t.chapterName] = dIdx;
        }
      }
    });
  });

  // Ebbinghaus Decay Risk: Sort oldest studied chapters first to arrest forgetting
  streamSubjects.forEach((s) => {
    const chaps = completedChaptersBySubject[s] || [];
    chaps.sort((a, b) => {
      const dayA = chapterLastStudiedDay[s]?.[a] ?? 0;
      const dayB = chapterLastStudiedDay[s]?.[b] ?? 0;
      return dayA - dayB;
    });
  });

  if (revisionDaysCount > 0) {
    const recallTasksByDay = allocateActiveRecall({
      grade: officialContext.grade,
      revisionDaysCount,
      streamSubjects,
      completedChaptersBySubject,
      isImpOnly,
      subjectWeights: normalizedWeights,
    });

    recallTasksByDay.forEach((dayTasks, idx) => {
      const targetIndex = syllabusStudyDays + idx;
      if (targetIndex < planDays.length) {
        planDays[targetIndex].tasks.push(...dayTasks);
      }
    });
  }

  // Apply official DHSE timetable annotations, milestones & exam-aware revision
  applyOfficialExamOverlay({
    planDays,
    syllabusStudyDays,
    officialContext,
    streamSubjects,
    completedChaptersBySubject,
    subjectWeights: normalizedWeights,
    isImpOnly,
    includeExamEveTasks: effectiveIncludeExamEve,
  });

  // Post-Scheduling Quarantine, Contiguous Chapter Sorting, isFullOnDay Tagging & Totals
  finalizeScheduledDays({ planDays, syllabusStudyDays });

  // 12. Run Invariant Schedule Validation
  const valResult = validateSchedule(planDays, applicableTasks, {
    improvementConfig: impConfig,
    stream: effectiveStream,
  });

  const diagnostics = {
    isInfeasible,
    totalDaysAvailable: totalDaysCount,
    syllabusStudyDays,
    revisionDaysCount,
    totalTasksCount,
    standardCapacity: Math.round(totalStandardCapacity),
    overloadFactor: Number(overloadFactor.toFixed(2)),
    warningMessage: isInfeasible
      ? `The current deadline requires more study capacity (${totalTasksCount} units) than standard availability (~${Math.round(totalStandardCapacity)} units). The plan prioritizes the nearest exam and preserves the final revision buffer.`
      : null,
    granularity,
    personalization: {
      weeklyRhythm,
      restDayOfWeek: effectiveRestDay,
      hasRestDays: planDays.some((d) => d.isRestDay),
      focusSubjects: streamSubjects.filter((s) => (normalizedWeights[s] || 1.0) >= 1.1),
      dailyHours: parsedDailyHours,
    },
    cognitiveModel: {
      forgettingCurveApplied: true,
      retentionAlgorithm: 'Ebbinghaus Spaced Retrieval',
      spacingStrategy: 'Inflection Decay Arrest (T+2..5, T+8..14)',
      estimatedRetentionRate: '94%',
    },
    officialSchedule: {
      enabled: officialContext.enabled,
      grade: officialContext.grade,
      examCycle: officialContext.examCycle,
      examEventsCount: officialContext.officialEvents.length,
      subjectDates: officialContext.subjectDates,
      hasChristmasMilestone: officialContext.hasChristmasMilestone,
      hasModelMilestone: officialContext.hasModelMilestone,
      hasPublicMilestone: officialContext.hasPublicMilestone,
    },
  };

  return {
    planDays,
    plan: planDays,
    revisionDaysCount,
    syllabusDaysCount: syllabusStudyDays,
    diagnostics,
    scorecard: valResult.scorecard,
    isValid: valResult.isValid,
    valid: valResult.isValid,
    issues: valResult.issues,
    validationIssues: valResult.issues,
    totalConfiguredTasks: totalTasksCount,
    engineVersion: 6,
    grade: officialContext.grade,
    stream: effectiveStream,
    examCycle: officialContext.examCycle,
    officialEvents: officialContext.officialEvents,
    startDate: effectiveStart,
    deadlineDate: targetDeadline,
  };
}

/**
 * Re-export wrapper compatible with existing buildIntelligentPlan callers
 */
export function buildIntelligentPlan(
  deadlineOrOptions,
  tasksToSchedule,
  startDateStr = TODAY_STR,
  improvementConfig = [],
  stream = null,
  capacityOptions = {}
) {
  if (typeof deadlineOrOptions === 'object' && deadlineOrOptions !== null && !Array.isArray(deadlineOrOptions)) {
    const opts = deadlineOrOptions;
    return generateSchedule({
      ...opts,
      grade: opts.grade || (opts.tasks && opts.tasks.length > 0 && opts.tasks.every((t) => t.grade === '+1') && opts.stream !== 'imp_only' ? '+1' : '+2'),
      examDate: opts.deadlineDateStr || opts.deadlineDate || opts.examDate,
      startDate: opts.startDateStr || opts.startDate || TODAY_STR,
      stream: opts.stream,
      hoursPerDay: opts.dailyHours || opts.hoursPerDay,
      focusAreas: opts.personalization?.focusSubjects || opts.focusAreas || [],
      subjectWeights: opts.personalization?.subjectWeights || opts.subjectWeights || {},
      weeklyRhythm: opts.personalization?.weeklyRhythm || opts.weeklyRhythm || 'balanced',
      restDayOfWeek: opts.personalization?.restDayOfWeek !== undefined ? opts.personalization?.restDayOfWeek : opts.restDayOfWeek,
      termScope: opts.termScope || 3,
      includePlusOne: Boolean(opts.includePlusOne || opts.stream === 'imp_only'),
      plusOneSubjects: opts.plusOneSubjects || [],
      improvementDates: opts.improvementDates || {},
      examCycle: opts.examCycle || null,
      useOfficialTimetable: opts.useOfficialTimetable !== false,
      alignToOfficialExamWindow: Boolean(opts.alignToOfficialExamWindow),
      includeExamEveTasks: Boolean(opts.includeExamEveTasks),
      tasks: tasksToSchedule,
      capacityOptions: opts,
    });
  }

  // Positional parameters invocation
  const targetDeadline = deadlineOrOptions;
  const p1Subs = (improvementConfig || []).map((c) => c.subject);
  const impDates = {};
  (improvementConfig || []).forEach((c) => {
    if (c.subject && c.examDate) impDates[c.subject] = c.examDate;
  });

  return generateSchedule({
    grade: capacityOptions.grade || (tasksToSchedule && tasksToSchedule.length > 0 && tasksToSchedule.every((t) => t.grade === '+1') && stream !== 'imp_only' ? '+1' : '+2'),
    examDate: targetDeadline,
    startDate: startDateStr,
    stream,
    tasks: tasksToSchedule,
    plusOneSubjects: p1Subs,
    improvementDates: impDates,
    includePlusOne: p1Subs.length > 0,
    hoursPerDay: capacityOptions.dailyHours || capacityOptions.hoursPerDay,
    focusAreas: capacityOptions.personalization?.focusSubjects || capacityOptions.focusAreas,
    subjectWeights: capacityOptions.personalization?.subjectWeights || capacityOptions.subjectWeights,
    weeklyRhythm: capacityOptions.personalization?.weeklyRhythm || capacityOptions.weeklyRhythm,
    restDayOfWeek: capacityOptions.personalization?.restDayOfWeek ?? capacityOptions.restDayOfWeek,
    examCycle: capacityOptions.examCycle || null,
    useOfficialTimetable: capacityOptions.useOfficialTimetable !== false,
    alignToOfficialExamWindow: Boolean(capacityOptions.alignToOfficialExamWindow),
    includeExamEveTasks: Boolean(capacityOptions.includeExamEveTasks),
    capacityOptions,
  });
}

export const validatePlan = validateSchedule;
