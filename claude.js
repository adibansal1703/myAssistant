'use strict';

// Lets Teddy chat, and do things for you, through Claude Code, the app you already have, on your own Claude plan.
//
//  - Claude gets personality.txt, what he remembers about you (see memory.js) and what you type in the chat.
//  - What he can do on this computer is in hands.js. Without hands he can only talk.
//  - Your own Claude Code settings, plugins and instructions are left out.
//  - The conversation is never saved on this computer.

const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openBridge } = require('./bridge');

const MODEL = 'sonnet';       // the quickest one that is still witty
const PATIENCE = 90_000;      // how long to wait for a sign of life
const TASKKILL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');      // it belongs to Windows

// Claude Code is one program file, but npm hides it behind a small claude.cmd that points to it.
function findClaude() {
  for (const folder of [...(process.env.PATH ?? '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin')]) {
    const program = path.join(folder, 'claude.exe');
    if (folder && fs.existsSync(program)) return program;
    const shortcut = path.join(folder, 'claude.cmd');
    if (!folder || !fs.existsSync(shortcut)) continue;
    const target = fs.readFileSync(shortcut, 'utf8').match(/"%dp0%\\([^"]+\.exe)"/)?.[1];
    if (target && fs.existsSync(path.join(folder, target))) return path.join(folder, target);
  }
  return null;
}

// While a chat is open, a note in his folder says which one: its number, and the pid of the Claude Code that runs it.
const NOTE = 'open-chat.json';

// The conversation isn't saved, but Claude Code leaves things behind: a very long result of a step in a file, a log of when he
// did what, and small files about the chat. This takes them away. number: of the chat. pid: of the Claude Code that ran it.
function forget(folder, number, pid) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const project = folder.replace(/[^a-z\d]/gi, '-');      // the name Claude Code gives to a folder
  let left = false;
  const remove = (...parts) => { try { fs.rmSync(path.join(...parts), { recursive: true, force: true, maxRetries: 3 }); } catch { left = true; } };

  const chats = path.join(home, 'projects', project);
  for (const chat of fs.existsSync(chats) ? fs.readdirSync(chats) : []) {
    // A chat that you had with Claude Code in this folder yourself stays. That one has a .jsonl file next to its folder.
    if (/^[\da-f-]{36}$/.test(chat) && !fs.existsSync(path.join(chats, `${chat}.jsonl`))) remove(chats, chat);
  }
  remove(process.env.LOCALAPPDATA, 'claude-cli-nodejs', 'Cache', project, 'mcp-logs-teddy');
  if (/^[\da-f-]{36}$/.test(number)) {      // without a real number, this would take away the files of every chat
    remove(home, 'session-env', number);
    remove(home, 'file-history', number);
    // Windows gives a pid to another program later. So this file could be about a chat of your own by now.
    const about = path.join(home, 'sessions', `${pid}.json`);
    try { if (fs.readFileSync(about, 'utf8').includes(number)) remove(about); } catch {}
  }
  if (!left) remove(folder, NOTE);      // something is still in use? Then he tries again the next time he starts
}

// When Teddy crashes or Windows shuts down during a chat, nobody takes those things away. So he does it when he starts again.
function forgetLast(folder) {
  let last = null;
  try { last = JSON.parse(fs.readFileSync(path.join(folder, NOTE), 'utf8')); } catch {}
  forget(folder, last?.number, last?.pid);
}

// Ends Claude Code and everything that it was running, and waits until they're gone, so nothing stays behind when Teddy quits.
//
// He has to look for himself whether they are. Windows tells it too, but that news can be stuck behind another part of Windows that
// waits for Teddy, such as the one that lets him work in other apps. With execFileSync they waited for each other, forever.
function endAll(claude) {
  const runs = program => { try { return program.kill(0); } catch { return false; } };      // 0: this only looks, and ends nothing
  const pause = new Int32Array(new SharedArrayBuffer(4));
  const wait = (program, most) => { for (const start = Date.now(); runs(program) && Date.now() - start < most;) Atomics.wait(pause, 0, 0, 15); };

  if (!runs(claude)) return;
  try { wait(spawn(TASKKILL, ['/PID', `${claude.pid}`, '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => {}), 3000); } catch {}
  if (runs(claude)) claude.kill();      // Windows is shutting down, for example, and starts no more programs
  wait(claude, 1000);
}

// hands: what he can do (see hands.js), or null if he can only talk.
// before(first) gives the text that goes in front of a message. onStep({ doing, did }) tells what he is busy with and what
// he has done. onReply(text, more) gets each answer; more: he said this and goes on with the job. onTrouble(text) gets the
// reason when there is no answer.
function startChat({ personality, hands, before, folder, onStep, onReply, onTrouble }) {
  const bridge = hands ? openBridge(hands.tools, hands.use) : null;
  const steps = new Map();      // what he is doing right now
  let claude = null;
  let number = null;            // of this chat, for Claude Code
  let starting = null;
  let timer = 0;
  let first = true;
  let said = '';                // what he said last
  let busy = false;             // he still owes you an answer
  let stopping = false;
  let closed = false;

  function end(problem) {
    clearTimeout(timer);
    const old = claude;
    claude = starting = null;
    said = '';
    busy = stopping = false;
    steps.clear();
    if (old) {
      endAll(old);
      forget(folder, number, old.pid);
    }
    if (problem) onTrouble(problem);
  }

  async function start() {
    const program = findClaude();
    if (!program) return end('I need Claude Code to chat, and I can\'t find it on this computer.');
    const door = await bridge;
    if (closed) return;

    // Without these, Claude Code uses your plan. With them, it could bill an API key or a cloud account, or talk to another server.
    const yours = Object.entries(process.env).filter(([name]) => !/^(ANTHROPIC_|CLAUDE_CODE_USE_)/i.test(name));
    const env = { ...Object.fromEntries(yours), ...door && { TEDDY_KEY: door.key, CLAUDE_CODE_USE_POWERSHELL_TOOL: '1',
      MCP_TOOL_TIMEOUT: '3600000' } };      // you get an hour to answer a question, instead of a minute

    number = randomUUID();
    const child = claude = spawn(program, ['-p', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json',
      '--system-prompt', personality, '--model', MODEL, '--effort', 'low', '--no-session-persistence', '--session-id', number, '--strict-mcp-config',
      ...door ? ['--restricted', '--setting-sources', '', '--mcp-config', door.config, ...hands.options] : ['--safe-mode', '--tools', ''],
    ], { cwd: folder, env, windowsHide: true });
    try { fs.writeFileSync(path.join(folder, NOTE), JSON.stringify({ number, pid: child.pid })); } catch {}

    first = true;
    let waiting = '', complaints = '';
    child.stdout.setEncoding('utf8').on('data', data => {
      const lines = (waiting + data).split('\n');
      waiting = lines.pop();
      for (const line of lines) if (line.trim() && child === claude) read(JSON.parse(line));
    });
    child.stderr.setEncoding('utf8').on('data', data => { complaints = (complaints + data).slice(-2000); });
    child.stdin.on('error', () => {});      // it closed while he was writing; 'exit' below deals with it
    child.on('error', error => { if (child === claude) end(`Claude Code didn't start: ${error.message}`); });
    child.on('exit', () => {
      if (child === claude) end(/unknown option/i.test(complaints) ? 'I need a newer Claude Code. Open PowerShell, type "claude update" and try again.'
        : 'Claude Code closed. Say that again and I\'ll restart it.');
    });
  }

  function read(message) {
    const parts = Array.isArray(message.message?.content) ? message.message.content : [];
    for (const part of parts) {
      if (part.type === 'text' && message.type === 'assistant') said = part.text;
      if (part.type === 'tool_use') {
        if (said.trim()) onReply(said, true);
        said = '';
        const step = { id: part.id, name: part.name.replace('mcp__teddy__', ''), input: part.input };
        steps.set(part.id, step);
        onStep({ doing: hands.starts(step) });
      }
      const step = part.type === 'tool_result' && steps.get(part.tool_use_id);
      if (!step) continue;
      steps.delete(step.id);
      const result = [].concat(part.content ?? []).map(piece => piece.text ?? '').join('\n') || `${part.content}`;
      onStep({ did: hands.ends(step, result, part.is_error === true) });
    }
    if (message.type === 'result') return finish(message);
    beat();
  }

  function finish({ result, is_error: failed }) {
    const stopped = stopping;
    clearTimeout(timer);
    said = '';
    busy = stopping = false;
    steps.clear();
    if (stopped) onReply('Okay, I stopped.');
    else if (failed) onTrouble(result || 'Claude couldn\'t answer that.');
    else onReply(result || 'Done.');
  }

  // A sign of life, so the waiting starts over. While he is doing something it may take as long as it takes: you can press Stop.
  function beat() {
    if (stopping) return;
    clearTimeout(timer);
    if (busy && !steps.size) timer = setTimeout(() => end('That took too long. Are you online?'), PATIENCE);
  }

  const ready = () => starting ??= start().catch(error => end(`I couldn't start: ${error.message}`));

  ready();
  return {
    async ask(text, pasted) {
      busy = true;
      hands?.heard(text, pasted);
      await ready();
      if (!claude || !busy) return;
      // What he remembers goes in here, and not on Claude's command line, which other programs could read.
      claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: before(first) + text } })}\n`);
      first = false;
      beat();
    },
    stop() {
      if (!claude || !busy || stopping) return;
      stopping = true;
      clearTimeout(timer);
      timer = setTimeout(() => end('Okay, I stopped.'), 4000);      // in case he doesn't listen
      claude.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: `stop ${Date.now()}`, request: { subtype: 'interrupt' } })}\n`);
    },
    close() {
      closed = true;
      end();
      bridge?.then(door => door.close(), () => {});
    },
  };
}

module.exports = { startChat, forgetLast };
