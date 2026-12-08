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
mark() { adb shell log -t LTOUCH "== $1"; }
# A finger holds for a moment; an instant "input tap" would hide touch problems.
press() { adb shell input swipe $1 $2 $1 $2 ${3:-160}; }
adb shell am start -n t.media/.Main; sleep 5
adb shell input keyevent HOME; sleep 5
shot 02_home_nothing_playing
adb shell screenrecord --time-limit 8 /sdcard/rec.mp4 &
REC=$!
sleep 1
adb shell am broadcast -a t.media.PLAY -p t.media
sleep 3
shot 03_playing_arrived
wait $REC
adb pull /sdcard/rec.mp4 shots/rec.mp4
adb shell dumpsys activity top > shots/views.txt
mark "tap play"; press 723 1880; sleep 2
mark "tap play again"; press 723 1880 250; sleep 2
mark "tap next"; press 884 1880; sleep 2
mark "tap previous"; press 563 1880; sleep 2
mark "wobbly tap"; adb shell input swipe 718 1874 728 1888 140; sleep 2
shot 04_after_taps
mark "drag seek"; adb shell input swipe 520 1760 900 1766 700; sleep 4; shot 05_after_seek
mark "long press title"; press 600 1630 1200; sleep 2; shot 06_long_press_widget
mark "long press button"; press 723 1880 1200; sleep 2; shot 07_long_press_button
mark "swipe up on empty"; adb shell input swipe 540 1300 540 400 300; sleep 3; shot 08_drawer
adb shell input keyevent BACK; sleep 2
mark "long press empty"; press 540 1000 1200; sleep 2; shot 09_long_press_empty
adb shell input keyevent BACK; sleep 2
mark "panel"; adb shell input swipe 950 700 120 700 300; sleep 3
python3 - <<'PY'
import json
html = open('ci-smoke/example.html').read()
json.dump({"cmd":"create_widget","name":"Battery","html":html,"position":"panel","width":"half","height":130}, open('create.json','w'))
json.dump({"cmd":"create_widget","name":"Tall","html":"<div style='height:100%;border-radius:28px;background:#345;color:#fff;padding:20px;font-size:22px'>Tall widget</div>","position":"panel","width":"full","height":600}, open('tall.json','w'))
PY
send "$(cat create.json)"
send "$(cat tall.json)"
send '{"cmd":"update_widget","widget":"Now playing","position":"panel","height":156,"index":0}'
send '{"cmd":"open_panel"}'; sleep 4
mark "panel tap play"; press 723 590; sleep 2; shot 10_panel
mark "panel scroll from widget"; adb shell input swipe 540 1500 540 700 300; sleep 3; shot 11_panel_scrolled
adb shell input swipe 540 700 540 1900 200; sleep 2
mark "panel close"; adb shell input swipe 150 1600 950 1600 250; sleep 3; shot 12_panel_closed_swipe_on_widget
send '{"cmd":"delete_widget","widget":"Tall"}'
send '{"cmd":"open_panel"}'; sleep 3
python3 ci-smoke/tap.py "＋"; sleep 3
python3 ci-smoke/tap.py "Search widgets"; sleep 1
adb shell input text Analog; sleep 2
adb shell input keyevent BACK; sleep 2
adb shell input tap 968 596; sleep 6; shot 13_panel_app_widget
python3 ci-smoke/tap.py "Edit"; sleep 2; shot 14_edit
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb shell cat /sdcard/u.xml > shots/edit.xml
python3 - <<'PY'
import re, subprocess
x = open('shots/edit.xml').read()
found = re.findall(r'content-desc="Move to the home screen"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x)
if found:
    a, b, c, d = map(int, found[-1])
    subprocess.run(['adb', 'shell', 'input', 'tap', str((a + c) // 2), str((b + d) // 2)])
else:
    print('no home button')
PY
sleep 2
adb shell input keyevent HOME; sleep 4
shot 15_home_app_widget
mark "app widget tap"; press 540 ${AW_Y:-760} 160; sleep 4; shot 16_after_app_widget_tap
adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity" | head -2 > shots/top.txt
adb shell input keyevent HOME; sleep 3
mark "menu"; press 540 1000 1200; sleep 3; shot 17_menu
adb shell input keyevent BACK
send '{"cmd":"list_widgets"}'
adb shell pidof com.lancher
adb logcat -d | grep -E "FATAL|ReactNativeJS|MEDIATEST|LTOUCH" | tail -200 > shots/log.txt
