'use strict';

// Starts one of the two PowerShell helpers that come with Teddy, apps.ps1 and voice.ps1. Windows has things that only
// PowerShell can reach. A helper gets one line at a time and answers with lines of JSON.

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// The one that belongs to Windows, and not some other program with the same name.
const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// onAnswer gets every answer. onEnd is called when it stops by itself.
function startHelper(name, env, onAnswer, onEnd) {
  const code = fs.readFileSync(path.join(__dirname, `${name}.ps1`), 'utf8');
  const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-Command', code],
    { env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let waiting = '', over = false;
  const end = () => { if (!over) { over = true; onEnd(); } };
  child.stdout.setEncoding('utf8').on('data', data => {
    const lines = (waiting + data).split(/\r?\n/);
    waiting = lines.pop();
    for (const line of lines) if (!over && line.startsWith('{')) onAnswer(JSON.parse(line));
  });
  child.stdin.on('error', () => {});      // it stopped just now; 'exit' below deals with it
  child.on('error', end);
  child.on('exit', end);
  return {
    send: line => child.stdin.write(`${line}\n`),
    stop() { over = true; child.kill(); },
    end() { over = true; child.stdin.end(); },      // it may finish what it is doing first
  };
}

module.exports = { startHelper };
