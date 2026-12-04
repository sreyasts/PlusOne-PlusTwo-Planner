import { expect, test } from '@playwright/test';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';
import { getCsPaperPractice } from '../../src/ui/cs-paper-practice.js';

test.use({ serviceWorkers: 'block' });

test('a near-term Christmas exam shows one paper and its matching key before the timetable', async ({ page, request }) => {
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
  const practice = page.getByRole('region', { name: 'Computer Science paper and answer key' });
  await expect(practice).toContainText('December 2025 Christmas paper · SY-4030');
  await expect(page.locator('#today-timetable-options')).not.toHaveAttribute('open');
  await expect(practice.getByRole('link')).toHaveCount(2);
  await expect(practice.getByRole('spinbutton')).toHaveCount(0);
  await expect(practice.getByRole('link', { name: 'Question paper' })).toHaveAttribute('href', /aid=71026$/);
  const key = await request.get(await practice.getByRole('link', { name: 'Answer key by HSS Planner' }).getAttribute('href'));
  expect(key.ok()).toBeTruthy();
  expect(await key.text()).toContain('SY-4030');
});

test('Plus One setup shows the past Christmas paper and identifies relevant questions', async ({ page, request }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-08T11:00:00+05:30'));
  await page.goto('/');
  await expect(page.locator('#setup-step-1')).toBeVisible();
  await page.locator('#grade-btn-p1').click();
  await page.locator('#setup-step-pill-2').click();
  await page.locator('#preset-btn-xmas').click();
  const practice = page.getByRole('region', { name: 'Computer Science paper and answer key' });
  await expect(practice).toContainText('December 2025 Christmas paper · FY 3030');
  await expect(practice).toContainText('Older syllabus');
  await expect(practice).toContainText('Q1–3, 7–10');
  await expect(practice.getByRole('link')).toHaveCount(2);
  await expect(practice.getByRole('link', { name: 'Question paper' })).toHaveAttribute('href', /aid=70982$/);
  const key = await request.get(await practice.getByRole('link', { name: 'Answer key by HSS Planner' }).getAttribute('href'));
  expect(key.ok()).toBeTruthy();
  expect(await key.text()).toContain('FY 3030');
  expect(await page.evaluate(() => localStorage.getItem('plusTwoMissionState_v2'))).toBeNull();
});

test('paper selection follows the exam type, scope and confirmed subject date', () => {
  const base = { grade: '+2', stream: 'cs', today: '2026-12-04' };
  expect(getCsPaperPractice({ ...base, cycle: 'model', target: '2027-02-24' }).paper.title).toContain('Model');
  expect(getCsPaperPractice({ ...base, target: '2027-03-30' }).paper.officialKey).toBe(true);
  expect(getCsPaperPractice({ ...base, cycle: 'custom', term: 1, target: '2027-08-21' }).paper.title).toContain('Onam');
  expect(getCsPaperPractice({ ...base, cycle: 'christmas', today: '2026-12-10', target: '2026-12-17' }).short).toBe(true);
  expect(getCsPaperPractice({ ...base, cycle: 'christmas', today: '2026-12-17', target: '2026-12-17' })).toBeNull();
  expect(getCsPaperPractice({ ...base, stream: 'bio', target: '2027-03-30' })).toBeNull();
});
