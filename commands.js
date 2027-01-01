'use strict';

// Which commands never run, not even with your yes, and which ones come with a warning. hands.js looks here before he asks you.
//
//  - A script is a list of commands in a file. So before he starts one, what is in it has to pass the same test, and so do the
//    scripts that it starts.
//  - No list like this is ever complete. That is why you get to see every command before it runs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A trick text would be after these, and you don't need them from him.
const NEVER = [
  [/\b(Invoke-Expression|iex|InvokeScript|NewScriptBlock|AddScript|FromBase64String|b64decode|atob|ExecuteGlobal|mshta|regsvr32|certutil|bitsadmin)\b|\[scriptblock\]::Create|(?<![.\w])(eval|exec|new Function)\(|#@~|\s[-/]e(c|n\w*)?\s+["']?[\w+/=]{20,}|^(?=.*\b(powershell|pwsh)\b).*\s[-/]e(c|n\w*)?\s|(^|[;|{}=(]|\breturn)\s*[&.]\s*(\(|"?\$(?!(\{?env:\w+\}?|HOME|PSScriptRoot)[\\/]))/im,
    'hides what it does'],
  [/passw|passcode|(?<!\b(process|meta))\.env\b|\.(pem|ppk|pfx|p12|jks|kdbx|ovpn)\b|\bid_(rsa|ed25519|ecdsa)|[\\/](\.ssh|\.aws|Cookies)\b|Login Data|\b(cmdkey|vaultcmd)\b|Unprotect\(|(?<!\bHEAD)(?<=\w)~\d/i,
    'may get at passwords or keys'],
  [/\b(Send-MailMessage|ftp|scp|sftp)\b|\s-(InFile|Body|Form)\b|\bMethod\W{1,5}(Post|Put|Patch)\b|\.(Upload|Post|Put)\w*\(|\s(-X|--request)\W*(Post|Put|Patch)\b|^(?=.*\b(curl|wget)\b).*\s(--(data|form|json|upload-file|post-|body-)|(?-i:-[a-zA-Z]{0,4}[dFT])(?![a-zA-Z]))/im,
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
const SHELL = '(?:powershell|pwsh|cmd|py(?:thon[\\d.]*w?)?|node|bash|sh|wsl|[cw]script)(?:\\.exe)?["\']?';

// A shell that gets its commands from somewhere else hides them too: something | powershell, powershell -File $something, and
// cmd < something. Only in commands, because elsewhere these signs mean something else.
const FED = new RegExp([
  `\\|\\s*(?:[&.]\\s*)?["']?(?:[^\\s"'|]*\\\\)?${SHELL}(?![\\w.-])`,
  `${AT}${FOLDER}${SHELL}(?:\\s+[-/]\\w+(?:\\s+(?:Bypass|\\w*Signed|Unrestricted|Hidden|[\\d.]+))?)*\\s+["']?(?:\\(|\\$(?!(?:\\{?env:\\w+\\}?|HOME|PSScriptRoot)[\\\\/]))`,
  `(?<![\\w-])${SHELL}(?:\\s+-\\S*)*\\s*<(?!<)|-RedirectStandardInput\\b`,
].join('|'), 'im');

// These start a program or a script. Your yes is for whatever is in there too.
const TOOLS = '(?:rundll32|msiexec|regedit|explorer|wmic|msbuild|forfiles|conhost|dotnet|java|ruby|perl|php|deno|bun)(?:\\.exe)?["\']?';
const START = 'start|saps|ii|icm|sajb|Start-(?:Process|Job|ThreadJob)|Invoke-(?:Item|Command)|npx|uvx|(?:npm|pnpm|yarn)(?:\\.cmd)?\\s(?:run|start|test|exec|x)';
const STARTS = new RegExp([
  `${AT}${FOLDER}(?:${SHELL}|${TOOLS}|${START})(?![\\w.-])`,
  `${AT}[^\\s"'|;&(){}=<>,]+\\.(?:${SCRIPTS}|${OTHERS})(?![\\w.])`,
  '(?:^|[;|&{(=\\n])\\s*[&.]\\s*["\']',
  '\\b(?:Import-Module|ipmo|using module)\\b[^;\\n]*[\\\\/]|Assembly\\]::Load|\\bAdd-Type\\b(?!\\s+-Assembly)|\\breg(?:\\.exe)?\\s+(?:import|restore|load)\\b',
  '\\]::Start\\(|\\.(?:Run|Exec|ShellExecute|InvokeVerb)\\(|\\bWin32_Process\\b[^;\\n]*\\bCreate\\b',
].join('|'), 'im');
// So does a path in the place of a command, whatever it is called: C:\x\run is enough to start C:\x\run.ps1.
const FIRST = new RegExp('(?:^|[;|&{(\\n]|\\$[^\\s=;|]{0,80}\\s?\\+?=)\\s*(?:(?:&\\s*|\\.\\s+|\\.(?=["\']))["\']?)?(?:(?<=["\'])([^"\'\\n]*[\\\\/][^"\'\\n]*)|'
  + '((?:[a-z]:|\\.{1,2}|~|\\$(?:\\{?env:\\w+\\}?|HOME|PSScriptRoot)|%\\w+%|\\w[\\w.-]*(?=\\\\))?[\\\\/][^\\s"\';|&(){}<>,=]*))', 'gim');
// Only outside quotes, because in '(\.jpg|\.png)$' it means something else. Behind & or . the quotes are around the name itself.
const firstIn = plain => [...plain.replace(/@"\n[^]*?\n"@|@'\n[^]*?\n'@|([&.]\s?)?("[^"\n]*"|'[^'\n]*')/g, (all, name) => name ? all : '""').matchAll(FIRST)]
  .map(([, one, two]) => one ?? two);
const starts = plain => STARTS.test(plain) || firstIn(plain).length > 0;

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
  [{ test: starts }, 'This starts a program or a script. Only say yes if you know what it does.'],
];

// The way Windows reads it. Curly quotes and long dashes are like the plain ones. And some signs in the middle of a word mean
// nothing: i`ex, i""ex and i^ex are all iex.
const plainly = text => text.replace(/[\u2018-\u201B]/g, '\'').replace(/[\u201C-\u201E]/g, '"').replace(/[\u2013-\u2015]/g, '-').replace(/[`^\0]|(['"])\1/g, '')
  .replace(/(?<=[\w'"])(['"])([\w.-]+)\1/g, '$2').replace(/[\s\x85]+/g, gap => gap.includes('\n') ? '\n' : ' ');

// What is wrong with a text, such as "hides what it does". null: nothing that he knows of. command: it is one, or a file full of them.
function neverIn(text, command = false) {
  const plain = plainly(text);
  return NEVER.find(([signs]) => signs.test(plain))?.[1] ?? (command && FED.test(plain) ? NEVER[0][1] : null);
}
const warningFor = command => WARNINGS.filter(([signs]) => signs.test(plainly(command))).map(([, words]) => words).join(' ');

/* ---------- Scripts ---------- */

const READABLE = 10_000;      // letters in a command
const MOST = 1_000_000;       // letters in a script, together with the scripts that it starts

// A full path on this computer. He doesn't even look whether there is anything at another one. For the reason, see LOCAL in hands.js.
const HERE = /^[a-z]:\\[^:*?"<>|]+$/i;

// What could be the name of a file: every word, and what is between quotes, because that can have spaces in it.
const NAME = /"([^"\n]+)"|'([^'\n]+)'|[^\s"';|&(){}<>,=]+/g;
const namesIn = text => [...text.matchAll(NAME)].flatMap(([all, one, two]) => {
  const inside = one ?? two ?? all;
  return SCRIPT.test(inside) || !/[\s"';|&(){}<>,=]/.test(inside) ? inside : [inside, ...namesIn(inside)];
}).filter(name => !/^https?:/i.test(name));

// The full path, with the parts that Windows fills in. folder: of the script that the name is in.
function full(name, folder = '') {
  const filled = name.replace(/^~(?=[\\/])|\$HOME\b/gi, () => os.homedir()).replace(/\$PSScriptRoot\b|%~dp0/gi, () => folder)
    .replace(/\$\{?env:(\w+)\}?|%(\w+)%/gi, (all, one, two) => process.env[one ?? two] ?? all)
    .replace(/^\/(?:mnt\/)?([a-z])\//i, '$1:\\');      // Linux on Windows says /mnt/c/
  return folder ? path.win32.resolve(folder, filled) : path.win32.normalize(filled);
}

// Finds scripts and reads them. When that gets too much it gives up with an error, so that he never keeps you waiting.
function openDisk() {
  const folders = new Map();
  let left = MOST;
  function use(letters) {
    left -= letters;
    if (left < 0) throw new Error('This is too much to check.');
  }
  // The files in a folder by their name, and a script also by its name without the ending.
  function filesIn(folder) {
    use(500);
    const files = new Map();
    const add = (name, file) => files.set(name.toLowerCase(), [...files.get(name.toLowerCase()) ?? [], path.win32.join(folder, file)]);
    let all = [];
    try { all = fs.readdirSync(folder); } catch {}      // there is no such folder
    for (const file of all) {
      add(file, file);
      if (SCRIPT.test(file)) add(path.win32.parse(file).name, file);
    }
    return files;
  }
  return {
    // The files that a full path can mean. Windows looks for an ending itself: C:\x\run is also C:\x\run.ps1 and C:\x\run.bat.
    at(file) {
      if (!HERE.test(file)) return [];
      const { dir, base } = path.win32.parse(file);
      if (!folders.has(dir)) folders.set(dir, filesIn(dir));
      return (folders.get(dir).get(base.toLowerCase()) ?? []).filter(found => fs.statSync(found).isFile()).map(found => {
        const real = fs.realpathSync.native(found);      // one file can have two names
        return HERE.test(real) ? real : found;
      });
    },
    read(file) {
      use(5000 + fs.statSync(file).size);
      const bytes = fs.readFileSync(file);
      return new TextDecoder(bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : 'utf-8').decode(bytes);
    },
  };
}

// These run any file you give them, whatever it is called: the first one behind them.
const RUNNER = /(?<![\w.-])(?:py(?:thon[\d.]*w?)?|node|bash|sh|wsl|[cw]script|ruby|perl|php|deno|bun|java)(?:\.exe)?["']?(?![\w.-])([^;|&\n]*)/gi;
const givenIn = (plain, disk, folder) => [...plain.matchAll(RUNNER)].flatMap(([, rest]) => namesIn(rest).slice(0, 20).map(name => disk.at(full(name, folder))).find(found => found.length) ?? []);

// Looks through a script and the ones that it starts. seen: the ones he has had already.
function check(file, disk, seen) {
  if (seen.has(file.toLowerCase())) return null;
  seen.add(file.toLowerCase());
  const commands = COMMANDS.test(file), text = disk.read(file), never = neverIn(text, commands);
  if (never) return `${path.win32.basename(file)} ${never}, so it can't run here, not even with a yes. Tell them how to do it themselves.`;

  // In a program like Python a name is mostly only a name, so there he only follows lists of commands. In a .bat or .cmd a single
  // word can start a script, but never a .ps1 without its ending.
  const plain = plainly(text), folder = path.win32.dirname(file), batch = /\.(bat|cmd)[. ]*$/i.test(file);
  const names = [...new Set(namesIn(plain))].filter(name => SCRIPT.test(name) ? commands || COMMANDS.test(name) : commands && (batch || /[\\/]/.test(name)));
  const others = names.flatMap(name => disk.at(full(name, folder)).filter(other => SCRIPT.test(other) && (SCRIPT.test(name) || !batch || !/\.ps\w*$/i.test(other))));
  for (const other of [...others, ...commands ? givenIn(plain, disk, folder) : []]) {
    const no = check(other, disk, seen);
    if (no) return no;
  }
  return null;
}

const UNCHECKED = 'It can\'t be checked, because it is too big or can\'t be read. So they have to start it themselves.';
// Why a script can't run, in words for Claude. null: it may, after your yes.
function refuseScript(file) {
  try { return check(file, openDisk(), new Set()); } catch { return UNCHECKED; }
}

// The same for a command.
function refuse(command) {
  if (command.length > READABLE) return 'That command is too long for them to read before they say yes. Do it in parts, and use Write for a long text.';
  const never = neverIn(command, true);
  if (never) return `A command that ${never} can't run here, not even with a yes. Use a plain command without that, or tell them how to do it themselves.`;
  const plain = plainly(command);
  if (!starts(plain)) return null;

  const disk = openDisk(), scripts = new Set(), seen = new Set();
  try {
    // He can only look in a script that he can find, that is there already, and that doesn't change in the same go.
    const unclear = namesIn(plain).find(name => {
      const there = disk.at(full(name)).filter(file => SCRIPT.test(file)), twice = there.some(file => scripts.has(file));
      for (const script of there) scripts.add(script);
      return twice || SCRIPT.test(name) && !there.length;
    }) ?? firstIn(plain).find(name => !PROGRAM.test(name) && (!HERE.test(full(name)) || /[[\]]/.test(name)));
    if (unclear) {
      return `Before ${unclear} runs, it gets checked. So give its full path with the ending, name it only once, and if you still have to make or `
        + 'change it, do that in a step of its own first.';
    }
    for (const file of [...scripts, ...givenIn(plain, disk)]) {
      const no = check(file, disk, seen);
      if (no) return no;
    }
    return null;
  } catch { return UNCHECKED; }
}

module.exports = { PROGRAM, SCRIPT, neverIn, refuse, refuseScript, warningFor };
