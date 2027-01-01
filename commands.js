'use strict';

// Which commands never run, not even with your yes, and which ones come with a warning. hands.js looks here before he asks you.
//
//  - A script is a list of commands in a file. So before he starts one, what is in it has to pass the same test.
//  - No list like this is ever complete. That is why you get to see every command before it runs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A trick text would be after these, and you don't need them from him.
const NEVER = [
  [/\b(Invoke-Expression|iex|InvokeScript|FromBase64String|b64decode|atob|ExecuteGlobal|mshta|regsvr32|certutil|bitsadmin)\b|\[scriptblock\]::Create|(?<![.\w])(eval|exec|new Function)\(|#@~|\s-e(c|nc\w*)?\s+[\w+/=]{20,}|(^|[;|{}=(]|\breturn)\s*[&.]\s*(\(|"?\$(?!(\{?env:\w+\}?|HOME|PSScriptRoot)[\\/]))/im,
    'hides what it does'],
  [/passw|passcode|(?<!\b(process|meta))\.env\b|\.(pem|ppk|pfx|p12|jks|kdbx|ovpn)\b|\bid_(rsa|ed25519|ecdsa)|[\\/](\.ssh|\.aws|Cookies)\b|Login Data|\b(cmdkey|vaultcmd)\b|Unprotect\(|(?<!\bHEAD)(?<=\w)~\d/i,
    'may get at passwords or keys'],
  [/\b(Send-MailMessage|ftp|scp|sftp)\b|\s-(InFile|Body|Form)\b|\bMethod\W{1,5}(Post|Put|Patch)\b|\.(Upload|Post|Put)\w*\(|\s(-X|--request)\W*(Post|Put|Patch)\b|^(?=.*\bcurl\b).*\s(-d|-F|-T|--data\S*|--form\S*|--json|--upload-file)\b/im,
    'sends something to the internet'],
  [/\b(Set|Add|Remove)-Mp\w+|\bSet-(ExecutionPolicy|NetFirewall\w+)|\b(netsh|schtasks|bcdedit|vssadmin|New-Service)\b|-ScheduledTask\b|-Verb\s+RunAs|CurrentVersion[\\/]+Run|\\Startup\b|Programs[\\/]+Startup\b|:startup\b|GetFolderPath.{0,45}Startup|\$PROFILE\b|profile\.ps1/i,
    'changes how the computer is protected, or what starts by itself'],
  [/SendKeys|SendInput|InputInjector|keybd_event|mouse_event|AppActivate|UIAutomation|SendMessage\b|PostMessage\b/i,
    'presses keys or buttons by itself (you have use_app and control for that)'],      // he could press your Yes with it
];

const SCRIPTS = 'ps[dm]?1|ps1xml|bat|cmd|vb[se]?|[cm]?js|jse|ws[fh]|hta|sct|reg|inf|url|pyw?|sh|ahk';
const OTHERS = 'exe|com|scr|ms[ip]|cpl|lnk|jar';
const SCRIPT = new RegExp(`\\.(${SCRIPTS})[. ]*$`, 'i');                 // can be read, to see what is in it
const PROGRAM = new RegExp(`\\.(${SCRIPTS}|${OTHERS})[. ]*$`, 'i');      // can do something when it is opened
const COMMANDS = /\.(ps[dm]?1|bat|cmd|sh)[. ]*$/i;                       // has the same kind of commands in it

// Where PowerShell expects the name of a command.
const AT = '(?:^|[;|&{(=\\n])\\s*(?:[&.]\\s*["\']?)?';
const FOLDER = '(?:[^\\s"\'|;&(){}=]*\\\\)?';
const SHELL = '(?:powershell|pwsh|cmd|py(?:thon\\d?w?)?|node|bash|sh|wsl|[cw]script)(?:\\.exe)?["\']?';

// A shell that gets its commands from somewhere else hides them too: something | powershell, powershell -File $something, and
// cmd < something. Only in commands, because elsewhere these signs mean something else.
const FED = new RegExp([
  `\\|\\s*(?:[&.]\\s*)?["']?(?:[^\\s"'|]*\\\\)?${SHELL}(?![\\w.-])`,
  `${AT}${FOLDER}${SHELL}(?:\\s+[-/]\\w+(?:\\s+(?:Bypass|\\w*Signed|Unrestricted|Hidden|[\\d.]+))?)*\\s+["']?(?:\\(|\\$(?!(?:\\{?env:\\w+\\}?|HOME|PSScriptRoot)[\\\\/]))`,
  `(?<![\\w-])${SHELL}(?:\\s+-\\S*)*\\s*<(?!<)|-RedirectStandardInput\\b`,
].join('|'), 'im');

// These start a program or a script. Your yes is for whatever is in there too.
const STARTS = new RegExp([
  `${AT}${FOLDER}(?:${SHELL}|(?:rundll32|msiexec|regedit|explorer|java|ruby|perl|php|deno|bun)(?:\\.exe)?["']?|npx|uvx|start|saps|ii|icm|sajb|Start-(?:Process|Job|ThreadJob)|Invoke-(?:Item|Command))(?![\\w.-])`,
  `${AT}[^\\s"'|;&(){}=<>,]+\\.(?:${SCRIPTS}|${OTHERS})(?![\\w.])`,
  '(?:^|[;|&{(=\\n])\\s*[&.]\\s*["\']',
  '\\b(?:Import-Module|ipmo)\\b[^;\\n]*[\\\\/]|\\bAdd-Type\\b(?!\\s+-Assembly)|\\breg(?:\\.exe)?\\s+(?:import|restore|load)\\b',
  '\\]::Start\\(|\\.(?:Run|Exec|ShellExecute|InvokeVerb)\\(|\\bWin32_Process\\b[^;\\n]*\\bCreate\\b',
].join('|'), 'im');

// These may run, but the question comes with a warning. He says himself what a step is for. This comes from what is really in it.
const WARNINGS = [
  [/\b(Remove-Item|Clear-\w+|Format-Volume|rm|ri|rd|rmdir|del|erase)\b|\bDelete\(|\s\/(MIR|PURGE)\b/i, 'This can delete things for good.'],
  [/\b(Set-Content|sc(?!\.exe)|Out-File|Tee-Object|Export-\w+|Copy-Item|cpi|cp|copy|xcopy|robocopy)\b|\b(Move-Item|mi|mv|move|New-Item|ni|Expand-Archive|Compress-Archive)\b[^;|\n]*\s(-Force|\/y)\b|(?<![-=>]|<[^<>\n]*)>(?![>=&]|\s*(\$null|nul)\b)|\b(WriteAll\w+|Copy|Move|Save(As)?)\(/i,
    'This can replace what is in a file now.'],
  [/\b(Stop-Computer|Restart-Computer|shutdown|logoff|Stop-Process|spps|kill|taskkill|tskill|SetSuspendState|ExitWindowsEx)\b|\.Kill\(/i,
    'Anything you haven\'t saved yet can be lost.'],
  [/\b(winget|choco|scoop)\s+(install|add|uninstall|remove|rm|upgrade|update)\b|\b(Install|Uninstall)-\w+|\b(Add|Remove)-Appx\w+|\bmsiexec\b|(?<!\\)\bUninstall\b|\b(npm|pip3?)\s+(i|install|uninstall|remove)\b/i,
    'This installs or removes programs.'],
  [/\breg(\.exe)?\s+(add|delete|import|copy|restore|load)\b|\bregedit\b|\b(Set|New|Remove|Rename|Clear|Copy|Move)-Item(Property)?\b[^;|\n]*\b(HK(LM|CU|CR|U|CC)|HKEY_\w+)\b/i,
    'This changes settings deep inside Windows.'],
  [/\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget|Start-BitsTransfer|ssh|WebClient|HttpClient|WebRequest|Sockets)\b|https?:|\\\\[\w.-]+\\\w/i,
    'This can send things to the internet.'],
  [/\b(Get-Content|gc|Select-String|sls|findstr)\b[^;|\n]*\*|\|[^;|\n]*\b(Get-Content|gc|ReadAll\w+)\b/i, 'This can read many files at once, also ones with passwords.'],
  [STARTS, 'This starts a program or a script. Only say yes if you know what it does.'],
];

// The way Windows reads it. Some signs in the middle of a word mean nothing: i`ex, i""ex and i^ex are all iex.
const plainly = text => text.replace(/[`^\0]|(['"])\1/g, '').replace(/(?<=\w)(['"])([\w.-]+)\1/g, '$2').replace(/\s+/g, gap => gap.includes('\n') ? '\n' : ' ');

// What is wrong with a text, such as "hides what it does". null: nothing that he knows of. command: it is one, or a file full of them.
function neverIn(text, command = false) {
  const plain = plainly(text);
  return NEVER.find(([signs]) => signs.test(plain))?.[1] ?? (command && FED.test(plain) ? NEVER[0][1] : null);
}
const warningFor = command => WARNINGS.filter(([signs]) => signs.test(plainly(command))).map(([, words]) => words).join(' ');

/* ---------- Scripts ---------- */

const MOST = 1_000_000;       // letters in a script. He doesn't look through more than that
const READABLE = 10_000;      // letters in a command

// The scripts that a text names: between quotes, or as a word of its own.
function scriptsIn(text) {
  const names = [];
  const rest = text.replace(/"([^"\n]+)"|'([^'\n]+)'/g, (_all, one, two) => {
    if (!SCRIPT.test(one ?? two)) return ` ${one ?? two} `;
    names.push(one ?? two);
    return ' ';
  });
  return [...names, ...rest.split(/[\s"';|&(){}<>,=]+/).filter(word => SCRIPT.test(word))].filter(name => !/^https?:/i.test(name));
}
// These run any file you give them, whatever it is called.
const GIVEN = new RegExp(`${AT}${FOLDER}(?:${SHELL}|(?:ruby|perl|php|deno|bun)(?:\\.exe)?["']?)(?:\\s+[-/]\\S+)*\\s+(?:"([^"\\n]+)"|'([^'\\n]+)'|([^\\s"';|&(){}<>,=]+))`, 'gim');

// The name without the parts that Windows fills in.
const filledIn = (name, folder = '') => name.replace(/^~(?=[\\/])|\$HOME\b/gi, () => os.homedir()).replace(/\$PSScriptRoot\b|%~dp0/gi, () => folder)
  .replace(/\$\{?env:(\w+)\}?|%(\w+)%/gi, (all, one, two) => process.env[one ?? two] ?? all);
const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };

// Why a script can't run, in words for Claude. null: it may. seen: the ones he has looked through already.
function refuseScript(file, seen = new Set()) {
  if (seen.has(file.toLowerCase())) return null;
  seen.add(file.toLowerCase());
  const name = path.win32.basename(file);
  if (fs.statSync(file).size > MOST) return `${name} is too big to check, so they have to start it themselves.`;
  const bytes = fs.readFileSync(file);
  const text = new TextDecoder(bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : 'utf-8').decode(bytes);
  const never = neverIn(text, COMMANDS.test(file));
  if (never) return `${name} ${never}, so it can't run here, not even with a yes. Tell them how to do it themselves.`;
  // It may start others.
  const folder = path.win32.dirname(file);
  for (const other of scriptsIn(plainly(text)).filter(other => COMMANDS.test(other)).map(other => path.win32.resolve(folder, filledIn(other, folder)))) {
    const no = isFile(other) && refuseScript(other, seen);
    if (no) return no;
  }
  return null;
}

// Why a command can't run, in words for Claude. null: it may, after your yes.
function refuse(command) {
  if (command.length > READABLE) return 'That command is too long for them to read before they say yes. Do it in parts, and use Write for a long text.';
  const never = neverIn(command, true);
  if (never) return `A command that ${never} can't run here, not even with a yes. Use a plain command without that, or tell them how to do it themselves.`;
  const plain = plainly(command);
  if (!STARTS.test(plain)) return null;

  const names = scriptsIn(plain), files = names.map(name => path.win32.normalize(filledIn(name)));
  for (const [i, file] of files.entries()) {
    // He can only look in a script that is there already, and that doesn't change in the same go.
    const twice = files.some((other, j) => j !== i && other.toLowerCase() === file.toLowerCase());
    if (twice || !/^[a-z]:\\[^:*?"<>|]+$/i.test(file) || !isFile(file)) {
      return `Before ${names[i]} runs, it gets checked. So give its full path, name it only once, and if you still have to make or change it, do that in a step of its own first.`;
    }
  }
  const given = [...plain.matchAll(GIVEN)].map(([, one, two, three]) => path.win32.normalize(filledIn(one ?? two ?? three))).filter(file => path.win32.isAbsolute(file) && isFile(file));
  for (const file of new Set([...files, ...given])) {
    const no = refuseScript(file);
    if (no) return no;
  }
  return null;
}

module.exports = { PROGRAM, SCRIPT, neverIn, refuse, refuseScript, warningFor };
