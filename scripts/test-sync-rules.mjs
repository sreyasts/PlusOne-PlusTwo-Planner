import assert from 'node:assert/strict';
import { build, chapters } from '../android/planner-runtime.js';

// Run only against an explicitly configured emulator; never use production data.
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Start the Firestore emulator first');
const project = 'demo-hss-sync';
const origin = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;
const base = `${origin}/v1/projects/${project}/databases/(default)/documents`;
const encode = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, encode(item)])) } };
};
function token(uid) {
  const b64 = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    aud: project, iss: `https://securetoken.google.com/${project}`, sub: uid, user_id: uid,
    iat: now, exp: now + 3600, auth_time: now,
    firebase: { sign_in_provider: 'custom', identities: {} },
  })}.`;
}
async function request(path, uid, data) {
  return fetch(`${base}/${path}`, {
    method: data === undefined ? 'GET' : 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(uid ? { Authorization: `Bearer ${token(uid)}` } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify({ fields: encode(data).mapValue.fields }) }),
  });
}
async function check(label, expected, ...args) {
  const response = await request(...args);
  const body = await response.text();
  assert.equal(response.status, expected, `${label}: ${body}`);
  console.log(`PASS ${label}`);
}
const state = {
  grade: '+2', stream: 'cs', engineVersion: 3, targetTerm: 3,
  startDate: '2026-11-01', deadlineDate: '2027-03-01',
  examCycle: 'custom', studyChapterIds: ['+2_Computer_Science_1'],
  createdAt: '2026-11-01T00:00:00.000Z', lastModified: '2026-11-01T01:00:00.000Z',
  lastSynced: '2026-11-01T01:00:00.000Z', clientSessionId: 'sess_emulator_phone',
  ownerUid: 'student', userEmail: 'student@example.com', displayName: 'Student',
  plan: [{ date: '2026-11-01', dayNumber: 1, tasks: [{ id: 'Physics_1', completed: true }] }],
  xp: 100, streakCount: 1, lastCompletedDate: '2026-11-01', personalization: {}, diagnostics: {},
};
await check('current app payload including grade and clientSessionId creates successfully', 200, 'users/student', 'student', state);
await check('owner reads account progress on another device', 200, 'users/student', 'student');
await check('second language is saved with account progress', 200, 'users/student', 'student', { ...state, secondLanguage: 'Malayalam' });
await check('an invalid second language is rejected', 403, 'users/student', 'student', { ...state, secondLanguage: 'English' });
await check('progress update succeeds', 200, 'users/student', 'student', { ...state, xp: 200, clientSessionId: 'sess_emulator_pc' });
await check('new plan preserves account creation time', 200, 'users/student', 'student', { ...state, grade: '+1' });
await check('other account cannot read', 403, 'users/student', 'other');
await check('other account cannot write', 403, 'users/student', 'other', state);
await check('signed-out user cannot read', 403, 'users/student', null);
await check('spoofed owner is rejected', 403, 'users/student', 'student', { ...state, ownerUid: 'other' });
await check('invalid grade is rejected', 403, 'users/student', 'student', { ...state, grade: 'invalid' });
await check('oversized session ID is rejected', 403, 'users/student', 'student', { ...state, clientSessionId: 'x'.repeat(151) });
await check('unknown top-level fields are rejected', 403, 'users/student', 'student', { ...state, administrator: true });
await check('creation time remains immutable', 403, 'users/student', 'student', { ...state, createdAt: 'changed' });
const studyEntryId = 'plus-two-sql-select-update';
const studyPath = `users/student/csStudyProgress/${studyEntryId}`;
const studyProgress = {
  entryId: studyEntryId, phase: 'practice', result: null, updatedAt: '2026-11-29T09:00:00.000Z',
};
await check('owner saves guided study progress', 200, studyPath, 'student', studyProgress);
await check('owner reads guided study progress', 200, studyPath, 'student');
await check('other account cannot read study progress', 403, studyPath, 'other');
await check('other account cannot write study progress', 403, studyPath, 'other', studyProgress);
await check('signed-out user cannot write study progress', 403, studyPath, null, studyProgress);
await check('invalid study phase is rejected', 403, studyPath, 'student', { ...studyProgress, phase: 'invalid' });
await check('study progress cannot spoof its entry ID', 403, studyPath, 'student', { ...studyProgress, entryId: 'other' });
await check('unexpected study fields are rejected', 403, studyPath, 'student', { ...studyProgress, extra: true });
const nativeUid = 'android-student';
const accountPath = `users/${nativeUid}`;
const archivePath = `user_archives/${nativeUid}`;
const previousPath = `${accountPath}/archives/android-previous-plan`;
const initialTime = '2026-12-03T05:00:00.000Z';
const laterTime = '2026-12-03T06:00:00.000Z';

function nativePlan(grade, secondLanguage) {
  const options = { grade, term: 2, startDate: '2026-12-03', deadlineDate: '2026-12-17',
    examCycle: 'christmas', secondLanguage, dailyMinutes: 210 };
  const chapter = chapters(options).find(item => item.subject === 'Computer Science');
  const plan = build({ ...options, chapterIds: [chapter.id] });
  assert.ok(plan.plan.some(day => day.officialExams?.some(paper => paper.paperTitle === secondLanguage)));
  return { ...plan, uid: nativeUid, ownerUid: nativeUid, createdAt: initialTime, lastModified: initialTime,
    lastSynced: initialTime, clientSessionId: 'android-contract', displayName: 'Student', userEmail: null };
}

async function commitNativePlan(plan, archivedPath, archivedPlan) {
  const prefix = `projects/${project}/databases/(default)/documents/`;
  const writes = [
    [archivedPath, { ownerUid: nativeUid, state: archivedPlan, resetAt: laterTime, grade: archivedPlan.grade,
      stream: archivedPlan.stream, completedCount: 1, totalCount: archivedPlan.totalConfiguredTasks }],
    [accountPath, { ...plan, lastModified: laterTime, lastSynced: laterTime }],
  ].map(([path, value]) => ({ update: { name: prefix + path, fields: encode(value).mapValue.fields } }));
  const response = await fetch(`${base}:commit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(nativeUid)}` },
    body: JSON.stringify({ writes }),
  });
  assert.equal(response.status, 200, await response.text());
}

const plusTwo = nativePlan('+2', 'Malayalam');
const restoredTask = plusTwo.plan.flatMap(day => day.tasks).find(task => !task.isRevision && !task.isExamEveTask);
assert.ok(restoredTask);
restoredTask.completed = true;
const plusOne = nativePlan('+1', 'Hindi');
await check('Android-generated Plus Two plan passes deployed-schema rules', 200, accountPath, nativeUid, plusTwo);
await commitNativePlan(plusOne, archivePath, plusTwo);
await check('Android account archive is owner-only', 403, archivePath, 'another-student');
const preview = await (await request(archivePath, nativeUid)).json();
assert.equal(preview.fields.state.mapValue.fields.grade.stringValue, '+2');
await commitNativePlan(plusTwo, previousPath, plusOne);
const restored = await (await request(accountPath, nativeUid)).json();
assert.equal(restored.fields.grade.stringValue, '+2');
assert.equal(restored.fields.secondLanguage.stringValue, 'Malayalam');
assert.ok(restored.fields.plan.arrayValue.values.some(day => day.mapValue.fields.tasks?.arrayValue.values
  ?.some(task => task.mapValue.fields.id.stringValue === restoredTask.id && task.mapValue.fields.completed?.booleanValue)));
console.log('PASS Android archives, replaces, and restores generated account timetables with progress');
console.log('Firestore emulator checks passed');
