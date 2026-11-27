// reminder window. Shows the current task and closes itself when
// closes when "locking back in" is pressed or the focus session ends.

async function init() {
  const { tasks = [], currentTaskId = null } =
    await chrome.storage.local.get(['tasks', 'currentTaskId']);
  const task = tasks.find((t) => t.id === currentTaskId && !t.done);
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