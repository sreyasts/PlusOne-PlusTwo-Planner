const planKey = 'plusTwoMissionState_v2';
const legacyPlanKey = 'plusTwoPlanState';
const snapshotKeys = ['mpt_previous_plan_snapshot', 'mpt_pre_reset_snapshot'];
const workspaceKey = owner => `hss:plan-workspace:v1:${owner || 'guest'}`;

function readJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

export function readWorkspace(storage, owner) {
  const workspace = readJson(storage.getItem(workspaceKey(owner)));
  return workspace && (!workspace.plan || (workspace.plan.ownerUid || null) === owner) ? workspace : null;
}

export function switchPlanWorkspace(storage, plan, from, to) {
  const snapshots = {};
  for (const key of snapshotKeys) {
    const snapshot = readJson(storage.getItem(key));
    if (snapshot && (snapshot.state?.ownerUid || snapshot.ownerUid || null) === from) snapshots[key] = snapshot;
  }
  const current = (plan?.ownerUid || null) === from ? plan : null;
  const next = readWorkspace(storage, to);
  storage.setItem(workspaceKey(from), JSON.stringify({ plan: current, snapshots }));
  for (const key of [planKey, legacyPlanKey, ...snapshotKeys]) storage.removeItem(key);
  if (to) storage.setItem('hss:active-plan-owner', to);
  else storage.removeItem('hss:active-plan-owner');
  if (next?.plan) storage.setItem(planKey, JSON.stringify(next.plan));
  for (const key of snapshotKeys) {
    const snapshot = next?.snapshots?.[key];
    if (snapshot && (snapshot.state?.ownerUid || snapshot.ownerUid || null) === to) {
      storage.setItem(key, JSON.stringify(snapshot));
    }
  }
  return next?.plan || null;
}
