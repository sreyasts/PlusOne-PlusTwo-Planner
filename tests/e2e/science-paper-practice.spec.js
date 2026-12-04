import { expect, test } from '@playwright/test';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';
import { getSciencePaperPractice } from '../../src/ui/science-paper-practice.js';
import { getSciencePapers } from '../../src/data/science-exam-papers.js';

test.use({ serviceWorkers: 'block' });

test('a near-term Christmas exam shows two relevant subjects in exam order', async ({ page, request }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-13T11:00:00+05:30'));
  await page.addInitScript(state => {
    localStorage.setItem('plusTwoMissionState_v2', JSON.stringify(state));
    localStorage.setItem('plustwo_lang', 'en');
  }, {
    grade: '+2', stream: 'cs', examCycle: 'christmas', targetTerm: 2,
    engineVersion: PLANNER_ENGINE_VERSION, startDate: '2026-12-13', deadlineDate: '2026-12-17',
    plan: [{ dayNumber: 1, date: '2026-12-13', tasks: PLUS_TWO_SYLLABUS.filter(task => task.subject === 'Computer Science').slice(0, 1) }],
  });
  await page.goto('/');
  const practice = page.getByRole('region', { name: 'Science stream question papers' });
  await expect(practice.getByRole('heading', { name: 'Today · Chemistry' })).toBeVisible();
  await expect(practice.getByRole('heading', { name: 'Tomorrow · Computer Science' })).toBeVisible();
  await expect(practice).toContainText('December 2025 Christmas paper · SY-4030');
  await expect(page.locator('#today-timetable-options')).not.toHaveAttribute('open');
  await expect(practice.getByRole('link')).toHaveCount(4);
  await expect(practice.getByRole('spinbutton')).toHaveCount(0);
  await expect(practice.getByRole('link', { name: 'Question paper' }).last()).toHaveAttribute('href', /aid=71026$/);
  const key = await request.get(await practice.getByRole('link', { name: 'Answer key by HSS Planner' }).getAttribute('href'));
  expect(key.ok()).toBeTruthy();
  expect(await key.text()).toContain('SY-4030');
});

test('Plus One setup follows the revised Maths and Computer Science order', async ({ page, request }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-10T11:00:00+05:30'));
  await page.goto('/');
  await expect(page.locator('#setup-step-1')).toBeVisible();
  await page.locator('#grade-btn-p1').click();
  await page.locator('#setup-step-pill-2').click();
  await page.locator('#preset-btn-xmas').click();
  const practice = page.getByRole('region', { name: 'Science stream question papers' });
  await expect(practice.getByRole('heading', { name: 'Today · Mathematics' })).toBeVisible();
  await expect(practice.getByRole('heading', { name: 'Tomorrow · Computer Science' })).toBeVisible();
  await expect(practice.getByRole('heading', { name: 'Today · Physics' })).toHaveCount(0);
  await expect(practice).toContainText('December 2025 Christmas paper · FY 3030');
  await expect(practice).toContainText('Older syllabus');
  await expect(practice).toContainText('Q1–3, 7–10');
  await expect(practice.getByRole('link', { name: 'Question paper' }).last()).toHaveAttribute('href', /aid=70982$/);
  const key = await request.get(await practice.getByRole('link', { name: 'Answer key by HSS Planner' }).getAttribute('href'));
  expect(key.ok()).toBeTruthy();
  expect(await key.text()).toContain('FY 3030');
  expect(await page.evaluate(() => localStorage.getItem('plusTwoMissionState_v2'))).toBeNull();
});

test('each grade and exam type has four paper and key pairs', () => {
  for (const grade of ['+1', '+2']) {
    for (const type of ['onam', 'christmas', 'model', 'public']) {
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
  const christmas = { ...base, cycle: 'christmas', today: '2026-12-09', target: '2026-12-17' };
  const short = getSciencePaperPractice({ ...christmas, dailyHours: 1 });
  expect(short.nextSteps).toMatchObject([
    { subject: 'Mathematics', when: 'today', full: false },
    { subject: 'Mathematics', when: 'tomorrow', continuation: true },
  ]);
  const moreTime = getSciencePaperPractice({ ...christmas, dailyHours: 3 });
  expect(moreTime.nextSteps).toMatchObject([
    { subject: 'Mathematics', when: 'today', full: true },
    { subject: 'Chemistry', when: 'tomorrow', full: true },
  ]);
  expect(getSciencePaperPractice({ ...christmas, today: '2026-12-17' })).toBeNull();
  expect(getSciencePaperPractice({ ...base, stream: 'bio', target: '2027-03-30' })).toBeNull();
});
