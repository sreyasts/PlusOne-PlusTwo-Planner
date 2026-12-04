import { expect, test } from '@playwright/test';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';

test.use({ serviceWorkers: 'block' });

test('short study windows open questions first and let students reveal matching keys', async ({ page }) => {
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
  const practice = page.getByRole('region', { name: 'Computer Science paper practice' });
  await expect(practice).toContainText('3 days left · CS paper 2026-12-16');
  await expect(page.locator('#today-timetable-options')).not.toHaveAttribute('open');
  await practice.getByLabel('Minutes available').fill('5');
  await expect(practice.getByText(/about [3-5] min/)).toBeVisible();
  await expect(practice.getByRole('link', { name: 'Matching answer key' })).toHaveCount(0);
  await practice.getByText('Check answer', { exact: true }).first().click();
  await expect(practice.getByRole('link', { name: 'Matching answer key' }).first()).toBeVisible();
});

test('Plus One can start a revised-syllabus mock from setup without a timetable', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-08T11:00:00+05:30'));
  await page.goto('/');
  await expect(page.locator('#setup-step-1')).toBeVisible();
  await page.locator('#grade-btn-p1').click();
  await page.locator('#setup-step-pill-2').click();
  await page.locator('#preset-btn-xmas').click();
  const practice = page.getByRole('region', { name: 'Computer Science paper practice' });
  await expect(practice).toContainText('3 days left · CS paper 2026-12-11');
  await expect(practice.getByRole('link', { name: /ACT Kerala Term 2 mock/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('plusTwoMissionState_v2'))).toBeNull();
});
