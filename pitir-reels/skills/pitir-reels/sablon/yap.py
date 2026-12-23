"""Bu Reels'in sahneleri. Çalıştır: python3 tools/yap.py  (proje klasöründen)

Sıra: assets/vo/metin.txt yaz -> seslendirme -> kelimeler.sh -> burayı doldur -> yap.py
Hazır parçalar ve örnekler için tools/reels_kit.py dosyasına bak.
"""
from pathlib import Path
import reels_kit as k

ROOT = Path(__file__).resolve().parent.parent

# 1) Whisper'ın yanlış duyduğu kelimeler (zamanlar korunur)
words = k.kelimeleri_oku(ROOT, duzeltmeler={}, birlestir=[])
C = k.cumleler(words)            # [(baslangic, bitis, metin), ...]
for n, (a, b, m) in enumerate(C):
    print(f"cümle {n}: {a:5.2f}-{b:5.2f}  {m}")

# 2) Toplam süre: son kelime + ~1 sn kapanış payı (30-60 sn)
SURE = round(max(30.0, words[-1]["end"] + 1.0), 1)

# 3) Sahne sınırları: cümle başları. Son sahne kapanış.
t1 = C[1][0] if len(C) > 1 else 4.0
tk = C[-1][0] if len(C) > 2 else SURE - 4.0

SAHNELER = [
    ("s1", 0.0, t1, k.kanca(ROOT, "s1", "BUNU BİLİYOR MUYDUN?", "Başlık", "3", "kelime")),
    ("s2", t1, tk - t1, k.ara_sahne("s2", "Ara<br/>sahne")),
    ("s3", tk, SURE - tk, k.kapanis(ROOT, "s3")),
]

k.yaz(ROOT, SAHNELER, words, SURE)
