#!/system/bin/sh
# Send one command to Lancher's Claude bridge and print the JSON answer.
#
#   LANCHER_TOKEN=<token> sh tools/lancher.sh '{"cmd":"get_state"}'
#   LANCHER_TOKEN=<token> sh tools/lancher.sh get_state      # a bare command name works too
#
# Works from adb shell, Shizuku, Termux or any shell on the phone. See docs/CLAUDE_BRIDGE.md.

if [ -z "$LANCHER_TOKEN" ]; then
  echo '{"ok":false,"error":"Set LANCHER_TOKEN (Lancher > Settings > Claude bridge)."}'
  exit 2
fi

CMD=${1:-help}
case "$CMD" in
  \{*) ;;
  *) CMD="{\"cmd\":\"$CMD\"}" ;;
esac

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
