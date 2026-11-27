// Offscreen document

chrome.runtime.onMessage.addListener((message) => {
  if (message.target !== 'offscreen' || message.type !== 'PLAY_SOUND') return;
  const audio = new Audio(message.src);
  audio.play().catch((error) => console.error('Audio failed:', error));
});