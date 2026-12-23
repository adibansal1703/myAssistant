# Teddy

A small teddy bear who lives on your Windows desktop. He sits above your other windows, keeps you company,
reminds you to take breaks, and chats with you through Claude if you like.

![Teddy in four moods: cool, happy, picked up, and asleep](assets/teddy.png)

## Get him

You need Windows, [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org).

```
git clone https://github.com/adibansal1703/myAssistant.git
cd myAssistant
npm install
npm start
```

The first start takes a minute, because it downloads Electron, the toolkit he is built with.

Then open `lines.txt` and put your own name under `[my name]`, so he greets you and not me.
The first time he runs, he sets himself to start when you sign in to Windows. You can turn that off in his menu.

## Being with him

| Do this | He does this |
|---|---|
| Click him | Hops, giggles and says something |
| Stroke his head with the mouse | Pushes up his sunglasses, holds his cheeks and wiggles his feet |
| Drag him | Moves. Drop him near the taskbar and he sits on it |
| Right-click him | Shows his menu: chat, reminders, nap and settings |
| Press Ctrl+Alt+T | Hides, or comes back |

He naps when you're away for 4 minutes. If he is hidden when a reminder is due, he comes back to tell you.

## Chat with him

Right-click him and choose "Chat with me". He answers through [Claude Code](https://claude.com/claude-code) on your own
Claude plan, so you need Claude Code installed and signed in. Chats count towards your plan's usage. If an Anthropic API
key is set on your computer, he ignores it, so he never bills it.

- What you type in the chat goes to Claude, along with `personality.txt` and the name he calls you. Nothing else does.
- He can only talk. He can't open files, see your screen or do things on your computer.
- The chat isn't saved on your computer. He forgets it when you close the window.

To change who he is in the chat, edit `personality.txt`, then open the chat again.

## Start and stop

To stop him, right-click him and choose Quit. To start him again, run `npm start` in this folder.

## Change what he says

Open `lines.txt`. One line is one thing he can say.
The name he calls you is at the top. You can also teach him new apps and websites there.

## What he can see

- Where the mouse is, and how long ago you last used the mouse or keyboard. Not which keys you press.
- The title of the window in front, to pick a comment and to stay quiet during calls. He never saves it.
  Turn this off with "Comment on the app I'm using" in his menu. Then he can't tell when you're in a call.

Only the chat uses the internet. His settings and your reminders are in `%APPDATA%\Teddy\settings.json`.

## Good to know

- He doesn't show up in screenshots or screen sharing. To change that, untick
  "Invisible in screen sharing and screenshots" in his menu.
- Task Manager calls him "Electron". That's the free toolkit he is built with.
- If something goes wrong, he notes it in `%APPDATA%\Teddy\errors.log`.

## Remove him

1. In his menu, untick "Start when I sign in to Windows", then choose Quit.
2. Delete this folder, and the folder `%APPDATA%\Teddy`.

## The files

- `lines.txt`: everything he says
- `assets/`: his icon and the picture above
- `main.js`: his brain (when he talks, naps and reminds)
- `claude.js`: how he chats through Claude Code
- `personality.txt`: who he is when he chats
- `ui/`: his body (the drawing, how he moves, the speech bubble, the chat and the reminder form)
- `preload.js`: the small bridge between the two
