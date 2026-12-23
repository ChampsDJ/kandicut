# Roadmap

Where the app is going. Nothing on this page exists yet: the
[README](README.md) describes the app as it is today, and the
[changelog](CHANGELOG.md) what each version changed. Plans can change.

**The goal:** one app that records a live stream, or downloads a video, and
chops it into sets. It should work as well for a festival weekend as for a
monthly show. And it should look and feel like an app you'd be happy to open.

**What's next:** 3.3 finishes what the app can do, and 4.0 is about how it looks and feels.

Each version waits for feedback on the one before it.

## 3.3: Exports and Festivals

### Export Formats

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

### Festivals

- **Paste the set times** and get the cuts, with the artists' names. The app knows when the
  recording started.
- **Start and stop at set times**, for overnight and other time zones.
- **A warning before the disk is full**, with how many hours still fit.

Together they make one evening's work: paste the lineup of every stage, let it record, and
export each set in the format you need.

## 4.0: A Real App

The next big one. Today everything under the header still looks and acts like a web page: boxes
under each other, a page that scrolls, forms with a Save button. Version 4.0 is a new design
for all of it.

**It stays:** the header with its beads, the rainbow, the colors, and one app for Windows, macOS
and Linux. It doesn't need another language: Discord and the
[Spotify app](https://engineering.atspotify.com/2021/4/building-the-future-of-our-desktop-apps)
are made with web technology too. The difference is in the design.

**A workspace, not a page**

- Every screen fills the window, and nothing scrolls except lists. What you need is always in
  the same place.
- You drag the lines between the panels to make them larger, and the app remembers it. In a small
  window, panels fold away instead of piling up under each other.
- Each screen gets a shape that fits its job:

| Screen | Becomes |
| --- | --- |
| **Capture** | a control room: a large tile for every stage, with what it's doing at a glance |
| **Cut Sets** | an editor: the video and the sets on top, and the bead timeline over the whole width below, always in view |
| **Files** | a library: recordings and sets with a picture, their show and their length |
| **Settings** | a panel over the app, in sections, where a change works right away |

**Calm, with one thing that stands out**

- One main button per screen. Everything else is quieter, and what you rarely need is out of sight.
- Fewer boxes, lines and explanations. A screen that needs a paragraph isn't clear enough.
- Smaller, steadier text and spacing, the same everywhere.

**It acts like an app**

- Right-click menus, double-click to open, dragging a video in, selecting several with Shift and Ctrl.
- Undo for everything you do to a set.
- A normal arrow over buttons, no text that gets selected by accident, and resizing without jumps.
- Notifications from your system when a recording starts, stops or fails, and progress on the taskbar.
- It opens where you left off, with the window as you had it.

**Personality**

- The beads are more than decoration: they show what's recording, how far an export is, and which
  set is which.
- Its own icons, sliders, switches and empty screens, all in the same style.
- Short, quick movement that shows what changed, and none on things you do a hundred times.

**How we get there**

1. Pictures of a few different directions first, to choose from. No code yet.
2. The chosen one worked out in every screen, and at every window size.
3. Built screen by screen, starting with Cut Sets, with a test build after each one.
4. The release, once every screen is done.

## Ideas, Not Planned Yet

- Record a live stream from its start. yt-dlp calls that experimental.
- Update streamlink and yt-dlp from the app, so a fix doesn't have to wait for a new version.
- Cut a video that's already on your computer.
- Artist, event and cover image saved inside the exported files.
- A watch list: record these channels whenever they go live.
- Short clips, also upright for phones.
- One file with chapters, instead of a file per set.
- The same loudness for every set.

Not planned: streams with copy protection (DRM).

Want one of these, or something else?
[Open an issue](https://github.com/ChampsDJ/kandicut/issues).

Only record what you're allowed to: the sites have their own rules, and the music
and video belong to the people who made them.
