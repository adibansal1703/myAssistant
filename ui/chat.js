'use strict';

// The chat window. main.js passes what you type to Claude and sends the answer back here.

const form = document.getElementById('form');
const log = document.getElementById('log');
const what = document.getElementById('what');
const send = form.querySelector('[type="submit"]');
const emojis = document.getElementById('emojis');
const smile = document.getElementById('smile');
let thinking = null;

function add(who, text) {
  const line = document.createElement('p');
  line.className = who;
  line.textContent = text;
  log.append(line);
  log.scrollTop = log.scrollHeight;
  return line;
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const text = what.value.trim();
  if (!text || thinking) return;
  showEmojis(false);
  add('me', text);
  what.value = '';
  thinking = add('teddy', '…');
  send.disabled = true;
  teddy.send('chat', text);
});

teddy.on('reply', ({ text, trouble, notes = [] }) => {
  thinking?.remove();
  thinking = null;
  send.disabled = false;
  add(trouble ? 'trouble' : 'teddy', text);
  for (const { what, fact } of notes) add('note', `${what === 'remember' ? 'Remembered' : 'Forgot'}: ${fact}`);
});

/* ---------- Emojis ---------- */

for (const emoji of ['😂', '🤣', '😊', '🥰', '😍', '😘', '😎', '🤔', '🙄', '😭', '🥺', '😴', '😤', '😡', '😱', '🤗',
  '👍', '🙏', '👏', '💪', '💖', '🔥', '✨', '🎉', '🧸', '🐥', '🌸', '☕', '🍕', '🍫', '📚', '💻']) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.addEventListener('click', () => {
    what.setRangeText(emoji, what.selectionStart, what.selectionEnd, 'end');      // where the cursor is
    what.focus();
  });
  emojis.append(button);
}

function showEmojis(on) {
  emojis.hidden = !on;
  smile.setAttribute('aria-expanded', on);
  log.scrollTop = log.scrollHeight;
  what.focus();
}
smile.addEventListener('click', () => showEmojis(emojis.hidden));

document.getElementById('close').addEventListener('click', () => close());
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (emojis.hidden) close();
  else showEmojis(false);
});
