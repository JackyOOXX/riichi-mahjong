"""背景音樂：D:/Claude/music_ai/成品 的原創曲(ACE-Step 本機產生) → 去頭尾靜音、響度統一、壓成 audio/bgm_*.mp3"""
import os, re, subprocess, imageio_ffmpeg
from concurrent.futures import ThreadPoolExecutor
FF = imageio_ffmpeg.get_ffmpeg_exe(); SRC = 'D:/Claude/music_ai/成品/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio')
PICK = {'lobby': '麻將_大廳_11', 'table1': '麻將_對局_21', 'table2': '麻將_對局_22', 'final': '麻將_決戰_31'}
def info(f):
    r = subprocess.run([FF, '-hide_banner', '-nostats', '-i', f, '-af', 'silencedetect=n=-45dB:d=0.8,ebur128=framelog=quiet:peak=true', '-f', 'null', '-'], capture_output=True).stderr.decode('utf8', 'replace')
    return re.findall(r'Duration: \S+|I: +\S+ LUFS|LRA: +\S+ LU|Peak: +\S+|silence_start: \S+|silence_duration: \S+', r)
def make(kv):
    k, n = kv; o = os.path.join(OUT, f'bgm_{k}.mp3')
    subprocess.run([FF, '-y', '-loglevel', 'error', '-i', SRC + n + '.mp3', '-map', 'a', '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-20:TP=-2:LRA=9', '-ar', '44100', '-b:a', '96k', o], check=True)
    return k, os.path.getsize(o) // 1024, info(o)
if __name__ == '__main__':
    names = ['麻將_大廳_11', '麻將_大廳_12', '麻將_對局_21', '麻將_對局_22', '麻將_決戰_31', '麻將_決戰_32']
    with ThreadPoolExecutor(6) as ex:
        for n, i in zip(names, ex.map(lambda n: info(SRC + n + '.mp3'), names)): print(n, i)
        for r in ex.map(make, PICK.items()): print(*r)
