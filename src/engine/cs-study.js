function recentVideo(video, today) {
  if (video.language !== 'ml' || !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(video.publishedAt) ||
      video.publishedAt > today || !/^[\w-]{11}$/.test(video.id) || !video.evidence) return false;
  const previousYear = Number(today.slice(0, 4)) - 4;
  const cutoff = String(previousYear) + today.slice(4);
  return video.publishedAt > cutoff && Number.isInteger(video.startSeconds) &&
    Number.isInteger(video.endSeconds) && Number.isInteger(video.durationSeconds) &&
    video.startSeconds >= 0 && video.endSeconds > video.startSeconds &&
    video.endSeconds <= video.durationSeconds;
}

function videoMinutes(video) {
  return Math.ceil((video.endSeconds - video.startSeconds) / 60);
}

function fitSession(entry, task, { availableMinutes, useFullBudget, offline, today, mode }) {
  const budget = useFullBudget ? availableMinutes : Math.min(availableMinutes, task?.estimatedMinutes ?? Infinity);
  const practice = { ...entry.practice, type: 'practice', title: 'Try it yourself' };
  if (!(practice.minutes > 0) || practice.minutes > budget) return null;

  const remaining = budget - practice.minutes;
  const candidates = offline ? [] : (entry.videos || []).filter(video =>
    recentVideo(video, today) && videoMinutes(video) <= remaining);
  const preference = video => video.mode === mode ? 0 : video.mode === 'both' ? 1 : 2;
  const timeBucket = video => Math.floor((videoMinutes(video) - 1) / 5);
  const byTime = (a, b) => (mode === 'review' ? 1 : -1) * (timeBucket(a) - timeBucket(b));
  const metrics = ['views', 'likes', 'comments'].filter(key =>
    candidates.every(video => Number.isFinite(video.metrics?.[key]) && video.metrics[key] >= 0));
  const byEngagement = (a, b) => metrics.map(key => b.metrics[key] - a.metrics[key]).find(value => value !== 0) || 0;
  candidates.sort((a, b) => preference(a) - preference(b) || byTime(a, b) ||
    b.publishedAt.slice(0, 4).localeCompare(a.publishedAt.slice(0, 4)) ||
    byEngagement(a, b) ||
    (mode === 'review' ? videoMinutes(a) - videoMinutes(b) : videoMinutes(b) - videoMinutes(a)) ||
    b.publishedAt.localeCompare(a.publishedAt));

  const video = candidates[0];
  const steps = [];
  if (video) {
    steps.push({ type: 'watch', title: entry.title, minutes: videoMinutes(video), video });
  } else if (entry.note?.minutes > 0 && entry.note.minutes <= remaining) {
    steps.push({ ...entry.note, type: 'read', title: entry.title, sourceUrl: entry.sourceUrl });
  }
  steps.push(practice);
  return {
    entryId: entry.id,
    taskId: task?.id ?? null,
    title: entry.title,
    mode,
    totalMinutes: steps.reduce((total, step) => total + step.minutes, 0),
    steps,
  };
}

export function selectCsStudySession({
  catalog, grade, daysToExam, availableMinutes, tasks, curriculum, completedEntryIds = [],
  offline = false, useFullBudget = false, today = new Date().toISOString().slice(0, 10),
} = {}) {
  if (!Number.isFinite(availableMinutes) || availableMinutes <= 0 || daysToExam < 0) return null;
  const mode = daysToExam <= 21 ? 'review' : 'learn';
  const completed = new Set(completedEntryIds);
  const entries = (catalog?.entries || []).filter(entry =>
    ['+1', '+2'].includes(entry.grade) &&
    (grade === 'dual' || grade === entry.grade) &&
    (!curriculum || (typeof curriculum === 'string' ? curriculum : curriculum[entry.grade]) === entry.curriculum) &&
    !completed.has(entry.id));
  const context = { availableMinutes, useFullBudget, mode, offline, today };
  const withMarathonSegments = entry => !offline ? {
    ...entry,
    videos: [...(entry.videos || []), ...(catalog?.marathons || [])
      .map(marathon => marathonVideoForEntry(entry, marathon, mode)).filter(Boolean)],
  } : entry;

  if (!Array.isArray(tasks)) {
    for (const entry of entries) {
      const session = fitSession(withMarathonSegments(entry), null, context);
      if (session) return session;
    }
    return null;
  }

  for (const task of tasks) {
    if (task.completed || task.subject !== 'Computer Science' || task.isImprovement) continue;
    for (const entry of entries) {
      if (entry.grade !== task.grade) continue;
      const matches = entry.taskIds?.length
        ? entry.taskIds.includes(task.id)
        : entry.chapterNumber === task.chapNumber;
      if (!matches) continue;
      const session = fitSession(withMarathonSegments(entry), task, context);
      if (session) return session;
    }
  }
  return null;
}

const dayMillis = 86400000;
function examDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date.getTime() : NaN;
}

function sprintWindows(days, today, daysToExam, allowFutureStart) {
  const start = examDate(today);
  const windows = new Map();
  for (const day of days) {
    const offset = (examDate(day.date) - start) / dayMillis;
    if (!(offset >= 0 && offset <= daysToExam) || !(day.minutes > 0) || !Number.isFinite(day.minutes)) continue;
    const minutes = Math.min(1440, Math.floor(day.minutes));
    windows.set(day.date, Math.max(windows.get(day.date) || 0, minutes));
  }
  const firstDate = windows.has(today) ? today : allowFutureStart ? [...windows.keys()].sort()[0] : undefined;
  if (!firstDate) return [];
  const future = [...windows]
    .filter(([date]) => date > firstDate)
    .sort(([aDate, aMinutes], [bDate, bMinutes]) => bMinutes - aMinutes || aDate.localeCompare(bDate))[0];
  return [{ date: firstDate, minutes: windows.get(firstDate) }, ...(future ? [{ date: future[0], minutes: future[1] }] : [])];
}

function marathonVideoForEntry(entry, marathon, mode) {
  if (marathon?.grade !== entry.grade || marathon.curriculum !== entry.curriculum ||
      marathon.video?.language !== 'ml') return null;
  const segment = marathon.segments?.find(segment => segment.entryId === entry.id);
  if (!segment) return null;
  return {
    ...marathon.video,
    startSeconds: segment.startSeconds,
    endSeconds: segment.endSeconds,
    evidence: segment.evidence,
    mode,
  };
}

function sprintUnit(entry, marathon, availableMinutes, today, offline) {
  const marathonVideo = marathonVideoForEntry(entry, marathon, 'review');
  const marathonFits = marathonVideo && recentVideo(marathonVideo, today) &&
    videoMinutes(marathonVideo) <= availableMinutes - entry.practice.minutes;
  const videos = marathonFits ? [marathonVideo] : (entry.videos || []);
  const fit = fitSession({ ...entry, videos }, null, { availableMinutes, offline, today, mode: 'review' });
  return fit && { entryId: entry.id, title: entry.title, minutes: fit.totalMinutes, steps: fit.steps };
}

function reserveChapterPractice(windows, entries) {
  const candidates = entries.filter(entry => entry.practice?.minutes > 0);
  const total = candidates.reduce((sum, entry) => sum + entry.practice.minutes, 0);
  const [first, second] = windows;
  if (total > first.minutes + (second?.minutes || 0)) return new Map();
  if (!second) return new Map(candidates.map(entry => [entry.id, 0]));

  const subsets = new Map([[0, []]]);
  for (const entry of candidates) {
    for (const [minutes, ids] of [...subsets]) {
      const next = minutes + entry.practice.minutes;
      if (next <= first.minutes && !subsets.has(next)) subsets.set(next, [...ids, entry.id]);
    }
  }
  const best = Math.max(...[...subsets.keys()].filter(minutes => minutes > 0 && total - minutes <= second.minutes));
  if (!Number.isFinite(best)) return new Map();
  const today = new Set(subsets.get(best));
  return new Map(candidates.map(entry => [entry.id, today.has(entry.id) ? 0 : 1]));
}

function packSprint(entries, windows, marathon, today, offline, reservations, compact = false) {
  const parts = windows.map(window => ({ date: window.date, minutes: 0, units: [] }));
  const included = new Set();
  const chapters = new Set();
  const reserve = windows.map(() => 0);
  for (const entry of entries) {
    const index = reservations.get(entry.id);
    if (index !== undefined) reserve[index] += entry.practice.minutes;
  }

  for (const entry of entries) {
    const minutes = entry.practice?.minutes;
    if (!(minutes > 0) || included.has(entry.id)) continue;
    const reservedIndex = reservations.get(entry.id);
    if (reservedIndex !== undefined) reserve[reservedIndex] -= minutes;
    const rooms = windows.map((window, index) => window.minutes - parts[index].minutes - reserve[index]);
    const firstRoom = rooms[0];
    const index = reservedIndex ?? (!parts[0].units.length && firstRoom >= minutes
      ? 0 : rooms.indexOf(Math.max(...rooms)));
    const budget = compact ? Math.min(rooms[index], minutes) : rooms[index];
    const unit = sprintUnit(entry, marathon, budget, today, offline);
    if (!unit) continue;
    const next = parts[index];
    next.units.push(unit);
    next.minutes += unit.minutes;
    included.add(entry.id);
    chapters.add(entry.chapterNumber);
  }

  if (!parts[0].units.length) return null;
  const units = parts.flatMap(part => part.units);
  const marathonUnits = marathon
    ? units.filter(unit => unit.steps.some(step => step.video?.id === marathon.video.id)).length
    : 0;
  return {
    mode: marathonUnits >= 2 ? 'marathon' : 'targeted',
    title: marathonUnits >= 2 ? marathon.title : undefined,
    totalMinutes: parts.reduce((sum, part) => sum + part.minutes, 0),
    parts: parts.filter(part => part.units.length),
    coveredChapters: chapters.size,
    included,
    marathonUnits,
    videoUnits: units.filter(unit => unit.steps.some(step => step.type === 'watch')).length,
  };
}

export function selectCsExamSprint({
  catalog, grade, today, daysToExam, days = [], curriculum, taskIds, term = 3,
  completedEntryIds = [], weakEntryIds = [], offline = false, allowFutureStart = false,
} = {}) {
  if (!['+1', '+2'].includes(grade) || !Number.isInteger(daysToExam) || daysToExam < 0 || daysToExam > 7) return null;
  const windows = sprintWindows(days, today, daysToExam, allowFutureStart);
  if (!windows.length) return null;

  const scope = taskIds && new Set(taskIds);
  const gradeEntries = (catalog?.entries || []).filter(entry => entry.grade === grade);
  const currentCurriculum = curriculum || gradeEntries.map(entry => entry.curriculum).filter(Boolean).sort().at(-1);
  const all = gradeEntries.filter(entry => (!currentCurriculum || entry.curriculum === currentCurriculum) &&
    (entry.term || 1) <= term &&
    (!scope || entry.taskIds?.some(id => scope.has(id))));
  const complete = new Set(completedEntryIds);
  const weak = new Set(weakEntryIds);
  const priority = (left, right) => Number(weak.has(right.id)) - Number(weak.has(left.id)) ||
    (right.practice?.origin === 'pyq' ? right.practice.marks || 1 : 0) -
    (left.practice?.origin === 'pyq' ? left.practice.marks || 1 : 0) ||
    left.chapterNumber - right.chapterNumber;
  const pending = all.filter(entry => !complete.has(entry.id)).sort(priority);
  const uniqueChapters = new Set();
  const representatives = pending.filter(entry => {
    if (uniqueChapters.has(entry.chapterNumber)) return false;
    uniqueChapters.add(entry.chapterNumber);
    return true;
  });
  const ordered = [...representatives, ...pending.filter(entry => !representatives.includes(entry))];
  const candidates = offline ? [] : (catalog?.marathons || []).filter(marathon =>
    marathon.grade === grade && (!currentCurriculum || marathon.curriculum === currentCurriculum) &&
    Array.isArray(marathon.segments) && marathon.video?.language === 'ml' &&
    pending.some(entry => entry.curriculum === marathon.curriculum && marathon.segments.some(segment => segment.entryId === entry.id)));
  const schedules = windows.length === 2 ? [windows.slice(0, 1), windows] : [windows];
  if (allowFutureStart && windows.length === 2 &&
      !pending.some(entry => entry.practice?.minutes <= windows[0].minutes)) {
    schedules.push(windows.slice(1));
  }
  const packs = schedules.flatMap(schedule => {
    const reservations = reserveChapterPractice(schedule, representatives);
    return [
      ...[null, ...candidates].map(marathon =>
        packSprint(ordered, schedule, marathon, today, offline, reservations)),
      packSprint(ordered, schedule, null, today, offline, reservations, true),
    ];
  }).filter(Boolean);
  const countWeak = plan => [...plan.included].filter(id => weak.has(id)).length;
  packs.sort((a, b) => countWeak(b) - countWeak(a) || b.coveredChapters - a.coveredChapters ||
    b.included.size - a.included.size || b.marathonUnits - a.marathonUnits ||
    b.videoUnits - a.videoUnits || a.parts.length - b.parts.length || a.totalMinutes - b.totalMinutes);
  const best = packs[0];
  if (!best) return null;
  const { mode, title, parts, totalMinutes, coveredChapters } = best;
  return {
    mode, title, parts, totalMinutes, coveredChapters,
    coveredTopics: best.included.size,
    totalChapters: new Set(all.map(entry => entry.chapterNumber)).size,
    totalTopics: all.length,
  };
}
