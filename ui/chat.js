'use strict';

// The chat window. main.js passes what you type to Claude. Back come his answers, what he is doing, and his questions.

const form = document.getElementById('form');
const log = document.getElementById('log');
const what = document.getElementById('what');
const send = form.querySelector('[type="submit"]');
const emojis = document.getElementById('emojis');
const smile = document.getElementById('smile');
const mic = document.getElementById('mic');
const stop = document.getElementById('stop');
const opened = new URLSearchParams(location.search);
const cards = new Map();      // the questions that wait for your answer
let thinking = null;          // the bubble that shows what he is doing. Always the last one
let pasted = false;           // is a text from somewhere else in your message?
let ear = 'off';              // 'soon' while Windows gets ready to listen, 'now' while the microphone is on

function make(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function add(who, text) {
  const line = make('p', who, text);
  log.insertBefore(line, thinking);
  log.scrollTop = log.scrollHeight;
  return line;
}

function work(on) {
  thinking?.remove();
  thinking = null;
  if (on) thinking = add('teddy thinking', '…');
  send.disabled = on;
  showButton();
}

// Beside the text is one button: Stop while he is busy, Send when there is something to send, and else the microphone.
function showButton() {
  stop.hidden = !thinking;
  send.hidden = !!thinking || !what.value.trim();
  mic.hidden = !stop.hidden || !send.hidden;
  if (mic.hidden && ear !== 'off') teddy.send('listen', 'stop');      // the microphone is never on without its red button
}
what.addEventListener('input', showButton);

const hint = opened.get('helping') && add('note', 'Try "What\'s on my screen?", "Wake me at 7" or "Open YouTube". Or press 🎤 and say it.');

function tell(text, spoken = false) {
  showEmojis(false);
  if (hint) hint.remove();
  add('me', text);
  what.value = '';
  work(true);
  teddy.send('chat', { text, pasted, spoken });
  pasted = false;
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const text = what.value.trim();
  if (text && !thinking) tell(text);
});

// A text from somewhere else could hold a trick, so he is more careful after you paste one. Just an address is fine.
const ADDRESS = /^\s*(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?\s*$/i;
what.addEventListener('beforeinput', ({ inputType, data }) => {
  if (/^insertFrom(Paste|Drop)/.test(inputType) && !ADDRESS.test(data)) pasted = true;
});

stop.addEventListener('click', () => { teddy.send('stop'); what.focus(); });

/* ---------- When you talk to him ---------- */

mic.title = opened.get('hotkey') ? `Talk to him (${opened.get('hotkey')})` : 'Talk to him';
mic.addEventListener('click', () => {
  teddy.send('listen', { off: 'start', soon: 'stop', now: 'enough' }[ear]);
  what.focus();
});
teddy.on('hearing', state => {
  ear = state;
  mic.classList.toggle('on', state === 'now');
  mic.setAttribute('aria-pressed', state === 'now');
  what.placeholder = { soon: 'One moment…', now: 'Listening…', off: 'Say something' }[state];
});
// You pressed the hotkey.
teddy.on('key', () => { if (!thinking && ear !== 'soon') mic.click(); });
// What you said goes to him right away, unless you were typing something or he is still busy. Then you send it yourself.
teddy.on('heard', text => {
  if (!text) what.placeholder = 'I heard nothing';
  else if (thinking || what.value.trim()) what.value = `${what.value} ${text}`.trim();
  else return tell(text, true);
  showButton();
});

// more: he goes on with the job after this
teddy.on('reply', ({ text, trouble, more, notes = [] }) => {
  if (!more) work(false);
  add(trouble ? 'trouble' : 'teddy', text);
  for (const { what, fact } of notes) add('note', `${what === 'remember' ? 'Remembered' : 'Forgot'}: ${fact}`);
});

/* ---------- When he does something for you ---------- */

// doing: what he is busy with. did: what he has done, in small print.
teddy.on('step', ({ doing, did }) => {
  if (!thinking) return;
  thinking.textContent = doing ? `${doing}…` : '…';
  if (did && thinking.previousSibling.textContent !== did) add('note', did);
});

// Before he changes something. what: in plain words. how: the exact step.
teddy.on('ask', ({ id, what, how, warning }) => {
  const card = make('div', 'card', '');
  const choice = (label, className, yes) => {
    const button = make('button', className, label);
    button.type = 'button';
    button.addEventListener('click', () => teddy.send('answer', { id, yes }));
    return button;
  };
  const row = make('div', 'row', ''), yes = choice('Yes, do it', 'yes', true), step = make('pre', '', how);
  row.append(yes, choice('No', '', false));
  card.append(make('small', '', 'Can I do this?'), make('strong', '', what), step);
  if (warning) card.append(make('em', '', warning));
  card.append(row);
  cards.set(id, { card, what });
  log.insertBefore(card, thinking);

  // A long step has to be scrolled through before you can say yes, so nothing can hide at the end of it.
  if (step.scrollHeight > step.clientHeight + 4) {
    const more = make('em', '', 'Scroll through the whole step first.');
    step.after(more);
    yes.disabled = true;
    step.addEventListener('scroll', () => {
      if (step.scrollTop + step.clientHeight < step.scrollHeight - 4) return;
      yes.disabled = false;
      more.remove();
    });
  }
  log.scrollTop = log.scrollHeight;
});

teddy.on('answered', ({ id, yes }) => {
  const { card, what } = cards.get(id);
  cards.delete(id);
  card.replaceWith(make('p', 'note', `You said ${yes ? 'yes' : 'no'}: ${what}`));
});

/* ---------- Emojis ---------- */

for (const emoji of ['😂', '🤣', '😊', '🥰', '😍', '😘', '😎', '🤔', '🙄', '😭', '🥺', '😴', '😤', '😡', '😱', '🤗',
  '👍', '🙏', '👏', '💪', '💖', '🔥', '✨', '🎉', '🧸', '🐥', '🌸', '☕', '🍕', '🍫', '📚', '💻']) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.addEventListener('click', () => {
    what.setRangeText(emoji, what.selectionStart, what.selectionEnd, 'end');      // where the cursor is
    showButton();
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
  if (!emojis.hidden) showEmojis(false);
  else if (ear !== 'off') teddy.send('listen', 'stop');
  else close();
});
