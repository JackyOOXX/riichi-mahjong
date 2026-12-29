"""上線前必跑：把三份樣式寫進 index.html、替程式檔加上版本碼。
手機網路不穩時曾經只少載一份樣式，畫面變成新舊混搭；寫進主頁就不會載到一半。
樣式仍在 css/ 修改，改完執行 python tools/build.py。"""
import glob, hashlib, json, os, re
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
rd = lambda p: open(os.path.join(R, p), encoding='utf8').read()
css = '\n'.join(rd(f'css/{n}.css') for n in ('style', 'theme', 'table')).replace('url(../', 'url(')
assert '</style' not in css
js = sorted(os.path.basename(f) for f in glob.glob(R + '/js/*.js'))
v = hashlib.sha256(''.join(rd('js/' + f) for f in js).encode()).hexdigest()[:10]
imap = json.dumps({'imports': {f'./js/{f}': f'./js/{f}?v={v}' for f in js}})
h = rd('index.html')
new = f'<!-- 產生區：由 tools/build.py 寫入，請勿手改 -->\n<style>\n{css}\n</style>\n<script type="importmap">{imap}</script>\n<!-- 產生區結束 -->'
h, n = re.subn(r'<!-- 產生區：.*?產生區結束 -->', lambda m: new, h, flags=re.S)
assert n == 1
h, n = re.subn(r'src="js/main\.js[^"]*"', f'src="js/main.js?v={v}"', h)
assert n == 1
open(os.path.join(R, 'index.html'), 'w', encoding='utf8', newline='\n').write(h)
print('樣式', len(css) // 1024, 'KB，版本', v)
