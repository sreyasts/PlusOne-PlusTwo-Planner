/**
 * HSS Planner - Socratic AI Revision Tutor & Full-Marks Exam Practice Prompt Engine
 * Generates pedagogically structured prompts designed identically for modern
 * ChatGPT and Gemini models, aligned with the Kerala SCERT/DHSE curriculum.
 */

import { normalizeGrade } from '../data/stream-profiles.js';

export const GEMINI_WEB_APP_URL = 'https://gemini.google.com/app';

export const AI_PROVIDERS = Object.freeze(['chatgpt', 'gemini']);

const DEFAULT_EXAM_TIP = 'Focus on step-by-step clarity and high-yield scoring keywords.';

/**
 * Grade-specific subject exam scoring and derivation tips for Kerala Higher Secondary (+1 and +2).
 */
export const DHSE_SUBJECT_EXAM_TIPS_BY_GRADE = Object.freeze({
  '+1': Object.freeze({
    Physics: 'State SI units and dimensional formulas cleanly, derive equations of motion and conservation laws step-by-step, and label free-body/vector diagrams.',
    Chemistry: 'Balance stoichiometric and redox equations, state thermodynamic sign conventions and Le Chatelier shifts, and show IUPAC naming/isomerism steps clearly.',
    Mathematics: 'Show all intermediate algebraic steps, state domain/range constraints, verify trigonometric identities step-by-step, and write limit conditions clearly.',
    Biology: 'Include clear labeled biological diagrams (e.g., nephron, floral parts, transverse sections), precise taxonomic hierarchy, and physiological flowcharts.',
    Botany: 'Highlight five-kingdom diagnostic traits, draw labeled plant anatomy sections, and map C3/C4 photosynthesis and glycolysis pathways accurately.',
    Zoology: 'Label animal kingdom symmetry/coelom charts, explain gas-exchange/cardiac-cycle curves, and outline nephron and neural-impulse steps clearly.',
    'Computer Science': 'Use strict Python 3 indentation, specify range() bounds and list/string slicing indices accurately, show binary/Boolean gate truth tables, and trace sorting/searching passes step-by-step.',
    'Computer Applications': 'Use strict Python 3 indentation and range() syntax, show base-conversion/logic-gate steps cleanly, and distinguish network topologies and cyber-law/AI concepts.',
    Accountancy: 'Draw neat double-entry journal/ledger formats with narrations, show Bank Reconciliation (+/-) adjustments clearly, and separate Trading, P&L, and Balance Sheet items.',
    'Business Studies': 'Structure answers with numbered headings, distinguish business organisation forms (sole proprietorship, partnership, company), and cite practical trade/MSME examples.',
    Economics: 'Show Statistics formulas (mean, median, Karl Pearson r, Laspeyres/Paasche index) with neat tables, and anchor Indian Economy answers to 1950–1991 reform milestones.',
    History: 'Anchor World History answers to exact regions and centuries (Mesopotamia, Roman Empire, Mongols, Renaissance, Meiji/China) and explain socio-economic transitions clearly.',
    'Political Science': 'Cite key Indian Constitutional Articles, writs, and 73rd/74th Amendments accurately, and contrast political theory concepts (Mill harm principle, Rawls justice) with examples.',
    Sociology: 'Define sociological terms precisely (primary/secondary groups, stratification, culture), and contrast Marx, Durkheim, Weber, Ghurye, and Srinivas perspectives.',
  }),
  '+2': Object.freeze({
    Physics: 'State SI units in all numerical finals, state Gauss/Ampere laws accurately, and draw ray/circuit diagrams with directional arrows.',
    Chemistry: 'Mention standard reagents for named organic reactions, state Le Chatelier/Kohlrausch conditions, and balance redox/stoichiometry equations.',
    Mathematics: 'Show all intermediate algebraic steps, state domain/range constraints, and always include integration constant + C.',
    Biology: 'Include clear labeled biological diagrams (e.g. nephron, transverse sections), precise botanical terminology, and flowcharts for hormone cascades.',
    Botany: 'Focus on cycle diagrams (Calvin/Krebs), genetic crosses with Punnett squares, and biotechnological steps (PCR, restriction enzymes, ecological pyramids).',
    Zoology: 'Highlight human reproduction/gametogenesis charts, inheritance/DNA replication pathways, and immunological antibody structure diagrams.',
    'Computer Science': 'Use clean indentation in C++/SQL/PHP blocks, verify C++ OOP/pointer syntax (->, new/delete), trace Stack/Queue PUSH/POP algorithms, and double-check SQL clauses (GROUP BY, HAVING).',
    'Computer Applications': 'Keep C++ functions/arrays syntax exact, write valid HTML table/form tags and JavaScript DOM validation, and double-check SQL DDL/DML clauses (SELECT, GROUP BY, ORDER BY).',
    Accountancy: 'Draw clear double-entry debit/credit ledger formats, show Partnership P&L appropriation/ratio workings, share forfeiture/reissue entries, and indirect Cash Flow adjustments.',
    'Business Studies': 'Structure answers with headings, explain points with practical business examples, and highlight Fayol/Taylor principles of management and marketing mix elements.',
    Economics: 'Draw neatly labeled demand/supply, indifference, and cost-curve diagrams, show national income identity formulas, and state AD-AS multiplier assumptions clearly.',
    History: 'Reference archaeological/epigraphic sources (Harappa, Ashokan edicts, Vijayanagara, Ain-i-Akbari), trace 1857/Gandhian movements chronologically, and analyze Constituent Assembly debates.',
    'Political Science': 'Contrast bipolarity/EU/ASEAN/UNSC developments accurately, trace Partition and States Reorganisation milestones, and analyze Emergency/coalition-era shifts with evidence.',
    Sociology: 'Cite demographic transition indicators, distinguish caste/tribal transformations, explain Sanskritisation/Westernisation, and link agrarian/industrial movements to social change.',
  }),
});

/**
 * Subject-specific exam scoring and derivation tips for Kerala Higher Secondary.
 * Preserved as flat lookup for backwards compatibility (defaults to +2 board focus).
 */
export const DHSE_SUBJECT_EXAM_TIPS = Object.freeze({
  Physics: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Physics,
  Chemistry: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Chemistry,
  Mathematics: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Mathematics,
  Biology: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Biology,
  Botany: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Botany,
  Zoology: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Zoology,
  'Computer Science': 'Use clean indentation in C++/SQL/PHP blocks, verify C++ OOP/pointer syntax (->, new/delete), trace Stack/Queue PUSH/POP algorithms, and double-check SQL syntax clauses (GROUP BY, HAVING).',
  'Computer Applications': DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2']['Computer Applications'],
  Accountancy: 'Draw clear double-entry debit/credit ledger formats, maintain neat balancing figures, and show journal narrations.',
  'Business Studies': DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2']['Business Studies'],
  Economics: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Economics,
  History: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].History,
  'Political Science': DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2']['Political Science'],
  Sociology: DHSE_SUBJECT_EXAM_TIPS_BY_GRADE['+2'].Sociology,
});

/**
 * Retrieve grade- and subject-specific exam tip.
 * @param {string} subject
 * @param {string|number} [grade='+2']
 * @returns {string}
 */
export function getSubjectExamTip(subject, grade = '+2') {
  const normGrade = normalizeGrade(grade);
  return (
    DHSE_SUBJECT_EXAM_TIPS_BY_GRADE[normGrade]?.[subject]
    || DHSE_SUBJECT_EXAM_TIPS[subject]
    || DEFAULT_EXAM_TIP
  );
}

export function formatStudentSituationContext(studentContext, language = 'en') {
  if (!studentContext || typeof studentContext !== 'object') return '';
  const streamLabel = studentContext.streamLabel || studentContext.stream || 'Higher Secondary';
  const gradeLabel = studentContext.grade || '+2';
  const examLabel = studentContext.examLabel || studentContext.examCycle || 'DHSE Board Exam';
  const deadline = studentContext.deadlineDate ? ` (${studentContext.deadlineDate})` : '';
  const daysLeft = Number.isFinite(studentContext.daysRemaining) ? `${studentContext.daysRemaining} days left` : '';
  const pct = Number.isFinite(studentContext.progressPct) ? `${studentContext.progressPct}% done` : '';
  const tasksDone = Number.isFinite(studentContext.completedTasks) && Number.isFinite(studentContext.totalTasks)
    ? `${studentContext.completedTasks}/${studentContext.totalTasks} tasks`
    : '';
  const overdue = Number.isFinite(studentContext.overdueCount) && studentContext.overdueCount > 0
    ? `${studentContext.overdueCount} pending catch-up tasks`
    : 'on track (0 overdue)';
  const dailyHours = studentContext.dailyHours ? `${studentContext.dailyHours}h/day` : '';
  const streak = Number.isFinite(studentContext.streak) && studentContext.streak > 0 ? `${studentContext.streak}-day streak` : '';
  const nextExam = studentContext.nextExamLabel ? `Next DHSE exam: ${studentContext.nextExamLabel}` : '';

  const facts = [
    `Course: Kerala DHSE ${gradeLabel} ${streamLabel}`,
    `Target: ${examLabel}${deadline}${daysLeft ? ` · ${daysLeft}` : ''}`,
    [pct, tasksDone, dailyHours, streak].filter(Boolean).join(' · '),
    `Status: ${overdue}`,
    nextExam,
  ].filter(Boolean);

  if (language === 'ml') {
    return [
      'HSS PLANNER STUDENT CONTEXT (വിദ്യാർത്ഥിയുടെ ഇപ്പോഴത്തെ പഠന സ്ഥിതി):',
      ...facts.map(line => `- ${line}`),
      '- App Positioning: വിദ്യാർത്ഥി HSS Planner (hss-planner.web.app) വഴി പഠിക്കുകയാണ്. ബാക്കിയുള്ള ദിവസങ്ങൾക്കും പഠന ഭാരത്തിനും അനുസരിച്ച് SCERT പരീക്ഷാ മാർക്കുകൾ നേടാൻ പ്രായോഗികമായി സഹായിക്കുക.',
      '',
    ].join('\n');
  }

  return [
    'HSS PLANNER LIVE STUDENT CONTEXT & APP POSITIONING:',
    ...facts.map(line => `- ${line}`),
    '- App Role: Student is studying inside HSS Planner (hss-planner.web.app), an adaptive Kerala DHSE timetable & exam coach. Tailor pacing, question difficulty, and SCERT full-marks coaching to their remaining days and catch-up status.',
    '',
  ].join('\n');
}

function formatPartLabel(task) {
  const rawPart = task?.part;
  if (typeof rawPart === 'number') {
    const totalSuffix = task?.totalParts ? `/${task.totalParts}` : '';
    const topicSuffix = task?.topicTitle ? `: ${task.topicTitle}` : '';
    return `Part ${rawPart}${totalSuffix}${topicSuffix}`;
  }
  if (typeof rawPart === 'string' && rawPart.trim().length > 0) {
    return rawPart;
  }
  return 'Part 1 (Concept & Derivations)';
}

/**
 * Generate a Socratic AI tutoring prompt for a specific study task.
 * Designed identically for ChatGPT and Gemini modern reasoning models.
 * @param {Object} task Task object with subject, chapter, grade, etc.
 * @param {Object} [options]
 * @returns {Object} { mode, promptText, chatGptUrl, geminiUrl, subject, chapterTitle, grade, part, examTip }
 */
export function generateAiTutorPrompt(task, options = {}) {
  const subject = task?.subject || 'Higher Secondary Science';
  const chapter = task?.chapterTitle || task?.chapterName || task?.title || 'Core Syllabus Unit';
  const grade = normalizeGrade(task?.grade || options?.grade || '+2');
  const part = formatPartLabel(task);
  const language = options.language || 'en';
  const examTip = getSubjectExamTip(subject, grade);
  const contextBlock = formatStudentSituationContext(options.studentContext, language);

  let promptText;

  if (language === 'ml') {
    promptText = [
      `നിങ്ങൾ കേരള DHSE ഹയർ സെക്കൻഡറി (${grade}) ${subject} അധ്യാപകനാണ്.`,
      `ഞാൻ ഇപ്പോൾ പഠിക്കുന്ന പാഠഭാഗം: "${chapter}" (${part}).`,
      '',
      ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
      'സോക്രട്ടിക് മെത്തേഡ് (Socratic Method) ഉപയോഗിച്ച് എന്നെ റിവിഷൻ ചെയ്യാൻ സഹായിക്കുക:',
      '1. DIAGNOSTIC QUESTION: ഈ പാഠത്തിൽ നിന്ന് DHSE പരീക്ഷയ്ക്ക് വരാൻ സാധ്യതയുള്ള ഒരു പ്രധാന ആശയ ചോദ്യം (Conceptual Question) എന്നോട് ചോദിക്കുക.',
      '2. WAIT FOR MY ANSWER: ഉത്തരം സ്വയം പറയരുത് — എന്റെ ഉത്തരം ലഭിക്കുന്നതുവരെ കാത്തിരിക്കുക.',
      '3. RUBRIC FEEDBACK: എന്റെ ഉത്തരം ലഭിച്ച ശേഷം, SCERT മാർക്കിംഗ് സ്കീം അടിസ്ഥാനമാക്കി വിലയിരുത്തുക (സ്കോർ: /5). കുറവുകളും കൃത്യമായ കീവേഡുകളും വിശദീകരിച്ച് പഠിപ്പിക്കുക.',
      '4. BOARD PYQ CHALLENGE: തുടർന്ന്, ഈ ചാപ്റ്ററിൽ നിന്നുള്ള ഒരു മുൻവർഷ ബോർഡ് പരീക്ഷ ചോദ്യം (Previous Year Question - PYQ) അല്ലെങ്കിൽ പ്രോബ്ലം നൽകുക.',
      '',
      `പരീക്ഷാ ടിപ്പ് (Examiner Focus): ${examTip}`,
      '',
      'ആദ്യ ചോദ്യത്തോടെ നമുക്ക് റിവിഷൻ ആരംഭിക്കാം! ചോദ്യം എന്താണ്?',
    ].join('\n');
  } else {
    promptText = [
      `You are an expert Kerala DHSE Higher Secondary (${grade}) academic tutor in ${subject}.`,
      `I am preparing for my Kerala SCERT/DHSE board examinations and currently studying: "${chapter}" (${part}).`,
      '',
      ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
      'Use interactive Socratic Active Recall adapted to modern step-by-step tutoring:',
      '1. DIAGNOSTIC QUESTION: Ask me ONE high-yield conceptual question from this chapter that frequently appears in Kerala DHSE exams.',
      '2. WAIT FOR MY ANSWER: Stop immediately after asking the question. Do NOT reveal the answer or hints yet.',
      '3. RUBRIC FEEDBACK: After I reply, evaluate my answer strictly against official SCERT Kerala marking scheme keywords, pinpoint any missing derivations/units/syntax, award a score out of 5, and teach me how to upgrade it to a full-marks answer.',
      '4. BOARD PYQ CHALLENGE: Next, challenge me with ONE high-yield 3-mark or 4-mark Previous Year Question (PYQ) or step-by-step numerical/code problem from this chapter.',
      '',
      `EXAMINER FOCUS TIP: ${examTip}`,
      '',
      "Let's begin! Ask me my first diagnostic question and wait for my answer.",
    ].join('\n');
  }

  const encodedPrompt = encodeURIComponent(promptText);
  const chatGptUrl = `https://chatgpt.com/?q=${encodedPrompt}`;
  const geminiUrl = GEMINI_WEB_APP_URL;

  return {
    mode: 'tutor',
    promptText,
    chatGptUrl,
    geminiUrl,
    subject,
    chapterTitle: chapter,
    grade,
    part,
    examTip,
  };
}

/**
 * Generate a One-Hit Chapter Exam Practice & Full-Marks Coaching prompt.
 * Sends the same structured questionnaire prompt to ChatGPT or Gemini:
 * 1-word/objective questions + DHSE board questions -> waits for student answers ->
 * corrects, diagnoses mistakes, and teaches the student to score full marks.
 * @param {Object} task
 * @param {Object} [options]
 * @returns {Object}
 */
export function generateExamPracticePrompt(task, options = {}) {
  const subject = task?.subject || 'Higher Secondary Science';
  const chapter = task?.chapterTitle || task?.chapterName || task?.title || 'Core Syllabus Unit';
  const grade = normalizeGrade(task?.grade || options?.grade || '+2');
  const part = task?.part ? formatPartLabel(task) : 'Full Chapter Coverage';
  const language = options.language || 'en';
  const examTip = getSubjectExamTip(subject, grade);
  const contextBlock = formatStudentSituationContext(options.studentContext, language);

  let promptText;

  if (language === 'ml') {
    promptText = [
      `നിങ്ങൾ കേരള DHSE ഹയർ സെക്കൻഡറി (${grade}) ${subject} പരീക്ഷാ കോച്ചാണ്.`,
      `ഞാൻ "${chapter}" (${part}) എന്ന അധ്യായത്തിൽ മുഴുവൻ മാർക്കും (Full Marks) നേടാൻ ഒരു One-Hit പ്രാക്ടീസ് ടെസ്റ്റ് ചെയ്യാൻ ആഗ്രഹിക്കുന്നു.`,
      '',
      ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
      'ഈ നിയമങ്ങൾ കൃത്യമായി പാലിക്കുക:',
      '1. QUESTIONNAIRE (ഒറ്റവാക്ക് + ബോർഡ് ചോദ്യങ്ങൾ): ഈ അധ്യായത്തിൽ നിന്ന് എനിക്ക് ഒരു പ്രാക്ടീസ് ചോദ്യാവലി നൽകുക:',
      '   - Round 1 (5 ചോദ്യങ്ങൾ): 1-മാർക്ക് / ഒറ്റവാക്ക് (One-Word / Fill-in / Objective) ചോദ്യങ്ങൾ.',
      '   - Round 2 (3 ചോദ്യങ്ങൾ): 2-മാർക്ക്, 3-മാർക്ക്, 4-മാർക്ക് കേരള DHSE പരീക്ഷാ മാതൃകയിലുള്ള ചോദ്യങ്ങൾ.',
      '2. WAIT FOR MY ANSWERS: ചോദ്യങ്ങൾ ചോദിച്ച ശേഷം നിർത്തുക. ഞാൻ ഉത്തരങ്ങൾ ടൈപ്പ് ചെയ്യുന്നത് വരെ ഒരൊറ്റ ഉത്തരവും കാണിക്കരുത്.',
      '3. ANALYZE & TEACH FOR FULL MARKS: എന്റെ ഉത്തരങ്ങൾ അയച്ച ശേഷം:',
      '   - ഓരോ ചോദ്യത്തിനും SCERT മാർക്കിംഗ് സ്കീം പ്രകാരം മാർക്ക് നൽകുക (ആകെ സ്കോർ ഉൾപ്പെടെ).',
      '   - മാർക്ക് നഷ്ടപ്പെട്ട ഇടങ്ങളിൽ തെറ്റുകൾ വിശകലനം ചെയ്യുക (കീവേഡുകൾ, യൂണിറ്റുകൾ, ഫോർമുല, സ്റ്റെപ്പുകൾ).',
      '   - മുഴുവൻ മാർക്കും നേടാൻ പറ്റുന്ന കൃത്യമായ "Full-Marks Model Answer" പഠിപ്പിക്കുക.',
      '   - തെറ്റിയ ഭാഗങ്ങളിൽ എനിക്ക് വീണ്ടും ഒരു ചെറിയ റീ-ടെസ്റ്റ് (Retest) നൽകുക.',
      '',
      `പരീക്ഷാ ടിപ്പ് (Examiner Focus): ${examTip}`,
      '',
      'ഇപ്പോൾ Round 1-ലെ 5 ഒറ്റവാക്ക്/ഒബ്ജക്റ്റീവ് ചോദ്യങ്ങളും Round 2-ലെ 3 ബോർഡ് ചോദ്യങ്ങളും നൽകി തുടങ്ങൂ!',
    ].join('\n');
  } else {
    promptText = [
      `You are an expert Kerala DHSE Higher Secondary (${grade}) ${subject} Board Exam Coach.`,
      `I want a One-Hit Chapter Practice Test on "${chapter}" (${part}) to train me to score 100% FULL MARKS.`,
      '',
      ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
      'Follow this exact interactive coaching protocol (designed for both ChatGPT & Gemini):',
      '1. CHAPTER QUESTIONNAIRE: Give me a structured test strictly from this Kerala SCERT/DHSE chapter:',
      '   - Section A (5 Questions × 1 Mark): Rapid-fire ONE-WORD / objective / formula-value questions.',
      '   - Section B (3 Questions): One 2-mark short-answer, one 3-mark analytical/derivation/code question, and one 4-mark DHSE board-level question.',
      '2. WAIT FOR MY ANSWERS: Stop immediately after listing Section A and Section B. Do NOT show any answers, hints, or solutions yet.',
      '3. GRADE, ANALYZE & TEACH TO FULL MARKS: After I submit my answers:',
      '   - Mark every answer strictly against the Kerala DHSE SCERT answer key (show marks per question and total score).',
      '   - Diagnose exactly why any mark was lost (missing SCERT keywords, SI units, balanced steps, syntax/indentation, or diagram labels).',
      '   - Teach me the exact "Full-Marks Model Answer" for every weak question with simple memory hooks.',
      '   - Finish with a quick 2-question targeted retest on my weak spots until I reach full marks.',
      '',
      `EXAMINER FOCUS TIP: ${examTip}`,
      '',
      'Start now! Present Section A (5 one-word questions) and Section B (3 board questions) and wait for my reply.',
    ].join('\n');
  }

  const encodedPrompt = encodeURIComponent(promptText);
  const chatGptUrl = `https://chatgpt.com/?q=${encodedPrompt}`;
  const geminiUrl = GEMINI_WEB_APP_URL;

  return {
    mode: 'exam_practice',
    promptText,
    chatGptUrl,
    geminiUrl,
    subject,
    chapterTitle: chapter,
    grade,
    part,
    examTip,
  };
}

/**
 * Package an active in-app study session (context, sources, transcript) into a
 * seamless handoff prompt for ChatGPT or Gemini Web when hitting API limits or
 * switching to a full browser session.
 * @param {Object} params
 * @returns {{ promptText: string, chatGptUrl: string, geminiUrl: string }}
 */
export function generateConversationHandoffPrompt({
  task = {},
  mode = 'tutor',
  studentContext = null,
  history = [],
  attachments = [],
  language = 'en',
} = {}) {
  const subject = task?.subject || 'Higher Secondary';
  const chapter = task?.chapterTitle || task?.chapterName || 'Current Chapter';
  const grade = normalizeGrade(task?.grade || studentContext?.grade || '+2');
  const contextBlock = formatStudentSituationContext(studentContext, language);
  const modeLabel = mode === 'exam_practice'
    ? '1-Hit Full-Marks Chapter Quiz'
    : 'Socratic Study Tutor & Doubt Solver';

  const sourceList = (attachments || []).map(att => {
    if (att?.kind === 'text' && att.textContent) {
      return `- ${att.name}: ${String(att.textContent).slice(0, 400)}`;
    }
    return `- ${att?.name || 'Uploaded source'} (${att?.mimeType || 'file'})`;
  });

  const recentTurns = (history || [])
    .slice(-8)
    .map(msg => `${msg.role === 'model' ? 'Tutor' : 'Student'}: ${String(msg.text || '').trim().slice(0, 600)}`)
    .filter(Boolean);

  const lines = language === 'ml'
    ? [
        `നമസ്കാരം! ഞാൻ HSS Planner-ൽ നിന്ന് (${grade} ${subject} — "${chapter}") എന്റെ പഠന സെഷൻ തുടരുകയാണ് (${modeLabel}).`,
        '',
        ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
        ...(sourceList.length ? ['അറ്റാച്ച് ചെയ്ത പഠന ഉറവിടങ്ങൾ:', ...sourceList, ''] : []),
        ...(recentTurns.length ? ['ഇതുവരെയുള്ള സംഭാഷണം:', ...recentTurns, ''] : []),
        'ദയവായി ഇതുവരെയുള്ള ഭാഗം ആവർത്തിക്കാതെ അവസാന ചോദ്യത്തിൽ/ഘട്ടത്തിൽ നിന്ന് നേരെ തുടരുക; എന്റെ ഉത്തരങ്ങൾ പരിശോധിച്ച് മുഴുവൻ മാർക്കും നേടാൻ സഹായിക്കുക.',
      ]
    : [
        `Continuing my Kerala DHSE (${grade}) ${subject} — "${chapter}" study session (${modeLabel}) from HSS Planner.`,
        '',
        ...(contextBlock ? [contextBlock.trimEnd(), ''] : []),
        ...(sourceList.length ? ['Uploaded Study Sources:', ...sourceList, ''] : []),
        ...(recentTurns.length ? ['Conversation Transcript So Far:', ...recentTurns, ''] : []),
        'Please continue seamlessly right from the last message above without restarting. Grade/analyze my latest answer or guide my next step toward 100% SCERT full marks.',
      ];

  const promptText = lines.join('\n');
  return {
    promptText,
    chatGptUrl: `https://chatgpt.com/?q=${encodeURIComponent(promptText)}`,
    geminiUrl: GEMINI_WEB_APP_URL,
  };
}
