// Study tools: calculator, dictionary, thesaurus, sticky notes
(function () {
  const $ = (id) => document.getElementById(id);
  const home = $('home');
  const panel = $('tool-panel');
  const title = $('panel-title');

  const bodies = {
    calculator: $('panel-calculator'),
    words: $('panel-words'),
    notes: $('panel-notes')
  };
  const TITLES = { calculator: 'Calculator', dictionary: 'Dictionary', thesaurus: 'Thesaurus', notes: 'Sticky notes' };

  let activeTool = null;

  function openTool(name) {
    activeTool = name;
    const body = name === 'dictionary' || name === 'thesaurus' ? 'words' : name;
    home.hidden = true;
    panel.hidden = false;
    title.textContent = TITLES[name];
    for (const [key, el] of Object.entries(bodies)) el.hidden = key !== body;

    if (body === 'words') openWords(name);
    if (body === 'notes') updateNoteCount();
  }

  function closeTool() {
    activeTool = null;
    panel.hidden = true;
    home.hidden = false;
  }

  document.querySelectorAll('.tool').forEach((btn) => {
    btn.addEventListener('click', () => openTool(btn.dataset.tool));
  });
  $('panel-back').addEventListener('click', closeTool);

  // Calculator

  const calc = createCalculator();
  const KEYS = [
    ['C', 'C', 'fn'], ['back', '⌫', 'fn'], ['%', '%', 'fn'], ['/', '÷', 'op'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['*', '×', 'op'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['-', '−', 'op'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'],
    ['neg', '±', 'fn'], ['0', '0'], ['.', '.'], ['=', '=', 'eq']
  ];

  function renderCalc() {
    $('calc-expr').textContent = calc.expression() || '\u00a0';
    $('calc-value').textContent = calc.display();
  }

  const keysEl = $('calc-keys');
  for (const [key, label, kind] of KEYS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `calc-key${kind ? ` calc-key--${kind}` : ''}`;
    btn.textContent = label;
    btn.setAttribute('aria-label', { C: 'Clear', back: 'Backspace', neg: 'Plus or minus', '/': 'Divide', '*': 'Multiply', '-': 'Subtract' }[key] ?? label);
    btn.addEventListener('click', () => { calc.press(key); renderCalc(); });
    keysEl.appendChild(btn);
  }

  // Keyboard while the calculator is open
  document.addEventListener('keydown', (event) => {
    if (activeTool !== 'calculator' || event.ctrlKey || event.metaKey || event.altKey) return;
    let key = null;
    if (/^[0-9.+\-*/%]$/.test(event.key)) key = event.key;
    else if (event.key === 'Enter' || event.key === '=') key = '=';
    else if (event.key === 'Backspace') key = 'back';
    else if (event.key === 'Delete' || event.key.toLowerCase() === 'c') key = 'C';
    if (key === null) return;
    event.preventDefault();
    calc.press(key);
    renderCalc();
  });
  renderCalc();

  // Dictionary and thesaurus

  const input = $('word-input');
  const results = $('word-results');
  const modeButtons = { dictionary: $('mode-dictionary'), thesaurus: $('mode-thesaurus') };
  let wordMode = 'dictionary';
  let requestId = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setMode(mode) {
    wordMode = mode;
    title.textContent = TITLES[mode];
    for (const [key, btn] of Object.entries(modeButtons)) {
      btn.setAttribute('aria-selected', String(key === mode));
    }
  }

  // highlights a word on the page
  async function getSelectedText() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return '';
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => window.getSelection()?.toString() ?? ''
      });
      const text = (res?.result ?? '').trim();
      // First word only, without surrounding punctuation
      return (text.split(/\s+/)[0] ?? '').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    } catch {
      return ''; // pages like chrome:// can't be read!!
    }
  }

  async function openWords(mode) {
    setMode(mode);
    results.replaceChildren();
    const selected = await getSelectedText();
    if (selected) {
      input.value = selected;
      lookup();
    } else {
      input.focus();
    }
  }

  async function fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  function showMessage(text) {
    results.replaceChildren(el('p', 'result-message', text));
  }

  async function lookup() {
    const word = input.value.trim();
    if (!word) return;
    const id = ++requestId;
    showMessage('Looking it up…');

    try {
      if (wordMode === 'dictionary') {
        const res = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
        if (id !== requestId) return;
        if (res.status === 404) return showMessage(`No definition found for “${word}”. Check the spelling?`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        renderDictionary(await res.json(), word);
      } else {
        const base = 'https://api.datamuse.com/words';
        const q = encodeURIComponent(word);
        const [synRes, antRes] = await Promise.all([
          fetchJson(`${base}?rel_syn=${q}&max=24`),
          fetchJson(`${base}?rel_ant=${q}&max=12`)
        ]);
        if (id !== requestId) return;
        if (!synRes.ok) throw new Error(`HTTP ${synRes.status}`);
        const synonyms = (await synRes.json()).map((w) => w.word);
        const antonyms = antRes.ok ? (await antRes.json()).map((w) => w.word) : [];
        renderThesaurus(word, synonyms, antonyms);
      }
    } catch (error) {
      if (id !== requestId) return;
      console.error('Lookup failed:', error);
      showMessage('Couldn’t reach the word service. Check your connection and try again.');
    }
  }

  function renderDictionary(entries, word) {
    const first = entries[0];
    const phonetic = first.phonetic || first.phonetics?.find((p) => p.text)?.text || '';
    const wrap = el('div', 'result');

    const head = el('div', 'result-head');
    head.append(el('h3', 'result-word', first.word ?? word));
    if (phonetic) head.append(el('span', 'result-phonetic', phonetic));
    wrap.append(head);

    const meanings = entries.flatMap((e) => e.meanings ?? []).slice(0, 4);
    for (const meaning of meanings) {
      wrap.append(el('p', 'result-pos', meaning.partOfSpeech));
      const list = el('ol', 'result-defs');
      for (const def of (meaning.definitions ?? []).slice(0, 3)) {
        const li = el('li', '', def.definition);
        if (def.example) li.append(el('em', 'result-example', `“${def.example}”`));
        list.append(li);
      }
      wrap.append(list);
    }
    results.replaceChildren(wrap);
  }

  function chipGroup(label, words) {
    const group = el('div', 'chip-group');
    group.append(el('p', 'result-pos', label));
    const row = el('div', 'chips');
    for (const w of words) {
      const chip = el('button', 'chip', w);
      chip.type = 'button';
      chip.addEventListener('click', () => { input.value = w; lookup(); });
      row.append(chip);
    }
    group.append(row);
    return group;
  }

  function renderThesaurus(word, synonyms, antonyms) {
    if (synonyms.length === 0 && antonyms.length === 0) {
      return showMessage(`No synonyms found for “${word}”.`);
    }
    const wrap = el('div', 'result');
    wrap.append(el('h3', 'result-word', word));
    if (synonyms.length) wrap.append(chipGroup('Synonyms', synonyms));
    if (antonyms.length) wrap.append(chipGroup('Antonyms', antonyms));
    wrap.append(el('p', 'hint', 'Tap a word to look it up.'));
    results.replaceChildren(wrap);
  }

  modeButtons.dictionary.addEventListener('click', () => { setMode('dictionary'); activeTool = 'dictionary'; lookup(); });
  modeButtons.thesaurus.addEventListener('click', () => { setMode('thesaurus'); activeTool = 'thesaurus'; lookup(); });
  $('word-form').addEventListener('submit', (event) => { event.preventDefault(); lookup(); });

  // Sticky notes

  const NOTE_COLORS = ['sunny', 'lavender', 'pink', 'sky'];
  const MAX_NOTES = 8;
  const noteStatus = $('note-status');
  const clearBtn = $('note-clear');
  let clearTimer = null;

  async function getNotes() {
    const { stickyNotes = [] } = await chrome.storage.local.get('stickyNotes');
    return stickyNotes;
  }

  async function updateNoteCount() {
    const count = (await getNotes()).length;
    noteStatus.textContent = count === 0
      ? 'No notes yet.'
      : `${count} note${count === 1 ? '' : 's'} on your screen. Drag them by the top bar.`;
    clearBtn.disabled = count === 0;
  }

  // Notes show up on tabs opened after the extension
  async function showInCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      return true;
    } catch {
      return false;
    }
  }

  $('note-add').addEventListener('click', async () => {
    const notes = await getNotes();
    if (notes.length >= MAX_NOTES) {
      noteStatus.textContent = `That’s the limit (${MAX_NOTES} notes). Delete one to add another.`;
      return;
    }
    const step = (notes.length % 5) * 28;
    await chrome.storage.local.set({
      stickyNotes: [...notes, {
        id: crypto.randomUUID(),
        text: '',
        x: 24 + step,
        y: 24 + step,
        color: NOTE_COLORS[notes.length % NOTE_COLORS.length]
      }]
    });
    const shown = await showInCurrentTab();
    await updateNoteCount();
    if (!shown) {
      noteStatus.textContent += ' (This page type can’t show notes. Open a regular website.)';
    }
  });

  clearBtn.addEventListener('click', async () => {
    if (clearBtn.dataset.confirm !== 'yes') {
      clearBtn.dataset.confirm = 'yes';
      clearBtn.textContent = 'Click again to delete all';
      clearTimer = setTimeout(resetClear, 3000);
      return;
    }
    resetClear();
    await chrome.storage.local.set({ stickyNotes: [] });
    updateNoteCount();
  });

  function resetClear() {
    clearTimeout(clearTimer);
    delete clearBtn.dataset.confirm;
    clearBtn.textContent = 'Delete all notes';
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.stickyNotes && activeTool === 'notes') updateNoteCount();
  });
})();