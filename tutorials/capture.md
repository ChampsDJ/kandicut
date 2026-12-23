# Record a Stream

![Capture](../docs/images/capture.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Event Name** | What you record. The files are named after it. |
| 2 | **Channels** | The link of each live stream on Twitch, Kick and other sites. With more than one link, each has a stage name. |
| 3 | **Quality** | The best there is, or the best up to a size. Each space has its own. |
| 4 | **Add a Stream** | Record another one at the same time. |
| 5 | **YouTube** | YouTube live streams to record, and finished videos to download. |
| 6 | **Add a YouTube Link** | One more: a live stream, a channel or a finished video. |
| 7 | **Retry Every** | How often to check whether the channel is live yet. |
| 8 | **Saves To** | The Recordings Folder, and every file that goes in it. The names change as you type. |
| 9 | **Auto-Convert** | Converts the `.ts` to `.mp4` as soon as the capture ends. |
| 10 | **Start** | Starts waiting for the streams, then records. |
| 11 | **Stop All** | Stops early. What was recorded is kept and converted. |
| 12 | **Recording** | Shows on every tab while a capture is running. |
| 13 | **Status** | Waiting for the stream, recording (with the file size), reconnecting after a drop, or idle. |
| 14 | **Time Recorded** | How long it has been recording. |
| 15 | **Stop One** | Stops only this stream. |
| 16 | **Log** | Exactly what streamlink or yt-dlp is doing, starting with the command it was given. |

## Start

1. Type the **Event Name**. The file is named after it.
2. Paste the stream's link, like `https://www.twitch.tv/neonpicnic`. Twitch, Kick and
   most other channels go in the first space, [YouTube](#youtube-and-finished-videos) in the second.
3. Press **Start Capture**. You can do this long before the show: until the channel is
   live, the app checks again every 30 seconds.

The bracelet shows what it's doing. A light runs around it while it waits, and all its
beads are lit while it records.

## Several Streams at Once

Some festivals have a channel for every stage. Press **+ Add a Stream** for each extra one,
give them all a **Stage Name** and paste their links. **Start 3 Captures** then starts them all.

- Each stage gets its own file: the event name, then the stage name, like
  `Neon Picnic Day 2 - Main Stage.ts`. **Saves To** lists them all before you start.
- Each has its own **Stop** button, and stopping one leaves the others running.
- You can add another while the first ones record.
- The streams are saved in the [preset](settings.md#presets), so they're there again
  the next day.
- Every stream needs its own share of your internet speed and disk space.

The *MNL* preset has one stream, its Twitch channel, so it doesn't show the button or the
YouTube space.

## YouTube and Finished Videos

*New in 3.2, which isn't released yet.*

Paste the link in the second space. **Start Capture** looks at what it is:

- **A live stream** is recorded, in 1080p at most. A channel's own link, like
  `https://www.youtube.com/@neonpicnic`, means whatever it streams now.
- **A live stream that hasn't begun** is waited for.
- **A finished video** is downloaded in the **Quality** you chose, as an `.mp4` that's ready to
  [cut](cut-sets.md). The **Jobs** bar shows how far it is.

**+ Add a YouTube Link** adds a box for one more. Links in both spaces run at the same time.

It takes finished videos from
[many other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) too.
Paste one video at a time, not a playlist. Private videos and ones that need an account
don't work.

## When the Stream Drops

The app looks for it every 5 seconds, for 3 minutes. When it's back, it records on into
the same file. Only what aired while it was away is missing, and the Capture tab says
when and for how long.

## When the Show Is Over

Those 3 minutes pass first. Then the capture ends and is converted to `.mp4`. Press
**Stop Capture** if you don't want to wait: it asks first, and what was recorded is kept
and converted.

## Good to Know

- **Quality** is *Best* unless you choose something else. Every channel offers other sizes, so
  *Up to 720p* takes the best one that isn't larger. A smaller one saves disk space and
  internet speed. *(In 3.2, which isn't released yet.)*
- It never replaces an existing recording without asking.
- The first space works with Twitch and the other sites
  [streamlink knows](https://streamlink.github.io/plugins.html). Twitch and YouTube are
  the ones that are tested.
- The command it runs is at the top of the **Log**.

Next: [Cut and Export Sets](cut-sets.md)
