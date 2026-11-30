import { describe, expect, it } from 'vitest';
import catalog from '../src/data/cs-study-catalog.json';
import { PLUS_ONE_SYLLABUS } from '../src/data/syllabus-plus-one.js';
import { PLUS_TWO_SYLLABUS } from '../src/data/syllabus-plus-two.js';
import { selectCsExamSprint, selectCsStudySession } from '../src/engine/cs-study.js';

const curriculumTasks = new Map([...PLUS_ONE_SYLLABUS, ...PLUS_TWO_SYLLABUS].map(task => [task.id, task]));

describe('Computer Science content catalog', () => {
  it('publishes unique entries for both grades with a working offline route', () => {
    expect(catalog.schemaVersion).toBe(1);
    expect(new Set(catalog.entries.map(entry => entry.grade))).toEqual(new Set(['+1', '+2']));
    expect(new Set(catalog.entries.map(entry => entry.id)).size).toBe(catalog.entries.length);

    for (const entry of catalog.entries) {
      expect(entry.outcomes.length, entry.id).toBeGreaterThan(0);
      expect(entry.note.body.trim(), entry.id).not.toBe('');
      expect(entry.practice.question.trim(), entry.id).not.toBe('');
      expect(entry.practice.answer.trim(), entry.id).not.toBe('');
      expect(entry.taskIds.length, entry.id).toBeGreaterThan(0);
      expect(new URL(entry.sourceUrl).protocol, entry.id).toBe('https:');

      for (const taskId of entry.taskIds) {
        const task = curriculumTasks.get(taskId);
        expect(task, entry.id).toMatchObject({
          grade: entry.grade,
          chapNumber: entry.chapterNumber,
          subject: 'Computer Science',
          term: entry.term,
        });
        const session = selectCsStudySession({
          catalog: { schemaVersion: 1, entries: [entry] },
          grade: entry.grade,
          curriculum: entry.curriculum,
          daysToExam: 100,
          availableMinutes: task.estimatedMinutes,
          tasks: [task],
          offline: true,
          today: '2026-11-29',
        });
        expect(session, entry.id).toMatchObject({ entryId: entry.id, taskId });
        expect(session.steps.map(step => step.type), entry.id).toEqual(['read', 'practice']);
      }
    }
  });

  it('records Malayalam video checks and identifies past-paper exercises', () => {
    for (const entry of catalog.entries) {
      for (const video of entry.videos) {
        expect(video.language, entry.id).toBe('ml');
        expect(video.id, entry.id).toMatch(/^[\w-]{11}$/);
        expect(video.evidence.trim(), entry.id).not.toBe('');
        expect(video.publishedAt, entry.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(video.reviewedAt, entry.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(video.startSeconds, entry.id).toBeGreaterThanOrEqual(0);
        expect(video.endSeconds, entry.id).toBeGreaterThan(video.startSeconds);
        expect(video.endSeconds, entry.id).toBeLessThanOrEqual(video.durationSeconds);
      }
      expect(['original', 'pyq'], entry.id).toContain(entry.practice.origin);
      if (entry.practice.origin === 'pyq') {
        expect(entry.practice.reference.trim(), entry.id).not.toBe('');
        expect(new URL(entry.practice.sourceUrl).protocol, entry.id).toBe('https:');
        expect(new URL(entry.practice.answerKeyUrl).protocol, entry.id).toBe('https:');
        expect(entry.practice.marks, entry.id).toBeGreaterThan(0);
      }
    }
  });

  it.each(['+1', '+2'])('offers a reviewed %s marathon in one or two parts when there is enough time', grade => {
    const marathon = catalog.marathons.find(path => path.grade === grade);
    const today = '2026-11-30';
    expect(marathon.video.language).toBe('ml');
    for (const segment of marathon.segments) {
      const entry = catalog.entries.find(item => item.id === segment.entryId);
      expect(entry).toMatchObject({ grade, curriculum: marathon.curriculum });
      expect(segment.evidence.trim()).not.toBe('');
      expect(segment.endSeconds).toBeGreaterThan(segment.startSeconds);
      expect(segment.endSeconds).toBeLessThanOrEqual(marathon.video.durationSeconds);
    }

    for (const [minutes, count] of [[90, 2], [180, 1]]) {
      const result = selectCsExamSprint({
        catalog, grade, today, daysToExam: 7,
        days: [{ date: today, minutes }, { date: '2026-12-01', minutes }],
      });
      expect(result).toMatchObject({ mode: 'marathon', title: marathon.title });
      expect(result.parts).toHaveLength(count);
      expect(result.parts.every(part => part.minutes <= minutes)).toBe(true);
      expect(result.parts.flatMap(part => part.units).filter(unit =>
        unit.steps.some(step => step.video?.id === marathon.video.id)).length).toBeGreaterThanOrEqual(2);
    }

    const firstTerm = catalog.entries.filter(entry => entry.grade === grade && entry.term === 1);
    const termPlan = selectCsExamSprint({
      catalog, grade, today, daysToExam: 7, term: 1, days: [{ date: today, minutes: 240 }],
    });
    expect(termPlan.totalTopics).toBe(firstTerm.length);
    expect(termPlan.parts.flatMap(part => part.units.map(unit => unit.entryId)).sort())
      .toEqual(firstTerm.map(entry => entry.id).sort());
  });
});
