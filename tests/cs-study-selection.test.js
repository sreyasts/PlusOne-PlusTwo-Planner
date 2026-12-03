import { describe, expect, it } from 'vitest';
import { selectCsExamSprint, selectCsStudySession } from '../src/engine/cs-study.js';

const today = '2026-11-29';

function makeEntry(grade, chapterNumber) {
  return {
    id: `${grade}-cs-${chapterNumber}`,
    grade,
    chapterNumber,
    curriculum: grade === '+1' ? 'kerala-dhse-plus-one-2026-27' : 'kerala-dhse-plus-two',
    title: `Computer Science chapter ${chapterNumber}`,
    sourceUrl: 'https://scert.kerala.gov.in/',
    note: { body: 'Worked example', minutes: 8 },
    practice: { question: 'Trace the output.', answer: 'The output is 4.', minutes: 3 },
    videos: [],
  };
}

function makeTask(entry, overrides = {}) {
  return {
    id: `${entry.grade}_Computer_Science_${entry.chapterNumber}_P1`,
    grade: entry.grade,
    subject: 'Computer Science',
    chapNumber: entry.chapterNumber,
    estimatedMinutes: 15,
    completed: false,
    ...overrides,
  };
}

function makeVideo(overrides = {}) {
  return {
    id: 'abcdefghijk',
    channel: 'Fixture channel',
    language: 'ml',
    publishedAt: '2026-07-10',
    durationSeconds: 720,
    startSeconds: 0,
    endSeconds: 720,
    mode: 'learn',
    evidence: 'Fixture evidence for the verified teaching segment',
    ...overrides,
  };
}

function choose(entry, overrides = {}) {
  return selectCsStudySession({
    catalog: { schemaVersion: 1, entries: [entry] },
    grade: entry.grade,
    daysToExam: 14,
    availableMinutes: 30,
    tasks: [makeTask(entry)],
    completedEntryIds: [],
    offline: true,
    today,
    ...overrides,
  });
}

describe('Computer Science session selection', () => {
  it.each(['+1', '+2'])('fits an offline %s lesson inside its scheduled minutes', grade => {
    const entry = makeEntry(grade, 2);
    entry.note.minutes = 12;
    const session = choose(entry, { availableMinutes: 90 });
    expect(session).toMatchObject({ entryId: entry.id, taskId: makeTask(entry).id });
    expect(session.steps.map(step => step.type)).toEqual(['read', 'practice']);
    expect(session.steps[1]).toMatchObject(entry.practice);
    expect(session.totalMinutes).toBe(session.steps.reduce((sum, step) => sum + step.minutes, 0));
    expect(session.totalMinutes).toBeLessThanOrEqual(15);
  });

  it('does not claim unrelated subjects, other grades, completed tasks or unscheduled work', () => {
    const entry = makeEntry('+1', 2);
    for (const tasks of [
      [],
      [makeTask(entry, { grade: '+2' })],
      [makeTask(entry, { subject: 'Physics' })],
      [makeTask(entry, { completed: true })],
    ]) {
      expect(choose(entry, { tasks })).toBeNull();
    }
    expect(choose(entry, { completedEntryIds: [entry.id] })).toBeNull();
  });

  it('never overschedules a very short or empty window', () => {
    const entry = makeEntry('+2', 9);
    expect(choose(entry, { availableMinutes: 0 })).toBeNull();
    const session = choose(entry, { availableMinutes: 2 });
    if (session) {
      expect(session.steps.length).toBeGreaterThan(0);
      expect(session.totalMinutes).toBeGreaterThan(0);
      expect(session.totalMinutes).toBeLessThanOrEqual(2);
    }
  });

  it('uses a longer lesson with a long runway and a shorter verified range near the exam', () => {
    const entry = makeEntry('+2', 9);
    const longer = makeVideo();
    const shorter = makeVideo({ id: 'lmnopqrstuv', startSeconds: 185, endSeconds: 312, mode: 'review' });
    entry.videos = [longer, shorter];

    const learn = choose(entry, { daysToExam: 365, offline: false });
    expect(learn).toMatchObject({ mode: 'learn', totalMinutes: 15 });
    expect(learn.steps[0]).toMatchObject({ type: 'watch', video: longer });

    const review = choose(entry, { daysToExam: 1, availableMinutes: 6, offline: false });
    expect(review).toMatchObject({ mode: 'review', totalMinutes: 6 });
    expect(review.steps[0]).toMatchObject({ type: 'watch', video: shorter });
    expect(review.steps[1]).toMatchObject({ type: 'practice' });

    const offline = choose(entry, { daysToExam: 1, availableMinutes: 6 });
    expect(offline.steps.map(step => step.type)).toEqual(['practice']);
  });

  it('uses an explicitly available multi-hour window without moving the underlying task', () => {
    const entry = makeEntry('+2', 9);
    entry.videos = [
      makeVideo({ id: 'longlesson0', durationSeconds: 7200, endSeconds: 7200 }),
      makeVideo({ id: 'shortvideo0', durationSeconds: 300, endSeconds: 300 }),
    ];
    const defaults = { daysToExam: 365, availableMinutes: 180, offline: false };
    expect(choose(entry, defaults).steps[0].video.id).toBe('shortvideo0');
    const expanded = choose(entry, { ...defaults, useFullBudget: true });
    expect(expanded.totalMinutes).toBe(123);
    expect(expanded.taskId).toBe(makeTask(entry).id);
    expect(expanded.steps[0].video.id).toBe('longlesson0');
  });

  it.each([
    { publishedAt: '2022-11-29' },
    { publishedAt: '2027-01-01' },
    { endSeconds: 721 },
    { startSeconds: 720 },
    { evidence: '' },
  ])('uses the original note for an invalid video (%j)', overrides => {
    const entry = makeEntry('+2', 9);
    entry.videos = [makeVideo(overrides)];
    const result = choose(entry, { offline: false });
    expect(result.steps.map(step => step.type)).toEqual(['read', 'practice']);
  });

  it('keeps an item tied to its syllabus edition, part and exam window', () => {
    const entry = makeEntry('+1', 2);
    const task = makeTask(entry);
    entry.taskIds = [task.id];
    expect(choose(entry, { curriculum: 'older-edition' })).toBeNull();
    expect(choose(entry, { curriculum: entry.curriculum })?.taskId).toBe(task.id);
    expect(choose(entry, { tasks: [{ ...task, id: task.id.replace(/P1$/, 'P2') }] })).toBeNull();
    expect(choose(entry, { tasks: [{ ...task, isImprovement: true }] })).toBeNull();
    expect(choose(entry, { daysToExam: -1 })).toBeNull();
  });
});

describe('Computer Science exam sprint', () => {
  const tomorrow = '2026-11-30';
  const first = makeEntry('+2', 1);
  const second = makeEntry('+2', 2);
  const third = makeEntry('+2', 3);
  const marathon = {
    id: 'test-marathon', grade: '+2', curriculum: first.curriculum, title: 'Verified exam recap',
    video: {
      id: 'abcdefghijk', channel: 'Fixture channel', publishedAt: today, durationSeconds: 900, language: 'ml',
    },
    segments: [first, second, third].map((entry, index) => ({
      entryId: entry.id, startSeconds: 120 * index, endSeconds: 120 * index + 60, evidence: 'Fixture evidence',
    })),
    reviewedAt: today,
  };
  const catalog = { entries: [first, second, third, makeEntry('+1', 1)], marathons: [marathon] };

  function sprint(overrides = {}) {
    return selectCsExamSprint({
      catalog, grade: '+2', today, daysToExam: 7,
      days: [{ date: today, minutes: 8 }, { date: tomorrow, minutes: 4 }],
      ...overrides,
    });
  }

  it('uses the verified Malayalam video across the two available parts and reserves practice', () => {
    const result = sprint();
    expect(result).toMatchObject({ mode: 'marathon', totalMinutes: 12, coveredChapters: 3, totalChapters: 3 });
    expect(result.parts.map(({ date, minutes }) => [date, minutes])).toEqual([[today, 8], [tomorrow, 4]]);
    for (const { units } of result.parts) {
      for (const unit of units) {
        const segment = marathon.segments.find(item => item.entryId === unit.entryId);
        expect(unit.steps.map(step => step.type)).toEqual(['watch', 'practice']);
        expect(unit.steps[0].video).toMatchObject({
          id: marathon.video.id, startSeconds: segment.startSeconds, endSeconds: segment.endSeconds,
        });
      }
    }
  });

  it('can complete the same path in one early part, ignoring later time after the exam', () => {
    const result = sprint({ daysToExam: 0, days: [{ date: today, minutes: 12 }, { date: tomorrow, minutes: 90 }] });
    expect(result).toMatchObject({ mode: 'marathon', totalMinutes: 12 });
    expect(result.parts.map(part => part.date)).toEqual([today]);
  });

  it('prioritizes a weak chapter when time is tight and excludes completed or out-of-edition work', () => {
    const result = sprint({
      days: [{ date: today, minutes: 3 }],
      completedEntryIds: [first.id], weakEntryIds: [third.id],
      catalog: { ...catalog, entries: [...catalog.entries, { ...third, id: 'legacy', curriculum: '2020-21' }] },
    });
    expect(result).toMatchObject({ mode: 'targeted', totalMinutes: 3, coveredChapters: 1, totalChapters: 3 });
    expect(result.parts.flatMap(part => part.units.map(unit => unit.entryId))).toEqual([third.id]);
  });

  it.each(['offline', 'non-Malayalam', 'outdated'])('uses fallback without an eligible shared video (%s)', scenario => {
    const video = { ...marathon.video };
    if (scenario === 'non-Malayalam') video.language = 'en';
    if (scenario === 'outdated') video.publishedAt = '2022-11-29';
    const result = sprint({
      offline: scenario === 'offline', catalog: { ...catalog, marathons: [{ ...marathon, video }] },
    });
    expect(result).toMatchObject({ mode: 'targeted', coveredChapters: 3 });
    expect(result.parts.flatMap(part => part.units.flatMap(unit => unit.steps.map(step => step.type))))
      .toEqual(['practice', 'practice', 'practice']);
  });

  it('can schedule the sprint for a future slot when there is no usable study time today', () => {
    const plan = sprint({
      allowFutureStart: true,
      days: [{ date: today, minutes: 1 }, { date: tomorrow, minutes: 90 }],
    });
    expect(plan.parts.map(part => part.date)).toEqual([tomorrow]);
    expect(plan.totalMinutes).toBeLessThanOrEqual(90);
  });

  it('can exercise the whole scope in one day or spread it across all available days', () => {
    const acrossDays = sprint({
      offline: true,
      days: [today, tomorrow, '2026-12-01'].map(date => ({ date, minutes: 3 })),
    });
    expect(acrossDays.parts.map(part => part.date)).toEqual([today, tomorrow, '2026-12-01']);
    expect(acrossDays.coveredTopics).toBe(3);

    const sameDay = sprint({ offline: true, days: [{ date: today, minutes: 9 }] });
    expect(sameDay.parts).toHaveLength(1);
    expect(sameDay.coveredTopics).toBe(3);
  });

  it('never starts after the exam, outside the sprint window, or without enough time today', () => {
    expect(sprint({ daysToExam: -1 })).toBeNull();
    expect(sprint({ daysToExam: 8 })).toBeNull();
    expect(sprint({ days: [{ date: tomorrow, minutes: 90 }] })).toBeNull();
    expect(sprint({ days: [{ date: today, minutes: 1 }, { date: tomorrow, minutes: 90 }] })).toBeNull();
  });
});
