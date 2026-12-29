import { expect, test } from '@playwright/test';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';
import { getSciencePaperPractice } from '../../src/ui/science-paper-practice.js';
import { getSciencePapers } from '../../src/data/science-exam-papers.js';

test.use({ serviceWorkers: 'block' });

test('a near-term Public exam shows two relevant subjects in exam order', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2027-03-07T11:00:00+05:30'));
  await page.addInitScript(state => {
    localStorage.setItem('plusTwoMissionState_v2', JSON.stringify(state));
    localStorage.setItem('plustwo_lang', 'en');
  }, {
    grade: '+2', stream: 'cs', examCycle: 'public', targetTerm: 3,
    engineVersion: PLANNER_ENGINE_VERSION, startDate: '2027-03-07', deadlineDate: '2027-03-30',
    plan: [{ dayNumber: 1, date: '2027-03-07', tasks: PLUS_TWO_SYLLABUS.filter(task => task.subject === 'Computer Science').slice(0, 1) }],
  });
  await page.goto('/');
  const practice = page.getByRole('region', { name: 'Science stream question papers' });
  await expect(practice.getByRole('heading', { name: 'Today · Chemistry' })).toBeVisible();
  await expect(practice.getByRole('heading', { name: 'Tomorrow · Physics' })).toBeVisible();
  await expect(practice).toContainText('March 2026 Public paper');
  await expect(page.locator('#today-timetable-options')).not.toHaveAttribute('open');
  await expect(practice.getByRole('link')).toHaveCount(4);
  await expect(practice.getByRole('spinbutton')).toHaveCount(0);
  await expect(practice.getByRole('link', { name: 'Official answer key' })).toHaveCount(2);
  await expect(practice.getByRole('link', { name: 'Question paper' }).last()).toHaveAttribute('href', /drive.google.com/);
});

test('Plus One setup omits Christmas and recommends the next Public paper', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2027-03-28T11:00:00+05:30'));
  await page.goto('/');
  await expect(page.locator('#setup-step-1')).toBeVisible();
  await page.locator('#grade-btn-p1').click();
  await page.locator('#setup-step-pill-2').click();
  await expect(page.locator('#preset-btn-xmas')).toHaveCount(0);
  await expect(page.locator('#preset-btn-model')).toBeHidden();
  await page.locator('#preset-btn-board').click();
  const practice = page.getByRole('region', { name: 'Science stream question papers' });
  await expect(practice.getByRole('heading', { name: 'Today · Computer Science' })).toBeVisible();
  await expect(practice.getByRole('heading', { name: 'Today · Physics' })).toHaveCount(0);
  await expect(practice).toContainText('March 2026 Public paper · FY-130');
  await expect(practice).toContainText('Older syllabus');
  await expect(practice.getByRole('link', { name: 'Official answer key' })).toHaveAttribute('href', /drive.google.com/);
  expect(await page.evaluate(() => localStorage.getItem('plusTwoMissionState_v2'))).toBeNull();
});

test('each grade and exam type has four paper and key pairs', () => {
  for (const grade of ['+1', '+2']) {
    for (const type of ['onam', 'model', 'public']) {
      const pairs = getSciencePapers(grade, type);
      expect(Object.keys(pairs)).toEqual(['Physics', 'Mathematics', 'Chemistry', 'Computer Science']);
      for (const paper of Object.values(pairs)) {
        expect(paper.paperUrl).toMatch(/^https:\/\//);
        expect(paper.keyUrl || paper.keyPath).toBeTruthy();
      }
    }
  }
});

test('paper recommendations adapt to scope, urgency, and available study time', () => {
  const base = { grade: '+2', stream: 'cs', today: '2026-12-04' };
  const model = getSciencePaperPractice({ ...base, cycle: 'model', target: '2027-02-24' });
  expect(model.rows[0].paper.title).toContain('Model');
  expect(model.nextSteps).toEqual([]);
  expect(model.alternatives[0].paper.title).toContain('Public');
  expect(getSciencePaperPractice({ ...base, target: '2027-03-30' }).rows[0].paper.officialKey).toBe(true);
  expect(getSciencePaperPractice({ ...base, cycle: 'custom', term: 1, target: '2027-08-21' }).rows[0].paper.title).toContain('Onam');
  expect(getSciencePaperPractice({ ...base, cycle: 'christmas', target: '2026-12-17' })).toBeNull();
  expect(getSciencePaperPractice({ ...base, term: 2, target: '2026-12-17' })).toBeNull();
  const boards = { ...base, cycle: 'public', today: '2027-03-06', target: '2027-03-30' };
  const short = getSciencePaperPractice({ ...boards, dailyHours: 1 });
  expect(short.nextSteps).toMatchObject([
    { subject: 'Chemistry', when: 'today', full: false },
    { subject: 'Chemistry', when: 'tomorrow', continuation: true },
  ]);
  const moreTime = getSciencePaperPractice({ ...boards, dailyHours: 3 });
  expect(moreTime.nextSteps).toMatchObject([
    { subject: 'Chemistry', when: 'today', full: true },
    { subject: 'Physics', when: 'tomorrow', full: true },
  ]);
  expect(getSciencePaperPractice({ ...boards, today: '2027-03-31' })).toBeNull();
  expect(getSciencePaperPractice({ ...base, stream: 'bio', target: '2027-03-30' })).toBeNull();
});
