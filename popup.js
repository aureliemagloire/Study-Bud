// Popup: shows the timer and sends commands to the background worker.
// The popup closes whenever the user clicks away, so it re-reads state from
// chrome.storage every time it opens and just counts down to `endTime`.
//rewrote for new layout

document.addEventListener('DOMContentLoaded', () => {
  const DEFAULT_SETTINGS = { idleDetection: true, sound: true};

  const $ = (id) => document.getElementById(id);
  const els = {
    // timer card
    time: $('time'), modeLabel: $('mode-label'), ring: $('ring-progress'),
    start: $('start'), skip: $('skip'), stop: $('stop'), startHint: $('start-hint'),
    taskName: $('current-task-name'),
    // to-do
    input: $('todo-input'), addBtn: $('add-btn'), list: $('todo-list'),
    // pet card
    petStage: $('pet-stage'), petPercent: $('pet-percent'), petBar: $('pet-bar'),
    petProgress: $('pet-progress'), petSay: $('pet-say'), petBox: $('pet'),
    meters: { love: $('meter-love'), fed: $('meter-fed'), fun: $('meter-fun') },
    // buddy picker
    selectBuddy: $('select-buddy'), buddyChip: $('buddy-chip'),
    dialog: $('buddy-dialog'), buddyList: $('buddy-list'), buddyClose: $('buddy-close'),
    // settings
    openSettings: $('open-settings'), settingsDialog: $('settings-dialog'), settingsClose: $('settings-close'),
    setIdle: $('set-idle'), setSound: $('set-sound'), resetBtn: $('reset-progress'), resetHelp: $('reset-help')
  };

  const RING_LENGTH = 2 * Math.PI * 101; // must match the circle radius in popup.html

  let state = {
    timer: { mode: 'idle', endTime: null, durationMs: 0 },
    durations: { focus: 25, break: 5 }, // background.js saves its real values here
    tasks: [], currentTaskId: null, brainPoints: 0,
    pet: null, buddyId: BUDDY_CONFIG.defaultBuddy,
    idleReminded: false, petEvent: null,
    settings: { ...DEFAULT_SETTINGS }
  };
  let editingId = null; // task being edited
  let editDraft = '';   // text typed in the edit box (survives re-renders)
  let lastPoints = null;
  let lastSay = null;
  let reaction = { until: 0, say: '' }; // short reaction after caring for the buddy, etc.

  const pet = Buddy.mount(els.petBox);

  // ---------- helpers ----------

  const currentTask = () => state.tasks.find((t) => t.id === state.currentTaskId && !t.done) ?? null;
  const focusLocked = () => state.timer.mode === 'focus';

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  // ---------- timer card ----------

  function setRing(fraction) {
    els.ring.style.strokeDashoffset = String(RING_LENGTH * (1 - Math.min(1, Math.max(0, fraction))));
  }

  function renderTimer() {
    const t = state.timer;
    const running = t.mode !== 'idle' && t.endTime;
    const task = currentTask();
    document.body.classList.toggle('break', t.mode === 'break');

    els.taskName.textContent = task ? task.text : 'No task selected.';
    els.taskName.classList.toggle('is-empty', !task);

    if (!running) {
      const minutes = Number(state.durations.focus.toFixed(1));
      els.time.textContent = "25:00";
      // els.modeLabel.textContent = `${minutes} min session`;
      setRing(1); // full ring until a session starts
      els.start.hidden = false;
      els.start.disabled = !task; // can't start without a selected task
      els.startHint.hidden = !!task;
      els.skip.hidden = true;
      els.stop.hidden = true;
      return;
    }

    const remaining = Math.max(0, t.endTime - Date.now());
    els.time.textContent = formatTime(remaining);
    // els.modeLabel.textContent = t.mode === 'focus' ? 'Focus time' : 'Break time';
    setRing(remaining / t.durationMs); // the ring shrinks as time runs out
    els.start.hidden = true;
    els.startHint.hidden = true;
    els.skip.hidden = t.mode !== 'break';
    els.stop.hidden = false;
  }

  els.start.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'START_FOCUS' }));
  els.skip.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'SKIP_BREAK' }));
  els.stop.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'STOP' }));

  // ---------- pet card ----------

  function renderPet() {
    const buddy = Buddy.getBuddy(state.buddyId);
    const info = Buddy.stageInfo(buddy, state.brainPoints);
    const stats = Buddy.currentPet(state.pet);

    let { mood, say } = Buddy.pickMood({
      timerMode: state.timer.mode,
      idleReminded: state.idleReminded,
      pet: stats,
      event: state.petEvent
    });
    if (Date.now() < reaction.until) { mood = 'happy'; say = reaction.say; }

    pet.set({ buddy, stage: info.index, mood });

    if (say !== lastSay) { // only pick new words when the situation changes
      lastSay = say;
      const text = Buddy.message(say);
      els.petSay.textContent = text;
      els.petSay.classList.toggle('pet-say--long', text.length > 8);
    }

    els.petStage.textContent = `Stage ${info.number}/${info.total} · ${info.name}`;
    els.petPercent.textContent = `${info.percent}%`;
    els.petBar.style.width = `${info.percent}%`;
    els.petProgress.setAttribute('aria-valuenow', String(info.percent));
    els.buddyChip.src = buddy.icon;

    for (const [stat, bar] of Object.entries(els.meters)) {
      bar.style.width = `${Math.round(stats[stat])}%`;
      bar.classList.toggle('is-low', stats[stat] < BUDDY_CONFIG.care.lowThreshold);
    }

    const locked = BUDDY_CONFIG.care.onlyOutsideFocus && focusLocked();
    document.querySelectorAll('.care').forEach((btn) => {
      btn.disabled = locked;
      btn.title = locked ? 'Care time is between focus sessions' : btn.getAttribute('aria-label');
    });
  }

  // A short reaction: kind = love | feed | play | celebrate
  function react(kind, say, ms = 3500) {
    reaction = { until: Date.now() + ms, say };
    pet.flash(kind, ms);
    renderPet();
    setTimeout(renderPet, ms + 50);
  }

  async function care(kind) {
    if (BUDDY_CONFIG.care.onlyOutsideFocus && focusLocked()) return;
    state.pet = Buddy.careGain(Buddy.currentPet(state.pet), kind);
    await chrome.storage.local.set({ pet: state.pet });
    react(kind, kind);
  }
  document.querySelectorAll('.care').forEach((btn) => {
    btn.addEventListener('click', () => care(btn.dataset.care));
  });

  // ---------- to-do list ----------

  const ICONS = {
    edit: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19zM14.5 6.5l3 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  function iconButton(name, label, onClick, disabled = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn';
    btn.disabled = disabled;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = ICONS[name]; // constant markup defined above, never user text
    btn.addEventListener('click', onClick);
    return btn;
  }

  async function addTask() {
    const text = els.input.value.trim();
    if (!text) { els.input.focus(); return; }
    els.input.value = '';
    await chrome.storage.local.set({
      tasks: [...state.tasks, { id: crypto.randomUUID(), text, done: false }]
    });
  }

  async function deleteTask(task) {
    const update = { tasks: state.tasks.filter((t) => t.id !== task.id) };
    if (task.id === state.currentTaskId) update.currentTaskId = null;
    if (task.id === editingId) editingId = null;
    await chrome.storage.local.set(update);
  }

  function startEdit(task) {
    editingId = task.id;
    editDraft = task.text;
    renderTodo();
    els.list.querySelector('.task__edit')?.focus();
  }

  function cancelEdit() {
    editingId = null;
    renderTodo();
  }

  async function saveEdit(task) {
    const text = editDraft.trim();
    if (!text) return; // task text can't be empty
    editingId = null;
    await chrome.storage.local.set({
      tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, text } : t))
    });
  }

  function buildEditRow(task) {
    const row = document.createElement('div');
    row.className = 'task';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'task__edit';
    input.maxLength = 80;
    input.value = editDraft;
    input.setAttribute('aria-label', 'Edit task');
    input.addEventListener('input', () => { editDraft = input.value; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') saveEdit(task);
      if (e.key === 'Escape') cancelEdit();
    });
    row.append(input, iconButton('check', 'Save changes', () => saveEdit(task)));
    return row;
  }

  function buildRow(task) {
    if (task.id === editingId) return buildEditRow(task);

    const row = document.createElement('div');
    row.className = 'task';
    const text = document.createElement('span');
    text.className = 'task__text';
    text.textContent = task.text;

    if (task.done) {
      row.classList.add('task--done');
      const box = document.createElement('span');
      box.className = 'checkbox';
      box.innerHTML = ICONS.check;
      row.append(box, text);
    } else {
      // The circle means "this is the task I'm working on right now"
      const label = document.createElement('label');
      label.className = 'task__select';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'current-task';
      radio.className = 'radio';
      radio.checked = task.id === state.currentTaskId;
      radio.disabled = focusLocked(); // don't switch tasks mid-focus-session
      radio.addEventListener('change', () => chrome.storage.local.set({ currentTaskId: task.id }));
      label.append(radio, text);

      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'pill';
      done.textContent = 'Done';
      done.setAttribute('aria-label', `Mark "${task.text}" as done`);
      done.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'COMPLETE_TASK', taskId: task.id }));
      row.append(label, done);
    }

    row.append(
      iconButton('edit', `Edit "${task.text}"`, () => startEdit(task)),
      iconButton('trash', `Delete "${task.text}"`, () => deleteTask(task),
        focusLocked() && task.id === state.currentTaskId)
    );
    return row;
  }

  function renderTodo() {
    // the task being edited may have been deleted elsewhere
    if (editingId && !state.tasks.some((t) => t.id === editingId)) editingId = null;
    const open = state.tasks.filter((t) => !t.done);
    const done = state.tasks.filter((t) => t.done);
    els.list.replaceChildren(...[...open, ...done].map(buildRow));
  }

  els.addBtn.addEventListener('click', addTask);
  els.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });

  // ---------- select your buddy ----------

  function openPicker() {
    els.buddyList.replaceChildren(...BUDDY_CONFIG.buddies.map((b) => {
      const info = Buddy.stageInfo(b, state.brainPoints);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'buddy-option';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(b.id === state.buddyId));
      const img = document.createElement('img');
      img.src = Buddy.spriteFor(b, 'happy', info.index);
      img.alt = '';
      const name = document.createElement('span');
      name.textContent = b.name;
      const small = document.createElement('small');
      small.textContent = info.name;
      btn.append(img, name, small);
      btn.addEventListener('click', async () => {
        await chrome.storage.local.set({ buddy: b.id });
        els.dialog.close();
      });
      return btn;
    }));
    els.dialog.showModal();
  }
  els.selectBuddy.addEventListener('click', openPicker);
  els.buddyClose.addEventListener('click', () => els.dialog.close());

  // settingss! background.js reads same val
  // Saved as chrome.storage.local "settings"; background.js reads the same value.

  async function saveSetting(patch) {
    state.settings = { ...state.settings, ...patch };
    await chrome.storage.local.set({ settings: state.settings });
    if (patch.idleDetection === false) {
      // switching reminders off also clears a reminder that is showing right now
      await chrome.storage.local.set({ idleReminded: false });
      if (state.petEvent?.say === 'idle') await chrome.storage.local.remove('petEvent');
    }
  }

  els.setIdle.addEventListener('change', () => saveSetting({ idleDetection: els.setIdle.checked }));
  els.setSound.addEventListener('change', () => {
    saveSetting({ sound: els.setSound.checked });
    if (els.setSound.checked) new Audio('sounds/reminder.wav').play().catch(() => {}); // preview the chime
  });

  // Reset needs two taps so it can't happen by accident
  let resetTimer = null;
  const RESET_TEXT = 'Deletes progress. Keeps tasks.';
  function disarmReset() {
    clearTimeout(resetTimer);
    delete els.resetBtn.dataset.armed;
    els.resetBtn.textContent = 'Reset';
    els.resetHelp.textContent = RESET_TEXT;
  }
  els.resetBtn.addEventListener('click', async () => {
    if (els.resetBtn.dataset.armed !== 'yes') {
      els.resetBtn.dataset.armed = 'yes';
      els.resetBtn.textContent = 'Sure?';
      els.resetHelp.textContent = `This sets your ${state.brainPoints.toLocaleString()} brain points back to 0. Tap Sure? to confirm.`;
      resetTimer = setTimeout(disarmReset, 4000);
      return;
    }
    disarmReset();
    await chrome.storage.local.set({ brainPoints: 0 });
    await chrome.storage.local.remove('petEvent');
  });

  els.openSettings.addEventListener('click', () => els.settingsDialog.showModal());
  els.settingsClose.addEventListener('click', () => els.settingsDialog.close());
  els.settingsDialog.addEventListener('close', disarmReset);

  // ---------- load + live updates ----------

  async function loadState() {
    const d = await chrome.storage.local.get([
      'timer', 'durations', 'brainPoints', 'tasks', 'currentTaskId',
      'pet', 'buddy', 'idleReminded', 'petEvent'
    ]);
    const before = lastPoints;
    state = {
      timer: d.timer ?? state.timer,
      durations: d.durations ?? state.durations,
      tasks: Array.isArray(d.tasks) ? d.tasks : [],
      currentTaskId: d.currentTaskId ?? null,
      brainPoints: d.brainPoints ?? 0,
      pet: d.pet ?? null,
      buddyId: d.buddy ?? BUDDY_CONFIG.defaultBuddy,
      idleReminded: !!d.idleReminded,
      petEvent: d.petEvent ?? null
    };
    lastPoints = state.brainPoints;

    // growing into the next stage while the popup is open
    if (before !== null && state.brainPoints > before) {
      const buddy = Buddy.getBuddy(state.buddyId);
      if (Buddy.stageInfo(buddy, state.brainPoints).index > Buddy.stageInfo(buddy, before).index) {
        react('celebrate', 'grew', 5000);
      }
    }

    renderTimer();
    renderPet();
    renderTodo();
  }

  // Update instantly when the background (or this popup) changes storage
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.petEvent?.newValue?.kind === 'celebrate') {
      reaction = { until: 0, say: '' }; // a celebration beats any care reaction still showing
      pet.flash('celebrate', 4000);
      //celebration sound
      const audio = new Audio(chrome.runtime.getURL('celebration.wav'));
      audio.play().catch((err) => console.log('Audio playback prevented:', err));
    }
    loadState();
  });

  loadState().then(() => {
    // opened while a celebration is still going on
    const ev = state.petEvent;
    if (ev && ev.kind === 'celebrate' && ev.until > Date.now()) {
      pet.flash('celebrate', Math.min(4000, ev.until - Date.now()));
    }
  });
  setInterval(renderTimer, 250);
  setInterval(renderPet, 5000); // meters drop slowly; moods and reactions expire
});