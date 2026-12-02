// Study Bud background service worker.
// It owns the timer: the popup only displays it and sends commands.
// State lives in chrome.storage.local because the service worker can be
// shut down at any time and loses all in-memory variables.

importScripts('buddy-config.js');

const DEFAULT_SETTINGS = { idleDetection: true, sound: true };
async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...settings };
}

const ALARM_NAME = 'pomodoro';
const IDLE_ALARM = 'idle-check';
const POINTS_PER_FOCUS = 10; // when a focus sesh is completed
const POINTS_PER_TASK = 20; // for marking task as done

// Sites blocked
const BLOCKED_SITES = [
  'instagram.com', 'x.com', 'tiktok.com', 'reddit.com', 'youtube.com', 'netflix.com', 'hulu.com',
  'roblox.com', 'facebook.com', 'discord.com','hbomax.com', 'peacock.com'
];
const RULE_ID = 1;

// Minutes. For quick testing set focus to 2 for idle detection 
// packaged extension alarms have a 30s mininum
const DURATIONS = { focus: 2, break: 5 };

// Idle Detection. For quick testing set idle threshold as 15 
// Without keyboard or mouse input for 5 minutes (300), avatar will popup
const IDLE_THRESHOLD_SECONDS = 15;
const IDLE_CHECK_MINUTES = 0.5; // how often we check while focusing

// new 
const saveDurations = () => chrome.storage.local.set({ durations: DURATIONS });
chrome.runtime.onStartup.addListener(saveDurations);

chrome.runtime.onInstalled.addListener(async () => {
  await saveDurations();
  const { brainPoints } = await chrome.storage.local.get('brainPoints');
  if (brainPoints === undefined) {
    await chrome.storage.local.set({
      brainPoints: 0,
      timer: { mode: 'idle', endTime: null, durationMs: 0 }
    });
  }
});

// Site Blocker.
// blocks every site in BLOCKED_SITES. 
async function setBlocking(enabled){
  const addRules = enabled
    ? [{
        id: RULE_ID,
        priority: 1,
        action: { type: 'block' },
        condition: {
          requestDomains: BLOCKED_SITES,
          resourceTypes: ['main_frame', 'sub_frame']
        }
      }]
    : [];
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules
  });
}

// Timer.
// starts timer

async function startTimer(mode) {
  await setBlocking(mode=='focus'); // blocker on when focus mode starts, turns off for break
  const durationMs = DURATIONS[mode] * 60 * 1000;
  const endTime = Date.now() + durationMs;
  await chrome.alarms.create(ALARM_NAME, { when: endTime });

// Idle checks (only during a focus session)
  if (mode === 'focus') {
    await chrome.alarms.create(IDLE_ALARM, { periodInMinutes: IDLE_CHECK_MINUTES });
  } else {
    await chrome.alarms.clear(IDLE_ALARM);
  }

  await chrome.storage.local.set({
    timer: { mode, endTime, durationMs },
    idleReminded: false
    });
  }

async function stopTimer() {
  await setBlocking(false);
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.clear(IDLE_ALARM);
  await chrome.storage.local.set({
    timer: { mode: 'idle', endTime: null, durationMs: 0 },
    idleReminded: false
  });
}

// new: notif pic is buddy icon
async function notify(title, message) {
  const { buddy } = await chrome.storage.local.get('buddy');
  const b = BUDDY_CONFIG.buddies.find((x) => x.id === buddy) ?? BUDDY_CONFIG.buddies[0];
  chrome.notifications.create({ type: 'basic', iconUrl: b.icon, title, message });
}

// buddy events 
async function setPetEvent(kind, say, ms) {
  await chrome.storage.local.set({ petEvent: { kind, say, until: Date.now() + ms, at: Date.now() } });
}


// Idle detection.
//  offscreen will play audio
async function playReminderSound() {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (contexts.length === 0) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play a reminder sound when the student goes idle during a focus session'
      });
    }
    await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'PLAY_SOUND',
      src: 'sounds/reminder.wav'
    });
  } catch (error) {
    console.error('Could not play reminder sound:', error);
  }
}

// The avatar pops up as a small window (idle.html)
async function showIdleReminder() {
  const { idleWindowId } = await chrome.storage.local.get('idleWindowId');
  if (idleWindowId) {
    try {
      await chrome.windows.get(idleWindowId);
      return; // a reminder is already on screen
    } catch {
      // that window was closed, so open a new one
    }
  }

  const win = await chrome.windows.create({
    url: 'idle.html',
    type: 'popup',
    width: 340,
    height: 460,
    focused: true
  });
  await chrome.storage.local.set({ idleWindowId: win.id });
  await setPetEvent('upset', 'idle', 60000);
  await playReminderSound();
}

// Runs every IDLE_CHECK_MINUTES during focus once per idle stretch.
async function checkIdle() {
  const { timer, idleReminded = false } =
    await chrome.storage.local.get(['timer', 'idleReminded']);

  if (timer?.mode !== 'focus') {
    await chrome.alarms.clear(IDLE_ALARM);
    return;
  }

  // Idle switch is off in settings
  if (!(await getSettings()).idleDetection) {
    if (idleReminded) {
      await chrome.storage.local.set({ idleReminded: false });
      await chrome.storage.local.remove('petEvent');
    }
    return;
  }

  const state = await chrome.idle.queryState(IDLE_THRESHOLD_SECONDS);

  if (state === 'active') {
    // Back at the keyboard: new reminder next time user is idle
    if (idleReminded){
      await chrome.storage.local.set({ idleReminded: false });
      await chrome.storage.local.remove('petEvent'); // no more disappoint
    }
      return;
  }

  if (state === 'idle' && !idleReminded) {
    await chrome.storage.local.set({ idleReminded: true });
    await showIdleReminder();
  }
}

// Tasks.
// focus session can only start when a task that isn't done is selected.
async function getCurrentTask() {
  const { tasks = [], currentTaskId = null } =
    await chrome.storage.local.get(['tasks', 'currentTaskId']);
  return tasks.find((t) => t.id === currentTaskId && !t.done) ?? null;
}

async function completeTask(taskId) {
  const { tasks = [], currentTaskId = null, brainPoints = 0 } =
    await chrome.storage.local.get(['tasks', 'currentTaskId', 'brainPoints']);
  const task = tasks.find((t) => t.id === taskId);
  if (!task || task.done) return; // never award points twice

  task.done = true;
  await chrome.storage.local.set({
    tasks,
    brainPoints: brainPoints + POINTS_PER_TASK,
    currentTaskId: currentTaskId === taskId ? null : currentTaskId
  });
    await setPetEvent('celebrate', 'celebrate', 12000);
}

// Alarms.
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === IDLE_ALARM) {
    await checkIdle();
    return;
  }
  if (alarm.name !== ALARM_NAME) return;

  const { timer } = await chrome.storage.local.get('timer');

  if (timer?.mode === 'focus') {
    const { brainPoints = 0 } = await chrome.storage.local.get('brainPoints');
    await chrome.storage.local.set({ brainPoints: brainPoints + POINTS_PER_FOCUS });
    await setPetEvent('celebrate', 'celebrate', 12000);
    await notify('Focus session complete!', `+${POINTS_PER_FOCUS} brain points. Time for a break.`);
    await startTimer('break'); // startTimer turns the site blocker and idle checks off
  } else if (timer?.mode === 'break') {
    // Break is over: next focus session, same task.
    const task = await getCurrentTask();
    if (task) {
      notify('Break is over', `Back to it: ${task.text}`);
      await startTimer('focus');
    } else {
      // Task was finished/deleted during the break, user to picks next task
      notify('Break is over', 'Pick your next task to keep going.');
      await stopTimer();
    }
  }
});

// Commands.

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message.type === 'START_FOCUS') {
      if (!(await getCurrentTask())) {
        sendResponse({ ok: false, error: 'no-task' });
        return;
      }
      await startTimer('focus');
    }
    if (message.type === 'SKIP_BREAK') {
      const { timer } = await chrome.storage.local.get('timer');
      if (timer?.mode === 'break') {
        // Next focus session needs a task; no task, break ends.
        if (await getCurrentTask()) await startTimer('focus');
        else await stopTimer();
      }
    }
    if (message.type === 'COMPLETE_TASK') await completeTask(message.taskId);
    if (message.type === 'STOP') {
      const { timer } = await chrome.storage.local.get('timer');
      if (timer?.mode === 'focus') await setPetEvent('upset','quit', 15000); // quit early
      await stopTimer();
    }
    sendResponse({ ok: true });
  })();
  return true;
});

// browser restarts, blocker and idle checks match
// the saved timer.
chrome.runtime.onStartup.addListener(async () => {
  const { timer } = await chrome.storage.local.get('timer');
  if (timer?.mode === 'focus' && timer.endTime > Date.now()) {
    await setBlocking(true);
    await chrome.alarms.create(IDLE_ALARM, { periodInMinutes: IDLE_CHECK_MINUTES });
  } else {
    await setBlocking(false);
  }
});