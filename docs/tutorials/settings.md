# Settings, Presets and Colors

**Settings**, at the bottom left, opens over the screen you're on.

![Settings](../images/settings.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Sections** | Everything there is to set. |
| 2 | **Presets** | Every show you have settings for. **Use** switches to it, ✕ deletes it. *Any Show* always stays. |
| 3 | **New Preset** | Asks for a name, a stream and folders, and starts a new one. |
| 4 | **Close** | Or press Esc. |

There's no button to save: everything is saved right away. A folder or file name is saved when you leave its box or press Enter.

## Presets

A preset is everything that belongs to one show: its streams, folders, file names, format, extras and watch list.
Switch shows with the button at the bottom left, under Settings.

**+ New Preset** asks for a name, the stream's link and the folders. It starts with the
folders you use now and warns you about that, so two shows don't end up together by
accident. Everything else starts plain.

*Any Show* comes with KandiCUT: you start on it, it's always on top, and it can't be deleted. It names sets
like `Artist - Event.mp4`. It never saves a stream's link, so its frame starts empty each time. For a show you record more often, make a
preset: that one keeps its links.

## Folders

- **Recordings Folder:** where whole streams are saved. Files and Cut Sets read from it.
- **Exports Folder:** where finished sets go, exactly. Leave it empty to keep them with
  the recordings. In a folder that MEGA or Dropbox syncs, they upload on their own.
- **Browse…** picks a folder. You can also type a full path, like `D:\Recordings` or
  `~/Movies/KandiCUT`.

KandiCUT asks for both the first time you start it.

## File Names

A set's name follows the pattern of the preset you're using, unless you typed one yourself.

| Write | Get |
| --- | --- |
| `{artist}`, `{event}` | the names as you typed them |
| `{artist_slug}`, `{event_slug}` | in small letters with underscores: `Marlow's` gives `marlows`, `J.A.R.` gives `jar` |
| `{number}` | only the event's number: `51` for `Vol 51` |

## Look

![Settings → Look](../images/colors.png)

Dark and light, and six more: Ocean, Forest, Cocoa, Berry, Sky and Peach. Click one and
the whole app changes right away.

**Display Size** makes everything under the menu bar a step smaller or larger. **Open Where I Left Off** starts KandiCUT on the
screen you closed it on.

## Notifications

A message in KandiCUT when a recording starts, drops, ends or fails. If you're in another window, KandiCUT's icon blinks until you
look, and the message waits for you. **Try One** shows you what it looks like: go to another window within a few seconds to see the icon blink.

## Updates

**Look Every Hour** looks for a new version of KandiCUT when it starts and every hour. That's all it does by itself:
nothing is downloaded or installed before you press **Update**. **Check for Updates** looks right away.
[Install and Update](install.md#update) has the rest.

### Get Fixes

Twitch and YouTube change something now and then, and recording stops working until streamlink or yt-dlp catches
up. Those two fetch the videos for KandiCUT. **Get Fixes** gets their newest versions, and that of
ffmpeg, which cuts and converts, so you don't have to wait for the next KandiCUT.

- They come from the makers' own pages (github.com, pypi.org, and ffmpeg.martin-riedl.de for a Mac's ffmpeg), are compared with their published checksums, and have to start on your
  computer before they're used. If anything is wrong, the old ones stay.
- A new ffmpeg also has to finish a short test export first. It's a large download: up to 200 MB on Windows.
- They're kept with your settings. **Undo Fixes** goes back to the ones that came with the app.
- KandiCUT only looks when you click. When streamlink or yt-dlp may be too old for something, the button is in that message too.

## All Settings

| Setting | Default |
| --- | --- |
| Recordings Folder | Windows: `Videos\KandiCUT`, macOS: `~/Movies/KandiCUT`, Linux: `~/Videos/KandiCUT` |
| Exports Folder | empty (sets go with the recordings) |
| Quality (one for channels, one for YouTube and finished videos) | Best |
| Check Every | 30 s (from 5 s, or 30 s on YouTube, to an hour) |
| Convert to .mp4 | off |
| Capture File Name | `{event}` (`.ts` is added) |
| Set File Name | `{artist} - {event}.mp4` |
| Format | Original |
| Extras | Artist and Event |
| Watch List | empty |
| Notifications | on |
| Updates | look every hour |
| Colors | Dark |
| Display Size | Normal |
| Open Where I Left Off | on |

All but the notifications, updates and look belong to the preset you're using.

They're saved in `config.json` ([where](install.md#by-hand)).

Next: [Troubleshooting](troubleshooting.md)
