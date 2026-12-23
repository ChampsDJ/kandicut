# Roadmap

Where the app is going. Nothing on this page exists yet: the
[README](README.md) describes the app as it is today, and the
[changelog](CHANGELOG.md) what each version changed. Plans can change.

**The goal:** one app that records a live stream, or downloads a video, and
chops it into sets. It should work as well for a festival weekend as for a
monthly show. MNL becomes a preset you pick, not something built into the code.

## 3.0: any show, not just MNL

| Today | 3.0 |
| --- | --- |
| Vol # (a number) | **Event name**: any text, like `MNL 51` or `Festival Day 2` |
| File names with `EDCMNL` and `edc_discord_music_night_live` in them | `{event}` and `{artist} - {event}`, still editable in Settings |
| Finds or makes the matching Vol folder in the Sets Folder | You pick an **Exports Folder** and sets go exactly there. It can be changed for each export |
| The MNL channel is filled in | Empty. Any link the app's tools support works |
| Always listens for the 3150 Hz ding | An optional **set-change sound**, off unless a preset uses it |
| The Episode Page tab is always there | Only shown by the MNL preset |
| "DJ", "Vol" and "MEGA" in the app | "Artist", "Event" and "Exports Folder" |

- **Presets** keep a channel, folders, file names and set-change sound together,
  so switching shows is one choice. The first time 3.0 starts, your current
  settings become the MNL preset.
- **A new name, icon and logo.** Settings, saved sets and drafts move over on
  their own.
- **Fix:** with another Capture File Name in Settings, parts of the app still
  look for `EDCMNL-`.

It's 3.0 and not 2.1 because it changes things people rely on: the folder
matching goes, and the defaults and the name change.

## 3.1: YouTube and downloads

- **yt-dlp** joins streamlink and ffmpeg inside the app.
- **Record a YouTube live**, from now or from the start of the stream. yt-dlp
  calls recording from the start experimental.
- **Download a finished video**, then cut it like a recording.
- **Quality:** choose from what the stream or video offers. *Best* stays the
  default.
- **Update the tools from the app.** Sites change often and break these tools, so
  a fix shouldn't have to wait for a new version of the app.
- YouTube needs a JavaScript runtime next to yt-dlp. Whether the Node.js that's
  already in the app will do has to be tried first.

**What it could cover** (checked 2026-12-22):

| Tool | Best at | Sites |
| --- | --- | --- |
| [streamlink](https://streamlink.github.io/plugins.html) | live streams | about 135 site plugins, such as Twitch, YouTube, Kick, Vimeo, Dailymotion, Facebook, TikTok and many TV channels, plus direct stream links |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) | finished videos, and YouTube lives | a list of about 1,700 entries (many sites have several), such as YouTube, Twitch, Kick, SoundCloud, Mixcloud, Bandcamp, Vimeo, Instagram and Facebook |

Being on a list doesn't mean it works today: both projects say sites break. The
plan is to test Twitch and YouTube for every release, and let you try any other
link. Not planned: streams with copy protection (DRM).

## 3.2: export formats

Exporting without re-encoding stays the default: it's fast and keeps the
original quality. For everything else, the export page gets choices that each say
what they're for, how big the file gets and how long it takes:

| Choice | For |
| --- | --- |
| **Original** (default) | the same quality, in seconds |
| **H.264 .mp4** | plays everywhere |
| **H.265 or AV1** | smaller files, for newer devices |
| **ProRes or DNxHR .mov** | editing in a video editor; very large |
| **Audio only** | MP3, AAC, Opus, FLAC or WAV |
| **Custom** | your own ffmpeg options, for anything else the bundled ffmpeg can do |

- Resolution, frame rate, and quality or file size.
- The graphics card (NVIDIA, AMD, Intel or Apple) when there is one, which is
  much faster.
- **Exact cuts**, for the exports that re-encode.
- Your choices can be saved in a preset.

The bundled ffmpeg has more than 200 encoders. A list of all of them would help
nobody, so the common ones get explanations and *Custom* reaches the rest.

## 3.3: festivals

- **Paste the set times** and get the cuts. The app knows when the recording
  started, so no set-change sound is needed.
- **Record several stages at once.**
- **Carry on after an interruption:** if the stream drops, wait for it, record on,
  and join the parts.
- **Start and stop at set times**, for overnight and other time zones.
- **A warning before the disk is full**, with how many hours still fit.

## Ideas, not planned yet

- Cut a video that's already on your computer.
- Artist, event and cover image saved inside the exported files.
- A watch list: record these channels whenever they go live.
- A notification when a recording starts, stops or fails.
- Short clips, also upright for phones.
- One file with chapters, instead of a file per set.
- The same loudness for every set.

Want one of these, or something else?
[Open an issue](https://github.com/ChampsDJ/mnl-vods/issues).

Only record what you're allowed to: the sites have their own rules, and the music
and video belong to the people who made them.
