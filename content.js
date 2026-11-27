// Sticky notes 
// Notes are in chrome.storage.local ("stickyNotes"), so every tab shows the same notes even when reloaded

(() => {
  if (window.__studyBudNotes) return; // already running in this tab
  window.__studyBudNotes = true;

  const COLORS = {
    sunny: 'oklch(0.95 0.08 95)',
    lavender: 'oklch(0.88 0.06 300)',
    pink: 'oklch(0.92 0.05 0)',
    sky: 'oklch(0.9 0.06 230)'
  };
  const INK = 'oklch(0.28 0.05 290)';

  // the page's CSS can't touch the notes
  const host = document.createElement('div');
  host.id = 'study-bud-notes-host';
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .note {
        position: absolute; width: 210px; display: flex; flex-direction: column;
        border-radius: 12px; overflow: hidden; pointer-events: auto;
        box-shadow: 0 8px 24px -8px rgba(60, 30, 110, 0.35);
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: ${INK};
      }
      .bar {
        display: flex; align-items: center; justify-content: space-between;
        padding: 6px 8px 6px 12px; font-size: 12px; font-weight: 800;
        cursor: grab; user-select: none; touch-action: none;
        background: rgba(0, 0, 0, 0.07);
      }
      .del {
        border: 0; background: transparent; color: inherit; cursor: pointer;
        font-size: 16px; line-height: 1; padding: 2px 6px; border-radius: 6px;
      }
      .del:hover { background: rgba(0, 0, 0, 0.12); }
      textarea {
        box-sizing: border-box; width: 100%; height: 130px; padding: 10px 12px;
        border: 0; outline: none; resize: vertical; background: transparent;
        font: 600 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: ${INK};
      }
      textarea::placeholder { color: ${INK}; opacity: 0.5; }
    </style>
    <div id="layer"></div>`;
  const layer = root.getElementById('layer');
  document.documentElement.appendChild(host);

  let notes = [];
  let draggingId = null;
  const elements = new Map(); // note id -> element
  const timers = new Map();   // note id -> debounce timer

  const alive = () => {
    if (chrome.runtime?.id) return true;
    host.remove(); // the extension was reloaded and the old script is gone
    return false;
  };

  async function save() {
    if (!alive()) return;
    await chrome.storage.local.set({ stickyNotes: notes });
  }

  function patchNote(id, patch) {
    notes = notes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    save();
  }

  function removeNote(id) {
    notes = notes.filter((n) => n.id !== id);
    save();
  }

  function buildNote(note) {
    const el = document.createElement('div');
    el.className = 'note';

    const bar = document.createElement('div');
    bar.className = 'bar';
    const title = document.createElement('span');
    title.textContent = 'Study Bud note';
    const del = document.createElement('button');
    del.className = 'del';
    del.type = 'button';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'Delete note');
    del.addEventListener('click', () => removeNote(note.id));
    bar.append(title, del);

    const area = document.createElement('textarea');
    area.placeholder = 'Jot something down…';
    area.setAttribute('aria-label', 'Sticky note text');

    // Keep typing from triggering the page's keyboard shortcuts
    for (const type of ['keydown', 'keyup', 'keypress']) {
      area.addEventListener(type, (event) => event.stopPropagation());
    }
    area.addEventListener('input', () => {
      clearTimeout(timers.get(note.id));
      timers.set(note.id, setTimeout(() => patchNote(note.id, { text: area.value }), 400));
    });
    area.addEventListener('blur', () => {
      clearTimeout(timers.get(note.id));
      patchNote(note.id, { text: area.value });
    });

    // Drag by top bar
    bar.addEventListener('pointerdown', (event) => {
      if (event.target.closest('.del')) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const offsetX = event.clientX - rect.left;
      const offsetY = event.clientY - rect.top;
      bar.setPointerCapture(event.pointerId);
      bar.style.cursor = 'grabbing';
      draggingId = note.id;

      const move = (e) => {
        const x = Math.min(Math.max(0, e.clientX - offsetX), window.innerWidth - el.offsetWidth);
        const y = Math.min(Math.max(0, e.clientY - offsetY), window.innerHeight - 40);
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      };
      const up = () => {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        bar.style.cursor = 'grab';
        draggingId = null;
        patchNote(note.id, { x: parseInt(el.style.left, 10), y: parseInt(el.style.top, 10) });
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });

    el.append(bar, area);
    return el;
  }

  // Make the on-screen notes match the saved list
  function render() {
    for (const [id, el] of elements) {
      if (!notes.some((n) => n.id === id)) {
        el.remove();
        elements.delete(id);
      }
    }

    for (const note of notes) {
      let el = elements.get(note.id);
      if (!el) {
        el = buildNote(note);
        elements.set(note.id, el);
        layer.appendChild(el);
      }
      el.style.background = COLORS[note.color] ?? COLORS.sunny;
      if (draggingId !== note.id) {
        el.style.left = `${note.x}px`;
        el.style.top = `${note.y}px`;
      }
      const area = el.querySelector('textarea');
      if (root.activeElement !== area && area.value !== note.text) area.value = note.text;
    }
  }

  chrome.storage.local.get('stickyNotes').then((data) => {
    notes = Array.isArray(data.stickyNotes) ? data.stickyNotes : [];
    render();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (!alive() || area !== 'local' || !changes.stickyNotes) return;
    notes = Array.isArray(changes.stickyNotes.newValue) ? changes.stickyNotes.newValue : [];
    render();
  });
})();