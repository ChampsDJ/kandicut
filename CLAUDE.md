# CLAUDE.md — mnl-vods

Local web app (Node, no dependencies) that captures the MNL Twitch stream with
streamlink and cuts it into per-DJ sets with ffmpeg. Read `README.md` first.

## Hard rules

- **No AI attribution, ever.** No `Co-Authored-By: Claude`, no "Generated with
  Claude Code", nothing similar in commits, PRs or files.
- Never `git push --force` or rewrite history unless the user asks for that
  exact action.
- Keep it dependency-free (Node built-ins only, plain browser JS, no build step).
- The server must keep listening on `127.0.0.1` only, keep the Host-header
  check and the JSON-only rule for state-changing requests, and only touch
  bare file names inside the configured recordings folder.
- Never delete or overwrite the user's recordings without an explicit
  confirmation in the UI.
- LF line endings.

## Working on it

```bash
npm run dev     # server with auto-restart, http://localhost:4545
npm test        # node:test unit tests in test/
```

- `public/js/time.js` is shared by the server and the browser. Keep it free of
  Node and DOM APIs.
- `data/` is git-ignored: user settings, saved set lists, loudness cache.
- To test exports without touching real recordings, point Settings →
  Recordings folder at a scratch folder and make a test clip with
  `ffmpeg -f lavfi -i testsrc -f lavfi -i sine -t 120 -c:v libx264 -c:a aac -f mpegts EDCMNL-99.ts`.
- Some apps install a cut-down `ffmpeg.exe` on PATH (no libx264).
  `server/tools.js` detects this and switches to a full build. Don't
  remove that check.
