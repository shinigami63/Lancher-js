set -x
mkdir -p shots
TOKEN=smoketoken123
shot() { adb exec-out screencap -p > shots/$1.png; }
send() { adb shell am broadcast -p com.lancher -a com.lancher.COMMAND --es token $TOKEN --es cmd64 $(printf '%s' "$1" | base64 -w0) | tee -a shots/bridge.txt; }
adb root; adb wait-for-device; sleep 3
adb shell wm size 1080x2340; adb shell wm density 450
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb install -r ci-smoke/media/mt.apk
adb shell am start -n com.lancher/.MainActivity; sleep 8
adb shell am force-stop com.lancher
# A state saved by the previous version, to check the upgrade.
echo '{"version":1,"settings":{"onboarded":true,"gestures":{"doubleTap":{"type":"lock"},"swipeDown":{"type":"notifications"},"swipeLeft":{"type":"none"},"swipeRight":{"type":"search"}},"bridge":{"enabled":true,"token":"smoketoken123"}}}' > seed.json
adb push seed.json /data/local/tmp/state.json
adb shell 'F=/data/data/com.lancher/files; mkdir -p $F; cp /data/local/tmp/state.json $F/state.json; chown $(stat -c %u:%g /data/data/com.lancher) $F $F/state.json; restorecon -R $F'
adb shell cmd notification allow_listener com.lancher/com.lancher.BadgeService
adb shell appwidget grantbind --package com.lancher --user 0
adb shell cmd package set-home-activity com.lancher/.MainActivity
adb logcat -c
adb shell input keyevent HOME; sleep 10
shot 01_home
adb shell screenrecord --time-limit 25 /sdcard/rec.mp4 &
REC=$!
sleep 1
adb shell am start -n t.media/.Main; sleep 3
adb shell input keyevent HOME; sleep 4
shot 02_playing
python3 ci-smoke/tap.py "Play or pause"; sleep 2
shot 03_paused
adb shell input swipe 950 700 120 700 300; sleep 3
shot 04_panel_empty
adb shell input swipe 120 700 950 700 300; sleep 3
shot 05_home_again
wait $REC
adb pull /sdcard/rec.mp4 shots/rec.mp4
python3 - <<'PY'
import json
html = open('ci-smoke/example.html').read()
json.dump({"cmd":"create_widget","name":"Battery","html":html,"position":"panel","width":"half","height":130}, open('create.json','w'))
PY
send "$(cat create.json)"
send '{"cmd":"update_widget","widget":"Now playing","position":"panel","height":300,"index":0}'
send '{"cmd":"open_panel"}'; sleep 4
shot 06_panel_filled
# An Android widget, added from the panel itself.
python3 ci-smoke/tap.py "＋"; sleep 3
shot 07_picker
python3 ci-smoke/tap.py "Digital"; sleep 5
shot 08_panel_with_app_widget
python3 ci-smoke/tap.py "Edit"; sleep 2
shot 09_edit
python3 ci-smoke/tap.py "Done"; sleep 2
adb shell input swipe 540 1500 540 700 300; sleep 2
shot 10_panel_scrolled
adb shell input keyevent HOME; sleep 3
shot 11_home
adb shell input swipe 540 1100 540 1100 900; sleep 2
shot 12_menu
adb shell input keyevent BACK; sleep 1
send '{"cmd":"update_widget","widget":"Now playing","position":"bottom","height":156}'
adb shell input keyevent HOME; sleep 3
shot 13_home_playing_again
send '{"cmd":"list_widgets"}'
send '{"cmd":"get_state"}' > /dev/null
adb shell pidof com.lancher
adb logcat -d | grep -E "FATAL|AndroidRuntime|ReactNativeJS|MEDIATEST|chromium|E lancher|SoLoader" | tail -200 > shots/log.txt
