'use strict';

// The chat window. main.js passes what you type to Claude and sends the answer back here.

const form = document.getElementById('form');
const log = document.getElementById('log');
const what = document.getElementById('what');
const send = form.querySelector('[type="submit"]');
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
  add('me', text);
  what.value = '';
  thinking = add('teddy', '…');
  send.disabled = true;
  teddy.send('chat', text);
});

teddy.on('reply', ({ text, trouble }) => {
  thinking?.remove();
  thinking = null;
  send.disabled = false;
  add(trouble ? 'trouble' : 'teddy', text);
});

document.getElementById('close').addEventListener('click', () => close());
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
