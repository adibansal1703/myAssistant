# Teddy

A small teddy bear who lives on your desktop. Everything he does stays on this computer.

## Being with him

| Do this | He does this |
|---|---|
| Click him | Hops, giggles and says something |
| Stroke his head with the mouse | Pushes up his sunglasses, holds his cheeks and wiggles his feet |
| Drag him | Moves. Drop him near the taskbar and he sits on it |
| Right-click him | Shows his menu: reminders, nap and settings |
| Press Ctrl+Alt+T | Hides, or comes back |

He naps when you're away for 4 minutes. If he is hidden when a reminder is due, he comes back to tell you.

## Start and stop

He starts when you sign in to Windows. You can turn that off in his right-click menu.
To stop him, right-click him and choose Quit. To start him again, double-click **Teddy** in this folder.

## Change what he says

Open `lines.txt`, or choose "Change what he says" in his menu. One line is one thing he can say.
Your name is at the top. You can also teach him new apps and websites there.

## What he can see

- Where the mouse is, and how long ago you last used the mouse or keyboard. Not which keys you press.
- The title of the window in front, to pick a comment and to stay quiet during calls. He never saves it.
  Turn this off with "Comment on the app I'm using" in his menu. Then he can't tell when you're in a call.

He never connects to the internet. His settings and your reminders are in `%APPDATA%\Teddy\settings.json`.

## Good to know

- He doesn't show up in screenshots or screen sharing. To change that, untick
  "Invisible in screen sharing and screenshots" in his menu.
- Task Manager calls him "Electron". That's the free toolkit he is built with.
- If something goes wrong, he notes it in `%APPDATA%\Teddy\errors.log`.

## Remove him

1. In his menu, untick "Start when I sign in to Windows", then choose Quit.
2. Delete this folder, and the folder `%APPDATA%\Teddy`.

## The files

- `plush-bear-look/` and `cat-look/`: the brown bear with glasses, and the grey cat. To bring one back, quit Teddy
  and copy what's in its folder over this one.
- `old-look/` and `old-look-2/`: his two earlier looks, in case you want one back. Safe to delete.
- `lines.txt`: everything he says
- `main.js`: his brain (when he talks, naps and reminds)
- `ui/`: his body (the drawing, how he moves, the speech bubble and the reminder form)
- `preload.js`: the small bridge between the two
