// reminder window. Shows the current task and closes itself when
// closes when "locking back in" is pressed or the focus session ends.

async function init() {
  const data = await chrome.storage.local.get(['tasks', 'currentTaskId', 'brainPoints', 'buddy']);

  const buddy = Buddy.getBuddy(data.buddy);
  const stage = Buddy.stageInfo(buddy, data.brainPoints ?? 0).index;
  Buddy.mount(document.getElementById('pet')).set({ buddy, stage, mood: 'upset' });

  const task = (data.tasks ?? []).find((t) => t.id === data.currentTaskId && !t.done);
  if (task) {
    document.getElementById('task').textContent = task.text;
    document.getElementById('task-line').hidden = false;
  }
}

document.getElementById('back').addEventListener('click', () => window.close());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.timer && changes.timer.newValue?.mode !== 'focus') {
    window.close(); // session ended
  }
});

init();