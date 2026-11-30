import { test, expect } from '@playwright/test';

test.use({ timezoneId: 'Asia/Kolkata' });

test('filters exam options and creates a plan for the checked chapter only', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T11:00:00+05:30'));
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/');
  await page.locator('#grade-btn-p1').click();
  await page.locator('#stream-card-cs').click();
  await page.locator('#setup-step-pill-2').click();
  await page.locator('[data-setup-exam="christmas"]').click();
  await page.getByLabel('Second language').selectOption('Hindi');
  const preview = page.locator('#setup-official-timetable-preview');
  await expect(preview.locator('li').filter({ hasText: 'English' })).toContainText('9 Dec');
  await expect(preview.locator('li').filter({ hasText: 'Hindi' })).toContainText('17 Dec');
  await expect(page.locator('#setup-official-timetable-preview li').filter({ hasText: 'Computer Science' })).toContainText('11 Dec');
  await expect(page.locator('#setup-official-timetable-preview')).not.toContainText('Accountancy');
  await expect(page.locator('[data-setup-exam="model"]')).toContainText('Confirm paper dates with your school');
  await page.locator('#deadline-date').fill('2026-12-07');
  await page.locator('#setup-step-pill-3').click();
  await expect(page.getByRole('button', { name: 'Create my plan' })).toBeDisabled();
  await page.locator('#setup-tab-Computer-Science').click();
  const chapter = page.locator('#setup-subject-chapters-list input').first();
  const chapterId = await chapter.inputValue();
  await chapter.check();
  await expect(page.locator('#completed-chaps-badge')).toHaveText('1 selected');
  await expect(page.locator('#setup-step-4, #setup-hours')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#today-overview')).toBeVisible({ timeout: 20000 });
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('plusTwoMissionState_v2')));
  expect(state.studyChapterIds).toEqual([chapterId]);
  expect(state.completedChaptersOnInit).toEqual([]);
  expect(state.examCycle).toBe('custom');
  expect(state.secondLanguage).toBe('Hindi');
  expect(state.plan[0].tasks.some(task => task.chapId === chapterId)).toBe(true);
  await expect(page.locator('[data-cs-study]')).toContainText('Computer Science exam sprint');
  expect(state.plan.flatMap(day => day.tasks).filter(task => task.chapId && !task.isRevision)
    .every(task => task.chapId === chapterId)).toBe(true);
});

test('hides expired exams and accepts a custom date', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T11:00:00+05:30'));
  await page.goto('/');
  await page.locator('#setup-step-pill-2').click();
  await expect(page.locator('[data-setup-exam="christmas"]')).toHaveCount(0);
  await expect(page.locator('[data-setup-exam="public"]')).toBeVisible();
  await expect(page.locator('#deadline-date')).toBeEditable();
});

test('Plus Two lists Malayalam, Computer Science, and English in signed timetable order', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T11:00:00+05:30'));
  await page.goto('/');
  await page.locator('#grade-btn-p2').click();
  await page.locator('#stream-card-cs').click();
  await page.locator('#setup-step-pill-2').click();
  await page.locator('[data-setup-exam="christmas"]').click();
  await page.getByLabel('Second language').selectOption('Malayalam');
  const rows = page.locator('#setup-official-timetable-preview li');
  await expect(rows).toHaveText([
    /9 Dec.*Physics/, /10 Dec.*Malayalam/, /11 Dec.*Mathematics/,
    /14 Dec.*Chemistry/, /16 Dec.*Computer Science/, /17 Dec.*English/,
  ]);
});
