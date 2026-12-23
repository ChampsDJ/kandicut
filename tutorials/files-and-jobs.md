# Files and Jobs

## Files

![Files](../docs/images/files.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Recordings Folder** | Everything in it, newest first. |
| 2 | **Refresh** | Read the folder again. |
| 3 | **Open Folder** | Opens it in your computer's file manager. |
| 4 | **Convert** | `.ts` → `.mp4`, without re-encoding. (Convert Again if there's already an `.mp4`.) |
| 5 | **Open in Cutter** | Opens the recording in Cut Sets. |
| 6 | **Select** | Tick files to delete several at once. The box on top ticks them all. |
| 7 | **Delete Selected** | Deletes the ticked files, after one question that names them all. |
| 8 | **Delete** | Deletes the file for good, after you confirm. |
| 9 | **Exports Folder** | The sets in it, newest first. |
| 10 | **An Exported Set** | With its size, date and Delete button. |

- **Convert** remuxes a `.ts` to `.mp4` (`ffmpeg -c copy -movflags
  +faststart`). It takes a few minutes and doesn't re-encode. This happens
  automatically after each capture, unless you untick **Convert to .mp4
  when it ends** on the Capture tab.
- **Delete** removes a file for good, not to the Recycle Bin or Trash. It
  always asks first, and it refuses while the file is being recorded or used by a job.
- **Sound** that you exported, like an `.mp3`, is listed under **Exported Sets**, when that's a folder
  of its own.
- **Several at once:** tick the files, or the box on top for all of them, and press
  **Delete Selected**. One question names every file first.
- **Convert Again** replaces the `.mp4` only once the new one is finished.

## The Jobs Bar

Converting, exporting, making clips, the audio analysis, downloading a video and building the site are
jobs. They run one at a time, in order; only downloads run next to the others. The bar
sits at the bottom of every tab and says what's going on, captures included: whether one is
still waiting for the stream or recording. Its rainbow line only moves while something
records or a job runs.

![The Jobs bar](../docs/images/jobs.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Jobs** | What is running and how far it is. Click to open or close. |
| 2 | **Status** | Queued, running, done, failed or canceled. |
| 3 | **Progress** | With the time left. |
| 4 | **Cancel** | Stops the job. Nothing half-written is left behind. |
| 5 | **Command & Log** | The exact command and its output. |
| 6 | **Clear Finished** | Tidies the list. |
