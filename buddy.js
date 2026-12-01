// buddy logic + the animated picture. Used by the popup and the idle reminder window
//  The logic functions have no DOM code, so test-buddy.js can test them.

const Buddy = (() => {
  const cfg = () => BUDDY_CONFIG;
  const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

  // buddies, stages, sprites

  function getBuddy(id) {
    return cfg().buddies.find((b) => b.id === id) ?? cfg().buddies.find((b) => b.id === cfg().defaultBuddy) ?? cfg().buddies[0];
  }

  // growth stage based on brain points
  function stageInfo(buddy, points) {
    const stages = buddy.stages;
    let index = 0;
    stages.forEach((s, i) => { if (points >= s.at) index = i; });
    const cur = stages[index];
    const next = stages[index + 1];
    const percent = next ? Math.floor(((points - cur.at) / (next.at - cur.at)) * 100) : 100;
    return {
      index,
      number: index + 1,
      total: stages.length,
      name: cur.name,
      percent: clamp(percent),
      nextAt: next ? next.at : null,
      toNext: next ? next.at - points : 0
    };
  }

  function spriteFor(buddy, mood, stageIndex) {
    const list = buddy.sprites[mood] ?? buddy.sprites.happy;
    return list[Math.min(stageIndex, list.length - 1)];
  }

  // care meters 
  const defaultPet = (now = Date.now()) => ({ love: 80, fed: 80, fun: 80, updatedAt: now });

  // Meters drop slowly over time; this works out the values "right now"
  function currentPet(raw, now = Date.now()) {
    const base = raw ?? defaultPet(now);
    const drop = (Math.max(0, now - base.updatedAt) / 3600000) * cfg().care.decayPerHour;
    return {
      love: clamp(base.love - drop),
      fed: clamp(base.fed - drop),
      fun: clamp(base.fun - drop),
      updatedAt: now
    };
  }

  const STAT_FOR = { love: 'love', feed: 'fed', play: 'fun' };

  function careGain(pet, kind) {
    const stat = STAT_FOR[kind];
    return { ...pet, [stat]: clamp(pet[stat] + cfg().care.gains[kind]) };
  }

  const isLow = (pet) => Math.min(pet.love, pet.fed, pet.fun) < cfg().care.lowThreshold;

  // mood

  // event written by background.js
  function pickMood({ timerMode = 'idle', idleReminded = false, pet = null, event = null, now = Date.now() } = {}) {
    if (event && event.until > now) {
      if (event.kind === 'celebrate') return { mood: 'happy', say: event.say ?? 'celebrate', fx: 'celebrate' };
      if (event.kind === 'upset') return { mood: 'upset', say: event.say ?? 'idle' };
    }
    if (timerMode === 'focus' && idleReminded) return { mood: 'upset', say: 'idle' };
    if (timerMode === 'focus') return { mood: 'happy', say: 'focus' };
    if (timerMode === 'break') return { mood: 'happy', say: 'break' };
    if (pet && isLow(pet)) return { mood: 'upset', say: 'hungry' };
    return { mood: 'sleepy', say: 'sleepy' };
  }

  function message(key, rand = Math.random) {
    const m = cfg().messages[key] ?? '';
    return Array.isArray(m) ? m[Math.floor(rand() * m.length)] : m;
  }

  // the animated picture

  const SYMBOLS = {
    celebrate: ['🎉', '✨', '⭐', '🎊'],
    love: ['❤️', '💕'],
    feed: ['🍎', '😋'],
    play: ['⚽', '✨']
  };
  const preloaded = new Set();

  function preload(buddy) {
    if (preloaded.has(buddy.id)) return;
    preloaded.add(buddy.id);
    Object.values(buddy.sprites).flat().forEach((src) => { new Image().src = src; });
  }

  function mount(container) {
    container.classList.add('buddy');
    container.innerHTML =
      '<div class="buddy__stage"><img class="buddy__img" alt="" draggable="false"></div>' +
      '<div class="buddy__fx" aria-hidden="true"></div>';
    const img = container.querySelector('.buddy__img');
    const fxLayer = container.querySelector('.buddy__fx');
    let flashTimer = null;
    let burstTimer = null;

    // mood
    function set({ buddy, stage = 0, mood = 'sleepy' }) {
      preload(buddy);
      const src = spriteFor(buddy, mood, stage);
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      img.alt = `${buddy.name}, feeling ${mood}`;
      container.dataset.mood = mood;
    }

    function burst(kind) {
      const symbols = SYMBOLS[kind] ?? SYMBOLS.celebrate;
      for (let i = 0; i < 7; i++) {
        const p = document.createElement('span');
        p.className = 'buddy__particle';
        p.textContent = symbols[i % symbols.length];
        p.style.left = `${15 + Math.random() * 70}%`;
        p.style.setProperty('--dx', `${Math.round(Math.random() * 80 - 40)}px`);
        p.style.animationDelay = `${i * 70}ms`;
        p.addEventListener('animationend', () => p.remove());
        fxLayer.appendChild(p);
      }
    }

    // Plays a short reaction
    function flash(kind, ms = 3000) {
      container.dataset.fx = kind;
      burst(kind);
      clearInterval(burstTimer);
      if (kind === 'celebrate') burstTimer = setInterval(() => burst(kind), 900);
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => {
        clearInterval(burstTimer);
        delete container.dataset.fx;
      }, ms);
    }

    return { set, flash };
  }

  return { getBuddy, stageInfo, spriteFor, defaultPet, currentPet, careGain, isLow, pickMood, message, mount };
})();

if (typeof module !== 'undefined') module.exports = Buddy;