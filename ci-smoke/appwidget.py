import re, subprocess, time

def adb(*a):
    return subprocess.run(['adb', 'shell'] + list(a), capture_output=True, text=True).stdout

def nodes():
    adb('uiautomator', 'dump', '/sdcard/u.xml')
    out = []
    for n in re.findall(r'<node [^>]*>', adb('cat', '/sdcard/u.xml')):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', n))
        a['box'] = list(map(int, re.findall(r'\d+', a.get('bounds', '[0,0][0,0]'))))
        out.append(a)
    return out

def tap_node(match):
    for n in nodes():
        if match(n):
            x1, y1, x2, y2 = n['box']
            adb('input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
            return True
    return False

def shot(name):
    with open(f'shots/{name}.png', 'wb') as f:
        f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)

def top():
    return ' '.join(l.strip() for l in adb('dumpsys', 'activity', 'activities').splitlines() if 'topResumedActivity' in l)

def widget():
    boxes = [n['box'] for n in nodes() if 'deskclock' in n.get('resource-id', '')]
    return max(boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1])) if boxes else None

def say(*a):
    print(*a)
    with open('shots/appwidget.txt', 'a') as f:
        f.write(' '.join(str(x) for x in a) + '\n')

# The clock asks which face to use before it hands the widget over.
if 'Clock Face' in str(nodes()) or any('Clock Face' in n.get('text', '') for n in nodes()):
    adb('input', 'tap', '540', '690')
    time.sleep(2)
    say('confirm button', tap_node(lambda n: re.fullmatch(r'(?i)done|save|apply|add|ok', n.get('text', '')) is not None))
    time.sleep(5)
shot('13_panel_app_widget')
say('edit', tap_node(lambda n: n.get('text') == 'Edit'))
time.sleep(2)
homes = [n for n in nodes() if n.get('content-desc') == 'Move to the home screen']
if homes:
    x1, y1, x2, y2 = homes[-1]['box']
    adb('input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
say('moved home', bool(homes))
time.sleep(2)
adb('input', 'keyevent', 'HOME')
time.sleep(5)
shot('15_home_app_widget')
box = widget()
say('app widget box', box)
if box:
    x, y = str((box[0] + box[2]) // 2), str((box[1] + box[3]) // 2)
    adb('input', 'swipe', x, y, x, y, '160')
    time.sleep(4)
    shot('16_after_app_widget_tap')
    say('after tap', top())
    adb('input', 'keyevent', 'HOME')
    time.sleep(3)
    adb('input', 'swipe', x, y, x, y, '1200')
    time.sleep(3)
    shot('16b_app_widget_long_press')
    say('after long press', top())
    adb('input', 'keyevent', 'BACK')
    time.sleep(2)
    adb('input', 'swipe', x, y, x, '300', '300')
    time.sleep(3)
    shot('16c_swipe_up_from_app_widget')
    adb('input', 'keyevent', 'BACK')
    time.sleep(2)
