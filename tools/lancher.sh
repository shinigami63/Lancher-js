#!/system/bin/sh
# Send one command to Lancher's Claude bridge and print the JSON answer.
#
#   sh tools/lancher.sh get_state
#   sh tools/lancher.sh '{"cmd":"list_apps","filter":"wa"}'
#
# The address and token come from LANCHER_URL / LANCHER_TOKEN if you set them, otherwise from the
# files Lancher writes on the phone (Settings > Claude bridge > Connect automatically):
#   Termux:        ~/.lancher/bridge.env
#   Shizuku / adb: /sdcard/Android/data/com.lancher/files/bridge.env
# Works from adb shell, Shizuku, Termux or any shell on the phone. See docs/CLAUDE_BRIDGE.md.

if [ -z "$LANCHER_TOKEN" ]; then
  for f in "$HOME/.lancher/bridge.env" /sdcard/Android/data/com.lancher/files/bridge.env; do
    if [ -r "$f" ]; then
      . "$f"
      break
    fi
  done
fi

if [ -z "$LANCHER_TOKEN" ]; then
  echo '{"ok":false,"error":"No token. Turn on Lancher > Settings > Claude bridge > Connect automatically, or set LANCHER_TOKEN."}'
  exit 2
fi

CMD=${1:-help}
case "$CMD" in
  \{*) ;;
  *) CMD="{\"cmd\":\"$CMD\"}" ;;
esac

# The local endpoint: no 9 second limit and a plain answer.
if [ -n "$LANCHER_URL" ] && command -v curl >/dev/null 2>&1; then
  if printf '%s' "$CMD" | curl -s --max-time 40 -H "X-Lancher-Token: $LANCHER_TOKEN" \
      --data-binary @- "$LANCHER_URL/cmd"; then
    echo
    exit 0
  fi
fi

# Fallback: a broadcast (Android gives it about 9 seconds).
B64=$(printf '%s' "$CMD" | base64 -w 0 2>/dev/null || printf '%s' "$CMD" | base64 | tr -d '\n')

OUT=$(am broadcast -p com.lancher -a com.lancher.COMMAND \
  --es token "$LANCHER_TOKEN" --es cmd64 "$B64" 2>&1)

DATA=$(printf '%s\n' "$OUT" | sed -n 's/^Broadcast completed: result=[-0-9]*, data="\(.*\)"$/\1/p')
if [ -n "$DATA" ]; then
  printf '%s\n' "$DATA"
else
  printf '{"ok":false,"error":"No answer from Lancher. Is it installed and set as the home app?","raw":"%s"}\n' \
    "$(printf '%s' "$OUT" | tr '\n"' "  ")"
  exit 1
fi
