#!/bin/sh
# Starts MNL VODs on macOS or Linux and opens it in your browser.
# Windows: use start.cmd.
cd "$(dirname "$0")" || exit 1

# The major version of a node program; 0 if it doesn't run.
major() {
  v=$("$1" -p 'parseInt(process.versions.node)' 2>/dev/null) || v=0
  case "$v" in ''|*[!0-9]*) v=0 ;; esac
  echo "$v"
}

# Use the node that comes with the download, if there is one; else the node on
# PATH if it's new enough. Started from a desktop icon, PATH
# may lack it or have an old one: then take the newest in the usual places.
node=node
[ -x tools/node/node ] && node=tools/node/node
best=$(major "$node")
if [ "$best" -lt 20 ]; then
  for n in "$HOME"/.nvm/versions/node/*/bin/node "$HOME/.volta/bin/node" /opt/homebrew/bin/node /usr/local/bin/node /opt/local/bin/node /snap/bin/node "$HOME/.local/bin/node"; do
    [ -x "$n" ] || continue
    v=$(major "$n")
    if [ "$v" -gt "$best" ]; then best=$v; node=$n; fi
  done
fi

if [ "$best" -lt 20 ]; then
  echo "MNL VODs needs Node.js 20 or newer: https://nodejs.org"
  status=1
else
  "$node" server/index.js --open "$@"
  status=$?
fi

# Keep the window open long enough to read what went wrong.
if [ "$status" -ne 0 ] && [ -t 0 ]; then
  printf 'Press Enter to close. '
  read -r _
fi
exit "$status"
