# Settings, Presets and Colors

![Settings → Presets and Folders](../docs/images/settings-folders.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Recordings Folder** | Where captures (`.ts` and `.mp4`) are saved. Files and Cut Sets read from here. |
| 2 | **Exports Folder** | Where exported sets go, exactly. In a folder that MEGA or Dropbox syncs, they upload on their own. |
| 3 | **Preset in Use** | Which show you work on. Switches all its settings at once. |
| 4 | **Presets** | Every show you have settings for. **Use** switches to it, ✕ deletes it. *Any Show* is the default and always stays. |
| 5 | **New Preset** | Asks for a name, a stream and folders, and starts a new one. |
| 6 | **Browse…** | Pick a folder instead of typing it. |

Press **Save Settings** at the bottom when you're done.

## Folders

- **Recordings Folder:** where captures are saved. Files and Cut Sets read from it.
- **Exports Folder:** where finished sets go, exactly. Leave it empty to keep them with
  the recordings. In a folder that MEGA or Dropbox syncs, they upload on their own.
- **Browse…** picks a folder. You can also type a full path, like `D:\Recordings` or
  `~/Movies/KandiCUT`.

The app asks for both the first time you start it.

## Presets

A preset is everything that belongs to one show: its streams, folders and file names.
Settings opens with the gear at the top right. Switch shows with the **Preset** menu next to it. **Save Settings** saves in the
preset you're using.

**+ New Preset** asks for a name, the stream's link and the folders. It starts with the
folders you use now and warns you about that, so two shows don't end up together by
accident. Everything else starts plain.

*Any Show* comes with the app: you start on it, it's always on top, and it can't be deleted. It names sets
like `Artist - Event.mp4`. It never saves a stream's link, so its boxes start empty each time. For a show you record more often, make a
preset: that one keeps its link.

## Colors & Layout

![Colors](../docs/images/colors.png)

Dark and light, and six more: Ocean, Forest, Cocoa, Berry, Sky and Peach. Click one and
the whole app changes right away. It's the same for every preset.

**Display Size** below them makes everything a step smaller or larger.

## Notifications

A message in KandiCUT when a recording starts, drops, ends or fails. If you're in another window, KandiCUT's icon blinks until you
look, and the message waits for you. **Try One** shows you what it looks like: go to another window within a few seconds to see the icon blink.

## KandiCUT Updates

**Every Hour** looks for a new version of the app when it starts and every hour. That's all it does by itself:
nothing is downloaded or installed before you press **Update**. **Check for Updates** looks right away.
[Install and Update](install.md#update) has the rest.

On a Mac with an Intel processor and on Linux on ARM, 3.10.1 is the last version, so these two aren't there. **Get Fixes** is, and keeps working.

### Get Fixes

Twitch and YouTube change something now and then, and recording stops working until streamlink or yt-dlp catches
up. Those two fetch the videos for KandiCUT. **Get Fixes** gets their newest versions, and that of
ffmpeg, which cuts and converts, so you don't have to wait for the next KandiCUT.

- They come from the makers' own pages (github.com, pypi.org, and ffmpeg.martin-riedl.de for a Mac's ffmpeg), are compared with their published checksums, and have to start on your
  computer before they're used. If anything is wrong, the old ones stay.
- A new ffmpeg also has to finish a short test export first. It's a large download: up to 200 MB on Windows.
- They're kept with your settings. **Undo Fixes** goes back to the ones that came with the app.
- The app only looks when you click.

## File Names

A set's name follows the pattern of the preset you're using, unless you typed one yourself.

| Write | Get |
| --- | --- |
| `{artist}`, `{event}` | the names as you typed them |
| `{artist_slug}`, `{event_slug}` | in small letters with underscores: `Marlow's` gives `marlows`, `J.A.R.` gives `jar` |
| `{number}` | only the event's number: `51` for `Vol 51` |

## All Settings

| Setting | Default |
| --- | --- |
| Recordings Folder | Windows: `Videos\KandiCUT`, macOS: `~/Movies/KandiCUT`, Linux: `~/Videos/KandiCUT` |
| Exports Folder | empty (sets go with the recordings) |
| Stream Link | empty |
| Quality (one for channels, one for YouTube and finished videos) | Best |
| Retry Every | 30 s (at most an hour) |
| Convert to .mp4 when it ends | on |
| Capture File Name | `{event}` (`.ts` is added) |
| Set File Name | `{artist} - {event}.mp4` |
| Extras | Artist and Event |
| Watch List | empty |
| Notifications | on |
| KandiCUT Updates | look every hour |
| Colors | Dark |
| Display Size | Normal |

All but the notifications, updates, colors and display size belong to the preset you're using.

They're saved in `config.json` ([where](install.md#update)).

Next: [Record a Stream](capture.md)
