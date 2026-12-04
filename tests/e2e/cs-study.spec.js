import { test, expect } from '@playwright/test';
import catalog from '../../src/data/cs-study-catalog.json' with { type: 'json' };
import { PLUS_ONE_SYLLABUS } from '../../src/data/syllabus-plus-one.js';
import { PLUS_TWO_SYLLABUS } from '../../src/data/syllabus-plus-two.js';
import { PLANNER_ENGINE_VERSION } from '../../src/engine/planner.js';

const date = '2026-11-29';
const storageKey = 'plusTwoMissionState_v2';

test.use({ timezoneId: 'Asia/Kolkata' });

async function openPlanner(page, { grade, width = 390, includeCs = true, restDay = false, offline = false, ownerUid, sprintMinutes, extraSprintDays = 0, targetTerm = 3 }) {
  const syllabus = grade === '+1' ? PLUS_ONE_SYLLABUS : PLUS_TWO_SYLLABUS;
  const entryId = grade === '+1' ? 'plus-one-python-execution' : 'plus-two-sql-select-update';
  const entry = catalog.entries.find(item => item.id === entryId);
  const computerScience = syllabus.find(task => task.id === entry.taskIds[0]);
  const physics = syllabus.find(task => task.subject === 'Physics');
  const firstTask = sprintMinutes ? { ...computerScience, estimatedMinutes: sprintMinutes[0] } : computerScience;
  const tasks = includeCs ? [firstTask, physics] : [physics];
  const scheduledDay = { date: restDay ? '2026-11-30' : date, dayNumber: restDay ? 2 : 1, tasks };
  const plan = restDay ? [{ date, dayNumber: 1, isRestDay: true, tasks: [] }, scheduledDay] : [scheduledDay];
  if (sprintMinutes) {
    const [secondTask, afterExamTask] = syllabus.filter(task => task.subject === 'Computer Science' && task.id !== computerScience.id);
    plan.push({ date: '2026-12-02', dayNumber: 4, tasks: [{ ...secondTask, estimatedMinutes: sprintMinutes[1] }] });
    const extraTasks = syllabus.filter(task => task.subject === 'Computer Science' &&
      ![computerScience.id, secondTask.id, afterExamTask.id].includes(task.id));
    for (let index = 0; index < extraSprintDays; index++) {
      plan.push({ date: `2026-12-0${index + 3}`, dayNumber: index + 5,
        tasks: [{ ...extraTasks[index], estimatedMinutes: sprintMinutes[1] }] });
    }
    plan.push({ date: '2026-12-07', dayNumber: 9, tasks: [{ ...afterExamTask, estimatedMinutes: 180 }] });
  }

  await page.setViewportSize({ width, height: 850 });
  await page.clock.setFixedTime(new Date(`${date}T12:00:00+05:30`));
  await page.addInitScript(({ key, state, offline }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    localStorage.setItem('has_dismissed_milestone_auth', 'true');
    localStorage.setItem('plustwo_lang', 'en');
    if (offline) Object.defineProperty(navigator, 'onLine', { value: false });
  }, {
    key: storageKey,
    state: {
      grade, stream: 'cs', startDate: date, deadlineDate: sprintMinutes ? '2026-12-06' : '2027-02-28', plan,
      engineVersion: PLANNER_ENGINE_VERSION, personalization: { dailyHours: 3 }, ownerUid, targetTerm,
    },
    offline,
  });
  await page.goto('/');
  await expect(page.locator('#today-overview')).toBeVisible();
  return { entry, computerScience, physics };
}

for (const { grade, width } of [{ grade: '+1', width: 320 }, { grade: '+2', width: 1280 }]) {
  test(`${grade} opens with one guided lesson and keeps practice separate from the timetable`, async ({ page }) => {
    test.setTimeout(90000);
    const { entry, computerScience, physics } = await openPlanner(page, { grade, width });
    const region = page.locator('[data-cs-study]');
    const start = region.getByRole('button', { name: 'Watch Malayalam lesson', exact: true });
    const unrelatedTask = page.locator(`[data-study-task="${physics.id}"]`);
    const lessonTask = page.locator(`[data-study-task="${computerScience.id}"]`);

    await expect(start).toHaveCount(1);
    await expect(start).toBeVisible();
    await expect(region).not.toContainText('Computer Science exam sprint');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.context().route('https://www.youtube-nocookie.com/embed/**', route => route.fulfill({ body: 'Embedded player handoff' }));
    await start.click();
    await expect(region.locator('iframe')).toBeVisible();
    const link = region.getByRole('link', { name: 'Open in YouTube', exact: true });
    const externalUrl = new URL(await link.getAttribute('href'));
    const expectedVideo = entry.videos.find(video => video.id === externalUrl.searchParams.get('v'));
    expect(expectedVideo).toBeDefined();
    expect(externalUrl.origin).toBe('https://www.youtube.com');
    expect(externalUrl.pathname).toBe('/watch');
    expect(externalUrl.searchParams.get('t')).toBe(`${expectedVideo.startSeconds}s`);
    if (grade === '+2') {
      const methods = region.getByRole('link', { name: 'Chapter methods PDF', exact: true });
      await expect(methods).toHaveAttribute('href', '/study-materials/plus-two-cs/chapter-09.pdf#page=1');
      const pdf = await page.request.get('/study-materials/plus-two-cs/chapter-09.pdf');
      expect(pdf.ok()).toBe(true);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }
    const popupRequested = page.waitForEvent('popup');
    await page.context().route('https://www.youtube.com/watch?*', route => route.fulfill({ body: 'YouTube handoff' }));
    await link.click();
    const popup = await popupRequested;
    await expect(popup.getByText('YouTube handoff')).toBeVisible();
    await popup.close();
    await expect(unrelatedTask).toHaveAttribute('aria-pressed', 'false');
    await expect(lessonTask).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await expect(link).toBeVisible();

    await page.context().route('https://www.youtube-nocookie.com/embed/**', route => route.fulfill({ body: 'Embedded player handoff' }));
    await region.getByRole('button', { name: 'Play lesson', exact: true }).click();
    const player = region.locator('iframe');
    const playerUrl = new URL(await player.getAttribute('src'));
    expect(playerUrl.origin).toBe('https://www.youtube-nocookie.com');
    expect(playerUrl.pathname).toBe(`/embed/${expectedVideo.id}`);
    expect(playerUrl.searchParams.get('start')).toBe(String(expectedVideo.startSeconds));
    expect(playerUrl.searchParams.get('end')).toBe(String(expectedVideo.endSeconds));
    await region.getByRole('button', { name: 'Continue to practice', exact: true }).click();
    await expect(region).toContainText(entry.practice.question);
    await expect(region.getByText(entry.practice.answer)).toHaveCount(0);
    await page.reload();
    await region.getByRole('button', { name: 'Show answer', exact: true }).click();
    await expect(region.getByText(entry.practice.answer)).toBeVisible();
    if (grade === '+2') {
      await expect(region.getByRole('link', { name: 'Extra timed practice PDF', exact: true }))
        .toHaveAttribute('href', '/study-materials/plus-two-cs/chapter-09.pdf#page=2');
    }
    await region.getByRole('button', { name: 'Got it', exact: true }).click();
    await expect(region).toBeHidden();
    await page.reload();
    await expect(region).toBeHidden();
    await expect(unrelatedTask).toHaveAttribute('aria-pressed', 'false');
  });
}

test('the CS stream alone cannot create a session for another subject', async ({ page }) => {
  await openPlanner(page, { grade: '+1', includeCs: false });
  await expect(page.getByRole('button', { name: 'Start study', exact: true })).toHaveCount(0);
});

test('an exam within seven days gets one clear action and two parts within scheduled CS time', async ({ page }) => {
  const { physics } = await openPlanner(page, { grade: '+2', sprintMinutes: [6, 65] });
  const region = page.locator('[data-cs-study]');
  await expect(region).toContainText('Computer Science exam sprint · 7 days left');
  await expect(region.getByRole('button', { name: 'Start study', exact: true })).toHaveCount(1);
  await region.getByText('View sprint plan', { exact: true }).click();
  const details = region.locator('details[open]');
  const firstPart = details.getByText(/^Part 1 · 2026-11-29 · \d+ min$/);
  const secondPart = details.getByText(/^Part 2 · 2026-12-02 · \d+ min$/);
  await expect(firstPart).toBeVisible();
  await expect(secondPart).toBeVisible();
  expect(Number((await firstPart.textContent()).match(/(\d+) min$/)[1])).toBeLessThanOrEqual(6);
  expect(Number((await secondPart.textContent()).match(/(\d+) min$/)[1])).toBeLessThanOrEqual(65);
  await expect(details).not.toContainText('2026-12-07');
  await expect(page.locator(`[data-study-task="${physics.id}"]`)).toHaveAttribute('aria-pressed', 'false');
});

test('a two-part sprint names the selected Malayalam marathon and retains that path on reload', async ({ page }) => {
  const marathon = catalog.marathons.find(path => path.grade === '+2');
  await openPlanner(page, { grade: '+2', sprintMinutes: [90, 90] });
  const region = page.locator('[data-cs-study]');
  const planSummary = region.getByText(`${marathon.title} · 2 parts`, { exact: false });
  await expect(planSummary).toBeVisible();
  await region.getByRole('button', { name: /Watch Malayalam lesson|Start study/ }).click();
  await page.reload();
  await expect(planSummary).toBeVisible();
  await expect(region.getByRole('button', { name: 'Continue to practice', exact: true })).toBeVisible();
});

test('a tight exam sprint uses more than two days when the calendar has time', async ({ page }) => {
  await openPlanner(page, { grade: '+2', sprintMinutes: [20, 20], extraSprintDays: 3 });
  const region = page.locator('[data-cs-study]');
  await region.getByText('View sprint plan', { exact: true }).click();
  const parts = region.getByText(/^Part \d+ · .* · \d+ min$/);
  expect(await parts.count()).toBeGreaterThan(2);
  expect((await parts.allTextContents()).every(line => Number(line.match(/(\d+) min$/)[1]) <= 20)).toBe(true);
});

test('the revised Plus One Term 2 sprint offers a teacher-created mock paper', async ({ page }) => {
  await openPlanner(page, { grade: '+1', sprintMinutes: [20, 20], targetTerm: 2 });
  const region = page.locator('[data-cs-study]');
  await region.getByText('View sprint plan', { exact: true }).click();
  await expect(region.getByRole('link', { name: 'Extra practice · ACT Kerala Term 2 mock' }))
    .toHaveAttribute('href', 'https://www.hsslive.in/2026/11/plusone-cs-question-builder.html');
});

test('a rest day shows optional guided study without moving the timetable', async ({ page }) => {
  await openPlanner(page, { grade: '+2', restDay: true });
  const region = page.locator('[data-cs-study]');
  await expect(region).toContainText('Next scheduled CS lesson · 30 Nov');
  await region.getByText('Upcoming CS lessons', { exact: true }).click();
  await expect(region.locator('details[open] li').first()).toContainText('30 Nov');
  const original = await page.evaluate(key => localStorage.getItem(key), storageKey);
  await region.getByRole('button', { name: 'Study Computer Science now' }).click();
  await expect(region.getByRole('button', { name: 'Watch Malayalam lesson' })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(original);
});

test('offline notes and a five-minute override work without rewriting the planner', async ({ page }) => {
  const { entry } = await openPlanner(page, { grade: '+2', offline: true });
  const region = page.locator('[data-cs-study]');
  const initialTimetable = await page.evaluate(key => localStorage.getItem(key), storageKey);
  const start = region.getByRole('button', { name: 'Start study', exact: true });

  await start.click();
  await expect(region).toContainText(entry.note.body);
  await expect(region.getByRole('link', { name: 'Open in YouTube', exact: true })).toHaveCount(0);
  await region.getByRole('button', { name: 'Continue to practice', exact: true }).click();
  await region.getByRole('button', { name: 'Show answer', exact: true }).click();
  await region.getByRole('button', { name: 'Review again', exact: true }).click();

  await region.getByText('Change session time', { exact: true }).click();
  await region.getByLabel('Minutes available').selectOption('custom');
  await region.getByLabel('Exact minutes').fill('185');
  await region.getByRole('button', { name: 'Apply time' }).click();
  await region.getByText('Change session time', { exact: true }).click();
  await expect(region.getByLabel('Exact minutes')).toHaveValue('185');
  await region.getByLabel('Minutes available').selectOption('5');
  await expect(region).toContainText('4 min');
  await page.reload();
  await expect(region).toContainText('4 min');
  await start.click();
  await expect(region.getByRole('button', { name: 'Show answer', exact: true })).toBeVisible();
  await page.reload();
  await expect(region).toContainText('4 min');
  await expect(region.getByRole('button', { name: 'Show answer', exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(initialTimetable);
});

test('guided study resumes on another device after an offline checkpoint syncs', async ({ browser }) => {
  const uid = 'guided-study-test';
  const documents = new Map();
  const contexts = [];

  async function openDevice(width, guest = false) {
    const context = await browser.newContext({ timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
    contexts.push(context);
    await context.exposeBinding('fakeStudyFirestore', (_source, action, path, value, expectedRevision) => {
      if (action === 'list') {
        return [...documents].filter(([key]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'));
      }
      const record = documents.get(path) ?? { value: null, revision: 0 };
      if (action === 'read') return record;
      if (record.revision !== expectedRevision) return false;
      documents.set(path, { value, revision: record.revision + 1 });
      return true;
    });
    await context.addInitScript(ownerUid => {
      const online = () => sessionStorage.getItem('study-test-offline') !== 'true';
      Object.defineProperty(navigator, 'onLine', { get: online });
      const remote = (...args) => {
        if (!online()) throw new Error('Simulated disconnect');
        return window.fakeStudyFirestore(...args);
      };
      const snapshot = (path, value) => ({
        id: path.split('/').pop(), exists: value !== null, data: () => value,
        metadata: { fromCache: false, hasPendingWrites: false },
      });
      const read = async path => {
        const record = await remote('read', path);
        return snapshot(path, record.value);
      };
      function listen(readValue, callback) {
        let previous;
        const timer = setInterval(async () => {
          try {
            const current = await readValue();
            const data = JSON.stringify(current.docs ? current.docs.map(doc => doc.data()) : current.data());
            if (data !== previous) {
              previous = data;
              callback(current);
            }
          } catch { /* Keep the locally visible snapshot while disconnected. */ }
        }, 50);
        return () => clearInterval(timer);
      }
      const collection = path => ({
        doc: id => ({
          path: `${path}/${id}`,
          get: () => read(`${path}/${id}`),
          onSnapshot: (_options, callback) => listen(() => read(`${path}/${id}`), callback),
          collection: name => collection(`${path}/${id}/${name}`),
        }),
        onSnapshot: callback => listen(async () => ({
          docs: (await remote('list', path)).map(([key, record]) => snapshot(key, record.value)),
        }), callback),
      });
      const db = {
        collection,
        enablePersistence: async () => {},
        runTransaction: async update => {
          for (let attempt = 0; attempt < 5; attempt++) {
            let revision, write;
            const result = await update({
              get: async ref => {
                const current = await remote('read', ref.path);
                revision = current.revision;
                return snapshot(ref.path, current.value);
              },
              set: (ref, value) => { write = [ref.path, value]; },
            });
            if (!write || await remote('write', ...write, revision)) return result;
          }
          throw new Error('Simulated transaction contention');
        },
      };
      localStorage.setItem('mpt_was_logged_in', 'true');
      window.firebase = {
        apps: [{}], auth: () => ({
          getRedirectResult: async () => ({}),
          signOut: async () => window.emitStudyAuth?.(null),
          onAuthStateChanged: callback => {
            window.emitStudyAuth = callback;
            queueMicrotask(() => callback({ uid: ownerUid, displayName: 'Study sync student' }));
            return () => {};
          },
        }), firestore: () => db, analytics: () => ({ logEvent: () => {} }),
      };
    }, uid);
    const page = await context.newPage();
    await openPlanner(page, { grade: guest ? '+1' : '+2', width, ownerUid: guest ? undefined : uid });
    if (!guest) await expect(page.locator('#account-sync-status')).toHaveText('Saved to account');
    return page;
  }

  try {
    const phone = await openDevice(390);
    const phoneStudy = phone.locator('[data-cs-study]');
    const path = `users/${uid}/csStudyProgress/plus-two-sql-select-update`;
    await phoneStudy.getByRole('button', { name: 'Watch Malayalam lesson', exact: true }).click();
    await expect.poll(() => documents.get(path)?.value.phase).toBe('learn');

    const desktop = await openDevice(1280);
    const desktopStudy = desktop.locator('[data-cs-study]');
    await expect(desktopStudy.getByRole('button', { name: 'Continue to practice', exact: true })).toBeVisible();

    await phone.evaluate(() => {
      sessionStorage.setItem('study-test-offline', 'true');
      window.dispatchEvent(new Event('offline'));
    });
    await phoneStudy.getByRole('button', { name: 'Continue to practice', exact: true }).click();
    await expect(phoneStudy.getByRole('button', { name: 'Show answer', exact: true })).toBeVisible();
    expect(documents.get(path)?.value.phase).toBe('learn');
    await phone.evaluate(() => {
      sessionStorage.removeItem('study-test-offline');
      window.dispatchEvent(new Event('online'));
    });
    await expect.poll(() => documents.get(path)?.value.phase).toBe('practice');
    await expect(desktopStudy.getByRole('button', { name: 'Show answer', exact: true })).toBeVisible();
    expect(documents.get(`users/${uid}`)?.value).not.toHaveProperty('entryId');

    const accountBefore = structuredClone(documents.get(`users/${uid}`));
    const sharedDevice = await openDevice(390, true);
    const choice = sharedDevice.getByRole('alertdialog').filter({ hasText: 'Which plan do you want to open?' });
    const visiblePlan = () => sharedDevice.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    await expect(choice.getByRole('button', { name: 'Open account plan' })).toBeVisible();
    await choice.getByRole('button', { name: 'Keep guest plan' }).click();
    expect(await visiblePlan()).toMatchObject({ grade: '+1' });
    await sharedDevice.locator('#auth-avatar-btn').click();
    await sharedDevice.locator('#dropdown-switch-plan').click();
    await expect.poll(visiblePlan).toMatchObject({ grade: '+2', ownerUid: uid });
    expect(documents.get(`users/${uid}`)).toEqual(accountBefore);

    await sharedDevice.evaluate(() => window.switchStudyPlan());
    expect(await visiblePlan()).toMatchObject({ grade: '+1' });
    await sharedDevice.evaluate(() => { void window.resetApp(); });
    await sharedDevice.getByRole('alertdialog').getByRole('button', { name: 'Start new plan' }).click();
    await expect(sharedDevice.locator('#setup-step-1')).toBeVisible();
    expect(await visiblePlan()).toBeNull();
    expect(documents.get(`users/${uid}`)).toEqual(accountBefore);

    await sharedDevice.evaluate(() => window.switchStudyPlan());
    await expect.poll(visiblePlan).toMatchObject({ grade: '+2', ownerUid: uid });
    await sharedDevice.evaluate(() => { void window.signOutUser(); });
    await sharedDevice.getByRole('alertdialog').getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(sharedDevice.locator('#user-name-short')).toHaveText('Guest');
    expect(await visiblePlan()).toBeNull();
    expect(documents.get(`users/${uid}`)).toEqual(accountBefore);

  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
  }
});
