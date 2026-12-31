# Changelog

What changed in each version of KandiCUT, newest first. (Before 3.0 it had another name.) The same notes are on
the [Releases page](https://github.com/ChampsDJ/kandicut/releases).

Versions are like `3.2`: the first number is a big step, the second adds features. One that
only fixes things gets a third, like `3.2.1`. (Up to 3.1 there was always a third.) Versions 0.1.0 to 0.5.0 were
tagged afterward from the commit history, so `package.json` still says
`0.1.0` in those.

## [4.1] - 2026-12-30

*Not released yet.*

**Add-ons are back: five festivals, with their years, their flyers and thousands of past sets.**

### New

- **Settings → Add-Ons:** press **Get** next to a festival and restart, and its page is there. They're downloads of their own, so KandiCUT itself doesn't get larger. You can also add one from a file, turn it off, or take it out. [Add-Ons](https://github.com/ChampsDJ/kandicut/blob/v4.1/docs/tutorials/add-ons.md) has how to make your own.
- **Five festival add-ons,** each with a page that goes through the years. Click a set to download it, or choose as many as you like in *All Sets*. [The Festival Add-Ons](https://github.com/ChampsDJ/kandicut/blob/v4.1/docs/tutorials/festival-add-ons.md) shows them all.
  - **EDC, Under the Electric Sky:** 18 places since 1997, on the wings of an owl.
  - **Ultra, United We Dance:** 21 places around the world since 1999.
  - **Coachella, Returning to the Desert:** every year since 1999 on the big wheel.
  - **Tomorrowland, The People of Tomorrow:** 7 editions since 2010, in a storybook.
  - **Luminosity, Trance at Heart:** three events since 2012, one DJ through all the years, and what's still on Twitch.
- **Don't see your festival? Just ask!** Tell us which festival or show you'd like an add-on for: **Settings → Add-Ons → Ask for an Add-On**, or [on GitHub](https://github.com/ChampsDJ/kandicut/issues/new?title=Add-On%20Idea).
- Your own add-on's page can have an icon of its own.
- **Start All** (or **Schedule All**) in Source, when several streams are ready.
- **Live Stream From: Its Start,** for YouTube: also gets what was streamed before you came. This is experimental in yt-dlp, so it may not always work.
- **Jobs says more:** the quality, how much of the file is there, how far it is in percent, and what a waiting job waits for. **Cancel All** stops everything at once.
- **Several downloads at once,** for add-ons: one question about the quality, then one after the other with 10 seconds in between. If the site wants a break, KandiCUT waits, longer each time, and goes on by itself.
- **Name on the Picture:** the artist's name on a clip, at the top or the bottom.

### Changed

- The progress bar has all the colors of the rainbow.
- **Easier on YouTube,** so it doesn't block you: one question at a time with pauses, and none while it wants a break. The watch list looks at YouTube channels every 5 minutes, and *Check Every* is at least 30 seconds there.
- Settings are saved right away, also the folders and file names, and KandiCUT says so. There's no **Save Settings** anymore.

### Fixed

- A capture that's waiting or scheduled no longer ends when YouTube wants a break. It goes on waiting.
- Pressing Stop twice quickly could leave a question that did nothing.

## [4.0.2] - 2026-12-29

### Fixed

- A very long event name no longer holds the app up for a moment.

## [4.0.1] - 2026-12-29

**Harder to break.** KandiCUT was attacked on purpose, and what got through is closed.

### Fixed

- One odd answer from streamlink or yt-dlp could stop the whole app, and every recording with it.
- A tool that floods its log no longer holds the app up.
- An export or clip never replaces its own recording, also when the Exports Folder is a link to the Recordings Folder.
- The commands you can copy never run anything out of a set's name when you paste them in Command Prompt.
- Your own ffmpeg options can't read or write other files anymore, however they're written.
- Damaged settings, set lists or lists of recordings no longer keep the app or a tab from working.
- A download that's much larger than it should be is stopped.
- An add-on with files that can't be saved here says so, and file names that Windows keeps for itself are all avoided.

## [4.0] - 2026-12-29

**A new design, for an app instead of a page.**

### New

- The tabs are a rail on the left, with their own icons. Settings and the preset are at the bottom of it.
- **Cut Sets** is an editor that fills the window: the video, the sets next to it, and the timeline over the whole width. Only the list of sets scrolls.
- The timelines show the real waveform of the sound, in the color of each set. Videos from before are read once more for it.
- The playhead is a red bead you can drag. The mouse wheel zooms.
- Drag the lines between the panels to make them larger. The app remembers it, and a double-click brings the usual size back.
- Drop a video anywhere on the window to open it.
- With no video open, **Cut Sets** shows your newest recordings, each with a picture out of the video.
- Right-click a set (also on the timeline), a recording or an exported file for what you can do with it.
- The playhead holds on to the start and end of your sets, and the timeline comes along when you drag it past the edge.
- **Source** has a frame for every stream. While it's recorded, the frame shows the whole picture of the stream, about one a minute, and how much of it arrives. One stream gets nearly the whole window, two are side by side.
- Every frame has its own name, **Start Capture**, **Stop Capture** and **Schedule**. **Stop All** is there when several run.
- **Multi-Stream Event** is for the stages of one event: type the event name once, and it goes in front of every stage name.
- **Convert to .mp4** and **Check Every** are in each stream's frame. Streams of one event are next to each other, and together under **Saves To**.
- **Select All** in **Files**, also with Ctrl+A. With a search it takes what was found.
- A video from another disk has to be copied before it can be cut. When you close it, KandiCUT offers to delete that copy. Your original and your sets stay.
- A warning when the disk with your recordings is 95% full.
- Paste a link anywhere on **Source** to add a stream. It picks streamlink or yt-dlp by itself. Every stream has its own quality.
- **Files** is a library: a picture out of every video, its length and its sets, and tabs for recordings, exported sets and clips, with a search. Double-click a recording to cut it.
- **Settings** and **Open Video** are windows over the screen you're on. Settings asks before it closes with changes you didn't save.
- **Export** shows every set, the format, the folder and the size before it starts, and you can still change them there.
- **Make a Clip** shows the whole picture with a frame that you drag to the part you want.
- KandiCUT's icon on the taskbar (on a Mac in the Dock) shows how far exports, converts and downloads are, all of them together.
- A finished YouTube video asks in which size you want it, with the sizes that video has and about how large each file gets.
- An update that's downloaded is installed when you close KandiCUT, and the next start is the new version. It's still tried first, and if it doesn't work here, the old one stays.
  A downloaded update also survives turning the computer off. (This starts with the update after 4.0.)
- **Get Fixes** is in the message when streamlink or yt-dlp may be too old for what Twitch or YouTube changed. A stream that's still waiting goes on with the newer one by itself.
- While a stream waits, its frame says so when streamlink or yt-dlp can't look whether it's live, and why.
- The tutorials are new, with all their pictures, and there are two more: [Your First Show](https://github.com/ChampsDJ/kandicut/blob/v4.0/docs/tutorials/first-show.md) and [Record a Festival](https://github.com/ChampsDJ/kandicut/blob/v4.0/docs/tutorials/festival.md).
- KandiCUT opens on the screen you left. You can turn that off in Settings → **Look**.

### Changed

- **Report a Problem** is a window in the app, with an email, a GitHub issue, and your versions to copy. It no longer opens another program by itself.
- **Display Size** no longer changes the menu bar, the logo and the window's buttons.
- The Jobs drawer closes by itself when nothing is left to do, and the bar says how it went, like *2 jobs finished · 1 job canceled*.
- Files you delete go to the Recycle Bin or Trash. **Delete Forever** in the same question skips it.
- New presets no longer convert recordings to .mp4 by themselves. Turn it on in the stream's frame, or do it later in **Files**.
- **One File With Chapters** is gone. The tracklist is still there.
- Twitch is only recorded with streamlink, and YouTube with yt-dlp. For other sites you can still choose.
- Times on the timeline are always written in full, like `01:05:00`.
- Messages are at the top of the window, away from the buttons. The same one isn't shown twice, and it goes away once you did what it asks.
- A link works without `https://`, and a time without the colons: `011000` is `01:10:00`.
- Double-click a .ts in **Files** and KandiCUT offers to convert it, or opens the .mp4 that's there already.

### Upgrade notes

- There are three downloads now: Windows, Macs with Apple Silicon, and Linux. On a Mac with an Intel processor and on Linux on ARM, [3.10.1](https://github.com/ChampsDJ/kandicut/releases/tag/v3.10.1) is the last version, and it keeps working.
- Only if you run a copy from Git: `start.cmd` and `start.sh` are in `scripts` now. Run `npm run shortcut` again to make a new desktop shortcut.

### Fixed

- Opening a very large video sat at 100% for minutes. It's ready sooner now, and says *Finishing…* while the file is closed.
- A set that ends before it starts stopped the export only after you confirmed it. Now KandiCUT takes you to that set first.
- After a stream dropped, **Files** showed the wrong length for its .ts.
- The timeline and the video keep up when you drag through a long recording.
- Some Twitch streams arrive in another format. After a drop in one of those, converting lost everything that came later. Now all of it is there, and **Files** shows the right length.
- Pictures in **Files** no longer hold up the rest of the page.
- Play showed Pause while nothing was playing.
- A video without sound no longer says that reading its sound failed.
- A message about something in a window is no longer dark behind that window.
- Making a clip again under a name with characters like `?` or `:` asks before it replaces the first one.
- **Make a Clip** shows its choices next to the picture in a small window too, and **Settings** no longer scrolls sideways there.
- What's wrong with a folder or a damaged video is said in plain words.

## [3.10.1] - 2026-12-28

**A recording that dropped can be converted again.**

### Fixed

- After a stream dropped and came back, converting the recording to .mp4 or cutting it could fail on a damaged piece of sound. KandiCUT now
  leaves out only that piece. The recording itself was always complete: convert it again from **Files**.

### Upgrade notes

- This is now the last version for Macs with an Intel processor and for Linux on ARM. KandiCUT doesn't look for new versions there, so download
  this one yourself.

## [3.10] - 2026-12-26

**Fewer words, fewer bugs, and tools that all stay up to date.**

### New

- **Get Fixes** in Settings also gets a newer ffmpeg, once there is one. It has to finish a test export before it's used.

### Changed

- Fewer explanations on Source, in Cut Sets and in the windows. What a button or box already says isn't said twice. The [tutorials](https://github.com/ChampsDJ/kandicut/tree/v3.10/tutorials) have the details.
- This is the last version for Macs with an Intel processor and for Linux on ARM. It keeps working, and no longer looks for new versions there. **Get Fixes** in
  Settings still gets newer versions of streamlink, yt-dlp and ffmpeg.
- **Help → Tutorials** opens the tutorials of the version you have, also when there are newer ones.
- A download can take as long as it needs on a slow line. It only gives up when nothing comes in for a minute.

### Fixed

- In **Cut Sets**, clicking a button right after typing a time or a file name took what you typed, but not always the click.
- If you closed a video before its sets were read, after changing the format with no video open, its saved sets could be lost.
- With no video open, the arrow keys no longer move the time, and I and O say that you have to choose a video first. Closing a video sets the time back to zero.
- Holding down N, C, I, O or Space does it once.
- Text you select in a capture's log stays selected while it records.
- A clip without a file name gets the usual one.
- If the tracklist can't be copied, it stays on the screen so you can copy it yourself.
- On a Mac, the hints on the Undo and Redo buttons have the Mac's keys.
- A virus scanner that looks at a new download at the wrong moment no longer makes an update or **Get Fixes** fail.
- Your own ffmpeg options (*Custom*) can't point x264 or x265 to other files in two more ways.
- On Linux, KandiCUT sometimes left its folder as it was when it should have tidied it, because one of its tools was starting at that moment.

## [3.9.1] - 2026-12-25

**New downloads come with a tidy folder.**

### Changed

- On Windows and Linux, a new download is tidy from the start, so KandiCUT no longer has to move its files and restart the first time you open it.

### Upgrade notes

- 3.8.1 and 3.9 update by themselves, as usual. **3.8 and older on Windows and Linux can't update to this version:** they say the download isn't what it
  should be, and keep working. [Update by hand](https://github.com/ChampsDJ/kandicut/blob/v3.10/tutorials/install.md#by-hand) once, and after that it goes by itself again.
  Your settings, recordings and sets stay as they are.

## [3.9] - 2026-12-25

**A tidy folder, on Windows and Linux.**

### Changed

- KandiCUT's folder is tidy now on Windows and Linux: only the program you open and your add-ons, with everything else in `app`. It moves its own
  files the first time you open this version, and opens again by itself. Shortcuts, settings, recordings and sets stay as they are.
- If you have files of your own in KandiCUT's folder, nothing moves until you put them somewhere else.

## [3.8.1] - 2026-12-25

**Cut Sets starts empty, and its buttons say what they need.**

### Changed

- **Cut Sets** no longer opens a video by itself. It starts empty, and you choose one there or with **Open in Cutter** on Files.
- The app can now update to a version with a tidier folder: only the program you open and your add-ons, with everything else in a folder of its own.
  That's for later. Nothing moves yet.

### Fixed

- Without a video open, **Paste Set Times** said that the video was still being read. It and the other buttons on Cut Sets now say
  that no video is open, and where to choose one. **Play** is faded then.
- On Windows, the splash screen could say *Process has exited* when KandiCUT closed at the moment it was being opened.

## [3.8] - 2026-12-25

**A smaller KandiCUT, and updates that say so when they worked.**

### Changed

- KandiCUT takes about 70 MB less room on Windows, and a little less on Linux. Parts of Electron that it never used are gone: 50 languages, and on
  Windows a graphics part. Dates and times still look the way you're used to: the American way in the US, day first and 24 hours elsewhere.

### Fixed

- After an update, KandiCUT could say *The update to 3.7 didn't work, so you still have 3.7*. It had worked: only the old version couldn't be
  deleted yet, because a program was still using it. Now that isn't reported as a failure, and the old version is deleted later.
- On some Linux systems, KandiCUT 3.7 closed and didn't open again when it had to restart.

## [3.7] - 2026-12-25

**KandiCUT shows a splash screen as soon as you open it.**

### New

- **A splash screen on Windows,** right after the click: the logo, a string of beads that lights up, and a line that says KandiCUT is loading.
  Before, nothing showed for many seconds when the app was on a hard disk. It has the colors of your theme.

### Changed

- On Windows, `KandiCUT.exe` is now a small program that shows the splash screen and starts the app, `KandiCUT-app.exe` next to it. Keep opening
  `KandiCUT.exe`: your shortcuts stay as they are.

### Fixed

- Clicking the string or the small bead between two tabs opened a tab. Now only the tabs themselves do.

## [3.6.3] - 2026-12-25

**Nothing new is missed when you skip a version, and add-ons are out of sight for now.**

### Changed

- **Settings → Add-Ons** is hidden until there are add-ons for everybody. One you already have keeps working.
- The update window lists what's new in every version since yours, not only in the newest. **What's New** also has the versions the one you
  have builds on.

### Fixed

- The watch list said *Recording* about a channel whose capture was still waiting for the stream, or scheduled for later. Now it says so.
- **About KandiCUT** opened with a thick frame around its first link.

## [3.6.2] - 2026-12-25

**Updates are more patient with a slow connection.**

### Fixed

- Looking for updates and getting them could fail on a slow internet connection, because KandiCUT only waited a quarter of a second for each
  address of a site. Now it waits a full second.

## [3.6.1] - 2026-12-25

**Clicks don't miss anymore when the Jobs bar changes, and a slow start can't open a video without its sets.**

### Fixed

- With the Jobs bar open, the page above it moved whenever a job ended or a video's sound was analyzed. A click at that moment could miss, like
  on **Save Settings**, or land on **Clear Finished**. An open Jobs bar now keeps its height, and only grows for a job you start.
- Opening a video in the very first moment after a slow start could leave Cut Sets on *Loading…*, without your saved sets. Now the list of files
  only shows once KandiCUT is ready.

## [3.6] - 2026-12-25

**Add-ons from Settings, and notifications inside KandiCUT.**

### New

- **Settings → Add-Ons:** add one from a .zip or a folder, turn it off, or remove it. No more looking for the right folder. KandiCUT
  restarts by itself when you say so.

### Changed

- **Notifications are in KandiCUT itself** instead of your system's. If you're in another window, KandiCUT's icon blinks until you look, and the
  message waits for you. So they also work when your system's notifications are off. Until now, **Try One** did nothing then.
- ***Any Show* never saves a stream's link.** Its boxes start empty each time. Presets you make yourself keep theirs, so if you relied on
  *Any Show* for one channel, make a preset for it.

### Fixed

- A click in Files, like on **Open in Cutter**, could do nothing if the list was read again at that very moment. The same went for the lists of
  presets and watched channels.

## [3.5.1] - 2026-12-25

**What you're typing stays, and a tutorial for add-ons.**

### New

- A tutorial for add-ons: adding one, taking one out, and making your own, step by step.

### Fixed

- When KandiCUT reconnected to its own server, what you had typed in Settings or on **Source** and not saved yet was gone. Now it stays.
- Deleting a preset you weren't using did the same.
- After **Save Settings** the boxes show what was really saved, like a folder typed with `~` written out.

## [3.5] - 2026-12-25

**One preset for everyone, and an icon you can read.**

### New

- **Add-ons:** a show with needs of its own can have its own preset, folders and tabs. They go in the `addons` folder inside KandiCUT, move
  along when you copy it, and stay when it updates. KandiCUT comes with none.

### Changed

- **KandiCUT starts with one preset, *Any Show*.** The second one was made for one particular show and only confused everybody
  else, so it's gone, with its extra tab. If you did use it, it's still in your presets.
- The beads between the tabs are thicker, in colors of their own.
- The icon is a K and a C bead over a row of rainbow beads. The whole name was too small to read on the taskbar.
- With no video open, Cut Sets shows the icon instead of a black box.
- **Tools** is gone from Settings. A downloaded KandiCUT now always uses the tools it comes with, also if it was set to others before.
- When Twitch or YouTube changes something, one button gets the newest streamlink and yt-dlp: **Get Fixes**, under **KandiCUT Updates** in Settings.

## [3.4.5] - 2026-12-24

**A new header.**

### Changed

- The logo is in the menu bar, in the middle of the window.
- **Source**, **Files** and **Cut Sets** go across the whole window like the steps they are, and look like real beads on a string.
- **Settings** is a gear at the top right, next to **Preset**.

## [3.4.4] - 2026-12-24

**A quicker start from a hard disk.**

### Changed

- The first start from a hard disk took about half a minute. Now it's about a third shorter, and a small window shows that KandiCUT is
  starting. From an SSD it was quick already, and still is.
- The tools are checked once the window is there, so they no longer hold it back.

## [3.4.3] - 2026-12-24

**Later or Never for updates, and a button to close a video.**

### New

- **Close Video** on Cut Sets puts the open video away. Its sets are saved, and nothing is deleted.

### Changed

- The window about an update has three answers now: **Update**, **Later** (asks again when you open KandiCUT the next time) and
  **Never** (skips this version and only tells you about the next one).
- The update button is next to the Help menu, and a bit smaller.
- **Connected** is gone from the top. You only see something there when KandiCUT isn't responding.

## [3.4.2] - 2026-12-24

**Updates that show up sooner and take no for an answer, and a tidier Help menu.**

### New

- **Skip This Version:** say no to an update once, and KandiCUT stays quiet until there's a newer one. You can still get the one you
  skipped with **Help → Check for Updates**.

### Changed

- KandiCUT looks for a new version every hour instead of once a day. **Every Hour** in Settings turns that off.
- **What's New** opens in a small window in the app, with the notes of the version you have. It works offline.
- **Report a Problem** starts an email with the subject filled in, so you don't need a GitHub account.
- **Check for Updates** is at the bottom of the Help menu, under **About**. The link to GitHub is only in **About** now.

### Fixed

- A set you added in the moment before a recording's saved sets were there could disappear. Now the app asks you to wait.

## [3.4.1] - 2026-12-24

**Small fixes for updates.**

### Fixed

- After an update, KandiCUT also opens on a computer where the home folder is missing.
- Pressing **Hide** at the very moment an update is ready always lets you choose when to restart.
- When a new version had no download for your computer yet, the button now looks again instead of waiting for the next day.

## [3.4] - 2026-12-24

**KandiCUT updates itself now, and there's one download per computer.**

### New

- **Updates:** KandiCUT looks for a new version when it starts and once a day, and shows **Update to …** in the bar at the top. It
  tells you what's new, and downloads nothing before you press **Update and Restart**.
- It always takes the file for your system and processor, checks it, and tries it before it's used. An Intel app on a Mac
  with Apple Silicon becomes the Apple Silicon one.
- It never restarts during a capture or a job, or while a capture is scheduled. If the new version doesn't start on your computer, the old
  one comes back by itself. Your settings, recordings and sets aren't touched.
- **Help → Check for Updates…** looks right away. **Once a Day** in Settings turns the looking off.
- KandiCUT only goes online for the streams and videos you give it, and for updates. Everything else works offline. No account, no
  ads, no tracking.

### Changed

- **No more browser version.** It was the same program without its own window. The app has everything it had, and a release is now five
  downloads instead of ten.

### Upgrade Notes

- This one you still install by hand: older versions can't update themselves. The next one comes by itself.
- Using the browser version? Close it and install the app: your settings and sets are already there.

## [3.3.1] - 2026-12-23

**A fix for exports that never finish.**

### Fixed

- Exports in another format than *Original*, clips, Same Loudness, fades and Open Video could stay at the same
  spot forever when the sound started after complete silence. The new ffmpeg inside 3.3 caused it. If
  one is stuck, cancel it in the Jobs bar and export again with this version.

## [3.3] - 2026-12-23

**The biggest one yet: more formats, tools for a whole weekend, clips, and a watch list.**

### New: Recording

- **Watch List:** add channels, and they're recorded by themselves whenever they go live, as long as
  the app is open. Nothing is ever replaced, and one that you stop stays stopped until its next stream.
- **Notifications** when a recording starts, drops, comes back, ends or fails. You can turn them off in Settings.
- **Schedule:** start and stop a capture at set times, also overnight and in another time zone.
- **Room on the disk:** Capture says how much is free and about how many hours still fit. It
  warns you when it gets tight, and before an export that won't fit.
- **Check for Updates** in Settings gets a newer streamlink or yt-dlp, so a fix for Twitch or YouTube doesn't have
  to wait for the next KandiCUT. It's checked and tried before it's used, and you can go back.

### New: Cutting

- **Undo and redo** for everything you do to the sets.
- **Paste Set Times:** paste a lineup and get all the sets, with the artists' names. The app remembers
  when each recording started, and when its stream was away. It works past midnight, in any time
  zone, and with several stages at once.
- **Make a Clip:** a short moment of 15 seconds to 10 minutes, as it is, square or upright for phones.
- **Open Video:** cut a video that's already on your computer. Your own file is only read. It's next to
  Capture, on the first tab, which is now called **Source**.

### New: Exporting

- **Export formats.** *Original* stays the default: the same quality, in seconds. **Change Format**
  on Cut Sets has the others, each with what it's for, about how large it gets and how long it takes:
  - H.264, H.265 and AV1 video, with a size, frame rate and quality, or a file size to aim at
  - ProRes and DNxHR for a video editor
  - MP3, AAC, Opus, FLAC and WAV for only the sound
  - *Custom*, with your own ffmpeg options
- **Your graphics card** (NVIDIA, AMD, Intel or Apple) does the work when it can, which is much faster.
- **Exact cuts** in every format that's re-encoded.
- **Extras**, next to the format:
  - the artist and event saved inside each file (on from the start), and a **cover picture**
  - **Same Loudness:** every set equally loud
  - **fades** in and out
  - **One File With Chapters**, instead of a file per set
- **Copy Tracklist:** when each set starts, for the description of a YouTube video.
- A preset keeps its own format, extras, watch list and time zone.

### Changed

- Exported sound is listed with the sets on the Files tab.
- In a small window, the buttons of every question stay in view, and only what's above them scrolls.
- When a job fails, the message says why in fewer words. The log still has everything.

### Fixed

- Sets cut straight from a `.ts` recording could begin with a second or two of sound without a picture. They
  now start right. Converted `.mp4` recordings never had this.
- A double-click on **Export All Sets** asked twice.
- An event name you just typed is saved right away, also when you close the app with the cursor still in the box.
- A command's log in the Jobs bar kept losing the text you selected while something was running.

## [3.2.1] - 2026-12-23

**A small layout fix for 3.2.**

### Fixed

- Where letters are wider, as on Linux, a few buttons stuck out sideways on Cut Sets. They go to
  the next line now.

## [3.2] - 2026-12-23

**YouTube: record live streams, and download finished videos.**

### New

- **A space for YouTube on the Capture tab**, next to the one for Twitch and other channels.
  Paste a link: a live stream is recorded, one that hasn't begun is waited for, and a
  finished video is downloaded, ready to cut. A channel's own link works too.
- Links from both spaces can run at the same time, each in its own file.
- **Quality:** each space has its own choice. *Best (Recommended)* is the default; the others
  are the best there is up to a size, from 360p to 1080p for channels and from 480p to 4K for
  YouTube and finished videos. A preset keeps its own.
- **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** does this. It's inside the downloads, like
  streamlink and ffmpeg.

### Changed

- **Cut Sets has much more room for the sets.** They take the whole height of the page, each one
  is more compact with Start and End side by side, and **Export All Sets** stays in view under them.
- **The program's icon** is the full one, with the colored beads, in the taskbar and on the
  desktop too. It was only used for large icons.
- **The preset menu** at the top right says what it is, at every window size.
- **Capture:** everything up to **Start Capture** fits in the app's window. The log shows up once
  there's something in it.
- **The Jobs bar** says when a capture is still waiting for its stream. The rainbow only
  flows once it records.

### Removed

- **Suggested Cuts and The Ding List,** with Suggest Sets and their white lines on the timeline.
  Press **N** where each artist starts instead. The sound is still drawn on the timelines, and
  the warnings about waiting-room music and the end screen are still there.

### Fixed

- **When two questions came up at once, one click answered both.** Now the second one waits.
- Sets that couldn't be read when you opened them are no longer saved over.
- A stream that came and went within a second could leave its capture looking for it forever.
- The tab you just clicked lights up right away, not only once the mouse moves off it.
- Errors about a video or a missing tool are in plain words, and analyzing the audio no longer
  announces that it's done.
- A settings file that names a preset missing from its list no longer makes the app start
  over with new settings.

### Security

- **ffmpeg only opens real videos now.** A link could lead to a file that says it's a video but is
  a list of other files, and ffmpeg would have put those into the recording.
- **Windows: tools are only started from PATH,** never from the folder the app was started in,
  where another program with the same name could be.
- More odd file names, numbers and requests are refused with a clear answer.

## [3.1] - 2026-12-23

**Suggested cuts for any show, and dings only where there are dings.**

### New

- **Suggested Cuts.** For every show, the app now marks its best guesses at where one set
  ends and the next begins: the places where the music drops out. The clearest ones say
  *Likely*, weaker ones are a tick away, and **Suggest Sets** makes all the sets at once.
  Recordings you've already opened don't have to be analyzed again.

### Changed

- **Saves To** on the Capture tab lists every file it's going to make, and the names change
  as you type. With several streams it only showed the first one.
- The Jobs bar has a rainbow line and says which job is running and how far it is. The
  rainbow flows while something records or a job runs.
- The tabs are all the same size, in the middle of the top bar.
- **The Ding List** and its settings are only there for a show that has a ding. Presets that listened for a sound in 3.0 get suggested cuts instead.
- The text above the list says what it shows and what to do with it.

## [3.0] - 2026-12-23

**A new name, KandiCUT, and an app for any show.**

### New

- **A new name, icon, logo and look.** Every set is a bead on a string, and the sound
  is a loom of beads that light up in its color. A bracelet shows whether the app is
  waiting or recording.
- **Colors.** Dark, light, and six more in Settings: Ocean, Forest, Cocoa, Berry, Sky
  and Peach.
- Every tab fits the smallest window without scrolling sideways.
- **The first start** opens Settings and asks where recordings and finished sets go, so
  nothing ends up in the wrong place.
- **Display Size:** three sizes for everything in the app's window, next to the colors.
- **Presets** keep a show's streams, folders, file names and set-change sound together.
  Switch between shows with one menu. *Any Show* is the default and always there. A new preset asks for its
  own folders, and warns you when they're the same as another show's.
- **Several streams at once.** Press **+ Add a Stream** for every stage. Each records
  into its own file and can be stopped on its own.
- **Delete several files at once** on the Files tab: tick them, and one question names
  them all.
- **Event names** can be any text, like *Festival Day 2*. File names can use
  `{artist}`, `{event}` and `{number}`.
- **Change Exports Folder** is right next to the Export button.
- **The menu is part of the app's window,** and About, the shortcut and quitting ask in
  the app's own style. **Alt** opens the menu.

### Changed

- Sets go exactly in the **Exports Folder** (it was called Sets Folder). The app no
  longer finds or makes a folder per Vol.
- The set-change sound is off unless a preset uses it. Without it you still see where
  the show starts and ends.
- The timelines take about a sixth of the work to draw while a video plays.
- The volume is next to the other player controls, with an upright slider.
- The app fills wide windows and stays centered.
- In file names, `{slug}` is now `{artist_slug}` and `{ep}` is `{number}`. Yours are
  changed for you.
- New installs save recordings in `Videos\KandiCUT` on Windows.
- The app has no full screen, free zoom, reload or developer tools any more. The window
  still maximizes.
- The guide moved from the README into [tutorials](tutorials/README.md).

### Fixed

- With another Capture File Name in Settings, parts of the app still looked for
  the old one.
- Two recordings whose names only differed in special characters shared one list of sets.
- A crash or a full disk while saving could lose your settings. Now the old file stays until
  the new one is complete, and a file that can't be read is kept next to it.
- With the streamlink box in Settings empty, a capture could hang and block the next one.

### Security

- **Another website open in your browser could give the app orders while it ran,** like
  deleting a recording whose file name it knew, or starting a capture or a job (all
  versions up to 2.1.0). It couldn't read your files or change your settings. The server
  now refuses everything that doesn't come from its own page.
- The page can only load and run its own files, only videos are served from your folders,
  and the app's window has no developer tools.

### Upgrade Notes

- Your settings and saved sets are copied the first time KandiCUT starts. The old settings folder stays.
- The app asks you for your folders once, because sets now go exactly in the
  Exports Folder.
- **Before you export the next show,** choose its folder with **Change Exports Folder**
  next to the Export button. You can make a new folder in the window that opens.
- The program is called something else now, so make the desktop shortcut again
  (**File → Make Desktop Shortcut**) and delete the old one.

## [2.1.0] - 2026-12-23

**A stream that drops no longer ends the recording.**

### New

- When the stream drops, the app looks for it every 5 seconds, for 3 minutes. When
  it's back, it records on into the same file, so there's nothing to join. Before,
  the capture ended there, and the rest of the show was lost.
- The Capture tab says that it's reconnecting, and afterwards when the stream
  dropped and for how long.

### Changed

- After a show, the capture ends 3 minutes later than before: the app can't know
  whether the stream is over or only dropped. **Stop Capture** ends it right away.

### Tested With a Real Stream

- A real show was streamed again on Twitch and recorded with 2.0.0: 1 hour 25 minutes
  without a missing frame, with the show start and set-change dings where they are
  in the original. Then the stream was stopped for half a minute, which is where
  this version comes from.

### Upgrade Notes

- Download the new version and use it in place of the old one. Your settings, saved
  sets and drafts stay. The app isn't signed: on Windows press **More info → Run
  anyway**, on a Mac run the command from the README (Install, step 3).

## [2.0.0] - 2026-12-22

**A desktop app with its own window, and it's open source.**

### New

- **The app:** an `.exe` on Windows, an app on macOS and Linux. No browser,
  console window or address to remember. streamlink and ffmpeg are inside, so
  there's nothing else to install.
  - It asks before you quit during a capture or a job.
  - It keeps your computer awake while it's recording or working.
  - **Browse…** opens on top of the app, and needs nothing extra on Linux.
  - The cutter plays recordings on every system, whatever your browser supports.
  - **File → Make Desktop Shortcut** on Windows and Linux.
- **Open source:** the code is public under the MIT license. Bugs and ideas are
  welcome as [issues](https://github.com/ChampsDJ/kandicut/issues).

### Changed

- The browser version is still here, as the downloads with `browser-version` in
  the name. It's the same program with the same settings, in a smaller download.

### Upgrade Notes

- **From a 1.0.0 download:** your settings, saved sets and drafts are picked up on
  their own.
- **From a Git copy:** `git pull` still gives you the browser version. To move to
  the app, copy what's in `data/` to the settings folder listed in the README
  under *Update*.
- The app isn't signed. Windows may show *Windows protected your PC* (press **More
  info → Run anyway**), and on a Mac you run one command first (README, Install,
  step 3).

### Known Limits

- Every download was started and checked on a real machine of its kind (GitHub's
  Macs, Linux and Windows computers). Nobody has used the macOS and Linux
  versions for a whole show yet. If something is off there, please open an issue.

### Under the Hood

- One codebase for both: the app is Electron around the same server and page.
  Still no dependencies to install and nothing to compile.
- A new test keeps the README's guide in step with the app.

## [1.0.0] - 2026-12-22

**It runs on Windows, macOS and Linux, and always keeps the stream's
original quality.**

### New

- **Downloads with everything included**, for Windows, macOS (Apple Silicon and
  Intel) and Linux (x64 and ARM). Node.js, streamlink and ffmpeg are inside, so
  there's nothing else to install. Every release gets the newest versions.
- **macOS and Linux support:**
  - **Browse…** opens the system's own window (on Linux, through zenity or
    kdialog).
  - Paths, example folders and wording match your system.
  - Folders open in your file manager, and copied ffmpeg commands suit your
    system's terminal (Command Prompt on Windows).
  - Finds streamlink and ffmpeg from Homebrew, pipx and snap.
  - Start it with `./start.sh`.
- `npm run shortcut` makes the desktop shortcut on any of the three.
- `~` works in folder settings.
- If streamlink or ffmpeg is missing, the warning says how to install it.

### Changed

- Nothing to choose about quality any more. Captures always record the best
  the channel offers, and sets are always cut without re-encoding.

### Removed

- The Quality list and its Refresh button on the Capture tab. **Retry Every**
  already covers waiting for the channel.
- The Encoding, Preset and CRF options on the Cut Sets tab.

### Fixed

- Canceling **Convert Again**, or a failed one, ruined the `.mp4` you already
  had. The old file now stays until the new one is finished.
- Recording a Vol again could replace its `.mp4` without asking when the
  `.ts` was gone. It now asks.
- Copied ffmpeg commands failed for a Vol that had no sets folder yet.
- Clicking Convert twice converted the same recording twice.
- Closing the app stops captures and exports cleanly, and no longer starts
  waiting jobs on the way out.
- A video that couldn't be read, or a missing program for opening folders,
  could crash the app.

### Upgrade Notes

- Using Git? Close the app, run `git pull`, and start it again. Your folders, saved sets
  and drafts are kept. Old quality and encoding settings are ignored.
- Your existing Windows shortcut keeps working.
- The downloads keep settings in your user folder, not in the app's folder. The
  README says how to bring them over from a Git copy.
- On a Mac, macOS blocks the download until you run one command (README,
  Install, step 3), because the app isn't signed with Apple.

### Known Limits

- The macOS and Linux parts are covered by automated tests, but this version
  was developed on Windows and hasn't been used on a real Mac or Linux
  computer yet. The same goes for those downloads: their contents were checked,
  but they have not been started. If something is off there, please open an issue.
- Not every loud ding is a set change, so listen to suggested cuts before
  exporting.

### Under the Hood

- Everything system-specific is in `server/platform.js`, with tests that check
  all three systems from any one of them.
- `npm run package` builds the downloads and checks everything it fetches
  against published checksums.
- Tests run only on your own computer now. The GitHub Actions run on every push
  is gone.

## [0.6.0] - 2026-12-22

**Tested from capture to page, with a labeled guide to every tab.** This
version fixes what a full set of end-to-end tests turned up, and the README is
now a complete manual with screenshots.

### New

- The README explains every tab with a numbered screenshot, plus a show-night
  walkthrough, how the detection works, and troubleshooting.
- `npm run test:real` measures cut accuracy on your newest real recording. It
  only reads the recording.
- `npm run screenshots` remakes the README pictures from a made-up demo show.
- This changelog, and tagged releases.

### Changed

- Opening a recording in Cut Sets no longer pops the Jobs bar open for the
  automatic audio analysis. Other jobs still open it.
- The check before exporting is wider and keeps each time range on one line.

### Fixed

- The open Jobs bar covered buttons at the bottom of the page, such as Save
  Settings and Export.
- Starting a second capture gave a server error. It now says which capture is
  already running.
- "Stop the Capture?" stayed open after the stream ended by itself.

### Under the Hood

- 73 tests now cover capture (with a fake streamlink), the audio analysis (on
  a generated show) and the page itself in headless Chrome. They use throwaway
  settings and folders, never your real ones.
- Show start, show end and set suggestions moved to `public/js/show.js`.
- Test runs on GitHub have time limits, and Chrome is fully closed after each
  browser test.

### Known Limits

- Original Quality cuts can start up to 2 s early. Use Re-Encode for
  frame-exact cuts.
- Not every loud ding is a set change, so listen to suggested cuts before
  exporting.
- Built for Windows 10/11. macOS and Linux are untested, and the Browse…
  buttons only work on Windows.

## [0.5.0] - 2026-12-22

**Sets land in the right Vol's folder, and MEGA never sees a half-finished
one.**

### New

- **Episode Folder** setting: each Vol's sets go in their own folder inside the
  Sets Folder. If the Vol already
  has a folder, it's used whatever its zero padding; if not, it's created.
- The Files tab has a **Vol #** box to look at any Vol's exported sets.

### Changed

- Sets are written as `name.mp4.tmp` and renamed when they're finished. MEGA
  ignores `*.tmp`, so it never uploads a partial set.
- Exporting into per-Vol folders needs the Vol number first.
- Shorter names in the Encoding list.

### Fixed

- Clicking Export twice queued the same set twice.
- Malformed web addresses and missing recordings gave server errors instead of
  a clear message.
- Long folder paths stretched the Cut Sets page, and the Encoding list
  overflowed.

### Security

- File names containing `\`, `/` or `:` are refused on every platform.

### Upgrade Notes

- If you set a Sets Folder in 0.4.0, new sets now go in a Vol folder inside it.
  Sets already exported aren't moved. To keep the old behavior, clear
  **Settings → Episode Folder**.

### Under the Hood

- End-to-end tests run the real server with throwaway settings
  and check file names.

## [0.4.0] - 2026-12-22

**Folders for finished sets, and Delete.**

### New

- **Sets Folder** setting, so exported sets can go straight into a MEGA sync
  folder.
- A banner on every tab until your folders are saved.
- **Delete** for recordings and exported sets on the Files tab. It asks first,
  and refuses while the file is being recorded or used by a job.

### Changed

- Bigger, clearer controls across the app, with Title Case labels.
- The dings panel is now called **The Ding List**.
- Folders are chosen in Settings.

### Fixed

- Waiting-room and end-screen warnings didn't say which set they were about.
- Tool paths you had typed but not saved could be reset.

### Upgrade Notes

- Open **Settings → Folders**, check the folders and press **Save Settings** to
  clear the banner.
- Delete is permanent. It doesn't use the Recycle Bin.

## [0.3.0] - 2026-12-22

**Opens like a normal desktop app.**

### New

- An icon, and a desktop shortcut made by `scripts\install-shortcut.ps1`.
- **Browse…** opens a Windows folder picker for the recordings folder.
- The Quality list shows what the channel offers while it's live.

### Changed

- Starting the app when it's already running opens the page again.
- The recordings folder must be a full path. It's created if it's missing, and
  it can't be changed during a capture.

### Upgrade Notes

- To get the shortcut, run this once in the app's folder:
  `powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1`

## [0.2.0] - 2026-12-22

**The app finds the set changes for you, and exports take seconds.**

### New

- **Ding detection:** finds the host's set-change ding, marks each one on the
  timelines and lists them with Listen and Cut buttons.
- **Suggest sets from dings** makes all the sets at once and keeps DJ names
  you've already typed.
- **Show start and end detection:** the waiting room and the silent end screen
  are shaded, and you're warned if a set includes them.
- Settings for the ding's pitch and how long after it to cut.

### Changed

- Exports copy the original video by default instead of re-encoding. In a
  60-second test clip this took 0.4 s, against 5.5 s re-encoded and 117 s with
  the old hand-written command. Cuts can start up to 2 s early; re-encoding is
  still there for frame-exact cuts.
- Merging a set into an unnamed one keeps the DJ name.

### Fixed

- Cleaner file names: `Marlow's` gives `marlows`, `J.A.R.` gives `jar`,
  stylized letters become plain ones, and a name ending in "Mix" no longer
  gives `_mix_mix`.

### Upgrade Notes

- If you saved settings in 0.1.0, your old encoding choice is kept. Pick
  **Original quality** once in the cutter to switch.
- Each recording's audio is analyzed again the first time you open it.

### Known Issues

- Waiting-room and end-screen warnings leave out the set's name (fixed in
  0.4.0).

## [0.1.0] - 2026-12-22

**First version: record the stream and cut it into DJ sets from a page in your
browser.**

### New

- **Capture:** waits for the Twitch channel to go live, then records it with
  streamlink, showing time, file size and log.
- **Convert:** turns the `.ts` into an `.mp4` when the capture ends, without
  re-encoding.
- **Cut sets:** a video player with whole-show and zoomed timelines that show
  the audio level. Make sets with the mouse or keyboard, and drag their edges.
- File names are filled in from the DJ name and Vol number, with warnings for
  overlaps, gaps and duplicate names.
- **Export:** one ffmpeg job per set, with progress, time left and Cancel. You
  can also copy the ffmpeg commands.
- Sets save as you work.
- Finds a full ffmpeg build if the first one on PATH can't encode H.264.

### Security

- The app only listens on your own PC (`127.0.0.1`), and other websites can't
  start captures or exports.

### Requirements

- Node.js 20 or newer, streamlink, and a full ffmpeg build with libx264. There
  are no packages to install.

[4.1]: https://github.com/ChampsDJ/kandicut/compare/v4.0.2...v4.1
[4.0.2]: https://github.com/ChampsDJ/kandicut/compare/v4.0.1...v4.0.2
[4.0.1]: https://github.com/ChampsDJ/kandicut/compare/v4.0...v4.0.1
[4.0]: https://github.com/ChampsDJ/kandicut/compare/v3.10.1...v4.0
[3.10.1]: https://github.com/ChampsDJ/kandicut/compare/v3.10...v3.10.1
[3.10]: https://github.com/ChampsDJ/kandicut/compare/v3.9.1...v3.10
[3.9.1]: https://github.com/ChampsDJ/kandicut/compare/v3.9...v3.9.1
[3.9]: https://github.com/ChampsDJ/kandicut/compare/v3.8.1...v3.9
[3.8.1]: https://github.com/ChampsDJ/kandicut/compare/v3.8...v3.8.1
[3.8]: https://github.com/ChampsDJ/kandicut/compare/v3.7...v3.8
[3.7]: https://github.com/ChampsDJ/kandicut/compare/v3.6.3...v3.7
[3.6.3]: https://github.com/ChampsDJ/kandicut/compare/v3.6.2...v3.6.3
[3.6.2]: https://github.com/ChampsDJ/kandicut/compare/v3.6.1...v3.6.2
[3.6.1]: https://github.com/ChampsDJ/kandicut/compare/v3.6...v3.6.1
[3.6]: https://github.com/ChampsDJ/kandicut/compare/v3.5.1...v3.6
[3.5.1]: https://github.com/ChampsDJ/kandicut/compare/v3.5...v3.5.1
[3.5]: https://github.com/ChampsDJ/kandicut/compare/v3.4.5...v3.5
[3.4.5]: https://github.com/ChampsDJ/kandicut/compare/v3.4.4...v3.4.5
[3.4.4]: https://github.com/ChampsDJ/kandicut/compare/v3.4.3...v3.4.4
[3.4.3]: https://github.com/ChampsDJ/kandicut/compare/v3.4.2...v3.4.3
[3.4.2]: https://github.com/ChampsDJ/kandicut/compare/v3.4.1...v3.4.2
[3.4.1]: https://github.com/ChampsDJ/kandicut/compare/v3.4...v3.4.1
[3.4]: https://github.com/ChampsDJ/kandicut/compare/v3.3.1...v3.4
[3.3.1]: https://github.com/ChampsDJ/kandicut/compare/v3.3...v3.3.1
[3.3]: https://github.com/ChampsDJ/kandicut/compare/v3.2.1...v3.3
[3.2.1]: https://github.com/ChampsDJ/kandicut/compare/v3.2...v3.2.1
[3.2]: https://github.com/ChampsDJ/kandicut/compare/v3.1.0...v3.2
[3.1]: https://github.com/ChampsDJ/kandicut/compare/v3.0.0...v3.1.0
[3.0]: https://github.com/ChampsDJ/kandicut/compare/v2.1.0...v3.0.0
[2.1.0]: https://github.com/ChampsDJ/kandicut/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/ChampsDJ/kandicut/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/ChampsDJ/kandicut/compare/v0.6.0...v1.0.0
[0.6.0]: https://github.com/ChampsDJ/kandicut/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/ChampsDJ/kandicut/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/ChampsDJ/kandicut/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/ChampsDJ/kandicut/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ChampsDJ/kandicut/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ChampsDJ/kandicut/tree/v0.1.0
