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
| Press Ctrl+Alt+T | Hides, together with the chat, or comes back |

He naps when you're away for 4 minutes.

## Chat with him

Right-click him and choose "Chat with me". He answers through [Claude Code](https://claude.com/claude-code) on your own
Claude plan, so you need Claude Code installed and signed in. Chats count towards your plan's usage. If an Anthropic API
key is set on your computer, he ignores it, so he never bills it.

- What you type in the chat goes to Claude, along with `personality.txt`, the name he calls you and what he remembers
  about you. So does what he looks at or reads to do what you ask.
- He can do things for you when you ask: look at your screen, set alarms, search the web, open apps, websites and files,
  and work with your files. Before he changes anything or runs a command on your computer, he shows you the exact step and
  waits for your yes.
- Files with passwords or keys in them stay closed, such as `passwords.txt`, `.env` and `*.pem`. He goes by the name of the
  file, so he can't know about a password in a file with an ordinary name. And if you say yes to a command that reads a
  whole folder, it reads such a file too. The question warns you then.
- Commands that hide what they do, send something to the internet, or change how your computer is protected or what starts
  by itself are blocked, even if you say yes. No such list is ever complete, so still read a step before you say yes.
- Once he has read a web page, a file, your screen or a text you pasted, he asks before he opens an address you didn't type
  yourself. That way a trick text can't make him send your information somewhere.
- To make him only talk, untick "Do things for me when I ask" in his menu.
- The chat itself isn't saved on your computer. When you close the window, he clears away what Claude Code left behind, and
  only keeps what he wrote down.

## What he remembers

When you tell him something worth keeping, like an exam date or your cat's name, he writes it down. You see it in small
print under his answer: "Remembered: Has a cat named Miso". The next time you chat, he knows.

- Ask him to forget something, and he takes it off his list.
- He doesn't write down passwords, card numbers or ID numbers. Still, better not to tell him any.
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

To stop him, right-click him and choose Quit. To start him again, open Teddy from the Start menu.

## What he can see

- Where the mouse is, and how long ago you last used the mouse or keyboard. Not which keys you press.
- The title of the window in front, to pick a comment and to stay quiet during calls. He never saves it.
- Your screen, only when you ask him about it in the chat. The picture goes to Claude and is never saved.

Only the chat uses the internet. His settings and alarms are in `%APPDATA%\Teddy\settings.json`.

## Good to know

- He shows up in screenshots and screen sharing, but your chat doesn't. While an alarm rings, he doesn't either, because
  he shows what it is for.
- If something goes wrong, he notes it in `%APPDATA%\Teddy\errors.log`.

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
- `bridge.js`: how Claude Code reaches his hands
- `alarms.js`: works out when an alarm rings
- `memory.js`: how he remembers things between chats
- `ui/`: his body (the drawing, how he moves, the speech bubble and the little windows)
- `preload.js`: the small bridge between the two
- `assets/`: his icon, the picture above, and what happens when someone uninstalls him
