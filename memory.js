'use strict';

// What Teddy remembers between chats: a short list in %APPDATA%\Teddy\memory.txt, one line for each thing.
//
//  - When you tell him something worth keeping, Claude ends its answer with a note, like [remember: Has a cat named Miso].
//    The note is cut out of the answer and goes on the list. The chat shows you what was saved.
//  - Claude gets the list together with your first message in a chat.
//  - The list is yours: change it or empty it whenever you like.

const fs = require('node:fs');

const MOST = 100;           // things on the list. After that, the oldest makes room for the newest
const LONGEST = 200;        // letters in one thing
const NOTE = /[ \t]*\[(remember|forget):([^\]\n]*)\]/gi;

const TOP = `# What Teddy remembers about you from your chats. Change it however you like, then save.
# He reads it again the next time you open the chat.
#
#   One line = one thing he remembers. Delete a line and he forgets it.
#   Lines that start with # are notes for you. He skips them.
`;

// Added to personality.txt.
const RULES = `Your memory:
- You forget the conversation when the chat closes, except for what you write down. The list of what you wrote down in earlier chats comes with {name}'s first message.
- When {name} tells you something about themselves that will still matter in a later chat, write it down. Think of people and pets, work or study, plans with a date, what they like, or how they want you to be. End your reply with a note on its own line, like this:
[remember: Has a cat named Miso]
- One short fact per note: just the fact, no moods or backstory, and real dates instead of "tomorrow". Most replies need no note. Skip small talk and whatever is already on the list.
- When something on the list is no longer true, or {name} wants you to forget it, repeat that line exactly:
[forget: Has a cat named Miso]
- Never write down passwords, card or bank details, or ID numbers, even if {name} asks. Write down health, money or other very private matters only if {name} asks you to.
- {name} sees your notes in small print under your reply, so there is no need to announce them. They don't count towards the length of your reply.
- Bring up what you remember only when it fits, the way a friend would.`;

// Claude is told never to write these down. This makes sure of it.
const SECRET = new RegExp([
  /(?<!\+)\b(?:\d[ -]?){12,}/,                                               // a card or Aadhaar number. Not a phone number with +91
  /\b[a-z]{5}\d{4}[a-z]\b/,                                                  // a PAN
  /\b(?:account|card|passport|licen[cs]e|aadhaa?r|iban|ssn)\b.*\d{6,}/,
  /\b(?:pass(?:word|code|phrase)s?|pins?|otp|cvv|cvc)\b(?:.{0,20}?(?:\bis\b|[:=])\s*\S|\D{0,20}\d{3,})/,
  /\bpass(?:word|code|phrase)\s\S*\d/,                                        // "Netflix password hunter2"
  // "Wifi key: blue-house-77" or "Door code 4521"
  /\b(?:wi-?fi|network|hotspot|router|product|licen[cs]e|security|secret|access|private|api|recovery|backup|door|gate|alarm|locker|safe|unlock|entry)\s(?:\w+\s)?(?:key|code|combination)s?\b(?:.{0,20}?(?:\bis\b|[:=])\s*\S|\D{0,20}\d{3,}|\s\S*\d)/,
  /\b(?:sk|pk|rk|gh[opsu]|github_pat|xox[a-z]|akia)[-_]?[a-z0-9_-]{16,}/,     // a key
].map(kind => kind.source).join('|'), 'i');

const tidy = text => text.replace(/\s+/g, ' ').replace(/^[\s\-•*#]+/, '').trim().slice(0, LONGEST);
const key = text => tidy(text).toLowerCase().replace(/[.!]+$/, '');      // "Likes tea." is the same as "likes tea"
const isFact = line => line.trim() !== '' && !line.trim().startsWith('#');

function read(file) {
  let text = TOP;
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
}

function write(file, lines) {
  fs.writeFileSync(`${file}.new`, `${lines.join('\n')}\n`, { flush: true });      // flush: it is really on the disk before the swap
  fs.renameSync(`${file}.new`, file);      // swap in one step, so a crash can't leave half a list
}

// The list, the way Claude gets it in front of your first message.
function recall(file) {
  const facts = read(file).filter(isFact).map(line => `- ${tidy(line)}`);
  return `<your_list>\n${facts.join('\n') || 'Nothing yet.'}\n</your_list>\n\n`;
}

// Takes the notes out of an answer: what you get to see, and what he wants to remember or forget.
function split(answer) {
  const notes = [...answer.matchAll(NOTE)].map(([, what, fact]) => ({ what: what.toLowerCase(), fact: tidy(fact) }));
  return { text: answer.replace(NOTE, '').replace(/\n{3,}/g, '\n\n').trim() || 'Got it.', notes: notes.filter(note => note.fact) };
}

// Puts the notes on the list. Gives back the ones that changed something.
function save(file, notes) {
  let lines = read(file);
  const changes = notes.filter(({ what, fact }) => {
    if (what === 'remember' && SECRET.test(fact)) return false;
    const others = lines.filter(line => !isFact(line) || key(line) !== key(fact));
    const known = others.length < lines.length;
    if (known === (what === 'remember')) return false;
    if (known) lines = others;
    else lines.push(...(lines.some(isFact) ? [] : ['']), fact);
    return true;
  });
  while (lines.filter(isFact).length > MOST) lines.splice(lines.findIndex(isFact), 1);
  if (changes.length) write(file, lines);
  return changes;
}

module.exports = { RULES, recall, split, save };
