"""whisper-cli -oj çıktısını HyperFrames kelime listesine ve SRT'ye çevirir.

python3 kelimeler.py whisper.json transcript.json transcript.srt [metin.txt]

metin.txt verilirse (seslendirmenin okunduğu metin) Whisper çıktısı ona hizalanır:
- yanlış duyulan kelime  -> metindeki yazımı alır, Whisper'ın zamanını korur
- Whisper'ın atladığı kelime -> komşu kelimelerin zamanından pay alır
- Whisper'ın uydurduğu kelime -> atılır
Her düzeltme ekrana yazılır. Zamanlar hep Whisper'dan gelir, elle tahmin edilmez.
"""
import difflib
import json
import re
import sys


def oku_whisper(src):
    words = []
    for s in json.load(open(src, encoding="utf-8"))["transcription"]:
        text = s["text"].strip()
        # boş, müzik notası ya da köşeli parantezli ([MÜZİK]) parçaları at
        if not text or re.fullmatch(r"[\W♪�]+", text) or re.fullmatch(r"\[.*\]|\(.*\)", text):
            continue
        a, b = s["offsets"]["from"] / 1000, s["offsets"]["to"] / 1000
        if b > a:
            words.append({"text": text, "start": a, "end": b})
    return words


def norm(t):
    return re.sub(r"[^\wçğıöşüâîû]", "", t.replace("İ", "i").replace("I", "ı").lower())


def dagit(metin_kelimeleri, a, b):
    """[a, b) aralığını kelimelere harf sayısına göre böl."""
    toplam = sum(max(1, len(norm(m))) for m in metin_kelimeleri)
    out, t = [], a
    for m in metin_kelimeleri:
        d = (b - a) * max(1, len(norm(m))) / toplam
        out.append({"text": m, "start": t, "end": t + d})
        t += d
    return out


def hizala(words, metin):
    script = metin.split()
    sm = difflib.SequenceMatcher(a=[norm(w["text"]) for w in words], b=[norm(m) for m in script], autojunk=False)
    out = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            for w, m in zip(words[i1:i2], script[j1:j2]):
                out.append({**w, "text": m})
        elif op == "replace":
            if i2 - i1 == j2 - j1:
                for w, m in zip(words[i1:i2], script[j1:j2]):
                    out.append({**w, "text": m})
            else:
                out += dagit(script[j1:j2], words[i1]["start"], words[i2 - 1]["end"])
            print(f"  düzeltildi: {' '.join(w['text'] for w in words[i1:i2])!r} -> {' '.join(script[j1:j2])!r}")
        elif op == "delete":
            print(f"  atıldı (metinde yok): {' '.join(w['text'] for w in words[i1:i2])!r}")
        elif op == "insert":
            print(f"  eklendi (Whisper atlamış): {' '.join(script[j1:j2])!r}")
            out.append({"eksik": script[j1:j2]})
    # Atlanan kelimelere zaman ver: önceki kelimenin sonu ile sonrakinin başı arasındaki boşluk;
    # boşluk kısaysa sonraki kelimeyle birlikte onun süresini paylaşır.
    son = []
    for n, x in enumerate(out):
        if "eksik" not in x:
            son.append(x)
            continue
        onceki_bitis = son[-1]["end"] if son else 0.0
        sonraki = next((y for y in out[n + 1:] if "eksik" not in y), None)
        bas = onceki_bitis
        bit = sonraki["start"] if sonraki else onceki_bitis + 0.4 * len(x["eksik"])
        if bit - bas >= 0.18 * len(x["eksik"]) or sonraki is None:
            # sessizliğin tamamını değil, konuşmanın başladığı sonunu al (kelime başına en çok 0.45 sn)
            bas = max(bas, bit - 0.45 * len(x["eksik"]))
            son += dagit(x["eksik"], bas, bit)
        else:
            parca = dagit(x["eksik"] + [sonraki["text"]], bas, sonraki["end"])
            son += parca[:-1]
            sonraki["start"] = parca[-1]["start"]
    return son


def main():
    src, out_json, out_srt = sys.argv[1:4]
    words = oku_whisper(src)
    if len(sys.argv) > 4:
        metin = open(sys.argv[4], encoding="utf-8").read()
        print(f"metne hizalanıyor: {sys.argv[4]}")
        words = hizala(words, metin)
    words = [{"id": f"w{n}", "text": w["text"], "start": round(w["start"], 3), "end": round(w["end"], 3)} for n, w in enumerate(words)]
    json.dump(words, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    def ts(t):
        ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
        return f"{h:02}:{m:02}:{s:02},{ms:03}"

    with open(out_srt, "w", encoding="utf-8") as f:
        for i, w in enumerate(words, 1):
            f.write(f"{i}\n{ts(w['start'])} --> {ts(w['end'])}\n{w['text']}\n\n")
    print(f"{len(words)} kelime → {out_json}")


if __name__ == "__main__":
    main()
