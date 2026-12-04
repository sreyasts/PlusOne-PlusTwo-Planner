import { expect, test } from '@playwright/test';
import { PLUS_ONE_SYLLABUS } from '../../src/data/syllabus-plus-one.js';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';

test.use({ serviceWorkers: 'block' });

test('a manual chapter selection takes precedence over the next timetable chapter', async ({ page }) => {
  const date = '2026-12-04';
  const integrals = PLUS_TWO_SYLLABUS.filter(task => task.subject === 'Mathematics' && task.chapNumber === 7);
  await page.clock.setFixedTime(new Date(`${date}T11:00:00+05:30`));
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript(state => {
    localStorage.setItem('plusTwoMissionState_v2', JSON.stringify(state));
    localStorage.setItem('plustwo_lang', 'en');
    window.open = url => { window.launchedStudyUrl = url; };
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(prompt) { window.copiedStudyPrompt = prompt; },
    } });
  }, {
    grade: '+2', stream: 'cs', startDate: date, deadlineDate: '2026-12-17', examCycle: 'christmas',
    engineVersion: PLANNER_ENGINE_VERSION, personalization: { dailyHours: 3.5 },
    plan: [{ dayNumber: 1, date, tasks: integrals.slice(0, 2) }],
  });
  await page.route('https://**/*', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#today-overview')).toBeVisible();
  await page.getByText('View my timetable', { exact: true }).click();
  await page.getByRole('button', { name: 'Launch AI', exact: true }).click();
  await expect(page.locator('#mob-btn-ai')).toHaveAttribute('aria-current', 'page');
  const selection = page.locator('#ai-studio-selection');
  await expect(selection).toContainText('Chapter 7: Integrals');
  await page.locator('#ai-studio-chapter').selectOption('+2_Mathematics_1');
  await expect(selection).toContainText('Chapter 1: Relations and Functions');
  await page.getByLabel('Minutes available').fill('25');
  await page.getByRole('button', { name: 'Open in ChatGPT' }).click();
  const chatGptPrompt = await page.evaluate(() => new URL(window.launchedStudyUrl).searchParams.get('q'));
  expect(chatGptPrompt).toContain('Chapter 1: Relations and Functions');
  expect(chatGptPrompt).not.toMatch(/Integrals|integration constant/i);
  expect(chatGptPrompt).toContain('Confirmed Mathematics paper: 2026-12-11');
  expect(chatGptPrompt).toContain('7 days remaining');
  expect(chatGptPrompt).toContain('Available for this session: 25 minutes');
  expect(chatGptPrompt).toContain('Personal study target: 2026-12-17');
  expect(chatGptPrompt).toContain('Reflexive');

  await page.locator('#ai-studio-mode').selectOption('exam_notes');
  await page.getByRole('button', { name: 'Copy prompt & open Gemini' }).click();
  const geminiPrompt = await page.evaluate(() => window.copiedStudyPrompt);
  expect(geminiPrompt).toContain('Chapter 1: Relations and Functions');
  expect(geminiPrompt).not.toMatch(/Integrals|integration constant/i);
  expect(geminiPrompt).toContain('Available for this session: 25 minutes');

  await page.getByText('Up next in your timetable', { exact: true }).click();
  const suggestion = page.getByRole('button', { name: 'Mathematics · Chapter 7: Integrals' });
  await expect(suggestion).toHaveCount(1);
  await suggestion.click();
  await expect(selection).toContainText('Chapter 7: Integrals');
  await page.getByRole('button', { name: 'Open in ChatGPT' }).click();
  expect(await page.evaluate(() => new URL(window.launchedStudyUrl).searchParams.get('q')))
    .toContain('constant of integration + C');
});

test('Plus One science uses each subject’s paper date and the revised Python syllabus', async ({ page }) => {
  const date = '2026-12-04';
  const python = PLUS_ONE_SYLLABUS.find(task => task.subject === 'Computer Science' && task.chapNumber === 4);
  await page.clock.setFixedTime(new Date(`${date}T11:00:00+05:30`));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(state => {
    localStorage.setItem('plusTwoMissionState_v2', JSON.stringify(state));
    localStorage.setItem('plustwo_lang', 'en');
    window.open = url => { window.launchedStudyUrl = url; };
  }, {
    grade: '+1', stream: 'cs', startDate: date, deadlineDate: '2026-12-17', examCycle: 'christmas',
    engineVersion: PLANNER_ENGINE_VERSION, personalization: { dailyHours: 3.5 },
    plan: [{ dayNumber: 1, date, tasks: [python] }],
  });
  await page.goto('/');
  await expect(page.locator('#today-overview')).toBeVisible();
  await page.getByText('View my timetable', { exact: true }).click();
  await page.getByRole('button', { name: 'Launch AI', exact: true }).click();
  const launch = page.getByRole('button', { name: 'Open in ChatGPT' });
  await launch.click();
  const prompt = () => page.evaluate(() => new URL(window.launchedStudyUrl).searchParams.get('q'));
  expect(await prompt()).toContain('Confirmed Computer Science paper: 2026-12-14');
  expect(await prompt()).toContain('Getting Started with Python');
  expect(await prompt()).not.toContain('C++');
  await page.locator('#ai-studio-subject').selectOption('Physics');
  await launch.click();
  expect(await prompt()).toContain('Confirmed Physics paper: 2026-12-10');
  expect(await prompt()).not.toContain('Getting Started with Python');
});
