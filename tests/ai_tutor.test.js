import { describe, it, expect } from 'vitest';
import {
  AI_PROVIDERS,
  generateAiTutorPrompt,
  generateExamPracticePrompt,
  generateConversationHandoffPrompt,
  DHSE_SUBJECT_EXAM_TIPS,
  DHSE_SUBJECT_EXAM_TIPS_BY_GRADE,
  getSubjectExamTip,
} from '../src/utils/ai_tutor.js';

describe('Socratic AI Study Companion & Prompt Generator', () => {
  it('generates a pedagogical Socratic study prompt for Class 12 Physics', () => {
    const task = {
      subject: 'Physics',
      chapterTitle: 'Current Electricity',
      grade: '+2',
      part: 'Part 2 (Kirchhoff Laws & Wheatstone Bridge)'
    };

    const result = generateAiTutorPrompt(task, { language: 'en' });

    expect(result.subject).toBe('Physics');
    expect(result.chapterTitle).toBe('Current Electricity');
    expect(result.promptText).toContain('Kerala DHSE Higher Secondary (+2) academic tutor');
    expect(result.promptText).toContain('Current Electricity');
    expect(result.promptText).toContain('DIAGNOSTIC QUESTION');
    expect(result.promptText).toContain('WAIT FOR MY ANSWER');
    expect(result.promptText).toContain('RUBRIC FEEDBACK');
    expect(result.promptText).toContain('BOARD PYQ CHALLENGE');
    expect(result.promptText).toContain(DHSE_SUBJECT_EXAM_TIPS.Physics);

    expect(result.chatGptUrl).toContain('https://chatgpt.com/?q=');
    expect(decodeURIComponent(result.chatGptUrl)).toContain('Current Electricity');
  });

  it('generates a Malayalam localized prompt when language is ml', () => {
    const task = {
      subject: 'Chemistry',
      chapterTitle: 'Electrochemistry',
      grade: '+2',
      part: 'Part 1 (Nernst Equation)'
    };

    const result = generateAiTutorPrompt(task, { language: 'ml' });

    expect(result.promptText).toContain('കേരള DHSE ഹയർ സെക്കൻഡറി');
    expect(result.promptText).toContain('Electrochemistry');
    expect(result.promptText).toContain('സോക്രട്ടിക് മെത്തേഡ്');
    expect(result.promptText).toContain('മാർക്കിംഗ് സ്കീം അടിസ്ഥാനമാക്കി');
  });

  it('provides sensible examiner tips for all DHSE subjects', () => {
    expect(DHSE_SUBJECT_EXAM_TIPS.Mathematics).toContain('integration constant + C');
    expect(DHSE_SUBJECT_EXAM_TIPS['Computer Science']).toContain('indentation');
    expect(DHSE_SUBJECT_EXAM_TIPS.Accountancy).toContain('double-entry');
    expect(DHSE_SUBJECT_EXAM_TIPS['Computer Applications']).toBeTruthy();
    expect(DHSE_SUBJECT_EXAM_TIPS.History).toBeTruthy();
    expect(DHSE_SUBJECT_EXAM_TIPS['Political Science']).toBeTruthy();
    expect(DHSE_SUBJECT_EXAM_TIPS.Sociology).toBeTruthy();
  });

  it('differentiates +1 Python CS from +2 C++/SQL/PHP CS and covers all 13 subjects + Biology', () => {
    const p1CsTip = getSubjectExamTip('Computer Science', '+1');
    expect(p1CsTip).toContain('Python 3');
    expect(p1CsTip).toContain('range()');
    expect(p1CsTip).not.toMatch(/C\+\+|SQL|PHP/i);

    const p2CsTip = getSubjectExamTip('Computer Science', '+2');
    expect(p2CsTip).toContain('C++');
    expect(p2CsTip).toContain('GROUP BY');
    expect(p2CsTip).toContain('PHP');
    expect(p2CsTip).not.toMatch(/Python/i);

    const p1Prompt = generateAiTutorPrompt({
      subject: 'Computer Science',
      chapterName: 'Strings in Python',
      grade: '+1',
      part: 1,
      totalParts: 2,
      topicTitle: 'String Creation, Indexing, Slicing',
    });
    expect(p1Prompt.grade).toBe('+1');
    expect(p1Prompt.part).toBe('Part 1/2: String Creation, Indexing, Slicing');
    expect(p1Prompt.examTip).toBe(p1CsTip);
    expect(p1Prompt.promptText).toContain('Part 1/2: String Creation, Indexing, Slicing');
    expect(p1Prompt.promptText).toContain('Python 3');

    const p2Prompt = generateAiTutorPrompt({
      subject: 'Computer Science',
      chapterName: 'Structured Query Language (SQL)',
      grade: '+2',
      part: 2,
      totalParts: 2,
      topicTitle: 'GROUP BY and Aggregate Queries',
    });
    expect(p2Prompt.examTip).toBe(p2CsTip);
    expect(p2Prompt.promptText).toContain('GROUP BY');

    const subjects = [
      'Physics',
      'Chemistry',
      'Mathematics',
      'Biology',
      'Botany',
      'Zoology',
      'Computer Science',
      'Computer Applications',
      'Accountancy',
      'Business Studies',
      'Economics',
      'History',
      'Political Science',
      'Sociology',
    ];
    for (const g of ['+1', '+2']) {
      for (const s of subjects) {
        expect(typeof DHSE_SUBJECT_EXAM_TIPS_BY_GRADE[g][s]).toBe('string');
        expect(DHSE_SUBJECT_EXAM_TIPS_BY_GRADE[g][s].length).toBeGreaterThan(20);
      }
    }
  });

  it('exposes strictly two AI providers (chatgpt and gemini) and generates 1-Hit Full-Marks Chapter Quiz prompts', () => {
    expect(AI_PROVIDERS).toEqual(['chatgpt', 'gemini']);

    const quiz = generateExamPracticePrompt({
      subject: 'Computer Science',
      chapterTitle: 'Object Oriented Programming',
      grade: '+2',
    }, {
      language: 'en',
      studentContext: {
        grade: '+2',
        streamLabel: 'Computer Science',
        examLabel: 'Public Board Exam',
        deadlineDate: '2027-03-30',
        daysRemaining: 42,
        progressPct: 65,
        completedTasks: 26,
        totalTasks: 40,
        overdueCount: 2,
        dailyHours: 3.5,
        streak: 6,
      },
    });

    expect(quiz.mode).toBe('exam_practice');
    expect(quiz.promptText).toContain('ONE-WORD');
    expect(quiz.promptText).toContain('Section A');
    expect(quiz.promptText).toContain('Section B');
    expect(quiz.promptText).toContain('WAIT FOR MY ANSWERS');
    expect(quiz.promptText).toContain('100% FULL MARKS');
    expect(quiz.promptText).toContain('HSS PLANNER LIVE STUDENT CONTEXT');
    expect(quiz.promptText).toContain('Public Board Exam (2027-03-30) · 42 days left');
    expect(quiz.promptText).toContain('2 pending catch-up tasks');
    expect(quiz.promptText).toContain('hss-planner.web.app');
    expect(quiz.chatGptUrl).toContain('https://chatgpt.com/?q=');
    expect(decodeURIComponent(quiz.chatGptUrl)).toContain('Object Oriented Programming');
    expect(quiz.geminiUrl).toBe('https://gemini.google.com/app');

    const quizMl = generateExamPracticePrompt({
      subject: 'Physics',
      chapterTitle: 'Wave Optics',
      grade: '+2',
    }, { language: 'ml' });
    expect(quizMl.promptText).toContain('ഒറ്റവാക്ക്');
    expect(quizMl.promptText).toContain('Full-Marks Model Answer');

    const handoff = generateConversationHandoffPrompt({
      task: { subject: 'Physics', chapterTitle: 'Current Electricity', grade: '+2' },
      mode: 'exam_practice',
      studentContext: { grade: '+2', streamLabel: 'Computer Science', examLabel: 'Public Board Exam', daysRemaining: 30 },
      attachments: [{ kind: 'text', name: 'kirchhoff.txt', textContent: 'Sum of currents at a junction is zero.' }],
      history: [
        { role: 'model', text: 'Q1: State Kirchhoff current law.' },
        { role: 'user', text: 'Total current entering equals leaving.' },
      ],
    });
    expect(handoff.promptText).toContain('Current Electricity');
    expect(handoff.promptText).toContain('kirchhoff.txt');
    expect(handoff.promptText).toContain('Total current entering equals leaving.');
    expect(handoff.chatGptUrl).toContain('https://chatgpt.com/?q=');
    expect(handoff.geminiUrl).toBe('https://gemini.google.com/app');
  });
});
