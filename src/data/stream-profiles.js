/**
 * Canonical Kerala DHSE Stream Profiles & Course Metadata
 * Single source of truth for stream subject lists, dynamic chapter/task/term counts,
 * board practicals applicability, exam milestones, and grade+course study framing.
 */

import { PLUS_ONE_CHAPTERS, PLUS_ONE_SYLLABUS } from './syllabus-plus-one.js';
import { PLUS_TWO_CHAPTERS, PLUS_TWO_SYLLABUS } from './syllabus-plus-two.js';
import { RATIONALIZED_CHAPTER_IDS } from '../utils/handbook-lookup.js';
import { DHSE_EXAM_CYCLES, DHSE_ACADEMIC_MILESTONES } from './dhse-exam-timetables.js';

const STREAM_SUBJECTS = Object.freeze({
  cs: Object.freeze(['Physics', 'Chemistry', 'Mathematics', 'Computer Science']),
  bio: Object.freeze(['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology']),
  commerce: Object.freeze(['Accountancy', 'Business Studies', 'Economics', 'Computer Applications']),
  humanities: Object.freeze(['History', 'Political Science', 'Sociology', 'Economics']),
  imp_only: Object.freeze([
    'Physics',
    'Chemistry',
    'Mathematics',
    'Computer Science',
    'Botany',
    'Zoology',
    'Accountancy',
    'Business Studies',
    'Economics',
    'Computer Applications',
    'History',
    'Political Science',
    'Sociology',
  ]),
});

const GRADE_TOKENS = new Set([
  '+1',
  '+2',
  '11',
  '12',
  'plus_one',
  'plus_two',
  'plusone',
  'plustwo',
  'plus1',
  'plus2',
  'plus-one',
  'plus-two',
]);

const STREAM_LABELS = Object.freeze({
  '+1': Object.freeze({
    cs: Object.freeze({
      label: 'Plus One (+1) Computer Science',
      shortLabel: '+1 CS',
      mlLabel: 'പ്ലസ് വൺ (+1) കമ്പ്യൂട്ടർ സയൻസ്',
    }),
    bio: Object.freeze({
      label: 'Plus One (+1) Biology Science',
      shortLabel: '+1 Bio',
      mlLabel: 'പ്ലസ് വൺ (+1) ബയോളജി സയൻസ്',
    }),
    commerce: Object.freeze({
      label: 'Plus One (+1) Commerce (Computer Applications)',
      shortLabel: '+1 Commerce',
      mlLabel: 'പ്ലസ് വൺ (+1) കൊമേഴ്സ്',
    }),
    humanities: Object.freeze({
      label: 'Plus One (+1) Humanities',
      shortLabel: '+1 Humanities',
      mlLabel: 'പ്ലസ് വൺ (+1) ഹ്യുമാനിറ്റീസ്',
    }),
    imp_only: Object.freeze({
      label: 'Plus One (+1) Improvement Focus',
      shortLabel: '+1 Improvement',
      mlLabel: 'പ്ലസ് വൺ (+1) ഇംപ്രൂവ്മെന്റ്',
    }),
  }),
  '+2': Object.freeze({
    cs: Object.freeze({
      label: 'Plus Two (+2) Computer Science',
      shortLabel: '+2 CS',
      mlLabel: 'പ്ലസ് ടു (+2) കമ്പ്യൂട്ടർ സയൻസ്',
    }),
    bio: Object.freeze({
      label: 'Plus Two (+2) Biology Science',
      shortLabel: '+2 Bio',
      mlLabel: 'പ്ലസ് ടു (+2) ബയോളജി സയൻസ്',
    }),
    commerce: Object.freeze({
      label: 'Plus Two (+2) Commerce (Computer Applications)',
      shortLabel: '+2 Commerce',
      mlLabel: 'പ്ലസ് ടു (+2) കൊമേഴ്സ്',
    }),
    humanities: Object.freeze({
      label: 'Plus Two (+2) Humanities',
      shortLabel: '+2 Humanities',
      mlLabel: 'പ്ലസ് ടു (+2) ഹ്യുമാനിറ്റീസ്',
    }),
    imp_only: Object.freeze({
      label: 'Plus Two (+2) Multi-Subject Revision',
      shortLabel: '+2 Improvement',
      mlLabel: 'പ്ലസ് ടു (+2) ഇംപ്രൂവ്മെന്റ്',
    }),
  }),
});

const HIGHLIGHT_FOCUS = Object.freeze({
  '+1': Object.freeze({
    cs: 'Python programming foundations (Ch 4–12), Boolean algebra & number conversions, plus Physics mechanics & Calculus limits.',
    bio: 'Botany/Zoology taxonomy & plant/human physiology paired with Organic Chemistry basics & Newtonian mechanics.',
    commerce: 'Double-entry Ledger/BRS/Final Accounts, Business Organisations, Statistics/Indian Economy & Python-based CA.',
    humanities: 'World History timelines, Indian Constitution & Political Theory, Sociological concepts & Statistics/Indian Economy.',
    imp_only: 'Targeted Plus One improvement revision across your selected subjects, focusing on high-weightage chapters and core derivations.',
  }),
  '+2': Object.freeze({
    cs: 'C++ OOP & Data Structures (Stacks/Queues), Web stack (HTML/JS/PHP) & SQL queries alongside Electromagnetism, Optics & Calculus.',
    bio: 'Genetics, Biotechnology & Human Reproduction diagrams paired with Organic Chemistry conversions, Ray/Wave Optics & Integrals.',
    commerce: 'Partnership & Share Capital accounting, Cash Flow/Ratios, Micro/Macroeconomics & C++/HTML/JS/SQL CA practicals.',
    humanities: 'Harappan-to-Constitution Indian History, Contemporary World/Indian Politics, Indian Society & Micro/Macroeconomics.',
    imp_only: 'Targeted multi-subject DHSE revision across selected high-weightage chapters and board exam papers.',
  }),
});

const LANGUAGE_NOTE =
  'Includes common Part I English and Part II Second Language papers (Malayalam/Hindi/Arabic/Sanskrit) in official DHSE exam timetables; self-study planner focuses on your core stream subjects.';

function isGradeToken(value) {
  if (value === null || value === undefined || typeof value === 'object') return false;
  const cleaned = String(value).trim().toLowerCase();
  return GRADE_TOKENS.has(cleaned);
}

/**
 * Normalize grade input into canonical '+1' or '+2'.
 * @param {string|number} grade
 * @returns {'+1' | '+2'}
 */
export function normalizeGrade(grade) {
  if (grade === '+1' || grade === 11) return '+1';
  if (grade === '+2' || grade === 12) return '+2';
  if (grade === null || grade === undefined) return '+2';
  const cleaned = String(grade).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleaned === '1' || cleaned === '11' || cleaned === 'plusone' || cleaned === 'plus1' || cleaned === 'one') {
    return '+1';
  }
  return '+2';
}

/**
 * Normalize stream input into canonical stream key.
 * @param {string} stream
 * @returns {'cs' | 'bio' | 'commerce' | 'humanities' | 'imp_only'}
 */
export function normalizeStream(stream) {
  if (!stream || typeof stream !== 'string') return 'cs';
  const cleaned = stream.trim().toLowerCase();
  if (cleaned === 'bio' || cleaned === 'biology' || cleaned === 'biology_science' || cleaned === 'bio_science') {
    return 'bio';
  }
  if (cleaned === 'commerce' || cleaned === 'comm') {
    return 'commerce';
  }
  if (cleaned === 'humanities' || cleaned === 'hum' || cleaned === 'arts') {
    return 'humanities';
  }
  if (cleaned === 'imp_only' || cleaned === 'improvement' || cleaned === 'improvement_only') {
    return 'imp_only';
  }
  if (cleaned === 'cs' || cleaned === 'computer_science' || cleaned === 'computer science') {
    return 'cs';
  }
  return 'cs';
}

/**
 * Retrieve canonical subject list for a grade and stream.
 * Supports both 1-arg `getStreamSubjects(stream)` and 2-arg `getStreamSubjects(grade, stream)`.
 * @param {string|number|Object} [gradeOrStream='+2']
 * @param {string} [maybeStream]
 * @returns {string[]}
 */
export function getStreamSubjects(gradeOrStream = '+2', maybeStream) {
  let stream;
  if (maybeStream !== undefined) {
    stream = normalizeStream(maybeStream);
  } else if (gradeOrStream && typeof gradeOrStream === 'object') {
    stream = normalizeStream(gradeOrStream.stream);
  } else if (isGradeToken(gradeOrStream)) {
    stream = 'cs';
  } else {
    stream = normalizeStream(gradeOrStream);
  }
  return [...(STREAM_SUBJECTS[stream] || STREAM_SUBJECTS.cs)];
}

function getPracticalsInfo(grade, stream) {
  const startDate = DHSE_ACADEMIC_MILESTONES.practicalsStartDate;
  if (grade === '+1') {
    if (stream === 'cs') {
      return {
        hasBoardPracticals: false,
        startDate: null,
        subjects: ['Physics', 'Chemistry', 'Computer Science'],
        note: 'Lab records only (Python, Physics, Chemistry); DHSE board practical exams take place in +2.',
      };
    }
    if (stream === 'bio') {
      return {
        hasBoardPracticals: false,
        startDate: null,
        subjects: ['Physics', 'Chemistry', 'Botany', 'Zoology'],
        note: 'Lab records only (Physics, Chemistry, Botany, Zoology); DHSE board practical exams take place in +2.',
      };
    }
    if (stream === 'commerce') {
      return {
        hasBoardPracticals: false,
        startDate: null,
        subjects: ['Computer Applications'],
        note: 'Computer Applications Python lab work; no +1 board practical exam.',
      };
    }
    if (stream === 'imp_only') {
      return {
        hasBoardPracticals: false,
        startDate: null,
        subjects: [],
        note: 'Theory improvement only (no practical re-exam unless opted).',
      };
    }
    return {
      hasBoardPracticals: false,
      startDate: null,
      subjects: [],
      note: 'No board practicals (4 theory papers, 80 marks each + CE).',
    };
  }

  // Grade '+2'
  if (stream === 'cs') {
    return {
      hasBoardPracticals: true,
      startDate,
      subjects: ['Physics', 'Chemistry', 'Computer Science'],
      note: 'DHSE Board Practicals begin Jan 25, 2027 for Physics, Chemistry & Computer Science (C++/HTML/SQL/PHP).',
    };
  }
  if (stream === 'bio') {
    return {
      hasBoardPracticals: true,
      startDate,
      subjects: ['Physics', 'Chemistry', 'Botany', 'Zoology'],
      note: 'DHSE Board Practicals begin Jan 25, 2027 for Physics, Chemistry, Botany & Zoology.',
    };
  }
  if (stream === 'commerce') {
    return {
      hasBoardPracticals: true,
      startDate,
      subjects: ['Accountancy (Computerized Accounting)', 'Computer Applications'],
      note: 'DHSE Board Practicals begin Jan 25, 2027 for Accountancy (Computerized Accounting) & Computer Applications (C++/HTML/JS/SQL).',
    };
  }
  if (stream === 'imp_only') {
    return {
      hasBoardPracticals: false,
      startDate: null,
      subjects: [],
      note: 'Practical applicability depends on the selected subjects.',
    };
  }
  return {
    hasBoardPracticals: false,
    startDate: null,
    subjects: [],
    note: 'No board practicals (pure theory + CE; 80 marks per paper).',
  };
}

/**
 * Compute comprehensive canonical metadata for a (grade, stream) profile.
 * Supports `(grade, stream)`, `(stream)`, or `({ grade, stream })`.
 * @param {string|number|Object} [gradeOrOptions='+2']
 * @param {string} [maybeStream]
 * @returns {Object}
 */
export function getStreamMeta(gradeOrOptions = '+2', maybeStream) {
  let grade;
  let stream;

  if (gradeOrOptions && typeof gradeOrOptions === 'object') {
    stream = normalizeStream(gradeOrOptions.stream);
    grade = gradeOrOptions.grade !== undefined
      ? normalizeGrade(gradeOrOptions.grade)
      : (stream === 'imp_only' ? '+1' : '+2');
  } else if (maybeStream !== undefined) {
    grade = normalizeGrade(gradeOrOptions);
    stream = normalizeStream(maybeStream);
  } else if (isGradeToken(gradeOrOptions)) {
    grade = normalizeGrade(gradeOrOptions);
    stream = 'cs';
  } else {
    stream = normalizeStream(gradeOrOptions);
    grade = stream === 'imp_only' ? '+1' : '+2';
  }

  const subjects = getStreamSubjects(grade, stream);
  const subjectSet = new Set(subjects);
  const chaptersBySubject = grade === '+1' ? PLUS_ONE_CHAPTERS : PLUS_TWO_CHAPTERS;
  const syllabusTasks = grade === '+1' ? PLUS_ONE_SYLLABUS : PLUS_TWO_SYLLABUS;

  let activeChapterCount = 0;
  let totalChapterCount = 0;
  let rationalizedChapterCount = 0;
  const rationalizedChapterIds = [];

  const termCounts = { full: 0, term1: 0, term2: 0 };
  const totalTermCounts = { full: 0, term1: 0, term2: 0 };

  for (const subject of subjects) {
    const chaps = chaptersBySubject[subject] || [];
    for (const ch of chaps) {
      const chapId = `${grade}_${subject.replace(/\s+/g, '_')}_${ch.num}`;
      const isRat = Boolean(ch.rationalized) || RATIONALIZED_CHAPTER_IDS.has(chapId);
      const term = ch.term || 1;

      totalChapterCount++;
      totalTermCounts.full++;
      if (term <= 1) totalTermCounts.term1++;
      if (term <= 2) totalTermCounts.term2++;

      if (isRat) {
        rationalizedChapterCount++;
        rationalizedChapterIds.push(chapId);
      } else {
        activeChapterCount++;
        termCounts.full++;
        if (term <= 1) termCounts.term1++;
        if (term <= 2) termCounts.term2++;
      }
    }
  }

  let activeTaskCount = 0;
  let totalTaskCount = 0;
  let activeMinutes = 0;
  const rationalizedSet = new Set(rationalizedChapterIds);

  for (const task of syllabusTasks) {
    if (!subjectSet.has(task.subject)) continue;
    totalTaskCount++;
    const isRat = Boolean(task.rationalized) || rationalizedSet.has(task.chapId) || RATIONALIZED_CHAPTER_IDS.has(task.chapId);
    if (!isRat) {
      activeTaskCount++;
      activeMinutes += task.estimatedMinutes || 60;
    }
  }

  const totalHours = Number((activeMinutes / 60).toFixed(1));
  const labels = STREAM_LABELS[grade][stream];
  const practicals = getPracticalsInfo(grade, stream);
  const highlightFocus = HIGHLIGHT_FOCUS[grade][stream];

  const christmasTiming = grade === '+1'
    ? 'Dec 8 – Dec 17, 2026 (+1 Afternoon 1:30 PM / Fri 2:00 PM)'
    : 'Dec 8 – Dec 17, 2026 (+2 Forenoon 9:30 AM)';

  return {
    grade,
    stream,
    label: labels.label,
    shortLabel: labels.shortLabel,
    mlLabel: labels.mlLabel,
    subjects,
    activeChapterCount,
    totalChapterCount,
    activeTaskCount,
    totalTaskCount,
    rationalizedChapterCount,
    rationalizedChapterIds,
    totalHours,
    termCounts,
    totalTermCounts,
    practicals,
    highlightFocus,
    languageNote: LANGUAGE_NOTE,
    examMilestones: {
      christmas: {
        ...DHSE_EXAM_CYCLES.christmas,
        scheduleSummary: christmasTiming,
      },
      practicals: {
        startDate: practicals.startDate,
        applicable: practicals.hasBoardPracticals,
        note: practicals.note,
      },
      model: {
        ...DHSE_EXAM_CYCLES.model,
      },
      public: {
        ...DHSE_EXAM_CYCLES.public,
      },
      vacation: {
        startDate: DHSE_ACADEMIC_MILESTONES.christmasVacationStart,
        endDate: DHSE_ACADEMIC_MILESTONES.christmasVacationEnd,
        reopenDate: DHSE_ACADEMIC_MILESTONES.schoolReopenDate,
      },
    },
  };
}
