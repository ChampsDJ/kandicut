# Roadmap

Where the app is going. Nothing on this page exists yet: the
[README](../README.md) describes the app as it is today, and the
[changelog](CHANGELOG.md) what each version changed. Plans can change.

**The goal:** one app that records a live stream, or downloads a video, and
chops it into sets. It should work as well for a festival weekend as for a
monthly show. And it should look and feel like an app you'd be happy to open.

**What's next:** the app does what it should, and updates itself. 4.0 is about how it looks and feels, and it's being built now.

Each version waits for feedback on the one before it.

## 4.0: A Real App

The next big one. In 3.10, everything under the header still looks and acts like a web page: boxes
under each other, a page that scrolls, forms with a Save button. Version 4.0 is a new design
for all of it.

**It stays:** the window's bar with the logo, the rainbow, the colors, and one app for Windows, macOS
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
- A normal arrow over buttons, no text that gets selected by accident, and resizing without jumps.
- ~~Progress on the taskbar.~~ Done.
- It opens where you left off, with the window as you had it.

**Personality**

- The beads are more than decoration: they show what's recording, how far an export is, and which
  set is which.
- Its own icons, sliders, switches and empty screens, all in the same style.
- Short, quick movement that shows what changed, and none on things you do a hundred times.

**Signed**

- Look into signing, so Windows and macOS warn less about the download.

**How we get there**

1. ~~Pictures of a few different directions first, to choose from.~~ Done: the tabs move to a rail on the left.
2. ~~The chosen one worked out in every screen, and at every window size.~~ Done.
3. Built, with test builds in between. All of these have a first version now:

| Part | Where it is |
| --- | --- |
| The rail, Cut Sets | tried once, and everything from that round is fixed |
| Source, Files | tried twice, and everything from that is fixed; also recorded real Twitch and YouTube streams |
| Settings, Open Video, Export, Make a Clip, small windows | built, tried by hand with good and bad input, and everything from that is fixed; still to be tried by the people who use it |

4. Trying them one by one, and changing what isn't right yet.
5. The tutorials and all their pictures again.
6. Still open: signing, and the downloads that end with 3.10 (Intel Macs, Linux on ARM).
7. The release, once it all feels right.

## Ideas, Not Planned Yet

- Ready-made presets for big festivals: every stage with its stream, the set times and the time zone filled in, so you only press
  **Start Capture**.
- Record a live stream from its start. yt-dlp calls that experimental.
- The artist's name on the picture of a clip.

Not planned: streams with copy protection (DRM).

Want one of these, or something else?
[Open an issue](https://github.com/ChampsDJ/kandicut/issues).

Only record what you're allowed to: the sites have their own rules, and the music
and video belong to the people who made them.
