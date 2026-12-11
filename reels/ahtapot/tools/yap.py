"""Ahtapot Reels'inin sahnelerini, altyazılarını ve index.html'ini üretir.

python3 tools/yap.py   (proje klasöründen)

Okur: assets/transcript.json (Whisper), assets/pitir.svg
Yazar: index.html, compositions/*.html, assets/transcript-duzeltilmis.json
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
W, H, DUR = 1080, 1920, 30.0

ZEMIN, MUREKKEP, VURGU, VURGU2, PEMBE, YUZEY = "#FFF8EE", "#1B2240", "#FF7A1A", "#FFC94A", "#FF4F8B", "#FFFFFF"
MAVI_KAN = "#2F6BFF"  # tek bilinçli sapma: "kanı mavi" bilgisi

# Sahneler: (id, başlangıç, süre)
SAHNELER = [("s1", 0.0, 4.0), ("s2", 4.0, 5.6), ("s3", 9.6, 6.0), ("s4", 15.6, 4.4), ("s5", 20.0, 5.0), ("s6", 25.0, 5.0)]

# ---------------------------------------------------------------- altyazı ---
def duzelt(words):
    """Whisper'ın yanlış duyduğu kelimeler. Zamanlar korunur, bölünen kelime birleştirilir."""
    out = []
    i = 0
    while i < len(words):
        w = dict(words[i])
        if w["text"] == "solunda" and i + 1 < len(words) and words[i + 1]["text"] == "çlada":
            w = {"text": "solungaçlara", "start": w["start"], "end": words[i + 1]["end"]}
            i += 1
        w["text"] = {"Östelik": "Üstelik", "üzerken": "yüzerken", "yanı.": "yanı:"}.get(w["text"], w["text"])
        out.append(w)
        i += 1
    for n, w in enumerate(out):
        w["id"] = f"w{n}"
    return out


def gruplar(words, en_fazla=4):
    gs, cur = [], []
    for n, w in enumerate(words):
        cur.append(w)
        son = n == len(words) - 1
        bosluk = (words[n + 1]["start"] - w["end"]) if not son else 1
        if son or len(cur) >= en_fazla or re.search(r"[.?!:,]$", w["text"]) and len(cur) >= 2 or re.search(r"[.?!:]$", w["text"]) or bosluk >= 0.15:
            gs.append(cur)
            cur = []
    return gs


def altyazi_html(words):
    gs = gruplar(words)
    parts, js = [], []
    for gi, g in enumerate(gs):
        a = max(0.1, g[0]["start"] - 0.05)
        b = gs[gi + 1][0]["start"] - 0.02 if gi + 1 < len(gs) else min(DUR, g[-1]["end"] + 0.4)
        spans = []
        for k, w in enumerate(g):
            wid = w["id"]
            spans.append(f'<span class="cap-w"><span id="cap-h{wid[1:]}" class="cap-hl"></span><span class="cap-t">{w["text"]}</span></span>')
            on = w["start"] - a
            off = (g[k + 1]["start"] - a) if k + 1 < len(g) else (b - a)
            js.append(f'tl.fromTo("#cap-h{wid[1:]}", {{opacity: 0, scaleX: 0.6}}, {{opacity: 1, scaleX: 1, duration: 0.08, ease: "power2.out"}}, {a + on:.3f});')
            js.append(f'tl.to("#cap-h{wid[1:]}", {{opacity: 0, duration: 0.05, ease: "none"}}, {a + max(on + 0.09, off - 0.05):.3f});')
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


# --------------------------------------------------------------- çizimler ---
def pitir(p, sol, ust, gen):
    svg = (ROOT / "assets/pitir.svg").read_text(encoding="utf-8")
    svg = re.sub(r"<!--.*?-->", "", svg, flags=re.S)
    svg = svg.replace('id="pitir', f'id="{p}-pitir').replace('width="400" height="440"', f'width="{gen}" height="{gen * 1.1:.0f}"')
    return f'<div id="{p}-pitir-kutu" class="abs" style="left:{sol}px;top:{ust}px;width:{gen}px;height:{gen * 1.1:.0f}px">{svg}</div>'


KOL_SOL = [
    "M128 196 C86 222 34 230 22 284 C14 324 56 342 70 312",
    "M146 212 C112 262 76 298 82 350 C86 388 130 392 128 362",
    "M168 222 C154 280 138 330 150 380 C158 410 196 404 186 378",
    "M190 228 C192 290 176 342 184 394 C188 418 216 414 210 392",
]


def ahtapot(p, sol, ust, gen, goz_y=165, kalpler=False, ter=False):
    kollar = []
    for n, d in enumerate(KOL_SOL):
        for taraf, tr in (("l", ""), ("r", ' transform="translate(400,0) scale(-1,1)"')):
            kollar.append(
                f'<g{tr}><g id="{p}-kol-{taraf}{n}"><path d="{d}" fill="none" stroke="{MUREKKEP}" stroke-width="44" stroke-linecap="round"/>'
                f'<path d="{d}" fill="none" stroke="{YUZEY}" stroke-width="28" stroke-linecap="round"/></g></g>'
            )
    gozler = "".join(
        f'<g id="{p}-goz-{k}"><ellipse cx="{x}" cy="{goz_y}" rx="24" ry="29" fill="{YUZEY}" stroke="{MUREKKEP}" stroke-width="7"/>'
        f'<circle cx="{x + 5}" cy="{goz_y + 6}" r="12" fill="{MUREKKEP}"/><circle cx="{x + 9}" cy="{goz_y}" r="4" fill="{YUZEY}"/></g>'
        for k, x in (("sol", 160), ("sag", 240))
    )
    kalp = "M0 30 C-60 -10 -45 -60 0 -30 C45 -60 60 -10 0 30 Z"
    kalp_svg = ""
    if kalpler:
        kalp_svg = (
            f'<g transform="translate(108 150) scale(0.42)"><path id="{p}-kalp-1" d="{kalp}" fill="{VURGU}" stroke="{MUREKKEP}" stroke-width="14"/></g>'
            f'<g transform="translate(292 150) scale(0.42)"><path id="{p}-kalp-2" d="{kalp}" fill="{VURGU}" stroke="{MUREKKEP}" stroke-width="14"/></g>'
            f'<g transform="translate(200 98) scale(0.7)"><path id="{p}-kalp-3" d="{kalp}" fill="{VURGU}" stroke="{MUREKKEP}" stroke-width="10"/></g>'
        )
    ter_svg = ""
    if ter:
        damla = "M0 -18 C8 -4 12 4 12 10 C12 18 6 22 0 22 C-6 22 -12 18 -12 10 C-12 4 -8 -4 0 -18 Z"
        ter_svg = "".join(
            f'<g transform="translate({x} {y})"><path id="{p}-ter-{n}" d="{damla}" fill="{YUZEY}" stroke="{MUREKKEP}" stroke-width="5"/></g>'
            for n, (x, y) in enumerate(((330, 60), (356, 104), (60, 84)))
        )
    govde = (
        f'<g id="{p}-govde"><path d="M200 30 C290 30 330 100 330 160 C330 215 280 236 200 236 C120 236 70 215 70 160 C70 100 110 30 200 30 Z" '
        f'fill="{YUZEY}" stroke="{MUREKKEP}" stroke-width="9"/>'
        f'<path d="M122 110 C134 82 156 66 182 60" fill="none" stroke="{VURGU2}" stroke-width="10" stroke-linecap="round"/></g>'
    )
    agiz = f'<path d="M184 {goz_y + 44} C194 {goz_y + 56} 206 {goz_y + 56} 216 {goz_y + 44}" fill="none" stroke="{MUREKKEP}" stroke-width="7" stroke-linecap="round"/>'
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 420" width="{gen}" height="{gen * 1.05:.0f}" overflow="visible">'
        f'<g id="{p}-ahtapot">{"".join(kollar)}{govde}{kalp_svg}{gozler}{agiz}{ter_svg}</g></svg>'
    )
    return f'<div id="{p}-ahtapot-kutu" class="abs" style="left:{sol}px;top:{ust}px;width:{gen}px;height:{gen * 1.05:.0f}px">{svg}</div>'


def kol_kipirti(p, sure, genlik=5, adim=0.6):
    """Kollar hafifçe dalgalanır (sonlu tekrar, zamanın fonksiyonu)."""
    tekrar = max(1, int(sure / adim) - 1)
    out = []
    for n in range(4):
        for taraf, isaret in (("l", 1), ("r", -1)):
            out.append(
                f'tl.fromTo("#{p}-kol-{taraf}{n}", {{rotation: {-genlik * isaret}}}, {{rotation: {genlik * isaret}, duration: {adim}, '
                f'ease: "sine.inOut", yoyo: true, repeat: {tekrar}, transformOrigin: "{"40% 0%" if taraf == "l" else "40% 0%"}"}}, {n * 0.08:.2f});'
            )
    return "\n".join(out)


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
    if not ilk:
        return f'tl.to("#{p}-pitir-kol-sag", {{rotation: -25, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "0% 100%"}}, {t});'
    return f'tl.fromTo("#{p}-pitir-kol-sag", {{rotation: 0}}, {{rotation: -25, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "0% 100%"}}, {t});'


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
"""


def sahne_dosyasi(cid, css, govde, js):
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


# ----------------------------------------------------------------- sahneler ---
def s1():
    p = "s1"
    g = f"""
    <div id="{p}-kicker" class="kicker" style="top:330px"><span>BUNU BİLİYOR MUYDUN?</span></div>
    <div id="{p}-baslik" class="baslik" style="top:410px;font-size:118px">Ahtapotun<br/><span id="{p}-uc" class="rozet">3</span> kalbi var</div>
    {ahtapot(p, 200, 700, 310)}
    {pitir(p, 600, 772, 230)}
    """
    js = f"""
    tl.fromTo("#{p}-baslik", {{scale: 0.92}}, {{scale: 1, duration: 0.5, ease: "power3.out"}}, 0);
    tl.fromTo("#{p}-ahtapot", {{y: 60, scale: 0.85}}, {{y: 0, scale: 1, duration: 0.6, ease: "back.out(1.6)", transformOrigin: "50% 100%"}}, 0);
    {kol_kipirti(p, 4.0)}
    {pitir_giris(p, 0.6)}
    tl.fromTo("#{p}-uc", {{rotation: 0, scale: 1}}, {{rotation: -6, scale: 1.18, duration: 0.2, yoyo: true, repeat: 1, ease: "power2.out"}}, 3.0);
    {goz_kirp(p, 2.2)}
    {aha(p, 3.05)}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def s2():
    p = "s2"
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:320px;font-size:96px">Üç kalp,<br/>üç görev</div>
    <div id="{p}-cip1" class="cip" style="left:120px;top:540px"><i></i><i></i>Solungaçlara</div>
    <div id="{p}-cip2" class="cip" style="left:556px;top:540px"><i style="width:30px;height:30px"></i>Vücuda</div>
    {ahtapot(p, 300, 650, 400, goz_y=196, kalpler=True)}
    """
    beat_small = "\n".join(
        f'tl.fromTo("#{p}-kalp-{k}", {{scale: 1}}, {{scale: 1.25, duration: 0.22, yoyo: true, repeat: 9, ease: "power2.inOut", transformOrigin: "50% 50%"}}, 0.5);'
        for k in (1, 2)
    )
    js = f"""
    tl.fromTo("#{p}-baslik", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0);
    tl.fromTo("#{p}-ahtapot", {{scale: 0.9}}, {{scale: 1, duration: 0.5, ease: "back.out(1.6)", transformOrigin: "50% 60%"}}, 0);
    {kol_kipirti(p, 5.6, genlik=4)}
    tl.fromTo("#{p}-cip1", {{x: -40, opacity: 0}}, {{x: 0, opacity: 1, duration: 0.35, ease: "back.out(2)"}}, 0.5);
    {beat_small}
    tl.fromTo("#{p}-cip2", {{x: 40, opacity: 0}}, {{x: 0, opacity: 1, duration: 0.35, ease: "back.out(2)"}}, 3.75);
    tl.fromTo("#{p}-kalp-3", {{scale: 1}}, {{scale: 1.3, duration: 0.25, yoyo: true, repeat: 5, ease: "power2.inOut", transformOrigin: "50% 50%"}}, 3.75);
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def damla(id_, renk, sol, ust, gen):
    d = "M100 10 C140 80 180 130 180 175 C180 222 144 255 100 255 C56 255 20 222 20 175 C20 130 60 80 100 10 Z"
    return (
        f'<div id="{id_}" class="abs" style="left:{sol}px;top:{ust}px;width:{gen}px;height:{gen * 1.3:.0f}px">'
        f'<svg viewBox="0 0 200 260" width="{gen}" height="{gen * 1.3:.0f}"><path d="{d}" fill="{renk}" stroke="{MUREKKEP}" stroke-width="9"/>'
        f'<path d="M62 160 C62 140 70 124 80 112" fill="none" stroke="{YUZEY}" stroke-width="10" stroke-linecap="round" opacity="0.7"/></svg></div>'
    )


def s3():
    p = "s3"
    elem = lambda id_, sol, sembol, ad: (
        f'<div id="{id_}" class="abs" style="left:{sol}px;top:600px;width:330px;height:330px;border:7px solid {MUREKKEP};border-radius:36px;'
        f'background:{YUZEY};display:flex;flex-direction:column;align-items:center;justify-content:center">'
        f'<div style="font-size:150px;font-weight:900;line-height:1">{sembol}</div>'
        f'<div style="font-family:Poppins,sans-serif;font-weight:700;font-size:44px">{ad}</div></div>'
    )
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:330px;font-size:120px">Kanı <span class="rozet" style="background:{MAVI_KAN};color:{YUZEY}">mavi</span></div>
    <div id="{p}-damlalar" class="abs" style="left:0;top:0;width:{W}px;height:{H}px">
      {damla(p + "-kirmizi", PEMBE, 200, 590, 230)}
      <div id="{p}-carpi" class="abs" style="left:200px;top:610px;width:230px;height:300px">
        <svg viewBox="0 0 230 300" width="230" height="300"><path id="{p}-carpi-1" d="M30 60 L200 250" stroke="{MUREKKEP}" stroke-width="22" stroke-linecap="round"/><path id="{p}-carpi-2" d="M200 60 L30 250" stroke="{MUREKKEP}" stroke-width="22" stroke-linecap="round"/></svg>
      </div>
      {damla(p + "-mavi", MAVI_KAN, 640, 590, 230)}
    </div>
    <div id="{p}-elementler" class="abs" style="left:0;top:0;width:{W}px;height:{H}px">
      {elem(p + "-fe", 150, "Fe", "demir")}
      {elem(p + "-cu", 600, "Cu", "bakır")}
      <div id="{p}-fe-x" class="abs" style="left:150px;top:600px;width:330px;height:330px">
        <svg viewBox="0 0 330 330" width="330" height="330"><path d="M40 40 L290 290 M290 40 L40 290" stroke="{PEMBE}" stroke-width="24" stroke-linecap="round"/></svg>
      </div>
      <div id="{p}-cu-ok" class="abs" style="left:870px;top:560px;width:120px;height:120px;border-radius:50%;background:{VURGU};border:7px solid {MUREKKEP};display:flex;align-items:center;justify-content:center">
        <svg viewBox="0 0 100 100" width="70" height="70"><path d="M18 52 L42 76 L84 26" fill="none" stroke="{MUREKKEP}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
    </div>
    """
    js = f"""
    tl.fromTo("#{p}-baslik", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0);
    tl.fromTo("#{p}-kirmizi", {{y: -80, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.45, ease: "bounce.out"}}, 0.25);
    tl.fromTo("#{p}-carpi-1", {{opacity: 0}}, {{opacity: 1, duration: 0.12}}, 1.1);
    tl.fromTo("#{p}-carpi-2", {{opacity: 0}}, {{opacity: 1, duration: 0.12}}, 1.25);
    tl.fromTo("#{p}-mavi", {{y: -80, scale: 0.6, opacity: 0}}, {{y: 0, scale: 1, opacity: 1, duration: 0.5, ease: "back.out(2.2)", transformOrigin: "50% 100%"}}, 2.45);
    tl.to("#{p}-damlalar", {{opacity: 0, y: -40, duration: 0.25, ease: "power2.in"}}, 3.05);
    tl.fromTo("#{p}-elementler", {{opacity: 0}}, {{opacity: 1, duration: 0.01}}, 3.2);
    tl.fromTo("#{p}-fe", {{scale: 0.7, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.35, ease: "back.out(2)"}}, 3.25);
    tl.fromTo("#{p}-cu", {{scale: 0.7, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.35, ease: "back.out(2)"}}, 3.45);
    tl.fromTo("#{p}-fe-x", {{scale: 1.4, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.25, ease: "power3.out"}}, 4.45);
    tl.to("#{p}-fe", {{opacity: 0.45, duration: 0.25}}, 4.45);
    tl.fromTo("#{p}-cu-ok", {{scale: 0, rotation: -30}}, {{scale: 1, rotation: 0, duration: 0.4, ease: "back.out(2.5)"}}, 5.05);
    tl.to("#{p}-cu", {{scale: 1.06, duration: 0.2, yoyo: true, repeat: 1, ease: "power2.out"}}, 5.05);
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def ekg_yolu():
    # 0..470 atım; düz kısım ayrı yol (ekg-duz), "duruyor" anında çizilir
    pts = ["M0 110"]
    x = 0
    while x + 90 <= 470:
        pts += [f"L{x + 30} 110", f"L{x + 40} 90", f"L{x + 50} 150", f"L{x + 60} 20", f"L{x + 70} 130", f"L{x + 80} 110"]
        x += 90
    pts.append(f"L{x} 110")
    return " ".join(pts)


def s4():
    p = "s4"
    kalp = "M0 30 C-60 -10 -45 -60 0 -30 C45 -60 60 -10 0 30 Z"
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:320px;font-size:100px">Yüzerken<br/>kalbi durur</div>
    <div id="{p}-panel" class="abs" style="left:120px;top:540px;width:768px;height:200px;border:6px solid {MUREKKEP};border-radius:30px;background:{YUZEY}">
      <svg class="abs" style="left:22px;top:52px" viewBox="-60 -60 120 100" width="110" height="92"><path id="{p}-kalp" d="{kalp}" fill="{VURGU}" stroke="{MUREKKEP}" stroke-width="8"/></svg>
      <svg class="abs" style="left:132px;top:-12px" viewBox="0 0 620 220" width="610" height="216"><path id="{p}-ekg" d="{ekg_yolu()}" fill="none" stroke="{MUREKKEP}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/><path id="{p}-ekg-duz" d="M450 110 L620 110" fill="none" stroke="{PEMBE}" stroke-width="9" stroke-linecap="round"/></svg>
    </div>
    {ahtapot(p, 150, 770, 250)}
    {pitir(p, 610, 790, 220)}
    """
    js = f"""
    tl.fromTo("#{p}-baslik", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0);
    tl.fromTo("#{p}-panel", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0.1);
    const ekgL = document.querySelector("#{p}-ekg").getTotalLength();
    tl.fromTo("#{p}-ekg", {{strokeDasharray: ekgL, strokeDashoffset: ekgL}}, {{strokeDashoffset: 0, duration: 3.15, ease: "none"}}, 0.2);
    tl.fromTo("#{p}-ekg-duz", {{strokeDasharray: 170, strokeDashoffset: 170}}, {{strokeDashoffset: 0, duration: 0.7, ease: "none"}}, 3.4);
    tl.fromTo("#{p}-kalp", {{scale: 1}}, {{scale: 1.2, duration: 0.2, yoyo: true, repeat: 5, ease: "power2.inOut", transformOrigin: "50% 50%"}}, 0.4);
    tl.fromTo("#{p}-kalp", {{opacity: 1}}, {{opacity: 0.3, duration: 0.25}}, 3.35);
    tl.fromTo("#{p}-ahtapot", {{y: 30, rotation: -8}}, {{y: -50, rotation: 8, duration: 1.1, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "50% 50%"}}, 0);
    {kol_kipirti(p, 4.4, genlik=10, adim=0.35)}
    {pitir_giris(p, 0.3)}
    tl.fromTo("#{p}-pitir-goz-sol", {{scale: 1}}, {{scale: 1.25, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 50%"}}, 3.4);
    tl.fromTo("#{p}-pitir-goz-sag", {{scale: 1}}, {{scale: 1.25, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 50%"}}, 3.4);
    tl.fromTo("#{p}-pitir-agiz", {{scaleY: 1}}, {{scaleY: 1.6, duration: 0.15, ease: "back.out(3)", transformOrigin: "50% 0%"}}, 3.4);
    {aha(p, 3.45)}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def s5():
    p = "s5"
    g = f"""
    <div id="{p}-baslik-a" class="baslik" style="top:330px;font-size:104px">Yüzmek<br/>çok yorucu</div>
    <div id="{p}-baslik-b" class="baslik" style="top:330px;font-size:104px">O yüzden<br/>yürüyor</div>
    <div id="{p}-zemin" class="abs" style="left:120px;top:996px;width:768px;height:0;border-top:8px dashed {MUREKKEP}"></div>
    {ahtapot(p, 390, 650, 300, ter=True)}
    """
    ter = "\n".join(
        f'tl.fromTo("#{p}-ter-{n}", {{opacity: 0, y: -10}}, {{opacity: 1, y: 26, duration: 0.6, ease: "power1.in"}}, {0.7 + n * 0.25:.2f});\n'
        f'tl.to("#{p}-ter-{n}", {{opacity: 0, duration: 0.15}}, {1.35 + n * 0.25:.2f});'
        for n in range(3)
    )
    yuru = "\n".join(
        f'tl.fromTo("#{p}-kol-{t}{n}", {{rotation: {a}}}, {{rotation: {-a}, duration: 0.22, yoyo: true, repeat: 8, ease: "sine.inOut", transformOrigin: "40% 0%"}}, 2.8);'
        for n in range(4)
        for t, a in (("l", 12 if n % 2 else -12), ("r", -12 if n % 2 else 12))
    )
    js = f"""
    tl.fromTo("#{p}-baslik-a", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0);
    tl.to("#{p}-baslik-a", {{opacity: 0, y: -30, duration: 0.2, ease: "power2.in"}}, 2.6);
    tl.fromTo("#{p}-baslik-b", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 2.8);
    tl.fromTo("#{p}-ahtapot", {{y: 0, rotation: 0}}, {{y: 24, rotation: -6, duration: 0.7, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "50% 50%"}}, 0);
    {ter}
    tl.fromTo("#{p}-zemin", {{scaleX: 0}}, {{scaleX: 1, duration: 0.4, ease: "power2.out", transformOrigin: "0% 50%"}}, 2.7);
    tl.fromTo("#{p}-ahtapot-kutu", {{x: 0}}, {{x: -230, duration: 0.3, ease: "power2.inOut"}}, 2.6);
    tl.to("#{p}-ahtapot-kutu", {{x: 170, duration: 2.1, ease: "none"}}, 2.9);
    tl.to("#{p}-ahtapot", {{y: -14, duration: 0.22, yoyo: true, repeat: 8, ease: "sine.inOut"}}, 2.9);
    {yuru}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def s6():
    p = "s6"
    g = f"""
    <div id="{p}-baslik" class="baslik" style="top:300px;font-size:92px">Yarın yeni<br/>bir bilgi!</div>
    {pitir(p, 350, 500, 380)}
    <div id="{p}-buton" class="abs" style="left:290px;top:950px;width:500px;height:96px;border-radius:48px;background:{VURGU};border:7px solid {MUREKKEP};
         display:flex;align-items:center;justify-content:center;font-weight:900;font-size:50px;letter-spacing:-0.02em">Takip et!</div>
    """
    js = f"""
    tl.fromTo("#{p}-baslik", {{y: 30, opacity: 0}}, {{y: 0, opacity: 1, duration: 0.35, ease: "power3.out"}}, 0);
    {pitir_giris(p, 0.1)}
    {el_salla(p, 0.6)}
    tl.fromTo("#{p}-buton", {{scale: 0.5, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2.4)"}}, 0.5);
    tl.to("#{p}-buton", {{scale: 1.07, duration: 0.3, yoyo: true, repeat: 5, ease: "sine.inOut"}}, 1.2);
    {goz_kirp(p, 2.3)}
    {aha(p, 3.1)}
    {el_salla(p, 3.8, ilk=False)}
    """
    return sahne_dosyasi(p, ORTAK_CSS, g, js)


def zemin():
    p = "zm"
    kabarcik = [(70, 1500, 26), (990, 1700, 34), (140, 900, 18), (960, 600, 22), (60, 300, 30), (1010, 1150, 16), (520, 1850, 20)]
    g = f'<div id="{p}-desen" class="abs" style="inset:0;background-image:radial-gradient({MUREKKEP}14 3px, transparent 3.5px);background-size:54px 54px"></div>\n'
    g += "\n".join(
        f'<div id="{p}-k{n}" class="abs" style="left:{x}px;top:{y}px;width:{r * 2}px;height:{r * 2}px;border-radius:50%;border:5px solid {MUREKKEP}26"></div>'
        for n, (x, y, r) in enumerate(kabarcik)
    )
    js = "\n".join(
        f'tl.fromTo("#{p}-k{n}", {{y: 0}}, {{y: -{260 + n * 40}, duration: {DUR}, ease: "none"}}, 0);' for n in range(len(kabarcik))
    )
    css = f"#root {{ position: absolute; inset: 0; background: {ZEMIN}; }} .abs {{ position: absolute; }}"
    return sahne_dosyasi("zemin", css, g, js)


def index_html():
    host = lambda cid, a, d, ti, kind, z: (
        f'      <div id="{cid}" class="clip" data-composition-id="{cid}" data-composition-src="compositions/{cid}.html" '
        f'data-start="{a}" data-duration="{d}" data-track-index="{ti}" data-track-kind="{kind}" data-width="{W}" data-height="{H}" style="z-index:{z}"></div>'
    )
    hosts = [host("zemin", 0, DUR, 0, "graphics", 0)]
    hosts += [host(cid, a, d, 1, "graphics", 1) for cid, a, d in SAHNELER]
    hosts.append(host("altyazi", 0, DUR, 2, "captions", 2))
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
    <div id="root" data-composition-id="main" data-start="0" data-duration="{DUR}" data-width="{W}" data-height="{H}" data-fps="30">
{chr(10).join(hosts)}
      <audio id="vo" src="assets/seslendirme.wav" data-start="0" data-duration="29.06" data-track-index="3"></audio>
    </div>
    <script>
      const tl = gsap.timeline({{ paused: true }});
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""


def main():
    words = duzelt(json.loads((ROOT / "assets/transcript.json").read_text(encoding="utf-8")))
    (ROOT / "assets/transcript-duzeltilmis.json").write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
    comp = ROOT / "compositions"
    comp.mkdir(exist_ok=True)
    for ad, f in (("zemin", zemin), ("s1", s1), ("s2", s2), ("s3", s3), ("s4", s4), ("s5", s5), ("s6", s6)):
        (comp / f"{ad}.html").write_text(f(), encoding="utf-8")
    (comp / "altyazi.html").write_text(altyazi_html(words), encoding="utf-8")
    (ROOT / "index.html").write_text(index_html(), encoding="utf-8")
    print(f"{len(words)} kelime, {len(gruplar(words))} altyazı grubu yazıldı")


if __name__ == "__main__":
    main()
