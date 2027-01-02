# Teddy

A small teddy bear who lives on your Windows desktop. He sits above your other windows, keeps you company,
and chats with you through Claude if you like.

![Teddy in four moods: cool, happy, picked up, and asleep](assets/teddy.png)

## Get him

1. Download [Teddy-Setup.exe](https://github.com/adibansal1703/myAssistant/releases/latest/download/Teddy-Setup.exe)
   and open it.
2. Windows may say "Windows protected your PC", because the installer isn't signed. Choose **More info**, then
   **Run anyway**.
3. Teddy appears and asks what he should call you. The very first time, that can take half a minute.

From then on, he starts by himself whenever you sign in to Windows. He needs Windows 10 or 11.

He doesn't update himself. When there is a new version, download and open it the same way. He keeps his settings,
your changes and what he remembers.

## Being with him

| Do this | He does this |
|---|---|
| Click him | Hops, giggles and says something |
| Stroke his head with the mouse | Pushes up his sunglasses, holds his cheeks and wiggles his feet |
| Drag him | Moves. Drop him near the taskbar and he sits on it |
| Right-click him | Shows his menu |
| Press Ctrl+Alt+B | Opens the chat and listens to what you say |
| Press Ctrl+Alt+T | Hides, together with the chat, or comes back |

He naps when you're away for 4 minutes.

## Chat with him

Right-click him and choose "Chat with me". He answers through [Claude Code](https://claude.com/claude-code) on your own
Claude plan, so you need Claude Code installed and signed in. Chats count towards your plan's usage. If your computer is set
up to pay for Claude in another way, such as an Anthropic API key or Amazon Bedrock, he ignores that, so he never bills it.
You can drag the window by its top, its edges or any empty spot.

- What you type in the chat goes to Claude, along with `personality.txt`, the name he calls you and what he remembers
  about you. So does what he looks at or reads to do what you ask.
- He can do things for you when you ask: look at your screen, set alarms, search the web, open apps, websites and files,
  work inside your apps, and work with your files. Before he changes anything or runs a command on your computer, he shows
  you the exact step and waits for your yes.
- He doesn't ask for small things that you can change back right away: the volume, the brightness, play and pause, showing or
  minimizing a window, choosing a tab or something from a list in an app, and locking the computer.
- Files with passwords or keys in them stay closed, such as `passwords.txt`, `.env` and `*.pem`. He goes by the name of the
  file, so he can't know about a password in a file with an ordinary name. And if you say yes to a command that reads a
  whole folder, it reads such a file too. The question warns you then.
- Commands that hide what they do, send something to the internet, or change how your computer is protected or what starts
  by itself are blocked, even if you say yes. He looks for the same things in a script before he starts it. And he never
  writes where files run by themselves, such as the Startup folder.
- The question warns you when a step can delete or replace something, install or remove programs, lose work you haven't saved,
  or start another program. He can't look inside a program, so only say yes to one you know.
- No such list is ever complete, so always read a step before you say yes.
- Once he has read a web page, a file, an app, your screen or a text you pasted, he asks before he opens an address you didn't
  type yourself. That way a trick text can't make him send your information somewhere.
- To make him only talk, untick "Do things for me when I ask" in his menu.
- The chat itself isn't saved on your computer. When you close the window, he clears away what Claude Code left behind, and
  only keeps what he wrote down. If the computer goes off in the middle of a chat, he does that the next time he starts.

### Talk to him

Press 🎤 in the chat, or Ctrl+Alt+B anywhere. When the button turns red, say what you want. The first time that takes
a few seconds. He starts when you've been quiet for about two seconds.

- Windows writes it down, with its own voice typing: the same as when you press the Windows key + H. You see your words appear in
  the chat. You need the internet for it.
- Press Esc to throw your words away, or Enter to send them right away. If you type something too, he waits until you send it
  yourself.
- What you say goes to Microsoft, who turn it into text. The text goes to Claude, like a typed message. If Windows asks for it,
  switch on "Online speech recognition" under Privacy & security > Speech. He opens that page for you when that is the problem.
- The microphone is only on while the button is red. It goes off when you are quiet, when you go to another window, and when you
  hide or close him. He checks with Windows that it is really off. He doesn't record anything.
- Windows writes in the language of your keyboard. The Windows key + Space switches between your languages.
- To say yes to a step you still have to click. Otherwise a video or somebody else in the room could say yes for you.

### Inside your apps

Ask for something like "write 'on my way' to Mummy in WhatsApp". He looks which buttons and fields the window has, and works
with them by their name. He doesn't take over your mouse.

- He sees what is in the window of that app, and that goes to Claude. So only ask for it with apps where that is fine.
- One question can have several steps in it, such as what he writes and then "Send". Read all of it before you say yes, and
  look at who it goes to.
- If the window has changed since he looked, he does nothing and looks again. Stop makes him stop halfway through the steps.
- To write on a web page, and in many newer apps, he pastes the text. He needs the keyboard for a moment then, so don't type.
  Your own clipboard is back right after.
- He never presses a button for paying, and never reads or fills in a password field.
- Some windows stay closed to him: password managers, online banking, Windows Security, File Explorer, and those where a line
  of text runs as a command, such as Terminal. He goes by their name, so he can't know every one of that kind.
- Not every app tells Windows what is in it, such as most games. He can't work in those.

## What he remembers

When you tell him something worth keeping, like an exam date or your cat's name, he writes it down. You see it in small
print under his answer: "Remembered: Has a cat named Miso". The next time you chat, he knows.

- Ask him to forget something, and he takes it off his list.
- He doesn't write down passwords, keys and codes, card numbers or ID numbers. Still, better not to tell him any.
- The list is a file on your computer, `%APPDATA%\Teddy\memory.txt`. Open it to see or change the whole list. It goes to
  Claude with your first message in a chat.

## Change him

What he says is in `lines.txt`, and who he is in the chat is in `personality.txt`. To change one, put your own copy in
`%APPDATA%\Teddy`. The originals are in this project.

- **`lines.txt`**: one line is one thing he can say. You can also teach him new apps and websites there. He picks up your
  changes when you save.
- **`personality.txt`**: open the chat again to meet the new him.

He keeps using your copy, also after an update. Delete it to get the original back.

## Start and stop

To stop him, right-click him and choose Quit. If alarms are set, he asks first, because he can't ring when he's gone. To start
him again, open Teddy from the Start menu.

## What he can see

- Where the mouse is, and how long ago you last used the mouse or keyboard. Not which keys you press.
- The title of the window in front, to pick a comment and to stay quiet during calls. He never saves it.
- Your screen, only when you ask him about it in the chat. The picture goes to Claude and is never saved.
- Which windows are open and what is in them, only when you ask him to do something in an app. That goes to Claude too.

He hears you only after you press 🎤 or Ctrl+Alt+B, and only while the button is red.

Only the chat uses the internet, and Windows when it writes down what you say. His settings and alarms are in
`%APPDATA%\Teddy\settings.json`. Next to it is a copy from before the last change. If the file gets damaged, he goes back to
that copy and tells you.

## Good to know

- He shows up in screenshots and screen sharing, but your chat doesn't. While an alarm rings, he doesn't either, because
  he shows what it is for.
- If something goes wrong, he notes it in `%APPDATA%\Teddy\errors.log`. When that gets long, the oldest half goes.

## Remove him

In Windows Settings, open Apps > Installed apps, find Teddy and choose Uninstall. He asks if you also want to delete what
he remembers, your changes and his settings. If you say no, they stay in `%APPDATA%\Teddy`.

## Work on him

You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org).

```
git clone https://github.com/adibansal1703/myAssistant.git
cd myAssistant
npm install
npm start
```

The first start takes a minute, because it downloads Electron, the toolkit he is built with.

- Only one Teddy can run at a time, so quit the other one first.
- With `npm start` he uses the `lines.txt` and `personality.txt` in this folder. His settings and memory are the same
  ones the installed Teddy uses.
- Started like this, he doesn't start with Windows, and Task Manager calls him "Electron".
- `npm run installer` makes the installer, `dist/Teddy-Setup.exe`. Raise the version in `package.json` first.

The files:

- `lines.txt`: everything he says
- `personality.txt`: who he is when he chats
- `main.js`: his brain (when he talks, chats and naps)
- `claude.js`: how he chats through Claude Code
- `hands.js`: what he can do for you, and what he asks first
- `commands.js`: which commands he never runs, and which ones come with a warning
- `apps.js` and `apps.ps1`: how he works inside other apps
- `voice.js` and `voice.ps1`: how he opens the voice typing of Windows, and watches the microphone
- `helper.js`: starts those two PowerShell helpers
- `bridge.js`: how Claude Code reaches his hands
- `alarms.js`: works out when an alarm rings
- `memory.js`: how he remembers things between chats
- `ui/`: his body (the drawing, how he moves, the speech bubble and the little windows)
- `preload.js`: the small bridge between the two
- `assets/`: his icon, the picture above, and what happens when someone uninstalls him
