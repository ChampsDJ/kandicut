# Record a Stream

This is the **Source** screen. Every stream has a frame of its own.

![Source: a new stream](../images/capture.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Name** | What you record. The file is named after it. |
| 2 | **Multi-Stream Event** | For the stages of one event: they share an **Event Name**, and each has its own **Stage Name**. |
| 3 | **Link** | Of the live stream, or of a finished YouTube video. |
| 4 | **Quality** | The best there is, or the best up to a size. |
| 5 | **Convert to .mp4** | When the recording ends. **Cut Sets** needs the `.mp4`. |
| 6 | **Check Every** | How often it looks whether the channel is live yet. |
| 7 | **Schedule** | Start and stop at set times. |
| 8 | **Start Capture** | Waits until the channel is live, then records. |
| 9 | **Add a Stream** | One more frame. Or paste a link anywhere on this screen. |
| 10 | **Open Video** | Cut [a video you already have](open-video.md). |
| 11 | **Watch List** | Channels that are recorded by themselves whenever they go live. |
| 12 | **Saves To** | The Recordings Folder. Click it to change it. |
| 13 | **The Files** | What each recording will be called, as you type. |
| 14 | **Room Left** | And about how many hours of these streams that is. |
| 15 | **Preset** | Which show you work on. Each has its own links, folders and names. |

1. Type a **Name**.
2. Paste the link of the stream. It takes Twitch, Kick, YouTube and
   [many others](https://streamlink.github.io/plugins.html).
3. Press **Start Capture**. You can do this long before the show: until the channel is
   live, KandiCUT looks again every 30 seconds.

Press **Add a Stream** for one more, or paste a link anywhere on this screen.

- **Quality** is *Best* unless you choose something else. Every channel offers other sizes, so
  *Up to 720p* takes the best one that isn't larger. The next stream starts with the same choice.
- **Convert to .mp4** makes a second file that Cut Sets can open. You can also do it later, in
  [Files](files-and-jobs.md). The next stream starts with the same choice.
- **Recorder** is only there for a site where both streamlink and yt-dlp may work. Try the other one if a stream doesn't.
- KandiCUT never replaces an existing recording without asking.

## While It Records

![Source: two stages being recorded](../images/recording.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **How Many** | Are recording or waiting. The bar at the bottom says it on every screen. |
| 2 | **The Picture** | Out of the stream, about one a minute. |
| 3 | **Name and Status** | Waiting for the stream, recording, reconnecting after a drop, or ended. |
| 4 | **What Arrives** | The more of the stream comes in, the more beads light up. |
| 5 | **Time and Size** | Of the recording so far. |
| 6 | **Stop Capture** | Stops only this stream. What was recorded is kept. |
| 7 | **Stop All** | When more than one is running. |
| 8 | **Log** | Exactly what streamlink or yt-dlp says, starting with the command. |
| 9 | **The Files** | The streams of one event are together. |

Everything else in KandiCUT works meanwhile. You can add another stream, or cut yesterday's show.

## When the Stream Drops

KandiCUT looks for it every few seconds, for 3 minutes. When it's back, it records on into
the same file. Only what aired while it was away is missing, and the frame says
when and for how long.

## When the Show Is Over

Those 3 minutes pass first. Then the capture ends, and is converted if you chose that. Press
**Stop Capture** if you don't want to wait: it asks first, and what was recorded is kept.

✕ puts the frame of an ended recording away. The file stays.

## Several Streams of One Event

Turn on **Multi-Stream Event** for the stages of a festival. You type the **Event Name** once, and it goes in front of every
**Stage Name**: `Neon Picnic Day 2 - Main Stage.ts`. [Record a Festival](festival.md) has it step by step.

Streams that have nothing to do with each other just get a name each.

## Start and Stop at Set Times

Press **Schedule** in a frame to choose when it starts, when it stops, or both. That's useful overnight, or
for a channel that's live all weekend when you only want one evening.

- An empty **Start** is right away, and an empty **Stop** is when the stream ends.
- Choose the show's time zone and type the times from its poster. KandiCUT shows them in your own time.
- The button then says **Schedule Capture**. Press it, and the frame counts down.
- Leave KandiCUT open. It keeps the computer from falling asleep, but a laptop with its lid closed
  sleeps anyway.

## The Watch List

For channels you never want to miss. Paste a channel's link under **Watch List** and press **Add Channel**. KandiCUT looks
at each one every minute, or every 5 minutes on YouTube, and records it whenever it goes live, without you doing anything.

- It works as long as KandiCUT is open, and goes on by itself the next time you start it.
- The files are named after the channel and the day, like `forestradio 2026-07-04.ts`. A second stream on the
  same day gets a 2, so nothing is ever replaced.
- If you stop one of these recordings, it stays stopped until the channel's next stream.
- The switch turns the whole list off and on again. ✕ takes a channel off. Neither stops a recording that's running.
- It takes up to 20 channels. Paste the link of the channel, not of one video. The quality is the one you chose last.
- It doesn't start when less than 2 GB is free on the disk.
- The list belongs to the [preset](settings.md#presets), and only the one in use is watched.

## YouTube and Finished Videos

Paste the link like any other. **Start Capture** looks at what it is:

- **A live stream** is recorded, in 1080p at most. A channel's own link, like
  `https://www.youtube.com/@neonpicnic`, means whatever it streams now.
- **A live stream that hasn't begun** is waited for.
- **You're late?** For a YouTube link there's **Live Stream From**. *Its Start* also gets what was streamed before you pressed **Start Capture**, if the
  channel lets people go back. This is an experimental part of yt-dlp: it may miss parts or not work at all, so choose *Now* for anything you can't miss.
  It needs about twice the room until it's done, and doesn't go on by itself after a drop.
- **A finished video** asks which of its sizes you want, with about how large the file gets, and is downloaded as an `.mp4` that's ready to
  [cut](cut-sets.md). The bar at the bottom shows how far it is.

It takes finished videos from Twitch and
[many other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) too.
Paste one video at a time, not a playlist. Private videos and ones that need an account
don't work.

## How Much Fits on the Disk

**Saves To** says how much room is left, and about how many hours that is for the streams on the
screen. While it records, it goes by what they really take. Converting to `.mp4` needs room for a
second copy, so that's counted too. It turns amber under 3 hours, or when a schedule is longer than
what fits. KandiCUT also warns you when the disk is 95% full.

## Messages

KandiCUT tells you when a recording starts, when the stream drops or comes back, and when it ends or fails. If you're in another window,
its icon blinks until you look. You can turn that off in [Settings](settings.md#notifications).

Next: [Record a Festival](festival.md), or [Cut and Export Sets](cut-sets.md)
