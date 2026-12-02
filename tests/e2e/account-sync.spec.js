import { test, expect } from '@playwright/test';

test('phone and PC restore, share progress, and recover an offline untick after reload', async ({ browser }) => {
  test.setTimeout(120000);
  let account = null;
  let revision = 0;
  const contexts = [];
  const errors = [];
  async function openDevice(viewport) {
    const context = await browser.newContext({ viewport, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
    contexts.push(context);
    await context.exposeBinding('accountServer', (_source, action, value, expectedRevision) => {
      if (action === 'read') return { state: account, revision };
      if (expectedRevision !== revision) return false;
      account = value;
      revision++;
      return true;
    });
    await context.addInitScript(() => {
      const offline = () => sessionStorage.getItem('sync-test-offline') === 'true';
      const read = async () => {
        if (offline()) throw new Error('offline');
        return window.accountServer('read');
      };
      const snapshot = state => ({ exists: !!state, data: () => state, metadata: { fromCache: false, hasPendingWrites: false } });
      const ref = {
        get: async () => snapshot((await read()).state),
        onSnapshot: (_options, callback) => {
          let lastRevision = -1;
          const timer = setInterval(async () => {
            try {
              const result = await read();
              if (result.revision !== lastRevision) {
                lastRevision = result.revision;
                callback(snapshot(result.state));
              }
            } catch { /* Simulate disconnected SDK listeners without replacing local progress. */ }
          }, 100);
          return () => clearInterval(timer);
        },
      };
      const db = {
        enablePersistence: async () => {},
        collection: () => ({ doc: () => ref }),
        runTransaction: async update => {
          for (let attempt = 0; attempt < 5; attempt++) {
            const current = await read();
            let payload;
            const result = await update({ get: async () => snapshot(current.state), set: (_ref, value) => { payload = value; } });
            if (await window.accountServer('write', payload, current.revision)) return result;
          }
          throw new Error('transaction contention');
        },
      };
      const user = { uid: 'sync-browser-student', email: 'student@example.com', displayName: 'Sync Student' };
      window.firebase = {
        apps: [{}], auth: () => ({
          getRedirectResult: async () => ({}),
          onAuthStateChanged: callback => { Promise.resolve().then(() => callback(user)); return () => {}; },
        }), firestore: () => db, analytics: () => ({ logEvent: () => {} }),
      };
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-11-30T11:00:00+05:30'));
    await context.route('https://**/*', route => route.abort());
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    return page;
  }
  try {
    const phone = await openDevice({ width: 390, height: 900 });
    await expect(phone.locator('#account-sync-status')).toHaveText('Saved to account');
    await phone.locator('#setup-step-pill-3').click();
    await phone.getByRole('button', { name: 'Select all exam chapters' }).click();
    await phone.getByRole('button', { name: 'Create my plan', exact: true }).click();
    await expect.poll(() => account?.plan?.length || 0).toBeGreaterThan(0);
    const firstParts = new Map();
    for (const task of account.plan.flatMap(day => day.tasks)) {
      if (task.chapId && !task.isRevision && !firstParts.has(task.chapId)) firstParts.set(task.chapId, task.id);
    }
    const ids = [...firstParts.values()].slice(0, 2);
    expect(ids).toHaveLength(2);
    await phone.evaluate(id => window.toggleTaskDirect(id), ids[0]);
    await expect.poll(() => account.plan.flatMap(day => day.tasks).filter(task => task.completed).length).toBe(1);

    const pc = await openDevice({ width: 1440, height: 1000 });
    const done = page => page.evaluate(() => window.appState?.plan?.flatMap(day => day.tasks).filter(task => task.completed).length ?? -1);
    await expect.poll(() => done(pc)).toBe(1);
    await expect(pc.locator('#setup-wizard-card')).toHaveCount(0);
    await pc.evaluate(id => window.toggleTaskDirect(id), ids[1]);
    await expect.poll(() => done(phone)).toBe(2);

    await phone.evaluate(() => sessionStorage.setItem('sync-test-offline', 'true'));
    await phone.evaluate(id => window.toggleTaskDirect(id), ids[0]);
    await expect(phone.locator('#account-sync-status')).toContainText('cloud sync needs retry');
    await phone.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => done(phone)).toBe(1);
    await phone.evaluate(() => {
      sessionStorage.removeItem('sync-test-offline');
      window.dispatchEvent(new Event('online'));
    });
    await expect(phone.locator('#account-sync-status')).toHaveText('Saved to account', { timeout: 15000 });
    await expect.poll(() => done(pc)).toBe(1);
    expect(account.plan.flatMap(day => day.tasks).find(task => task.id === ids[0]).completed).toBe(false);
    expect(account.plan.flatMap(day => day.tasks).find(task => task.id === ids[1]).completed).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
  }
});
