#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
mkdir -p docs/media "$tmp/frames"
KAKISUTE_BENCH_READY="$tmp/ready" XDG_CONFIG_HOME="$tmp/config" ./target/release/KakisuteRust >"$tmp/log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -rf "$tmp"' EXIT
for i in $(seq 1 150); do
  if test -f "$tmp/ready" && xdotool search --onlyvisible --pid "$pid" --name Kakisute >/dev/null 2>&1; then break; fi
  kill -0 "$pid"; sleep .2
done
window=$(xdotool search --onlyvisible --pid "$pid" --name Kakisute | head -1)
xdotool windowfocus --sync "$window"
sleep 1
frame(){ sleep .4; import -window "$window" "$tmp/frames/$1.png"; }
xdotool key --window "$window" ctrl+a BackSpace
frame 01
xdotool type --window "$window" --delay 100 pri
frame 02
xdotool key --window "$window" Tab
frame 03
xdotool key --window "$window" quotedbl
xdotool type --window "$window" "Hello, Kakisute!"
xdotool key --window "$window" quotedbl parenright
frame 04
xdotool key --window "$window" ctrl+shift+Return
sleep 2
frame 05
python3 -c 'import json,sys; assert "Hello, Kakisute!" in json.load(open(sys.argv[1]))["drafts"][0]' "$tmp/config/KakisuteRust/settings.json"
cp "$tmp/frames/05.png" docs/media/editor.png
convert -delay 90 "$tmp/frames/01.png" -delay 180 "$tmp/frames/02.png" -delay 100 "$tmp/frames/03.png" -delay 100 "$tmp/frames/04.png" -delay 250 "$tmp/frames/05.png" -resize 1000x -layers Optimize -loop 0 docs/media/demo.gif
