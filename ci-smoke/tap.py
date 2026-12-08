"""Tap the first thing on screen whose text or description contains the argument."""
import re, subprocess, sys, xml.etree.ElementTree as ET
def sh(*a): return subprocess.run(['adb', *a], capture_output=True, text=True).stdout
for attempt in range(3):
    sh('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    xml = sh('shell', 'cat', '/sdcard/u.xml')
    if not xml.startswith('<?xml'):
        continue
    for n in ET.fromstring(xml).iter('node'):
        if sys.argv[1] in (n.get('text', '') + ' ' + n.get('content-desc', '')):
            x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
            print('tap', sys.argv[1], (x1 + x2) // 2, (y1 + y2) // 2)
            sh('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
            sys.exit(0)
print('NOT FOUND:', sys.argv[1], [n.get('text') or n.get('content-desc') for n in ET.fromstring(xml).iter('node') if n.get('text') or n.get('content-desc')])
