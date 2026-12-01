// Run with: node test-buddy.js   (checks the buddy logic, not the drawing)
global.BUDDY_CONFIG = require('./study-bud/buddy-config.js');
const Buddy = require('./study-bud/buddy.js');
const fs = require('fs');

let failed = 0;
const eq = (name, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log('FAIL', name, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want)); }
};
const cat = Buddy.getBuddy('cat');

// stages: 0 / 100 / 300 / 600 points
eq('stage 1 at 0', Buddy.stageInfo(cat, 0), { index: 0, number: 1, total: 4, name: 'Baby Cat', percent: 0, nextAt: 100, toNext: 100 });
eq('stage 1 at 50', Buddy.stageInfo(cat, 50).percent, 50);
eq('stage 2 at 100', Buddy.stageInfo(cat, 100).name, 'Little Cat');
eq('stage 2 at 200', Buddy.stageInfo(cat, 200).percent, 50);
eq('stage 3 at 450', Buddy.stageInfo(cat, 450).percent, 50);
eq('final stage', Buddy.stageInfo(cat, 1539), { index: 3, number: 4, total: 4, name: 'Scholar Cat', percent: 100, nextAt: null, toNext: 0 });

// every sprite file in the config exists, and unknown buddies fall back to the first one
for (const [mood, list] of Object.entries(cat.sprites)) {
  eq(`4 ${mood} sprites`, list.length, 4);
  for (const f of list) if (!fs.existsSync(f)) { failed++; console.log('FAIL missing file', f); }
}
if (!fs.existsSync(cat.icon)) { failed++; console.log('FAIL missing icon', cat.icon); }
eq('fallback buddy', Buddy.getBuddy('nope').id, 'cat');
eq('sprite lookup', Buddy.spriteFor(cat, 'upset', 2), 'buddies/cat/upset-3.png');
eq('stage past the end', Buddy.spriteFor(cat, 'happy', 9), 'buddies/cat/happy-4.png');

// care meters
const t0 = 1_000_000_000_000;
eq('no decay at once', Buddy.currentPet({ love: 80, fed: 80, fun: 80, updatedAt: t0 }, t0).love, 80);
eq('decay 5/hour', Buddy.currentPet({ love: 80, fed: 80, fun: 80, updatedAt: t0 }, t0 + 2 * 3600000).fed, 70);
eq('decay floor 0', Buddy.currentPet({ love: 10, fed: 10, fun: 10, updatedAt: t0 }, t0 + 99 * 3600000).fun, 0);
const base = { love: 50, fed: 50, fun: 50, updatedAt: t0 };
eq('feed +20', Buddy.careGain(base, 'feed').fed, 70);
eq('love +15', Buddy.careGain(base, 'love').love, 65);
eq('play +15', Buddy.careGain(base, 'play').fun, 65);
eq('cap at 100', Buddy.careGain({ ...base, love: 95 }, 'love').love, 100);
eq('low detection', Buddy.isLow({ love: 80, fed: 24, fun: 80 }), true);
eq('not low', Buddy.isLow({ love: 80, fed: 25, fun: 80 }), false);

// mood
const ok = { love: 80, fed: 80, fun: 80 };
const now = t0;
eq('idle = sleepy', Buddy.pickMood({ timerMode: 'idle', pet: ok }).mood, 'sleepy');
eq('focus = happy', Buddy.pickMood({ timerMode: 'focus', pet: ok }), { mood: 'happy', say: 'focus' });
eq('break = happy', Buddy.pickMood({ timerMode: 'break', pet: ok }).say, 'break');
eq('idle during focus = upset', Buddy.pickMood({ timerMode: 'focus', idleReminded: true, pet: ok }), { mood: 'upset', say: 'idle' });
eq('needs care = upset', Buddy.pickMood({ timerMode: 'idle', pet: { ...ok, fun: 10 } }), { mood: 'upset', say: 'hungry' });
eq('celebrate event', Buddy.pickMood({ timerMode: 'idle', pet: ok, now, event: { kind: 'celebrate', say: 'celebrate', until: now + 5 } }), { mood: 'happy', say: 'celebrate', fx: 'celebrate' });
eq('expired event ignored', Buddy.pickMood({ timerMode: 'idle', pet: ok, now, event: { kind: 'celebrate', until: now - 1 } }).mood, 'sleepy');
eq('upset event', Buddy.pickMood({ timerMode: 'idle', pet: ok, now, event: { kind: 'upset', say: 'quit', until: now + 5 } }), { mood: 'upset', say: 'quit' });

// messages
eq('single message', Buddy.message('sleepy'), 'Zzz...');
eq('random message', Buddy.message('celebrate', () => 0), 'Yay! Great job!');
eq('last message', Buddy.message('celebrate', () => 0.99), 'You did it!');

console.log(failed ? `${failed} FAILED` : 'all buddy tests passed');
process.exit(failed ? 1 : 0);
