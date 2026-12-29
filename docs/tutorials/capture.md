# Record a Stream

This is **Capture**, on the **Source** tab. For a file you already have, use
[Open Video](open-video.md) next to it.

![Source: Capture](../images/capture.png)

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
| 9 | **Room Left** | Free space on that disk, and about how many hours still fit. Turns amber when it gets tight. |
| 10 | **Schedule** | Start and stop at set times, also overnight and in another time zone. |
| 11 | **Auto-Convert** | Converts the `.ts` to `.mp4` as soon as the capture ends. |
| 12 | **Capture or Open Video** | Record a stream, or [open a video](open-video.md) from your computer. |
| 13 | **Start** | Starts waiting for the streams, then records. |
| 14 | **Stop All** | Stops early. What was recorded is kept and converted. |
| 15 | **Recording** | Shows on every tab while a capture is running. |
| 16 | **Status** | Waiting for the stream, recording (with the file size), reconnecting after a drop, or idle. |
| 17 | **Time Recorded** | How long it has been recording. |
| 18 | **Stop One** | Stops only this stream. |
| 19 | **Watch List** | Channels that are recorded by themselves whenever they go live. |
| 20 | **Log** | Exactly what streamlink or yt-dlp is doing, starting with the command it was given. |

## Start

1. Type the **Event Name**. The file is named after it.
2. Paste the stream's link, like `https://www.twitch.tv/neonpicnic`. Twitch, Kick and
   most other channels go in the first space, [YouTube](#youtube-and-finished-videos) in the second.
3. Press **Start Capture**. You can do this long before the show: until the channel is
   live, the app checks again every 30 seconds.

The bracelet shows what it's doing. A light runs around it while it waits, and all its
beads are lit while it records.

## Start and Stop at Set Times

Press **Schedule…** to choose when it starts, when it stops, or both. That's useful overnight, or
for a channel that's live all weekend when you only want one evening.

- An empty **Start** is right away, and an empty **Stop** is when the stream ends.
- Pick the show's time zone and type the times from its poster. The app shows them in your own time.
- The button then says **Schedule**. The time left counts down on the right.
- Leave the app open. It keeps the computer from falling asleep, but a laptop with its lid closed
  sleeps anyway. If you run it [from Git](install.md#running-it-from-git-instead), keep the computer awake yourself.
- A schedule is for one capture. The time zone is saved in the preset.

## The Watch List

For channels you never want to miss. Paste a channel's link under **Watch List** and press **Add Channel**. The app looks
at each one every minute, and records it whenever it goes live, without you doing anything.

- It works as long as KandiCUT is open, and goes on by itself the next time you start it. The app keeps the
  computer awake for it. Running from Git, do that yourself.
- The files are named after the channel and the day, like `forestradio 2026-07-04.ts`. A second stream on the
  same day gets a 2, so nothing is ever replaced.
- If you stop one of these recordings, it stays stopped until the channel's next stream.
- **On** turns the whole list off and on again. ✕ takes a channel off. Neither stops a recording that's running.
- It takes Twitch, Kick, YouTube and most other channels, up to 20. Paste the link of the channel, not of one video. The quality is the one you chose for that space.
- It doesn't start when less than 2 GB is free on the disk.
- The list belongs to the [preset](settings.md#presets), and only the one in use is watched.

## Several Streams at Once

Some festivals have a channel for every stage. Press **+ Add a Stream** for each extra one,
give them all a **Stage Name** and paste their links. **Start 3 Captures** then starts them all.

- Each stage gets its own file: the event name, then the stage name, like
  `Neon Picnic Day 2 - Main Stage.ts`. **Saves To** lists them all before you start.
- Each has its own **Stop** button, and stopping one leaves the others running.
- You can add another while the first ones record.
- The streams are saved in the [preset](settings.md#presets), so they're there again
  the next day. Only *Any Show* never saves links: its boxes start empty.
- Every stream needs its own share of your internet speed and disk space.

## YouTube and Finished Videos

Paste the link in the second space. **Start Capture** looks at what it is:

- **A live stream** is recorded, in 1080p at most. A channel's own link, like
  `https://www.youtube.com/@neonpicnic`, means whatever it streams now.
- **A live stream that hasn't begun** is waited for.
- **A finished video** asks which of its sizes you want, with about how large the file gets, and is downloaded as an `.mp4` that's ready to
  [cut](cut-sets.md). The **Jobs** bar shows how far it is.

**+ Add a YouTube Link** adds a box for one more. Links in both spaces run at the same time.

It takes finished videos from
[many other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) too.
Paste one video at a time, not a playlist. Private videos and ones that need an account
don't work.

## When the Stream Drops

The app looks for it every 5 seconds, for 3 minutes. When it's back, it records on into
the same file. Only what aired while it was away is missing, and the Source tab says
when and for how long.

## When the Show Is Over

Those 3 minutes pass first. Then the capture ends and is converted to `.mp4`. Press
**Stop Capture** if you don't want to wait: it asks first, and what was recorded is kept
and converted.

## How Much Fits on the Disk

**Saves To** says how much room is left, and about how many hours that is for the streams on the
page. While it records, it goes by what they really take. Converting to `.mp4` needs room for a
second copy, so that's counted too. It turns amber under 3 hours, or when a schedule is longer than
what fits, and warns you once more in the last hour.

## Notifications

KandiCUT tells you when a recording starts, when the stream drops or comes back, and when it ends or fails. The message is in
KandiCUT itself, and if you're in another window, its icon blinks until you look. You can turn that off in
[Settings](settings.md#notifications).

## Good to Know

- **Quality** is *Best* unless you choose something else. Every channel offers other sizes, so
  *Up to 720p* takes the best one that isn't larger. A smaller one saves disk space and
  internet speed.
- It never replaces an existing recording without asking.
- The first space works with Twitch and the other sites
  [streamlink knows](https://streamlink.github.io/plugins.html). Twitch and YouTube are
  the ones that are tested.
- The command it runs is at the top of the **Log**.

Next: [Cut and Export Sets](cut-sets.md)
