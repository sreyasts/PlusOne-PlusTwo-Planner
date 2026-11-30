import catalog from '../data/cs-study-catalog.json';
import { selectCsExamSprint, selectCsStudySession } from '../engine/cs-study.js';

const sessionKey = 'hss:cs-study:v1';
const budgetKey = 'hss:cs-study:time:v1';
const phases = ['ready', 'learn', 'practice', 'review', 'done'];
let dailyBudget;
let budgetDay;
let activeMount;
let unsubscribe;
let cloudOwner;
const pendingWrites = new Set();
const volatileProgress = new Map();

function readProgress(owner) {
  if (volatileProgress.has(owner)) return volatileProgress.get(owner);
  try {
    return JSON.parse(localStorage.getItem(`${sessionKey}:${owner}`) || '{}') || {};
  } catch {
    return {};
  }
}

function saveProgress(owner, progress) {
  try {
    localStorage.setItem(`${sessionKey}:${owner}`, JSON.stringify(progress));
    volatileProgress.delete(owner);
  } catch {
    volatileProgress.set(owner, progress);
  }
}

function loadBudget(day) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(budgetKey) || 'null');
    if (saved?.day === day && Number.isFinite(saved.minutes)) return saved.minutes;
  } catch {
    // The time override is still available for the current page.
  }
  return undefined;
}

function saveBudget(day, minutes) {
  dailyBudget = minutes;
  try {
    sessionStorage.setItem(budgetKey, JSON.stringify({ day, minutes }));
  } catch {
    // The time override is still available for the current page.
  }
}

function resolveExamSprint({ owner, goal, options, completedEntryIds }) {
  const key = `${sessionKey}:exam:${owner}`;
  const budgets = options.days.filter(day => day.minutes > 0)
    .map(day => [day.date, day.minutes]).sort(([a], [b]) => a.localeCompare(b));
  const done = new Set(completedEntryIds);
  let cached;
  try {
    cached = JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    // The schedule can be rebuilt from the planner.
  }
  const remainingBudgets = Array.isArray(cached?.budgets)
    ? cached.budgets.filter(([date]) => date >= options.today) : [];
  const savedParts = cached?.plan?.parts;
  if (cached?.goal === goal && cached.offline === options.offline &&
      remainingBudgets.length === budgets.length && remainingBudgets.every(([date, minutes], index) =>
        budgets[index][0] === date && budgets[index][1] === minutes) &&
      Array.isArray(savedParts) &&
      savedParts.every(part => part.date >= options.today || part.units.every(unit => done.has(unit.entryId))) &&
      savedParts.some(part => part.date >= options.today)) {
    return cached.plan;
  }
  const plan = selectCsExamSprint(options);
  if (plan) {
    try {
      localStorage.setItem(key, JSON.stringify({ goal, offline: options.offline, budgets, plan }));
    } catch {
      // The current session remains usable without storage.
    }
  }
  return plan;
}

export function refreshCsStudy() {
  activeMount?.();
}

function newer(left, right) {
  if (!right) return true;
  return left.updatedAt > right.updatedAt ||
    (left.updatedAt === right.updatedAt && phases.indexOf(left.phase) > phases.indexOf(right.phase));
}

function syncRecord(db, owner, changes, record) {
  const key = `${owner}/${record.entryId}`;
  if (pendingWrites.has(key)) return;
  pendingWrites.add(key);
  const { entryId, phase, result, updatedAt } = record;
  const payload = { entryId, phase, result, updatedAt };
  const ref = changes.doc(record.entryId);
  db.runTransaction(async transaction => {
    const remote = (await transaction.get(ref)).data();
    if (newer(payload, remote)) transaction.set(ref, payload);
    return newer(payload, remote) ? payload : remote;
  }).then(winner => {
    const saved = readProgress(owner);
    if (saved[record.entryId]?.updatedAt === record.updatedAt) {
      saved[record.entryId] = winner;
      saveProgress(owner, saved);
    }
    pendingWrites.delete(key);
    const remaining = saved[record.entryId];
    if (remaining?.pending && remaining.updatedAt !== record.updatedAt && cloudOwner === owner) {
      syncRecord(db, owner, changes, remaining);
    }
  }).catch(() => pendingWrites.delete(key));
}

export function connectCsStudyProgress(db, uid) {
  const changes = uid && db?.collection?.('users')?.doc?.(uid)?.collection?.('csStudyProgress');
  if (!changes?.onSnapshot || !db.runTransaction) {
    unsubscribe?.();
    unsubscribe = undefined;
    cloudOwner = undefined;
    return;
  }
  const flush = () => {
    for (const record of Object.values(readProgress(uid))) {
      if (record?.pending) syncRecord(db, uid, changes, record);
    }
  };
  if (cloudOwner !== uid) {
    unsubscribe?.();
    cloudOwner = uid;
    unsubscribe = changes.onSnapshot(snapshot => {
      if (cloudOwner !== uid) return;
      const progress = readProgress(uid);
      let changed = false;
      for (const doc of snapshot.docs) {
        const record = doc.data();
        if (record?.entryId === doc.id && phases.includes(record.phase) && newer(record, progress[doc.id])) {
          progress[doc.id] = record;
          changed = true;
        }
      }
      if (changed) {
        saveProgress(uid, progress);
        refreshCsStudy();
      }
    }, () => {});
  }
  flush();
}

export function mountCsStudy(root, { tasks, grade, deadline, daysToExam, examDays, examTerm = 3, examTaskIds, extraCsDays = [], today, isML, db, uid }) {
  if (!root) return;
  if (budgetDay !== today) {
    dailyBudget = loadBudget(today);
    budgetDay = today;
  }

  const owner = uid || 'guest';
  let openExtraLesson = false;
  const t = (english, malayalam) => isML ? malayalam : english;
  const render = (focus = false, playNow = false) => {
    if (!root.isConnected) return;
    const progress = readProgress(owner);
    const records = Object.values(progress).filter(record => record?.entryId);
    const completedEntryIds = records.filter(record => record.phase === 'done').map(record => record.entryId);
    const doneBeforeToday = records.filter(record =>
      record.phase === 'done' && new Date(record.updatedAt).toLocaleDateString('sv-SE') < today).map(record => record.entryId);
    const offline = navigator.onLine === false;
    const sprint = examDays?.length ? resolveExamSprint({
      owner, goal: JSON.stringify([grade, deadline, examTerm, examTaskIds, catalog.schemaVersion, catalog.marathons?.length]),
      completedEntryIds,
      options: {
        catalog, grade, today, daysToExam, term: examTerm, taskIds: examTaskIds, offline,
        completedEntryIds: doneBeforeToday,
        weakEntryIds: records.filter(record => record.result === 'review-again').map(record => record.entryId),
        days: examDays.map(day => day.date === today && dailyBudget
          ? { ...day, minutes: Math.min(day.minutes, dailyBudget) }
          : day),
      },
    }) : null;
    const sprintPart = sprint?.parts.find(part => part.date === today);
    const nextUnit = sprintPart?.units.find(unit => !completedEntryIds.includes(unit.entryId));
    const selectLesson = (lessonTasks, daysLeft) => selectCsStudySession({
      catalog, grade, daysToExam: daysLeft, today, tasks: lessonTasks, completedEntryIds,
      availableMinutes: dailyBudget ?? lessonTasks.reduce((max, task) => Math.max(max, task.estimatedMinutes || 0), 0),
      offline,
    });
    const scheduled = sprint ? nextUnit && { ...nextUnit, totalMinutes: nextUnit.minutes } :
      selectLesson(tasks, daysToExam);
    let extra;
    if (!sprint && (openExtraLesson || !scheduled)) {
      for (const day of extraCsDays) {
        const lesson = selectLesson(day.tasks, daysToExam < 0 ? undefined : daysToExam);
        if (lesson) {
          extra = { ...day, lesson };
          break;
        }
      }
    }
    const session = openExtraLesson ? extra?.lesson || scheduled : scheduled;
    root.replaceChildren();
    root.hidden = !session && !sprint && !extra;
    if (root.hidden) return;

    const entry = catalog.entries.find(item => item.id === session?.entryId);
    const state = progress[session?.entryId] || { phase: 'ready' };
    const lesson = session?.steps.find(step => step.type !== 'practice');
    const practice = session?.steps.find(step => step.type === 'practice');
    const chapterPdf = entry?.grade === '+2' && entry.chapterNumber >= 1 && entry.chapterNumber <= 12
      ? `/study-materials/plus-two-cs/chapter-${String(entry.chapterNumber).padStart(2, '0')}.pdf`
      : null;

    function add(tag, content, className, parent = root) {
      const element = document.createElement(tag);
      if (content) element.textContent = content;
      if (className) element.className = className;
      parent.append(element);
      return element;
    }

    function advance(phase, result = null, playNow = false) {
      const updatedAt = new Date(Math.max(Date.now(), Date.parse(state.updatedAt || '') + 1 || 0)).toISOString();
      const record = { entryId: session.entryId, phase, result, updatedAt };
      if (uid) record.pending = true;
      progress[session.entryId] = record;
      saveProgress(owner, progress);
      connectCsStudyProgress(db, uid);
      render(true, playNow);
    }

    function button(label, action, primary = true) {
      const control = add('button', label, primary ? 'cs-study-primary' : 'cs-study-secondary');
      control.type = 'button';
      control.onclick = action;
      return control;
    }

    function documentLink(label, href, parent = root) {
      const link = add('a', label, 'cs-study-secondary', parent);
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }

    if (!session && !sprint) {
      const heading = add('h2', t('Computer Science study', 'കമ്പ്യൂട്ടർ സയൻസ് പഠനം'), 'cs-study-sprint-label');
      heading.id = 'cs-study-title';
      heading.tabIndex = -1;
      root.setAttribute('aria-labelledby', heading.id);
      const date = extra.date > today
        ? new Date(extra.date + 'T12:00:00').toLocaleDateString(isML ? 'ml-IN' : 'en-IN', { day: 'numeric', month: 'short' })
        : null;
      add('p', date ? `${t('Next scheduled CS lesson', 'അടുത്ത കമ്പ്യൂട്ടർ സയൻസ് പഠനം')} · ${date}` :
        t('You can continue a Computer Science chapter from your plan.', 'പ്ലാനിലെ കമ്പ്യൂട്ടർ സയൻസ് അധ്യായം തുടരാം.'));
      button(t('Study Computer Science now', 'ഇപ്പോൾ കമ്പ്യൂട്ടർ സയൻസ് പഠിക്കുക'), () => {
        openExtraLesson = true;
        render(true);
      }, false);
      if (focus) heading.focus();
      return;
    }

    if (sprint) {
      const title = t('Computer Science exam sprint', 'കമ്പ്യൂട്ടർ സയൻസ് പരീക്ഷാ തയ്യാറെടുപ്പ്');
      const sprintHeading = add(session ? 'p' : 'h2', `${title} · ${daysToExam === 0
        ? t('Exam today', 'പരീക്ഷ ഇന്ന്') : `${daysToExam} ${t('days left', 'ദിവസം ബാക്കി')}`}`, 'cs-study-sprint-label');
      add('p', `${sprint.mode === 'marathon' ? sprint.title : t('Targeted review', 'തിരഞ്ഞെടുത്ത ആവർത്തനം')} · ${sprint.parts.length} ${t(sprint.parts.length === 1 ? 'part' : 'parts', 'ഭാഗം')} · ${sprint.totalMinutes} ${t('min', 'മിനിറ്റ്')}`);
      const details = add('details', '', 'cs-study-sprint-details');
      add('summary', t('View sprint plan', 'പരീക്ഷാ പ്ലാൻ കാണുക'), '', details);
      add('p', `${t('Chapters included', 'ഉൾപ്പെടുത്തിയ അധ്യായങ്ങൾ')} ${sprint.coveredChapters}/${sprint.totalChapters}`, '', details);
      add('p', `${t('Topics included', 'ഉൾപ്പെടുത്തിയ വിഷയങ്ങൾ')} ${sprint.coveredTopics}/${sprint.totalTopics}`, '', details);
      for (const [index, part] of sprint.parts.entries()) {
        add('p', `${t('Part', 'ഭാഗം')} ${index + 1} · ${part.date} · ${part.minutes} ${t('min', 'മിനിറ്റ്')}`, '', details);
        const list = add('ol', '', '', details);
        for (const unit of part.units) add('li', unit.title, '', list);
      }
      const assigned = new Set([...completedEntryIds, ...sprint.parts.flatMap(part => part.units.map(unit => unit.entryId))]);
      const scope = examTaskIds && new Set(examTaskIds);
      const remaining = catalog.entries.filter(item => item.grade === grade && !assigned.has(item.id) &&
        (item.term || 1) <= examTerm && (!scope || item.taskIds?.some(id => scope.has(id))));
      if (remaining.length) {
        const gaps = add('details', '', '', details);
        add('summary', `${t('Topics outside this sprint', 'ഈ പ്ലാനിൽ ഉൾപ്പെടാത്ത വിഷയങ്ങൾ')} (${remaining.length})`, '', gaps);
        const list = add('ol', '', '', gaps);
        for (const item of remaining) add('li', item.title, '', list);
      }
      if (!session) {
        sprintHeading.id = 'cs-study-title';
        sprintHeading.tabIndex = -1;
        root.setAttribute('aria-labelledby', sprintHeading.id);
        const nextPart = sprint.parts.find(part => part.date > today);
        if (sprintPart) add('p', t('Today’s sprint is complete.', 'ഇന്നത്തെ പരീക്ഷാ തയ്യാറെടുപ്പ് പൂർത്തിയായി.'));
        if (nextPart) add('p', `${t('Next sprint part', 'അടുത്ത ഭാഗം')} · ${nextPart.date}`);
        if (focus) sprintHeading.focus();
        return;
      }
    }
    const header = add('div', '', 'cs-study-header');
    const heading = add('h2', session.title, '', header);
    heading.id = 'cs-study-title';
    heading.tabIndex = -1;
    root.setAttribute('aria-labelledby', heading.id);
    add('span', `${session.totalMinutes} ${t('min', 'മിനിറ്റ്')}`, '', header);
    const watch = lesson?.type === 'watch';
    const main = state.phase === 'ready' ? () => advance(lesson ? 'learn' : 'practice', null, watch) : null;
    if (main) {
      add('p', t('Guided Computer Science · Learn, practice and review', 'കമ്പ്യൂട്ടർ സയൻസ് · പഠിക്കാം, പരിശീലിക്കാം, ആവർത്തിക്കാം'));
      if (watch) add('p', `${t('Malayalam video', 'മലയാളം വീഡിയോ')} · ${lesson.video.channel}`);
      button(watch ? t('Watch Malayalam lesson', 'മലയാളം വീഡിയോ കാണുക') : t('Start study', 'പഠനം തുടങ്ങുക'), main);
      const timing = add('details', '', 'cs-study-timing');
      add('summary', t('Change session time', 'പഠനസമയം മാറ്റുക'), '', timing);
      const label = add('label', t('Minutes available', 'ലഭ്യമായ മിനിറ്റ്'), '', timing);
      const select = add('select', '', '', label);
      for (const minutes of ['', 5, 10, 15, 20, 30, 45, 60, 90]) {
        const option = add('option', minutes === '' ? t('Use my plan', 'പ്ലാൻ സമയം') : String(minutes), '', select);
        option.value = minutes;
      }
      select.value = dailyBudget ?? '';
      select.onchange = () => {
        select.setCustomValidity('');
        const nextBudget = select.value ? Number(select.value) : undefined;
        if (nextBudget && nextBudget < practice.minutes && !sprint) {
          select.setCustomValidity(t('Choose enough time for one practice question.', 'ഒരു ചോദ്യം ചെയ്യാൻ വേണ്ട സമയം തിരഞ്ഞെടുക്കുക.'));
          select.reportValidity();
          return;
        }
        saveBudget(today, nextBudget);
        render(true);
      };
    } else if (state.phase === 'learn' && lesson) {
      let playControl;
      if (lesson.type === 'watch') {
        const video = lesson.video;
        const stamp = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        add('p', `${video.channel} · ${stamp(video.startSeconds)}–${stamp(video.endSeconds)}`);
        const play = () => {
          const player = document.createElement('iframe');
          player.title = session.title;
          player.allow = 'autoplay; encrypted-media; picture-in-picture';
          player.allowFullscreen = true;
          player.referrerPolicy = 'strict-origin-when-cross-origin';
          player.src = `https://www.youtube-nocookie.com/embed/${video.id}?start=${video.startSeconds}&end=${video.endSeconds}&autoplay=1`;
          playControl.replaceWith(player);
          continueControl.className = 'cs-study-primary';
          player.focus();
        };
        playControl = button(t('Play lesson', 'വീഡിയോ കാണുക'), play);
        if (playNow) queueMicrotask(play);
        const link = add('a', t('Open in YouTube', 'YouTube-ൽ തുറക്കുക'), 'cs-study-secondary');
        link.href = `https://www.youtube.com/watch?v=${video.id}&t=${video.startSeconds}s`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const notes = add('details', '', 'cs-study-notes');
        add('summary', t('Read notes', 'നോട്ട്സ് വായിക്കുക'), '', notes);
        add('p', entry.note.body, 'cs-study-text', notes);
      } else {
        add('p', lesson.body, 'cs-study-text');
      }
      if (entry.sourceUrl?.startsWith('https://')) {
        documentLink(t('Textbook source', 'പാഠപുസ്തകം'), entry.sourceUrl);
      }
      if (chapterPdf && !offline) documentLink(t('Chapter methods PDF', 'അധ്യായ രീതി PDF'), `${chapterPdf}#page=1`);
      const continueControl = button(t('Continue to practice', 'പരിശീലനത്തിലേക്ക്'), () => advance('practice'), !playControl);
    } else {
      if (practice.origin === 'pyq' && practice.reference) {
        add('p', `${t('Previous-year question', 'മുൻവർഷ ചോദ്യം')} · ${practice.reference} · ${practice.marks} ${t('marks', 'മാർക്ക്')}`);
      }
      add('p', practice.question, 'cs-study-text');
      if (state.phase === 'review') {
        add('p', practice.answer, 'cs-study-text');
        button(t('Got it', 'മനസ്സിലായി'), () => advance('done', 'got-it'));
        button(t('Review again', 'വീണ്ടും പഠിക്കുക'), () => advance('ready', 'review-again'), false);
        if (chapterPdf && !offline) documentLink(t('Extra timed practice PDF', 'സമയബന്ധിത പരിശീലന PDF'), `${chapterPdf}#page=2`);
        if (practice.sourceUrl?.startsWith('https://')) {
          documentLink(t('Original paper', 'യഥാർത്ഥ ചോദ്യപേപ്പർ'), practice.sourceUrl);
        }
        const prompt = t('Copy Gemini review prompt', 'Gemini പരിശീലന നിർദേശം പകർത്തുക');
        if (navigator.clipboard) button(prompt, async function () {
          try {
            const video = lesson?.video;
            const source = video
              ? ` Use the lesson at https://www.youtube.com/watch?v=${video.id}&t=${video.startSeconds}s through ${video.endSeconds} seconds if accessible.`
              : '';
            await navigator.clipboard.writeText(`Help me prepare for Kerala DHSE ${entry.grade} Computer Science, topic: ${entry.title}.${source} If you can inspect that exact segment, summarize the syllabus points, examples and misconceptions it actually covers. If you cannot inspect it, say so and use the topic only. Then quiz me one question at a time in Malayalam using English technical terms. Include recall, a worked or code-tracing problem, and an exam-style question. Wait after each question for my answer. Mark my answer by points, explain any missing step, and give me one short revision task. Clearly label generated exam-style questions.`);
            this.textContent = t('Copied', 'പകർത്തി');
          } catch {
            this.textContent = t('Copy unavailable', 'പകർത്താൻ കഴിഞ്ഞില്ല');
          }
        }, false);
      } else {
        button(t('Show answer', 'ഉത്തരം കാണുക'), () => advance('review'));
      }
    }
    if (focus) heading.focus();
  };

  activeMount = render;
  connectCsStudyProgress(db, uid);
  render();
}
