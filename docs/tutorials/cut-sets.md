# Cut and Export Sets

This is the **Cut Sets** screen. Double-click a recording in **Files** to open it, choose one of the newest right here,
or drop a video on the window.

The first time you open a recording, KandiCUT reads its sound, which takes a minute or two for a whole show. You can start
cutting meanwhile.

## The Editor

![Cut Sets](../images/cut-sets.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Source Video** | Which recording to cut. |
| 2 | **Event Name** | Filled in from the recording. It's in the sets' file names. |
| 3 | **Close Video** | Puts the video away. Its sets are saved, and nothing is deleted. |
| 4 | **Time** | Where you are. Type a time like `1:23:45` and press Enter to jump there. |
| 5 | **Play and Jump** | Play or pause (Space), and 1 minute, 10 seconds or 1 second back or forward. |
| 6 | **Speed and Volume** | 1× to 8×. Neither changes the export. |
| 7 | **The Sets** | One bead each. Click one to change it. Everything about them is [below](#making-sets). |
| 8 | **Export** | The folder, the format, and **Export All Sets**. See [Exporting](#exporting). |
| 9 | **Whole Show** | The full recording. Click to jump. |
| 10 | **Zoomed Timeline** | Close up around the playhead, the red bead. Drag a set's edge to move a cut. |
| 11 | **Keyboard Shortcuts** | All of them. |
| 12 | **Make a Clip** | A short clip of this moment, also upright for phones (C). |
| 13 | **Zoom** | How much the lower timeline shows. The mouse wheel does it too. |

- The timelines show the sound: high where it's loud. Talk between sets is quieter than the music, so the changeovers stand
  out.
- Drag the playhead, the red bead, to anywhere. It holds on to the starts and ends of your sets.
- The light frame on the upper timeline is the part you see in the lower one.
- Drag the lines between the video, the sets and the timeline to make one of them larger. KandiCUT remembers it, and a double-click brings the
  usual size back.

### Keyboard Shortcuts

These work when you're not typing in a box. The keyboard button above the timeline has them too.

| Key | Does |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 5 s (Shift: 10 s, Alt or Option: 1 s) |
| ↑ / ↓ | Forward / back 1 minute |
| N | New set at the playhead |
| I / O | Move the start / end of the selected set to the playhead |
| C | Make a clip |
| Ctrl+Z / Ctrl+Y | Undo / redo (⌘Z and ⇧⌘Z on a Mac) |
| Enter / Esc | Leave a text box |

## Making Sets

![Cut Sets: the sets](../images/cut-set.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Undo and Redo** | Your last change to the sets, and the ones before it. |
| 2 | **Paste Set Times** | Makes all the sets from a lineup with times. |
| 3 | **New Set** | Starts at the playhead (N). The set before it ends there. |
| 4 | **Artist** | Type the name. The file name fills itself in. |
| 5 | **Export This Set** | Turn it off to leave the set out. |
| 6 | **Start** | Type a time, move it to where you are (I), or play from there. |
| 7 | **End** | The same (O). Play starts 10 seconds before the end. |
| 8 | **File Name** | From the artist and the event. Change it if you like. |
| 9 | **More** | Merge Up and Delete Set. A right-click on a set has them too. |
| 10 | **Exports Folder** | Where the sets go. Click to change it. |
| 11 | **Format** | What they are exported as. *Original* keeps the quality of the stream. |
| 12 | **Extras** | A cover, the same loudness, or fades. |
| 13 | **More** | Copy Tracklist, and the ffmpeg commands to run by hand. |
| 14 | **Export All Sets** | Shows everything once more before it starts. |

1. Go to where an artist starts and press **N** (or **New Set**). The new set starts there, and the one before it ends there.
2. Type the **Artist**: `Mossy` → `Mossy - Neon Picnic Day 1.mp4`.
3. Do that for every artist, and press **O** at the end of the last one.

- **Drag** a set's edge in the lower timeline to move it. Sets that follow each other move together, so no gap opens up.
- **Merge Up** takes a cut away: the set joins the one above it. **Delete Set** removes the set, not any file.
- If you changed a file name yourself, **Automatic File Name** in the same menu puts it back.
- **Undo** takes back anything you did to the sets since you opened the recording, one step at a
  time. In a text box, Ctrl+Z is about what you typed there.
- KandiCUT warns you about overlaps, gaps, two sets with the same file name, waiting-room music in the first set, and a last
  set that runs past the end of the show.
- Everything is saved as you work. **Close Video** puts it away, and it's all there when you open it again.

## Paste Set Times

With a festival's [add-on](add-ons.md#the-timetable), the times of the stage you recorded are filled in already.

Festivals post their set times. **Paste Set Times** turns them into sets, with the artists' names.

![Paste Set Times](../images/lineup.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Lineup** | Paste it as you found it. A line needs a time and a name. |
| 2 | **The Recording Started** | The app remembers this for everything it records. For other videos it guesses. |
| 3 | **The Times Are In** | The time zone of the show. |
| 4 | **The Sets** | Where each one is in the recording, before anything changes. |
| 5 | **Make the Sets** | Says Replace With 6 Sets if there are some already. **Undo** brings those back. |

- It reads the usual ways to write a lineup: `8:00 PM - 9:00 PM Mossy`, `Mossy 20:00`, or the name
  and the time on lines of their own. A set without an end time lasts until the next one.
- Paste several stages at once, each under its name. **Stage** then picks the one you recorded.
- Sets past midnight are fine, and so is a stream that dropped: the app knows when it was away.
- Recordings from before 3.3 and downloaded videos may not have a start time, so KandiCUT guesses
  from the file. Check that one.
- Artists rarely start on the minute. Use the timeline to put each cut in the right spot.

## Exporting

Sets keep the quality of the stream and take seconds each, unless you choose [another format](#export-formats).
**Export All Sets** shows what it's about to do first:

![Export: the question before it starts](../images/export-dialog.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Sets** | With their file names and lengths, and whether one replaces an older one. |
| 2 | **Format** | Click to choose another one. |
| 3 | **Same Loudness** | Every set equally loud. |
| 4 | **Saves To** | Click to choose another folder. |
| 5 | **Size** | About how large they get together. |
| 6 | **Export** | Starts the jobs. (Says Export and Replace if some already exist.) |

- Files appear under their own name only when they're finished, so a sync app like MEGA or Dropbox never uploads half a set. A canceled or
  failed one leaves nothing behind.
- Sets go exactly in the folder it names. Click that folder, here or above the **Export All Sets** button, to choose another one.

## Export Formats

**Format** has the choices, with what each is for.

![Export Format](../images/format.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Video** | *Original* copies the stream as it is. The others make a new video, for older or newer devices. |
| 2 | **For a Video Editor** | Very large files that edit smoothly. |
| 3 | **Only the Sound** | For a phone, a podcast or a music program. |
| 4 | **Size and Time** | About how large your sets get together, and how long it takes. |
| 5 | **Size** | Smaller, if you like. Never larger than the recording. |
| 6 | **Frames per Second** | Fewer make smaller files. |
| 7 | **Quality** | Good is fine for nearly everything. *Fit a File Size…* aims at a number of MB per set. |
| 8 | **Graphics Card** | Much faster. Only there when yours can do the format. |
| 9 | **Use This Format** | Saves it with the preset. The file names get the right ending. |

- **Original** is the default: the same quality, in seconds.
- **H.264** plays everywhere. **H.265** and **AV1** make smaller files for newer devices, and take longer.
- **ProRes** and **DNxHR** are for a video editor. An hour can be more than 100 GB.
- **AAC** copies the sound as it was streamed. **MP3** and **Opus** are made from it, so they're never
  better than AAC. **FLAC** and **WAV** keep it exactly, in larger files.
- Everything that's re-encoded is cut exactly where you set it.
- The sizes are estimates: dark and still shows get smaller, busy ones larger.
- **Custom** takes your own ffmpeg options, like `-c:v libx264 -crf 20 -c:a copy`. Only options for
  the picture, the sound and their quality work. The input, the times and the file name are added
  for you.
- With no graphics card that can do it, the choice isn't there and the processor does the work.
- The format is saved in the [preset](settings.md#presets).

## Extras

**Extras**, next to **Format**, adds something to what you export.

![Extras](../images/extras.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Same Loudness** | Every set equally loud, at the level YouTube and Spotify use. |
| 2 | **Fades** | At the start and end of each file. |
| 3 | **Artist and Event** | Saved inside the file, so they're there even if it's renamed. |
| 4 | **Cover Picture** | For .mp4, .m4a, .mp3 and .flac files. |
| 5 | **Use These** | Saves them with the preset. |

- **Same Loudness** listens to each set first, so exporting takes a little longer. Very loud moments
  are held back, so nothing distorts.
- With *Original*, the picture always stays exactly as it was streamed. Same Loudness and fades only change the
  sound then. To fade the picture too, choose another format.
- **Artist and Event** is on from the start. Music players also show the event as the album.
- The cover is copied when you choose it, so you can move or delete your own picture.
- Your own ffmpeg options (*Custom*) are left alone: they only get the details.
- Extras are saved in the [preset](settings.md#presets).

## The Tracklist

**Copy Tracklist**, under **⋯** next to Export All Sets, makes a list like this, ready for the description of a video:

```
0:00 Start
3:00 Velvet Comet
14:55 Mossy
```

YouTube turns it into chapters when there are at least three, each 10 seconds or longer. It's for a video of the whole recording.

## Clips

Stop at a good moment and press **Make a Clip**, or C.

![Make a Clip](../images/clip.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Picture** | All of it. The clip gets what is in the pink frame: drag that to the part you want. |
| 2 | **Play the Clip** | From its start to its end. |
| 3 | **Shape** | *Upright* is for TikTok, Reels and Shorts. |
| 4 | **Length** | 15, 30, 60 or 90 seconds, or your own, up to 10 minutes. |
| 5 | **Start** | Where you were in the video. Move it, or type a time. |
| 6 | **Part of the Picture** | Which side to keep, or all of it on a blurred background. |
| 7 | **Name on the Picture** | The artist's name, at the top or the bottom. |
| 8 | **File Name** | From the artist and the event, with a number. |
| 9 | **Make the Clip** | It goes in the Exports Folder. The bar at the bottom shows how far it is. |

- Clips are H.264 `.mp4` files, cut exactly, in high quality.
- *Upright* is 1080×1920 and *Square* 1080×1080. *As It Is* keeps the picture of the recording.
- **All of It** keeps the whole picture, on a blurred background.
- **Name on the Picture** writes the artist's name on it, at the top or the bottom. The preview shows how it gets. Change the text if you like, for example to add the event on a second line.
- The next clip starts with the same length and shape.

Next: [Files and Jobs](files-and-jobs.md)
