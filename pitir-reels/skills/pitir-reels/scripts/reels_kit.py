"""Pıtır Reels kiti: her videoda tekrar kullanılan parçalar.

Bir projenin tools/ klasörüne kopyalanır (yeni.sh yapar) ve tools/yap.py içinden
`import reels_kit as k` ile kullanılır. Proje böylece kendi kopyasıyla her zaman
aynı videoyu üretir.

İçindekiler
- Marka: renkler, ORTAK_CSS, sahne_dosyasi()
- Pıtır: pitir() gömme, pitir_giris / goz_kirp / aha / el_salla / sasir hareketleri
- Altyazı: kelimeleri_oku() (Whisper düzeltmeleri), cumleler(), altyazi_html()
- Hazır sahneler: kanca() açılış, kapanis() takip çağrısı, ara_sahne() boş kalıp
- Proje: zemin(), index_html(), yaz()
"""
import json
import re
import subprocess
from pathlib import Path

W, H = 1080, 1920
ZEMIN, MUREKKEP, VURGU, VURGU2, PEMBE, YUZEY = "#FFF8EE", "#1B2240", "#FF7A1A", "#FFC94A", "#FF4F8B", "#FFFFFF"

# ------------------------------------------------------------------ marka ---
ORTAK_CSS = f"""
#root {{ position: absolute; inset: 0; font-family: "Montserrat", sans-serif; color: {MUREKKEP}; }}
.abs {{ position: absolute; }}
.baslik {{ position: absolute; left: 120px; width: 768px; text-align: center; font-weight: 900; letter-spacing: -0.03em; line-height: 1.0; }}
.kicker {{ position: absolute; left: 120px; width: 768px; text-align: center; font-weight: 800; font-size: 40px; letter-spacing: 0.12em; }}
.kicker span {{ background: linear-gradient(transparent 58%, {VURGU2} 58%); padding: 0 6px; }}
.rozet {{ display: inline-block; background: {VURGU}; border: 7px solid {MUREKKEP}; border-radius: 28px; padding: 0 26px; }}
.cip {{ position: absolute; height: 76px; padding: 0 24px; border: 5px solid {MUREKKEP}; border-radius: 40px; background: {YUZEY};
       display: flex; align-items: center; gap: 12px; font-family: "Poppins", sans-serif; font-weight: 700; font-size: 32px; }}
.cip i {{ font-style: normal; display: inline-block; width: 22px; height: 22px; border-radius: 50%; background: {VURGU}; border: 4px solid {MUREKKEP}; }}
.kart {{ position: absolute; border: 7px solid {MUREKKEP}; border-radius: 36px; background: {YUZEY}; }}
"""


def sahne_dosyasi(cid, css, govde, js):
    """Bir HyperFrames alt-kompozisyonu. cid = host id'si = kompozisyon id'si = timeline anahtarı."""
    return f"""<template id="{cid}-template">
  <style>{css}</style>
  <div id="root" data-composition-id="{cid}" data-width="{W}" data-height="{H}">
{govde}
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
{js}
    window.__timelines["{cid}"] = tl;
  </script>
</template>
"""


def giris(secici, t, dy=30):
    """Başlık/kart girişi: aşağıdan kayarak belirir."""
    return f'tl.fromTo("{secici}", {{y: {dy}, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, {t});'


# ------------------------------------------------------------------ Pıtır ---
def pitir(root, p, sol, ust, gen):
    """Pıtır'ı sahneye satır içi gömer. Parça id'leri sahne önekiyle tekilleşir: {p}-pitir-goz-sol ..."""
    svg = (Path(root) / "assets/pitir.svg").read_text(encoding="utf-8")
    svg = re.sub(r"<!--.*?-->", "", svg, flags=re.S)
    svg = svg.replace('id="pitir', f'id="{p}-pitir').replace('width="400" height="440"', f'width="{gen}" height="{gen * 1.1:.0f}"')
    return f'<div id="{p}-pitir-kutu" class="abs" style="left:{sol}px;top:{ust}px;width:{gen}px;height:{gen * 1.1:.0f}px">{svg}</div>'


def pitir_giris(p, t):
    return f'tl.fromTo("#{p}-pitir", {{y: 140, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.5, ease: "back.out(2)"}}, {t});'


def goz_kirp(p, t):
    return "\n".join(
        f'tl.fromTo("#{p}-pitir-goz-{k}", {{scaleY: 1}}, {{scaleY: 0.1, duration: 0.07, yoyo: true, repeat: 1, ease: "power1.inOut", transformOrigin: "50% 50%"}}, {t});'
        for k in ("sol", "sag")
    )


def aha(p, t):
    return f'tl.fromTo("#{p}-pitir-kivilcim", {{scale: 1, rotation: 0}}, {{scale: 1.4, rotation: 20, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out", transformOrigin: "50% 80%"}}, {t});'


def el_salla(p, t, ilk=True):
    """Aynı sahnede ikinci kez sallatırken ilk=False ver (ikinci fromTo başlangıç durumunu bozar)."""
    fn = "fromTo" if ilk else "to"
    baslangic = '{rotation: 0}, ' if ilk else ""
    return f'tl.{fn}("#{p}-pitir-kol-sag", {baslangic}{{rotation: -25, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "0% 100%"}}, {t});'


def sasir(p, t):
    """Şaşırma: gözler büyür, ağız açılır, yıldız parlar."""
    return "\n".join([
        f'tl.fromTo("#{p}-pitir-goz-sol", {{scale: 1}}, {{scale: 1.25, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 50%"}}, {t});',
        f'tl.fromTo("#{p}-pitir-goz-sag", {{scale: 1}}, {{scale: 1.25, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 50%"}}, {t});',
        f'tl.fromTo("#{p}-pitir-agiz", {{scaleY: 1}}, {{scaleY: 1.6, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 0%"}}, {t});',
        aha(p, t + 0.05),
    ])


# ---------------------------------------------------------------- altyazı ---
def kelimeleri_oku(root, duzeltmeler=None, birlestir=None):
    """assets/transcript.json'u okur, Whisper hatalarını düzeltir, düzeltilmiş halini de yazar.

    duzeltmeler: {"Östelik": "Üstelik"}            -> kelime değişir, zamanı aynı kalır
    birlestir:   [("solunda", "çlada", "solungaçlara")] -> iki parçaya bölünmüş kelime birleşir
    """
    duzeltmeler, birlestir = duzeltmeler or {}, birlestir or []
    words = json.loads((Path(root) / "assets/transcript.json").read_text(encoding="utf-8"))
    out, i = [], 0
    while i < len(words):
        w = dict(words[i])
        for a, b, yeni in birlestir:
            if w["text"] == a and i + 1 < len(words) and words[i + 1]["text"] == b:
                w = {"text": yeni, "start": w["start"], "end": words[i + 1]["end"]}
                i += 1
                break
        w["text"] = duzeltmeler.get(w["text"], w["text"])
        out.append(w)
        i += 1
    for n, w in enumerate(out):
        w["id"] = f"w{n}"
    (Path(root) / "assets/transcript-duzeltilmis.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


def cumleler(words):
    """[(baslangic, bitis, metin), ...] cümle cümle. Sahne geçişlerini cümle başlarına koymak için."""
    out, cur = [], []
    for w in words:
        cur.append(w)
        if re.search(r"[.?!]$", w["text"]):
            out.append((cur[0]["start"], cur[-1]["end"], " ".join(x["text"] for x in cur)))
            cur = []
    if cur:
        out.append((cur[0]["start"], cur[-1]["end"], " ".join(x["text"] for x in cur)))
    return out


def gruplar(words, en_fazla=4, en_fazla_harf=26):
    """En çok 4 kelime ve ~26 harf: 64 px Poppins'te en fazla iki satır, güvenli alanın içinde kalır."""
    gs, cur = [], []
    for n, w in enumerate(words):
        cur.append(w)
        son = n == len(words) - 1
        bosluk = (words[n + 1]["start"] - w["end"]) if not son else 1
        sonraki_tasar = not son and sum(len(x["text"]) + 1 for x in cur) + len(words[n + 1]["text"]) > en_fazla_harf
        if (son or len(cur) >= en_fazla or sonraki_tasar or re.search(r"[.?!:]$", w["text"])
                or (re.search(r",$", w["text"]) and len(cur) >= 2) or bosluk >= 0.15):
            gs.append(cur)
            cur = []
    return gs


def altyazi_html(words, sure):
    """Kelime kelime altyazı sahnesi: tek seferde tek grup, söylenen kelime sarı kutuda."""
    gs = gruplar(words)
    parts, js = [], []
    for gi, g in enumerate(gs):
        a = max(0.1, g[0]["start"] - 0.05)
        b = gs[gi + 1][0]["start"] - 0.02 if gi + 1 < len(gs) else min(sure, g[-1]["end"] + 0.4)
        spans = []
        for k, w in enumerate(g):
            n = w["id"][1:]
            spans.append(f'<span class="cap-w"><span id="cap-h{n}" class="cap-hl"></span><span class="cap-t">{w["text"]}</span></span>')
            on = w["start"] - a
            off = (g[k + 1]["start"] - a) if k + 1 < len(g) else (b - a)
            js.append(f'tl.fromTo("#cap-h{n}", {{opacity: 0, scaleX: 0.6}}, {{opacity: 1, scaleX: 1, duration: 0.08, ease: "power2.out"}}, {a + on:.3f});')
            js.append(f'tl.to("#cap-h{n}", {{opacity: 0, duration: 0.05, ease: "none"}}, {a + max(on + 0.09, off - 0.05):.3f});')
        parts.append(
            f'<div id="cap-g{gi}" class="cap-g clip" data-start="{a:.3f}" data-duration="{b - a:.3f}" data-track-index="0">'
            f'<div id="cap-i{gi}" class="cap-i">{"".join(spans)}</div></div>'
        )
        js.append(f'tl.fromTo("#cap-i{gi}", {{y: 24, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.14, ease: "power3.out"}}, {a:.3f});')
    css = f"""
    #root {{ position: absolute; inset: 0; }}
    .cap-g {{ position: absolute; left: 120px; width: 768px; top: 1050px; height: 190px; overflow: visible;
             display: flex; align-items: center; justify-content: center; }}
    .cap-i {{ display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 14px;
             font-family: "Poppins", sans-serif; font-weight: 700; font-size: 64px; line-height: 1.15; color: {MUREKKEP}; }}
    .cap-w {{ position: relative; display: inline-block; padding: 2px 12px; }}
    .cap-hl {{ position: absolute; inset: 0; background: {VURGU2}; border-radius: 16px; opacity: 0; }}
    .cap-t {{ position: relative; }}
    """
    return sahne_dosyasi("altyazi", css, "\n".join(parts), "\n".join(js))


# --------------------------------------------------------- hazır sahneler ---
def kanca(root, p, kicker, satir1, rozet, satir2, gorsel_html="", gorsel_js=""):
    """Açılış: ilk karede başlık (kanca) zaten ekranda, Pıtır 0.6 sn'de zıplar.

    Örnek: kanca(ROOT, "s1", "BUNU BİLİYOR MUYDUN?", "Ahtapotun", "3", "kalbi var")
    gorsel_html: başlığın altındaki konu çizimi (x 120-580, y 690-1030 boş).
    """
    g = f"""
    <div id="{p}-kicker" class="kicker" style="top:330px"><span>{kicker}</span></div>
    <div id="{p}-baslik" class="baslik" style="top:410px;font-size:118px">{satir1}<br/><span id="{p}-rozet" class="rozet">{rozet}</span> {satir2}</div>
    {gorsel_html}
    {pitir(root, p, 600, 772, 230)}
    """
    js = f"""
    tl.fromTo("#{p}-baslik", {{scale: 0.92}}, {{scale: 1, duration: 0.5, ease: "power3.out"}}, 0);
    {gorsel_js}
    {pitir_giris(p, 0.6)}
    {goz_kirp(p, 2.2)}
    tl.fromTo("#{p}-rozet", {{rotation: 0, scale: 1}}, {{rotation: -6, scale: 1.18, duration: 0.2, yoyo: true, repeat: 1, ease: "power2.out"}}, 2.9);
    {aha(p, 3.0)}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def kapanis(root, p, baslik_html="Yarın yeni<br/>bir bilgi!", buton="Takip et!"):
    """Kapanış: Pıtır ortada el sallar, turuncu takip butonu (yazısı lacivert)."""
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:300px;font-size:92px">{baslik_html}</div>
    {pitir(root, p, 350, 500, 380)}
    <div id="{p}-buton" class="abs" style="left:290px;top:950px;width:500px;height:96px;border-radius:48px;background:{VURGU};border:7px solid {MUREKKEP};
         display:flex;align-items:center;justify-content:center;font-weight:900;font-size:50px;letter-spacing:-0.02em">{buton}</div>
    """
    js = f"""
    {giris(f"#{p}-baslik", 0)}
    {pitir_giris(p, 0.1)}
    {el_salla(p, 0.6)}
    tl.fromTo("#{p}-buton", {{scale: 0.5, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2.4)"}}, 0.5);
    tl.to("#{p}-buton", {{scale: 1.07, duration: 0.3, yoyo: true, repeat: 5, ease: "sine.inOut"}}, 1.2);
    {goz_kirp(p, 2.3)}
    {aha(p, 3.1)}
    {el_salla(p, 3.8, ilk=False)}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def ara_sahne(p, baslik_html, icerik_html="", icerik_js="", font=100):
    """Boş kalıp: üstte başlık (y 320), altında içerik alanı (x 120-888, y 520-1030)."""
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:320px;font-size:{font}px">{baslik_html}</div>
    {icerik_html}
    """
    js = f"""
    {giris(f"#{p}-baslik", 0)}
    {icerik_js}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


# ------------------------------------------------------------------ proje ---
def zemin(sure):
    p = "zm"
    kabarcik = [(70, 1500, 26), (990, 1700, 34), (140, 900, 18), (960, 600, 22), (60, 300, 30), (1010, 1150, 16), (520, 1850, 20)]
    g = f'<div id="{p}-desen" class="abs" style="inset:0;background-image:radial-gradient({MUREKKEP}14 3px, transparent 3.5px);background-size:54px 54px"></div>\n'
    g += "\n".join(
        f'<div id="{p}-k{n}" class="abs" style="left:{x}px;top:{y}px;width:{r * 2}px;height:{r * 2}px;border-radius:50%;border:5px solid {MUREKKEP}26"></div>'
        for n, (x, y, r) in enumerate(kabarcik)
    )
    js = "\n".join(f'tl.fromTo("#{p}-k{n}", {{y: 0}}, {{y: -{260 + n * 40}, duration: {sure}, ease: "none"}}, 0);' for n in range(len(kabarcik)))
    css = f"#root {{ position: absolute; inset: 0; background: {ZEMIN}; }} .abs {{ position: absolute; }}"
    return sahne_dosyasi("zemin", css, g, js)


def ses_suresi(yol):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(yol)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def index_html(sahneler, sure, ses_sure, ses="assets/seslendirme.wav"):
    host = lambda cid, a, d, ti, kind, z: (
        f'      <div id="{cid}" class="clip" data-composition-id="{cid}" data-composition-src="compositions/{cid}.html" '
        f'data-start="{a:g}" data-duration="{d:g}" data-track-index="{ti}" data-track-kind="{kind}" data-width="{W}" data-height="{H}" style="z-index:{z}"></div>'
    )
    hosts = [host("zemin", 0, sure, 0, "graphics", 0)]
    hosts += [host(cid, a, d, 1, "graphics", 1) for cid, a, d in sahneler]
    hosts.append(host("altyazi", 0, sure, 2, "captions", 2))
    return f"""<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={W}, height={H}" />
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: {W}px; height: {H}px; overflow: hidden; background: {ZEMIN}; }}
      #root {{ position: relative; width: 100%; height: 100%; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{sure:g}" data-width="{W}" data-height="{H}" data-fps="30">
{chr(10).join(hosts)}
      <audio id="vo" src="{ses}" data-start="0" data-duration="{ses_sure:.2f}" data-track-index="3"></audio>
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""


def yaz(root, sahneler, words, sure):
    """sahneler: [(id, baslangic, sure, html), ...] — hepsini ve index.html'i yazar."""
    root = Path(root)
    comp = root / "compositions"
    comp.mkdir(exist_ok=True)
    son = 0.0
    for cid, a, d, html in sahneler:
        assert abs(a - son) < 1e-6, f"{cid} {a} sn'de başlıyor ama önceki sahne {son} sn'de bitiyor"
        son = a + d
        (comp / f"{cid}.html").write_text(html, encoding="utf-8")
    assert abs(son - sure) < 1e-6, f"sahneler {son} sn'de bitiyor, video {sure} sn"
    (comp / "zemin.html").write_text(zemin(sure), encoding="utf-8")
    (comp / "altyazi.html").write_text(altyazi_html(words, sure), encoding="utf-8")
    ses_sure = min(ses_suresi(root / "assets/seslendirme.wav"), sure)
    (root / "index.html").write_text(index_html([(c, a, d) for c, a, d, _ in sahneler], sure, ses_sure), encoding="utf-8")
    print(f"{len(sahneler)} sahne, {len(words)} kelime, {len(gruplar(words))} altyazı grubu → {root}")
