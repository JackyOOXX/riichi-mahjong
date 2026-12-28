"""產生喊聲：先開 VOICEVOX 引擎(D:/Claude/voicevox/engine/windows-cpu/run.exe --port 50121)，再執行本檔。
每位配音一個 mp3 加時間表 voice.json。出處標示：VOICEVOX:四国めたん / ずんだもん / 九州そら"""
import array, io, json, subprocess, sys, urllib.parse, urllib.request, wave, os
import imageio_ffmpeg
U = 'http://127.0.0.1:50121'; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio')
FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICES = [('metan', '四国めたん', 2), ('sora', '九州そら', 16), ('zunda', 'ずんだもん', 3), ('metan2', '四国めたん', 0)]
LINES = {
 'riichi': 'リーチ！', 'tsumo': 'ツモ！', 'ron': 'ロン！', 'pon': 'ポン！', 'chi': 'チー！', 'kan': 'カン！',
 'tenpai': 'テンパイ。', 'start': 'よろしくお願いします。', 'end': 'ありがとうございました。', 'draw': '流局、ですね。',
 'rinshan': '花よ、咲いて。', 'moon': 'しおが、満ちてきた。', 'east': 'トンプウに、乗るよ！', 'dora': 'ドラが、集まってくる。',
 'seer': '一巡先が、見えた。', 'ghost': 'もう、見えないよ。', 'badwait': '悪い待ちほど、よく来る。', 'streak': 'この風、止まらない！',
 'logic': 'ただの、確率です。', 'north': '北の風が、吹く。', 'harvest': '実りの、時間だよ。', 'seal': 'その力、封じます！',
}
def post(path, body=None):
    return urllib.request.urlopen(urllib.request.Request(U + path, data=body or b'', headers={'Content-Type': 'application/json'}), timeout=60).read()
table = {}
for key, who, sid in VOICES:
    pcm = array.array('h'); t = {}; rate = 24000
    for k, text in LINES.items():
        q = json.loads(post(f'/audio_query?speaker={sid}&text=' + urllib.parse.quote(text)))
        q.update(prePhonemeLength=0.03, postPhonemeLength=0.08, speedScale=1.08, intonationScale=1.3, volumeScale=1.0, outputSamplingRate=rate, outputStereo=False)
        w = wave.open(io.BytesIO(post(f'/synthesis?speaker={sid}', json.dumps(q).encode())))
        a = array.array('h', w.readframes(w.getnframes())); peak = max(1, max(abs(x) for x in a)); g = 26000 / peak
        t[k] = [round(len(pcm) / rate, 3), round(len(a) / rate, 3)]
        pcm.extend(int(x * g) for x in a); pcm.extend([0] * int(rate * .25))
        if key == 'metan': print(k, q['kana'], t[k][1])
    subprocess.run([FF, '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', '-', '-b:a', '64k', os.path.join(OUT, f'voice_{key}.mp3')], input=pcm.tobytes(), check=True)
    table[key] = t; print(key, who, round(len(pcm) / rate, 1), 's')
json.dump(table, open(os.path.join(OUT, 'voice.json'), 'w'), separators=(',', ':'))
