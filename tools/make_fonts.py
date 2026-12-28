"""字型子集：只留遊戲用到的字。改了文字後要重跑。字型皆為 OFL 授權。"""
import glob, os, subprocess, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); S = 'D:/Claude/assets/庫/字型/'
t = {c for f in glob.glob(R + '/js/*.js') + [R + '/index.html'] for c in open(f, encoding='utf8').read()} | {chr(i) for i in range(32, 127)}
open(R + '/fonts/chars.txt', 'w', encoding='utf8').write(''.join(sorted(c for c in t if c >= ' ')))
for src, out in [('zenmarugothic/ZenMaruGothic-Medium.ttf', 'maru'), ('zenmarugothic/ZenMaruGothic-Bold.ttf', 'maru-b'), ('lxgwwenkaitc/LXGWWenKaiTC-Bold.ttf', 'kai')]:
    subprocess.run([sys.executable, '-m', 'fontTools.subset', S + src, f'--text-file={R}/fonts/chars.txt', '--flavor=woff2', f'--output-file={R}/fonts/{out}.woff2'], check=True)
    print(out, os.path.getsize(f'{R}/fonts/{out}.woff2') // 1024, 'KB')
os.remove(R + '/fonts/chars.txt')
