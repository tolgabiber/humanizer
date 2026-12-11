"""whisper-cli -oj çıktısını HyperFrames kelime listesine ve SRT'ye çevirir.
python3 kelimeler.py whisper.json transcript.json transcript.srt"""
import json, re, sys

src, out_json, out_srt = sys.argv[1:4]
segs = json.load(open(src, encoding="utf-8"))["transcription"]
words = []
for s in segs:
    text = s["text"].strip()
    # boş, müzik notası ya da köşeli parantezli ([MÜZİK]) parçaları at
    if not text or re.fullmatch(r"[\W♪�]+", text) or re.fullmatch(r"\[.*\]|\(.*\)", text):
        continue
    a, b = s["offsets"]["from"] / 1000, s["offsets"]["to"] / 1000
    if b <= a:
        continue
    words.append({"id": f"w{len(words)}", "text": text, "start": round(a, 3), "end": round(b, 3)})

json.dump(words, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

def ts(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"

with open(out_srt, "w", encoding="utf-8") as f:
    for i, w in enumerate(words, 1):
        f.write(f"{i}\n{ts(w['start'])} --> {ts(w['end'])}\n{w['text']}\n\n")
print(f"{len(words)} kelime → {out_json}")
