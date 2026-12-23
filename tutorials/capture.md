# Record a stream

![Capture](../docs/images/capture.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Event Name** | What you record. The files are named after it. |
| 2 | **Channels** | The link of each live stream on Twitch, Kick and other sites. With more than one link, each has a stage name. |
| 3 | **Add a Stream** | Record another one at the same time. |
| 4 | **YouTube** | YouTube lives to record, and finished videos to download. |
| 5 | **Add a YouTube Link** | A live, a channel or a finished video. |
| 6 | **Retry Every** | How often to check whether the channel is live yet. |
| 7 | **Saves To** | The Recordings Folder, and every file that goes in it. The names change as you type. |
| 8 | **Auto-Convert** | Converts the `.ts` to `.mp4` as soon as the capture ends. |
| 9 | **Start** | Starts waiting for the streams, then records. |
| 10 | **Stop All** | Stops early. What was recorded is kept and converted. |
| 11 | **Recording** | Shows on every tab while a capture is running. |
| 12 | **Status** | Waiting for the stream, recording (with the file size), reconnecting after a drop, or idle. |
| 13 | **Time Recorded** | How long it has been recording. |
| 14 | **Stop One** | Stops only this stream. |
| 15 | **Log** | Exactly what streamlink or yt-dlp is doing, starting with the command it was given. |

## Start

1. Type the **Event Name**. The file is named after it.
2. Paste the stream's link, like `https://www.twitch.tv/neonpicnic`. Twitch, Kick and
   most other channels go in the first space, [YouTube](#youtube-and-finished-videos) in the second.
3. Press **Start Capture**. You can do this long before the show: until the channel is
   live, the app checks again every 30 seconds.

The bracelet shows what it's doing. A light runs around it while it waits, and all its
beads are lit while it records.

## Several streams at once

Some festivals have a channel for every stage. Press **+ Add a Stream** for each one,
give it a **Stage** name and paste its link. **Start 3 Captures** then starts them all.

- Each stage gets its own file: the event name, then the stage name, like
  `Neon Picnic Day 2 - Main Stage.ts`. **Saves To** lists them all before you start.
- Each has its own **Stop** button, and stopping one leaves the others running.
- You can add another while the first ones record.
- The streams are saved in the [preset](settings.md#presets), so they're there again
  the next day.
- Every stream needs its own share of your internet speed and disk space.

## YouTube and finished videos

Press **+ Add a YouTube Link** and paste it. **Start Capture** looks at what it is:

- **A live** is recorded, up to 1080p. A channel's own link, like
  `https://www.youtube.com/@neonpicnic`, means whatever it streams now.
- **A live that hasn't begun** is waited for.
- **A finished video** is downloaded in the highest quality there is, as an `.mp4` that's ready to
  [cut](cut-sets.md). The **Jobs** bar shows how far it is.

It takes finished videos from
[many other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) too.
Paste one video at a time, not a playlist. Private videos and ones that need an account
don't work.

## When the stream drops

The app looks for it every 5 seconds, for 3 minutes. When it's back, it records on into
the same file. Only what aired while it was away is missing, and the Capture tab says
when and for how long.

## When the show is over

Those 3 minutes pass first. Then the capture ends and is converted to `.mp4`. Press
**Stop Capture** if you don't want to wait: it asks first, and what was recorded is kept
and converted.

## Good to know

- From Twitch and other channels, it records the best quality there is.
- It never replaces an existing recording without asking.
- It works with Twitch and the other sites
  [streamlink knows](https://streamlink.github.io/plugins.html). Twitch and YouTube are
  the ones that are tested.
- The command it runs is at the top of the **Log**.

Next: [Cut and export sets](cut-sets.md)
