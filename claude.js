'use strict';

// Lets Teddy chat through Claude Code, the app you already have, on your own Claude plan.
//
//  - Claude gets personality.txt, what he remembers about you (see memory.js) and what you type in the chat.
//    It has no tools, so it can't open files or do anything.
//  - The conversation is never saved on this computer.

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MODEL = 'sonnet';       // the quickest one that is still witty
const PATIENCE = 90_000;      // how long to wait for an answer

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

// opening() gives the text that goes in front of the first message. onReply(text) gets each answer.
// onTrouble(text) gets a reason when there is no answer.
function startChat({ personality, opening, folder, onReply, onTrouble }) {
  let claude = null;
  let timer = 0;
  let first = true;

  function stop(problem) {
    clearTimeout(timer);
    const old = claude;
    claude = null;
    old?.kill();
    if (problem) onTrouble(problem);
  }

  function start() {
    const program = findClaude();
    if (!program) return stop('I need Claude Code to chat, and I can\'t find it on this computer.');

    // Without these, Claude Code uses your plan. With them, it would bill an API key instead.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;

    const child = claude = spawn(program, ['-p', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json',
      '--system-prompt', personality, '--model', MODEL, '--effort', 'low',
      '--tools', '', '--strict-mcp-config', '--safe-mode', '--no-session-persistence'], { cwd: folder, env, windowsHide: true });

    first = true;
    let waiting = '';
    child.stdout.setEncoding('utf8').on('data', data => {
      const lines = (waiting + data).split('\n');
      waiting = lines.pop();
      for (const line of lines) if (line.trim() && child === claude) read(JSON.parse(line));
    });
    child.stdin.on('error', () => {});      // it closed while he was writing; 'exit' below deals with it
    child.on('error', error => { if (child === claude) stop(`Claude Code didn't start: ${error.message}`); });
    child.on('exit', () => { if (child === claude) stop('Claude Code closed. Say that again and I\'ll restart it.'); });
  }

  function read(message) {
    if (message.type !== 'result') return;
    clearTimeout(timer);
    if (message.is_error || !message.result) onTrouble(message.result || 'Claude couldn\'t answer that.');
    else onReply(message.result);
  }

  start();
  return {
    ask(text) {
      if (!claude) start();
      if (!claude) return;
      // What he remembers goes in here, and not on Claude's command line, which other programs could read.
      const content = first ? opening() + text : text;
      first = false;
      claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);
      timer = setTimeout(() => stop('That took too long. Are you online?'), PATIENCE);
    },
    close: () => stop(),
  };
}

module.exports = { startChat };
