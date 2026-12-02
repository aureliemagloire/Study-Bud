// Run with: node test-background.js
// Runs background.js against a pretend Chrome and checks the Settings switches:
//   Idle reminders on/off, Sound on/off.
const vm = require('vm');
const fs = require('fs');
const path = require('path');

function makeWorld(initialStorage, idleState) {
  const store = JSON.parse(JSON.stringify(initialStorage));
  const calls = { windows: 0, offscreen: 0, queryState: 0, notifications: [], sounds: 0 };
  const alarmHandlers = [];
  const ev = () => ({ addListener: () => {} });
  const chrome = {
    runtime: {
      onInstalled: ev(), onStartup: ev(), onMessage: ev(),
      getContexts: async () => (calls.offscreen ? [{}] : []),
      sendMessage: async (m) => { if (m.type === 'PLAY_SOUND') calls.sounds++; }
    },
    offscreen: { createDocument: async () => { calls.offscreen++; } },
    alarms: { create: async () => {}, clear: async () => {}, onAlarm: { addListener: (fn) => alarmHandlers.push(fn) } },
    idle: { queryState: async () => { calls.queryState++; return idleState; } },
    windows: { create: async () => { calls.windows++; return { id: 7 }; }, get: async () => { throw new Error('none'); } },
    notifications: { create: (o) => calls.notifications.push(o) },
    declarativeNetRequest: { updateDynamicRules: async () => {} },
    storage: {
      local: {
        get: async (keys) => {
          const list = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
          return out;
        },
        set: async (o) => { for (const [k, v] of Object.entries(o)) store[k] = JSON.parse(JSON.stringify(v)); },
        remove: async (k) => { delete store[k]; }
      },
      onChanged: ev()
    }
  };
  const ctx = { chrome, console, setTimeout, clearTimeout, Date, crypto: { randomUUID: () => 'id' } };
  ctx.self = ctx;
  ctx.importScripts = (...files) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f }));
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'background.js'), 'utf8'), ctx, { filename: 'background.js' });
  const fire = (name) => Promise.all(alarmHandlers.map((h) => h({ name })));
  return { store, calls, fire };
}

let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); };
const focus = { timer: { mode: 'focus', endTime: Date.now() + 600000, durationMs: 1500000 } };

(async () => {
  // 1. defaults: idle during focus -> window + chime + upset buddy
  let w = makeWorld({ ...focus }, 'idle');
  await w.fire('idle-check');
  check('default: window opens', w.calls.windows === 1);
  check('default: chime plays', w.calls.sounds === 1 && w.calls.offscreen === 1);
  check('default: buddy upset', w.store.petEvent?.kind === 'upset' && w.store.idleReminded === true);

  // 2. Idle reminders OFF: nothing happens, idle API is never even asked
  w = makeWorld({ ...focus, settings: { idleDetection: false, sound: true } }, 'idle');
  await w.fire('idle-check');
  check('idle off: no window', w.calls.windows === 0);
  check('idle off: no chime', w.calls.sounds === 0);
  check('idle off: idle API not queried', w.calls.queryState === 0);
  check('idle off: buddy not upset', !w.store.petEvent && !w.store.idleReminded);

  // 3. switching Idle reminders off while a reminder is showing clears it
  w = makeWorld({ ...focus, idleReminded: true, petEvent: { kind: 'upset', say: 'idle', until: Date.now() + 60000 }, settings: { idleDetection: false } }, 'idle');
  await w.fire('idle-check');
  check('idle off mid-reminder: cleared', !w.store.petEvent && w.store.idleReminded === false);

  // 4. Sound OFF: the window still opens (idle reminders are on) but silently
  w = makeWorld({ ...focus, settings: { idleDetection: true, sound: false } }, 'idle');
  await w.fire('idle-check');
  check('sound off: window still opens', w.calls.windows === 1);
  check('sound off: no chime', w.calls.sounds === 0 && w.calls.offscreen === 0);

  // 5. notifications follow the Sound switch
  w = makeWorld({ ...focus, settings: { sound: false } }, 'active');
  await w.fire('pomodoro');
  check('sound off: notification is silent', w.calls.notifications.length === 1 && w.calls.notifications[0].silent === true);
  w = makeWorld({ ...focus }, 'active');
  await w.fire('pomodoro');
  check('sound on: notification not silent', w.calls.notifications.length === 1 && w.calls.notifications[0].silent === false);

  // 6. both off together
  w = makeWorld({ ...focus, settings: { idleDetection: false, sound: false } }, 'idle');
  await w.fire('idle-check');
  check('both off: nothing at all', w.calls.windows === 0 && w.calls.sounds === 0);

  // 7. old saved data without a settings key still works (defaults = both on)
  w = makeWorld({ ...focus, brainPoints: 5 }, 'idle');
  await w.fire('idle-check');
  check('no saved settings: defaults on', w.calls.windows === 1);

  console.log(failed ? `${failed} FAILED` : 'all background tests passed');
  process.exit(failed ? 1 : 0);
})();