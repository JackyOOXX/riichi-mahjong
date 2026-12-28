"""主視覺與紋樣(全部程式畫的 SVG)：img/hero.svg、img/table.svg"""
import math, os, random
R = random.Random(7); O = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img')
W, H = 1040, 460
def ridge(y, amp, seed, c, op=1):
    r = random.Random(seed); a, b, p = r.uniform(.004, .007), r.uniform(.011, .017), r.uniform(0, 6)
    pts = [(x, y - amp * (math.sin(x * a + p) * .7 + math.sin(x * b + p * 2) * .3)) for x in range(0, W + 27, 26)]
    d = f'M0 {H}L' + 'L'.join(f'{x} {v:.1f}' for x, v in pts) + f'L{W} {H}Z'
    return f'<path d="{d}" fill="{c}" opacity="{op}"/>'
def flower(x, y, s, rot, c='#f6c3cd'):
    pet = ''.join(f'<path transform="rotate({72*i})" d="M0 0C-7 -5 -7 -14 -2 -17L0 -14.5L2 -17C7 -14 7 -5 0 0Z"/>' for i in range(5))
    dots = ''.join(f'<circle cx="{5.5*math.sin(a):.1f}" cy="{-5.5*math.cos(a):.1f}" r=".9"/>' for a in [math.radians(36 + 72 * i) for i in range(5)])
    return f'<g transform="translate({x:.0f} {y:.0f}) rotate({rot:.0f}) scale({s:.2f})"><g fill="{c}" stroke="#eba6b5" stroke-width=".7">{pet}</g><g fill="#d9849a"><circle r="1.6"/>{dots}</g></g>'
s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice"><defs>'
 '<linearGradient id="s" x2="0" y2="1"><stop stop-color="#cfdcec"/><stop offset=".45" stop-color="#f3dfe3"/><stop offset=".8" stop-color="#fdeedd"/></linearGradient>'
 '<linearGradient id="f" x2="0" y2="1"><stop stop-color="#a9b3d3"/><stop offset="1" stop-color="#d9d3e4"/></linearGradient>'
 '<radialGradient id="g"><stop stop-color="#fff6e4"/><stop offset="1" stop-color="#fff6e4" stop-opacity="0"/></radialGradient>'
 '<pattern id="w" width="40" height="20" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff" stroke-width="1.3" opacity=".55">'
 + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y in [(0, 20), (40, 20), (20, 30), (20, 10)] for r in (19, 13, 7)) + '</g></pattern></defs>',
 f'<rect width="{W}" height="{H}" fill="url(#s)"/><circle cx="700" cy="180" r="190" fill="url(#g)"/><circle cx="700" cy="180" r="62" fill="#f6b9a6" opacity=".85"/>']
for x, y, w in [(90, 120, 190), (560, 95, 150), (830, 215, 200), (330, 205, 130)]:   # 霞雲
    s.append(f'<g fill="#fff" opacity=".6"><rect x="{x}" y="{y}" width="{w}" height="11" rx="5.5"/><rect x="{x+34}" y="{y+16}" width="{w*.72:.0f}" height="9" rx="4.5"/></g>')
s.append('<path d="M250 345C340 290 392 214 432 170Q440 162 450 166L462 171L476 165L490 172L503 166Q512 163 520 171C562 214 616 292 706 345Z" fill="url(#f)"/>'
 '<path d="M432 170Q440 162 450 166L462 171L476 165L490 172L503 166Q512 163 520 171L549 206L532 200L520 214L505 199L490 217L474 200L459 215L446 200L428 208L407 199Z" fill="#fffafa"/>')
s += [ridge(332, 20, 3, '#c3cbdc', .9), ridge(352, 18, 8, '#bdd0c4'), ridge(376, 14, 5, '#a8c3aa'),
 f'<path d="M0 402Q260 388 520 400T{W} 396V{H}H0Z" fill="#a9cbd0"/><path d="M0 402Q260 388 520 400T{W} 396V{H}H0Z" fill="url(#w)"/>',
 '<g fill="#d98476"><path d="M838 326Q880 336 922 326L924 335Q880 344 836 335Z"/><rect x="846" y="345" width="68" height="6"/><path d="M852 336H859L856 412H848ZM901 336H908L912 412H904Z"/></g>']
br = [((1040, 40), (900, 48), (800, 100)), ((930, 52), (880, 90), (868, 140)), ((990, 44), (960, 100), (965, 160)), ((0, 20), (90, 30), (170, 84)), ((70, 32), (100, 80), (96, 130))]
for i, (a, b, c) in enumerate(br): s.append(f'<path d="M{a[0]} {a[1]}Q{b[0]} {b[1]} {c[0]} {c[1]}" stroke="#8d7470" stroke-width="{[11,5,5,9,4][i]}" stroke-linecap="round" fill="none"/>')
for a, b, c in br:
    for _ in range(13):
        t = R.uniform(.12, 1.04); q = lambda j: (1-t)**2*a[j] + 2*t*(1-t)*b[j] + t*t*c[j]
        s.append(flower(q(0) + R.uniform(-24, 24), q(1) + R.uniform(-20, 24), R.uniform(.85, 1.5), R.uniform(0, 72), R.choice(['#f9d0d8', '#f6c3cd', '#fbe0e4'])))
for _ in range(16): s.append(f'<ellipse cx="{R.uniform(120,960):.0f}" cy="{R.uniform(120,430):.0f}" rx="6" ry="3.4" fill="#f5bccb" transform="rotate({R.uniform(-15,15):.0f})" opacity=".85"/>')
open(os.path.join(O, 'hero.svg'), 'w', encoding='utf8').write(''.join(s) + '</svg>')
# 牌桌布：麻葉紋，極淡
a = 30; h = a * math.sqrt(3) / 2; L = []
for ox, oy in [(0, 0), (a * 1.5, h), (a * 1.5, -h), (0, 2 * h), (a * 3, 0), (a * 3, 2 * h), (a * 1.5, 3 * h)]:
    P = [(ox + a * math.cos(math.radians(60 * i)), oy + a * math.sin(math.radians(60 * i))) for i in range(6)]
    for i in range(6):
        p, q = P[i], P[(i + 1) % 6]; m = ((ox + p[0] + q[0]) / 3, (oy + p[1] + q[1]) / 3)
        L += [((ox, oy), p), (p, q), (m, p), (m, q), (m, (ox, oy))]
open(os.path.join(O, 'table.svg'), 'w', encoding='utf8').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{a*3}" height="{2*h:.2f}"><path fill="none" stroke="#fff" stroke-width=".8" opacity=".32" d="' + ''.join(f'M{p[0]:.1f} {p[1]:.1f}L{q[0]:.1f} {q[1]:.1f}' for p, q in L) + '"/></svg>')
