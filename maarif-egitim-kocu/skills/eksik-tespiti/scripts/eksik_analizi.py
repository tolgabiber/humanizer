#!/usr/bin/env python3
"""Eksik tespiti: sınav/deneme sonuç CSV'sinden konu bazlı ustalık raporu üretir.

Kullanım:
    python3 eksik_analizi.py sonuc.csv [--json]

Sütunlar (başlık satırı zorunlu; ayraç ',' veya ';'):
    soru, konu, dogru_cevap, ogrenci_cevap, puan, [hata_turu], [emin]

- Açık uçlu sorularda ogrenci_cevap alanı "alınan/tam" (ör. 6/10) olabilir.
- emin = "tahmin" ise doğru cevap yarım ağırlıkla sayılır (şans payı).
Sadece standart kütüphane kullanır.
"""
import csv
import json
import sys
from collections import Counter, OrderedDict

HATA_ADLARI = {
    "K": "Kavram eksiği/yanılgısı",
    "I": "İşlem/uygulama hatası",
    "O": "Okuma/anlama",
    "D": "Dikkat",
    "S": "Süre (boş/yarım)",
    "N": "Ön koşul eksiği",
}


def duzey(yuzde):
    if yuzde >= 85:
        return "🟢 Ustalaştı"
    if yuzde >= 60:
        return "🟡 Gelişiyor"
    return "🔴 Eksik"


def sayi(deger, varsayilan=0.0):
    try:
        return float(str(deger).replace(",", ".").strip())
    except (TypeError, ValueError):
        return varsayilan


def satirlari_oku(yol):
    with open(yol, encoding="utf-8-sig", newline="") as f:
        ornek = f.read(2048)
        f.seek(0)
        ayrac = ";" if ornek.count(";") > ornek.count(",") else ","
        okuyucu = csv.DictReader(f, delimiter=ayrac)
        okuyucu.fieldnames = [a.strip().lower() for a in okuyucu.fieldnames or []]
        eksik = {"soru", "konu", "dogru_cevap", "ogrenci_cevap", "puan"} - set(okuyucu.fieldnames)
        if eksik:
            sys.exit(f"Hata: CSV'de eksik sütun(lar): {', '.join(sorted(eksik))}")
        return [{k: (v or "").strip() for k, v in r.items() if k} for r in okuyucu]


def puanla(r):
    """(alınan, tam, durum) döndürür. durum: dogru | kismi | yanlis | bos"""
    tam = sayi(r["puan"], 1.0) or 1.0
    cevap = r["ogrenci_cevap"]
    if not cevap:
        return 0.0, tam, "bos"
    if "/" in cevap:  # açık uçlu: alınan/tam
        alinan_s, _, tam_s = cevap.partition("/")
        alinan = sayi(alinan_s)
        tam = sayi(tam_s, tam) or tam
        durum = "dogru" if alinan >= tam else ("kismi" if alinan > 0 else "yanlis")
        return alinan, tam, durum
    if cevap.casefold() == r["dogru_cevap"].casefold():
        return tam, tam, "dogru"
    return 0.0, tam, "yanlis"


def analiz(satirlar):
    konular = OrderedDict()
    hatalar = Counter()
    toplam_alinan = toplam_tam = 0.0
    for r in satirlar:
        alinan, tam, durum = puanla(r)
        tahmin = r.get("emin", "").casefold().startswith("tahmin")
        etkin = alinan * (0.5 if tahmin and durum == "dogru" else 1.0)
        k = konular.setdefault(r["konu"] or "(konu yok)", {
            "soru_sayisi": 0, "alinan": 0.0, "etkin": 0.0, "tam": 0.0,
            "tahminle_dogru": 0, "hatalar": Counter(), "yanlis_sorular": []})
        k["soru_sayisi"] += 1
        k["alinan"] += alinan
        k["etkin"] += etkin
        k["tam"] += tam
        if tahmin and durum == "dogru":
            k["tahminle_dogru"] += 1
        if durum != "dogru":
            k["yanlis_sorular"].append(r["soru"])
            kod = (r.get("hata_turu") or ("S" if durum == "bos" else "?")).upper()[:1]
            k["hatalar"][kod] += 1
            hatalar[kod] += 1
        toplam_alinan += alinan
        toplam_tam += tam

    sonuc = []
    for ad, k in konular.items():
        yuzde = 100 * k["etkin"] / k["tam"] if k["tam"] else 0
        baskin = k["hatalar"].most_common(1)[0][0] if k["hatalar"] else ""
        sonuc.append({
            "konu": ad,
            "soru_sayisi": k["soru_sayisi"],
            "alinan": round(k["alinan"], 2),
            "tam": round(k["tam"], 2),
            "basari_yuzde": round(yuzde, 1),
            "duzey": duzey(yuzde),
            "tahminle_dogru": k["tahminle_dogru"],
            "baskin_hata": baskin,
            "yanlis_sorular": k["yanlis_sorular"],
            "az_veri": k["soru_sayisi"] < 2,
        })
    # Öncelik: düşük başarı önce; eşitlikte daha çok puan kaybı önce
    oncelik = sorted(sonuc, key=lambda s: (s["basari_yuzde"], -(s["tam"] - s["alinan"])))
    return {
        "genel": {
            "alinan": round(toplam_alinan, 2),
            "tam": round(toplam_tam, 2),
            "yuzde": round(100 * toplam_alinan / toplam_tam, 1) if toplam_tam else 0,
        },
        "konular": sonuc,
        "oncelik_sirasi": [s["konu"] for s in oncelik if not s["duzey"].startswith("🟢")],
        "hata_dagilimi": dict(hatalar.most_common()),
    }


def markdown(a):
    g = a["genel"]
    satirlar = [
        "# Eksik Tespit Raporu (otomatik hesap)",
        f"**Genel:** {g['alinan']:g}/{g['tam']:g} puan (%{g['yuzde']})",
        "",
        "## Konu haritası",
        "| Konu | Soru | Puan | Başarı | Düzey | Baskın hata | Yanlış/boş sorular |",
        "|---|---|---|---|---|---|---|",
    ]
    for s in a["konular"]:
        not_ = " ⚠️ az veri" if s["az_veri"] else ""
        tahmin = f" ({s['tahminle_dogru']} tahminle)" if s["tahminle_dogru"] else ""
        hata = HATA_ADLARI.get(s["baskin_hata"], s["baskin_hata"] or "–")
        satirlar.append(
            f"| {s['konu']}{not_} | {s['soru_sayisi']} | {s['alinan']:g}/{s['tam']:g} | "
            f"%{s['basari_yuzde']}{tahmin} | {s['duzey']} | {hata} | "
            f"{', '.join(s['yanlis_sorular']) or '–'} |")
    satirlar += ["", "## Hata türü dağılımı"]
    if a["hata_dagilimi"]:
        toplam = sum(a["hata_dagilimi"].values())
        for kod, n in a["hata_dagilimi"].items():
            ad = HATA_ADLARI.get(kod, "Sınıflandırılmamış" if kod == "?" else kod)
            satirlar.append(f"- **{ad}**: {n} soru (%{round(100 * n / toplam)})")
    else:
        satirlar.append("- Hata yok 🎉")
    satirlar += ["", "## Öncelik sırası (telafi)"]
    satirlar += [f"{i}. {k}" for i, k in enumerate(a["oncelik_sirasi"], 1)] or ["- Tüm konular ustalık düzeyinde."]
    return "\n".join(satirlar)


def main():
    argumanlar = [x for x in sys.argv[1:] if not x.startswith("--")]
    if len(argumanlar) != 1:
        sys.exit(__doc__)
    a = analiz(satirlari_oku(argumanlar[0]))
    print(json.dumps(a, ensure_ascii=False, indent=2) if "--json" in sys.argv else markdown(a))


if __name__ == "__main__":
    main()
