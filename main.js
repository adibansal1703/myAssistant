'use strict';

// Teddy's brain: the window he lives in, and when he talks, chats, naps and rings.
//
// Private by design:
//  - His windows can't use the internet: web requests are blocked below.
//  - The one exception is the chat, which you open yourself. What you type there goes to Claude (see claude.js), and so
//    does what he looks at or reads to do what you ask (see hands.js).
//  - The microphone is off until you press it in the chat, or press the hotkey. Then Windows listens to one sentence (see voice.js).
//  - He takes a picture of your screen only for that. It is never saved.
//  - Settings, alarms, and what he remembers from your chats, are saved in %APPDATA%\Teddy, which OneDrive doesn't copy.
//  - Window titles are only compared with the words in lines.txt. They are never saved.

const { app, BaseWindow, BrowserWindow, Menu, Tray, clipboard, desktopCapturer, globalShortcut, ipcMain,
  powerMonitor, powerSaveBlocker, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { promisify } = require('node:util');
const alarms = require('./alarms');
const { openApps } = require('./apps');
const { startChat, forgetLast } = require('./claude');
const hands = require('./hands');
const memory = require('./memory');
const { openEar } = require('./voice');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const HOTKEY = 'Control+Alt+T';      // hides him, or brings him back
const TALK_KEY = 'Control+Alt+B';    // talk to him
const ICON = path.join(__dirname, 'assets', 'teddy.ico');

// A multiple of 4, so it stays whole pixels when Windows scales the screen to 125% or 150%.
const HEIGHT = 100;                                      // his height
const SHAPE = .96;                                       // his width compared with his height
const WINDOW_WIDTH = 272;                                // room for the speech bubble
const BUBBLE_ROOM = 176;

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const pick = list => list[Math.floor(Math.random() * list.length)];

// If something goes wrong, note it in %APPDATA%\Teddy\errors.log instead of showing a scary pop-up.
const LOG_SIZE = 200_000;
let lastError = '';
function logError(error) {
  const what = `${error?.stack ?? error}`;
  if (what === lastError) return;
  lastError = what;
  const file = path.join(app.getPath('userData'), 'errors.log');
  try {
    // When it gets too long, only the newest half stays.
    if (fs.existsSync(file) && fs.statSync(file).size > LOG_SIZE) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(-LOG_SIZE / 2).replace(/^[^]*?\n\n/, ''));
    fs.appendFileSync(file, `${new Date().toLocaleString()}  ${what}\n\n`);
  } catch {}      // the disk is full, for example. That is no reason to stop
}
process.on('uncaughtException', logError);
const orLog = action => { try { return action(); } catch (error) { logError(error); } };      // for things he can do without

/* ---------- Settings ---------- */

const DEFAULTS = {
  name: null,                 // what he calls you. null: he hasn't asked yet
  x: null, y: null,           // where his feet are
  onTaskbar: true,            // he keeps sitting on the taskbar if it moves
  helping: true,              // he may look at your screen and do things for you, when you ask in the chat
  napAfterMinutes: 4,
  alarms: [],                 // { id, what, at, days }, see alarms.js
  talks: false,               // you have talked to him before, so he gets ready to listen when the chat opens
};
let settings;
let news = '';      // what he has to tell you, until you've seen it
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

// null: there is no such file, or it makes no sense.
function readSettings(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return (saved.alarms ?? []).every(({ at, days }) => at > 0 && days.every(day => alarms.DAYS.includes(day))) ? saved : null;
  } catch { return null; }
}

function loadSettings() {
  const file = settingsFile();
  let saved = readSettings(file);
  if (!saved && fs.existsSync(file)) {
    // It is damaged, by a power cut or a typo for example. So he takes the one from before the last change.
    saved = readSettings(`${file}.old`);
    news = saved ? 'Oh no, my settings were damaged! I went back to an older copy. Can you check your alarms?'
      : 'Oh no, my settings were damaged, and I had no copy. I\'m starting over, so your alarms are gone.';
    logError(new Error(`settings.json is damaged. It is called settings.json.damaged now. ${saved ? 'settings.json.old took its place.' : 'There was no good copy.'}`));
    orLog(() => fs.renameSync(file, `${file}.damaged`));
  }
  // Only the ones above. An older Teddy had others, and they are gone from the file the next time it is saved.
  settings = Object.fromEntries(Object.entries(DEFAULTS).map(([name, usual]) => [name, saved?.[name] ?? usual]));
}

function saveSettings() {
  const file = settingsFile();
  fs.writeFileSync(`${file}.new`, JSON.stringify(settings, null, 2), { flush: true });      // flush: it is really on the disk before the swap
  orLog(() => { if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.old`); });
  fs.renameSync(`${file}.new`, file);      // swap in one step, so a crash can't leave half a file
}

/* ---------- The files you can change ---------- */

// The installed Teddy carries lines.txt and personality.txt inside the app, where nobody can edit them. To change one,
// put your own copy in %APPDATA%\Teddy, and he uses that from then on. With npm start he uses the ones in this folder.
const original = name => path.join(__dirname, name);
const yours = name => path.join(app.isPackaged ? app.getPath('userData') : __dirname, name);
const inUse = name => fs.existsSync(yours(name)) ? yours(name) : original(name);
const memoryFile = () => path.join(app.getPath('userData'), 'memory.txt');

/* ---------- lines.txt: everything he can say ---------- */

let lines = { changed: 0, say: new Map(), when: [], quiet: [] };
const lastSaid = new Map();

function readLines() {
  const file = inUse('lines.txt');
  let changed;
  try { changed = fs.statSync(file).mtimeMs; } catch { return lines; }
  if (changed === lines.changed) return lines;

  const next = { changed, say: new Map(), when: [], quiet: [] };
  const words = text => text.split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
  let section = null;
  for (const raw of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const title = line.match(/^\[(.+)\]$/)?.[1].trim().toLowerCase();
    if (!title) { if (section) next.say.get(section).push(line); continue; }
    section = title;
    if (!next.say.has(title)) next.say.set(title, []);
    if (title.startsWith('when:')) next.when.push({ section: title, words: words(title.slice(5)) });
    if (title.startsWith('quiet when:')) next.quiet.push(...words(title.slice(11)));
  }
  return lines = next;
}

function lineFrom(section) {
  const { say } = readLines();
  const choices = say.get(section) ?? [];
  const fresh = choices.filter(line => line !== lastSaid.get(section));   // never the same line twice in a row
  const line = pick(fresh.length ? fresh : choices);
  if (!line) return null;
  lastSaid.set(section, line);
  return settings.name ? line.replaceAll('{name}', () => settings.name) : line.replace(/,? ?\{name\}/g, '');
}

/* ---------- His window ---------- */

let win, chat, naming, tray;
let napping = false;
let hidden = false;
let menuOpen = false;
let grabbed = null;
let hotkeyWorks = false;
let talkKeyWorks = false;

const send = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send(name, data); };
const myWindows = () => [win, chat?.window, naming].filter(Boolean);      // him, and the little windows that are open

const PAGE = { preload: path.join(__dirname, 'preload.js'), spellcheck: false };
const FLOATING = { frame: false, transparent: true, hasShadow: false, thickFrame: false, resizable: false,
  maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, show: false };

function windowBounds() {
  const height = HEIGHT + BUBBLE_ROOM;
  return { x: Math.round(settings.x - WINDOW_WIDTH / 2), y: Math.round(settings.y - height), width: WINDOW_WIDTH, height };
}

function screenUnderHim() {
  return screen.getDisplayNearestPoint({ x: Math.round(settings.x), y: Math.round(settings.y - HEIGHT / 2) });
}

// Put him where the settings say, but never off the screen.
function place() {
  const height = HEIGHT, half = height * SHAPE / 2;
  if (settings.x === null) {
    const { workArea } = screen.getPrimaryDisplay();
    settings.x = workArea.x + workArea.width - 110;
    settings.y = workArea.y + workArea.height;
  }
  const { bounds: area, workArea } = screenUnderHim();
  if (settings.onTaskbar) settings.y = workArea.y + workArea.height;
  settings.x = clamp(settings.x, area.x + half, area.x + area.width - half);
  settings.y = clamp(settings.y, area.y + height, area.y + area.height);

  const box = windowBounds();
  win.setBounds(box);
  send('layout', {
    bear: height,
    left: Math.max(0, area.x - box.x),
    right: Math.max(0, box.x + box.width - area.x - area.width),
    top: Math.max(0, area.y - box.y),
  });
  lastCursor = null;
}

function createTeddy() {
  win = new BrowserWindow({ ...FLOATING, width: WINDOW_WIDTH, height: 300, title: 'Teddy', icon: ICON,
    type: 'toolbar', focusable: false, webPreferences: PAGE });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.webContents.on('render-process-gone', () => setTimeout(() => win.reload(), 3 * SECOND));
  win.on('session-end', () => chat?.claude.close());      // Windows shuts down, so clear the chat away while there is time
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

// His pages stay his pages. Nothing in them can open another window or go somewhere else, not even a file dropped on him.
app.on('web-contents-created', (_event, page) => {
  page.on('will-navigate', event => event.preventDefault());
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// Screenshots and screen sharing leave out the chat, because that is private. He is in them, except while he shows what an
// alarm is for. all: leave him out too.
function keepPrivate(all = false) {
  for (const w of myWindows()) w.setContentProtection(all || w !== win || ringing !== null);
}

// The chat hides and comes back with him. It stays open meanwhile, so the conversation isn't lost.
function setHidden(value) {
  hidden = value;
  if (hidden && ringing) stopRinging();
  if (hidden && waiting) pressed(false);
  if (hidden) return myWindows().forEach(w => w.hide());
  for (const w of myWindows()) {
    w.showInactive();
    w.setAlwaysOnTop(true, 'screen-saver');
  }
  keepPrivate();
  place();
}

// A little window beside him: on his left, or on his right when there is no room.
function openBeside(page, title, width, height, query = {}) {
  const beside = HEIGHT * SHAPE / 2 + 12;
  const { workArea } = screenUnderHim();
  const left = settings.x - beside - width;
  const window = new BrowserWindow({ ...FLOATING, width, height, title, icon: ICON, webPreferences: PAGE,
    x: Math.round(left >= workArea.x ? left : settings.x + beside),
    y: Math.round(clamp(settings.y - height, workArea.y, workArea.y + workArea.height - height)) });
  window.setAlwaysOnTop(true, 'screen-saver');
  window.setContentProtection(true);
  window.once('ready-to-show', () => { if (!hidden) window.show(); });      // unless you hid him while it was loading
  window.loadFile(path.join(__dirname, 'ui', page), { query });
  return window;
}

function setNap(on) {
  napping = on;
  if (on) send('hush');
  send('asleep', on);
}

/* ---------- The mouse: his eyes follow it, and only he (not the space around him) can be clicked ---------- */

let lastCursor = null;

function followCursor() {
  let wait = hidden ? 600 : 130;
  if (!hidden && !grabbed) {
    const point = screen.getCursorScreenPoint();
    const box = windowBounds();
    const x = point.x - box.x, y = point.y - box.y;
    const near = x > -60 && y > -60 && x < box.width + 60 && y < box.height + 60;
    if (point.x !== lastCursor?.x || point.y !== lastCursor?.y) {
      lastCursor = point;
      if (near || !napping) send('cursor', { x, y });
    }
    if (near) wait = 45;      // look more often when the mouse is close enough to touch him
  }
  setTimeout(followCursor, wait);
}

const from = handler => (event, data) => { if (event.sender === win?.webContents) handler(data); };

ipcMain.on('touching', from(on => win.setIgnoreMouseEvents(!on)));

ipcMain.on('grab', from(() => {
  const point = screen.getCursorScreenPoint();
  grabbed = { x: settings.x - point.x, y: settings.y - point.y };
}));

ipcMain.on('drag', from(() => {
  if (!grabbed) return;
  const point = screen.getCursorScreenPoint();
  settings.x = point.x + grabbed.x;
  settings.y = point.y + grabbed.y;
  win.setBounds(windowBounds());
}));

ipcMain.on('drop', from(moved => {
  grabbed = null;
  if (!moved) return;
  const { workArea } = screenUnderHim();
  settings.onTaskbar = Math.abs(settings.y - workArea.y - workArea.height) < 14;
  place();
  saveSettings();
  if (napping) setNap(false);
  say('moved', { asked: true, every: 2 * MINUTE });
}));

/* ---------- Talking ---------- */

const GAP = 4 * MINUTE;            // the least time between things he says without being asked
let lastSpoke = 0;
const lastTime = new Map();

// Say a line from lines.txt.
// asked: you did something to him, so he may answer even if he spoke a moment ago.
// every: the least time before the same section may come up again.
function say(section, { asked = false, wave = false, every = 0 } = {}) {
  const now = Date.now();
  if (hidden || napping || ringing || waiting) return false;
  if (!asked && now - lastSpoke < GAP) return false;
  if (now - (lastTime.get(section) ?? 0) < every) return false;
  const text = lineFrom(section);
  if (!text) return false;
  lastTime.set(section, now);
  speak(text, wave);
  return true;
}

function speak(text, wave) {
  lastSpoke = Date.now();
  if (!menuOpen) win.moveTop();
  send('say', { text, wave });
}

// Something that stays until you press one of its buttons, one or two. then(second): what to do when you did.
let waiting = null;
function hold(text, buttons, then = () => {}) {
  waiting = then;
  if (!menuOpen) win.moveTop();
  send('ring', { text, buttons });
}
function pressed(second) {
  const then = waiting;
  waiting = null;
  send('hush');
  then(second);
}
const tellNews = () => { if (news) hold(news, ['OK'], () => { news = ''; }); };

function greet() {
  const hour = new Date().getHours();
  const part = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  say(part, { asked: true, wave: true });
}

ipcMain.on('poke', from(() => {
  if (napping) return setNap(false);
  say('clicked', { asked: true });
}));
ipcMain.on('petted', from(() => say('petted', { asked: true, every: 25 * SECOND })));

/* ---------- Alarms ---------- */

const LATE = 10 * MINUTE;      // the computer was asleep or off when it should have rung. Then he only tells you
let ringing = null;            // the number of the alarm he is showing you
let awake = null;              // keeps the computer from falling asleep before an alarm

function setAlarms(list) {
  settings.alarms = list.sort((a, b) => a.at - b.at);
  saveSettings();
}

function addAlarm(alarm) {
  const added = { id: Math.max(0, ...settings.alarms.map(a => a.id)) + 1, ...alarm };
  setAlarms([...settings.alarms, added]);
  return added;
}

function removeAlarm(id) {
  setAlarms(settings.alarms.filter(a => a.id !== id));
  if (ringing === id) stopRinging();
}

function checkAlarms(now) {
  const due = settings.alarms.find(a => a.at <= now);
  if (due && !ringing) ring(due);

  // On battery he only keeps the computer awake for the last hour.
  const early = (powerMonitor.isOnBatteryPower() ? 1 : 12) * HOUR;
  const needed = settings.alarms.some(a => a.at - now < early && now - a.at < LATE);
  if (needed && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!needed && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}

function ring({ id, what, at }) {
  ringing = id;
  waiting = null;      // his bubble is for the alarm now
  keepPrivate();
  if (hidden) setHidden(false);
  if (napping) setNap(false);
  if (!menuOpen) win.moveTop();
  const late = Date.now() - at > LATE;
  send('ring', { text: `⏰ ${late ? `I couldn't ring ${alarms.when({ at })}` : alarms.clock(at)}\n${what}`,
    buttons: late ? ['OK'] : ['Stop', '5 more minutes'], loud: !late });
}

// It stays on the list until you've seen it. An alarm that comes back moves on to its next day.
function stopRinging(later = false) {
  const alarm = settings.alarms.find(a => a.id === ringing);
  ringing = null;
  send('hush');
  setTimeout(keepPrivate, 400);      // when his bubble is gone
  if (!alarm) return;
  const now = Date.now();
  const again = alarm.days.length ? [{ ...alarm, at: alarms.next(alarm.at, alarm.days, now) }] : [];
  setAlarms([...settings.alarms.filter(a => a !== alarm), ...again]);
  if (later) addAlarm({ what: alarm.what, at: now + 5 * MINUTE, days: [] });
  tellNews();      // if the alarm came in between
}
ipcMain.on('alarm', from(second => {
  if (ringing) stopRinging(second === true);
  else if (waiting) pressed(second === true);
}));

// They only ring while he is running. So before he goes, he asks. Choosing Quit twice is a yes too.
const leave = yes => { if (yes) app.quit(); };
function quit() {
  if (ringing) stopRinging();
  const [next, ...others] = settings.alarms;
  if (!next || waiting === leave) return app.quit();
  if (hidden) setHidden(false);
  if (napping) setNap(false);
  hold(`Wait! ${others.length ? `${others.length + 1} alarms are set, the next one` : 'An alarm is set'} for ${alarms.when(next)}. I can't ring when I'm gone.`,
    ['Stay', 'Quit anyway'], leave);
}

// His windows are closed now, but he works on for a moment: until he has heard that every program he started is gone. If he left
// earlier, he would wait for that news while nothing can get through to him anymore (see endAll in claude.js), and hang forever.
let leaving = false;
app.on('will-quit', async event => {
  if (leaving) return;
  leaving = true;
  event.preventDefault();
  ear?.close();
  const expecting = () => process.getActiveResourcesInfo().includes('ProcessWrap');
  for (const start = Date.now(); expecting() && Date.now() - start < 3 * SECOND;) await wait(20);
  if (expecting()) process.kill(process.pid);      // the hard way. Everything is saved already
  app.exit();
});

/* ---------- What he calls you ---------- */

function askName() {
  if (hidden) setHidden(false);
  if (naming) return naming.focus();
  naming = openBeside('name.html', 'What should Teddy call you?', 264, 100, { name: settings.name ?? '' });
  naming.on('closed', () => { naming = null; });
}

ipcMain.on('name', (event, answer) => {
  if (event.sender !== naming?.webContents) return;
  const answered = typeof answer === 'string', firstTime = settings.name === null;
  if (answered) settings.name = answer.replace(/\s+/g, ' ').trim().slice(0, 40);
  else settings.name ??= '';      // you closed it without an answer. That's fine, and he won't ask again
  saveSettings();
  naming.close();
  if (firstTime) say('first hello', { asked: true, wave: true });
  else if (answered) greet();
});

/* ---------- What he can do for you (see hands.js for what needs your yes) ---------- */

// The folders where he may read without asking.
const yourFolders = () => ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']
  .map(name => orLog(() => app.getPath(name))).filter(folder => folder && fs.existsSync(folder));

// A picture of each screen, for Claude. He looks past himself and the chat, and shows that he is looking.
async function lookAtScreen() {
  send('peek');
  keepPrivate(true);
  try {
    await wait(150);      // Windows needs a moment to leave them out
    const screens = screen.getAllDisplays();
    const seen = [];
    for (const [i, { id, size, scaleFactor }] of screens.entries()) {
      const scale = Math.min(scaleFactor, 2560 / Math.max(size.width, size.height));      // Claude can't see more detail than that
      const thumbnailSize = { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
      const picture = (sources.find(source => source.display_id === `${id}`) ?? sources[i])?.thumbnail;
      if (!picture || picture.isEmpty()) throw new Error('Windows didn\'t give a picture of the screen.');
      const png = picture.toPNG();
      const big = png.length > 3_500_000;
      seen.push({ type: 'text', text: `Screen ${i + 1} of ${screens.length}:` },
        { type: 'image', mimeType: big ? 'image/jpeg' : 'image/png', data: (big ? picture.toJPEG(85) : png).toString('base64') });
    }
    return seen;
  } finally {
    keepPrivate();
  }
}

// Everything in the Start menu: { Name, AppID }
async function installedApps() {
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'], { windowsHide: true, timeout: 30 * SECOND });
  return [].concat(JSON.parse(stdout));
}

const computer = {
  look: lookAtScreen,
  alarms: { list: () => settings.alarms, add: addAlarm, remove: removeAlarm },
  apps: installedApps,
  openApp: id => { spawn('explorer.exe', [`shell:AppsFolder\\${id}`], { stdio: 'ignore' }).on('error', logError); },
  openAddress: address => shell.openExternal(address),
  openFile: async file => { const problem = await shell.openPath(file); if (problem) throw new Error(problem); },
  copy: text => clipboard.writeText(text),
  recycle: file => shell.trashItem(file),
};

/* ---------- Chatting with Claude ---------- */

function openChat() {
  if (hidden) setHidden(false);      // first, so a chat that hid with him is back on screen too
  if (chat) return chat.window.focus();
  if (napping) setNap(false);
  const { helping } = settings;
  const folders = helping ? yourFolders() : [];
  const personality = [fs.readFileSync(inUse('personality.txt'), 'utf8').trim(), memory.RULES,
    helping ? hands.RULES : hands.TALK_ONLY, 'Every message from {name} starts with the time it was sent.'].join('\n\n')
    .replaceAll('{folders}', () => folders.join(', ')).replaceAll('{name}', () => settings.name || 'your friend');

  const window = openBeside('chat.html', 'Chat with Teddy', 264, 320, { ...helping && { helping }, ...talkKeyWorks && { hotkey: 'Ctrl+Alt+B' } });
  const loaded = new Promise(done => { window.webContents.once('did-finish-load', done); });
  const show = async (name, data) => { await loaded; if (!window.isDestroyed()) window.webContents.send(name, data); };
  const questions = new Map();

  // Shows you a question and waits for your answer. If nobody waits for it anymore, because you stopped him, it's a no.
  const ask = (question, signal) => new Promise(resolve => {
    const id = randomUUID();
    const answer = yes => { if (questions.delete(id)) { show('answered', { id, yes }); resolve(yes); } };
    questions.set(id, answer);
    signal.addEventListener('abort', () => answer(false));
    show('ask', { id, ...question });
  });

  const apps = openApps();
  const own = helping ? hands.giveHands({ ...computer, inApps: apps.ask, folders, ask }) : null;
  chat = { window, show, questions, apps, claude: null };
  chat.claude = startChat({
    personality,
    hands: own,
    before: first => `${first && orLog(() => memory.recall(memoryFile())) || ''}[${
      new Date().toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}] `,
    folder: app.getPath('userData'),
    onStep: step => show('step', step),
    onReply: (answer, more) => {
      const { text, notes } = memory.split(answer);
      const fine = notes.filter(({ fact }) => own?.trusts(fact) ?? true);
      show('reply', { text, more, notes: orLog(() => memory.save(memoryFile(), fine)) || [] });
      send('talk', text.length);
    },
    onTrouble: text => show('reply', { text, trouble: true }),
  });
  window.on('closed', () => {
    ear?.stop();
    apps.close();
    chat.claude.close();
    chat = null;
  });
  if (settings.talks) openEars().getReady();
}

// Talking instead of typing. What you said comes back as text, and goes to him like a typed message.
let ear = null;
function openEars() {
  return ear ??= openEar({
    languages: app.getPreferredSystemLanguages(),
    onState: state => chat?.show('hearing', state),
    onText: text => {
      if (text && !settings.talks) { settings.talks = true; saveSettings(); }
      chat?.show('heard', text.slice(0, 2000));
    },
    onTrouble: (text, page) => {
      chat?.show('reply', { text, trouble: true, more: true });      // he may be busy with something else
      if (page) shell.openExternal(page);
    },
  });
}
function talk() {
  openChat();
  openEars().getReady();
  chat.show('key');
}

const fromChat = handler => (event, data) => { if (event.sender === chat?.window.webContents) handler(data); };

ipcMain.on('chat', fromChat(({ text, pasted, spoken }) => {
  if (typeof text === 'string' && text.trim()) chat.claude.ask(`${spoken === true ? '[spoken] ' : ''}${text.trim().slice(0, 2000)}`, pasted === true);
}));
ipcMain.on('listen', fromChat(order => {
  if (order === 'start') openEars().listen();
  if (order === 'enough') ear?.enough();
  if (order === 'stop') ear?.stop();
}));
ipcMain.on('answer', fromChat(({ id, yes }) => chat.questions.get(id)?.(yes === true)));
ipcMain.on('stop', fromChat(() => {
  chat.apps.stop();
  chat.claude.stop();
  for (const answer of chat.questions.values()) answer(false);
}));

/* ---------- Speaking up by himself ---------- */

let nextChat = Date.now() + 20 * MINUTE;
let front = { title: '', section: null, since: 0 };
let nextLook = 0;
let lookWait = 0;

async function frontWindowTitle() {
  // Asks Windows for the list of open windows, front one first. A size of 0 means no pictures are taken.
  const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
  const mine = myWindows().map(w => w.getMediaSourceId());
  return windows.find(w => !mine.includes(w.id))?.name.toLowerCase() ?? '';
}

// Is it a call or a slide show? The words are under [quiet when: ...] in lines.txt.
const isCall = title => readLines().quiet.some(word => title.includes(word));

// Every few seconds: is there something worth saying? First he looks at the title of the window
// in front, to comment on it and to stay quiet during calls. He only looks when he is allowed to
// talk, and less often while nothing changes, because looking costs battery.
async function speakUp() {
  const now = Date.now();
  if (hidden || napping || chat || now - lastSpoke < GAP || now < nextLook) return;

  const title = await frontWindowTitle();
  const { when } = readLines();
  lookWait = title === front.title ? Math.min(lookWait * 2, 20 * SECOND) : 5 * SECOND;
  nextLook = now + lookWait;
  const section = when.find(w => w.words.some(word => title.includes(word)))?.section ?? null;
  front = { title, section, since: section === front.section ? front.since : now };
  if (isCall(title)) return;

  if (front.section && now - front.since >= 5 * SECOND) {
    say(front.section, { every: 45 * MINUTE });      // the wait means flicking through tabs doesn't set him off
  }
  if (now > nextChat) {
    say('chatter');
    nextChat = now + (25 + Math.random() * 20) * MINUTE;
  }
}

/* ---------- Once a second: naps, greetings and alarms ---------- */

let lastTick = Date.now();
let leftAt = null;

function tick() {
  if (leaving) return;
  const now = Date.now();
  const passed = now - lastTick;
  lastTick = now;
  const idle = powerMonitor.getSystemIdleTime() * SECOND;      // time since the last key press or mouse move
  const away = idle >= settings.napAfterMinutes * MINUTE;
  const laptopSlept = passed > 5 * MINUTE;

  if (laptopSlept) leftAt ??= now - passed;
  if (away) leftAt ??= now - idle;

  if (away && !napping && !ringing && !waiting) setNap(true);
  if (!away && leftAt) {
    const gone = now - leftAt;
    leftAt = null;
    if (napping) setNap(false);
    if (gone > 15 * MINUTE) welcomeBack(gone).catch(logError);
  }

  checkAlarms(now);
}

// You're using the computer again. If you were sitting in a call all along, he stays quiet.
async function welcomeBack(gone) {
  if (hidden || isCall(await frontWindowTitle())) return;
  if (gone > 3 * HOUR) greet();
  else say('back', { asked: true, wave: true });
}

/* ---------- The right-click menu ---------- */

function buildMenu() {
  const set = settings.alarms.map(alarm => ({
    label: `${alarms.when(alarm)}: ${alarm.what}`.replaceAll('&', '&&'),
    submenu: [{ label: 'Turn it off', click: () => removeAlarm(alarm.id) }],
  }));
  return Menu.buildFromTemplate([
    { label: 'Chat with me…', click: openChat },
    ...(set.length ? [{ label: 'My alarms', submenu: set }] : []),
    { type: 'separator' },
    { label: 'Do things for me when I ask', type: 'checkbox', checked: settings.helping, click: item => {
      settings.helping = item.checked;
      saveSettings();
      chat?.window.close();      // the next chat starts with the new rules
    } },
    { type: 'separator' },
    { label: hidden ? 'Show him' : 'Hide him', ...(hotkeyWorks && { accelerator: HOTKEY, registerAccelerator: false }), click: () => setHidden(!hidden) },
    { label: 'Quit', click: quit },
  ]);
}

// His own window never takes the keyboard away from the app you're typing in. But a menu needs a window
// that can, or it wouldn't close when you click elsewhere. So each menu gets a tiny one of its own.
// Removing it afterwards (hiding isn't enough) gives the keyboard back to your app.
function openMenu() {
  const host = new BaseWindow({ ...FLOATING, ...screen.getCursorScreenPoint(), width: 1, height: 1, title: 'Teddy menu' });
  host.show();
  menuOpen = true;
  buildMenu().popup({ window: host, callback: () => { menuOpen = false; setImmediate(() => { if (!host.isDestroyed()) host.destroy(); }); } });
}
ipcMain.on('menu', from(openMenu));

/* ---------- Start ---------- */

// The installed Teddy starts when you sign in. If you switch him off in Windows' own list of startup apps, he respects that.
function startWithWindows() {
  if (!app.isPackaged) return;      // a copy you run with npm start doesn't take his place
  const me = { name: 'Teddy', path: process.execPath };
  const listed = app.getLoginItemSettings(me).launchItems.some(item => item.name === me.name);
  if (!listed) app.setLoginItemSettings({ ...me, openAtLogin: true });
}

function start() {
  Menu.setApplicationMenu(null);
  session.defaultSession.webRequest.onBeforeRequest((request, answer) => answer({ cancel: !request.url.startsWith('file:') }));
  session.defaultSession.setPermissionRequestHandler((_page, _permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  loadSettings();
  orLog(() => forgetLast(app.getPath('userData')));
  startWithWindows();
  createTeddy();
  let started = false;
  ipcMain.on('ready', () => {
    setHidden(hidden);
    send('asleep', napping);
    ringing = waiting = null;      // if his page had to start again, an alarm rings again
    if (started) return;
    started = true;
    followCursor();
    setInterval(tick, SECOND);
    setInterval(() => speakUp().catch(logError), 5 * SECOND);
    setTimeout(() => {
      tellNews();
      if (settings.name === null) askName();      // the very first time. His hello comes after your answer
      else greet();
    }, 900);
  });

  tray = new Tray(ICON);
  tray.setToolTip('Teddy');
  tray.on('click', () => setHidden(!hidden));
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));

  hotkeyWorks = globalShortcut.register(HOTKEY, () => setHidden(!hidden));
  talkKeyWorks = globalShortcut.register(TALK_KEY, talk);
  for (const change of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(change, () => { if (!grabbed) place(); });
  }
}

app.setAppUserModelId('personal.teddy');
app.disableHardwareAcceleration();      // for one small see-through window, this uses far less battery
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { if (win) { setHidden(false); setNap(false); greet(); } });
  app.whenReady().then(start);
} else {
  console.log('Teddy is already running. To start this one instead, right-click him, choose Quit, and try again.');
  app.quit();
}
