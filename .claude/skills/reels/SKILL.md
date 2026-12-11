---
name: reels
description: Instagram Reels videosu yapılacağı zaman kullan ("reels yap", "dikey video", "kısa video çek/üret", "şu konuyu reels'e çevir", "bu sese altyazı koy"). Markanın renklerini, Pıtır maskotunu, kelime kelime Türkçe altyazıyı ve 30-60 sn anlatıcılı video kurallarını uygular; HyperFrames ile çizer, Whisper ile altyazılar, FFmpeg ile birleştirir.
---

# Reels

Her Reels bu dosyadaki marka ve kurallarla yapılır. Kullanıcı tek bir videoda başka bir şey isterse o videoda onun dediği geçerlidir, kurallar değişmez.

## Marka

### Renkler (açık + canlı)

| Token | HEX | Kullanım |
| --- | --- | --- |
| `--zemin` | `#FFF8EE` | Arka plan (krem) |
| `--murekkep` | `#1B2240` | Ana yazı, konturlar (koyu lacivert) |
| `--vurgu` | `#FF7A1A` | Vurgu kelimeleri, butonlar, Pıtır'ın gövdesi (turuncu) |
| `--vurgu-2` | `#FFC94A` | O an söylenen altyazı kelimesinin arkası, küçük parıltılar (sarı) |
| `--pembe` | `#FF4F8B` | Çok az: yanaklar, tek bir "dikkat" işareti |
| `--yuzey` | `#FFFFFF` | Kartlar, baloncuklar |

- Zemin her zaman açık. Koyu zemin sadece tek bir sahnede, bilinçli bir kontrast için kullanılır.
- Yazı rengi lacivert, beyaz zeminde siyah kullanılmaz.
- Bir karede en fazla iki vurgu rengi bulunur.

### Yazı tipleri

- Başlıklar: **Montserrat 900**, sıkı harf aralığı (`letter-spacing: -0.03em`).
- Gövde ve altyazı: **Poppins 700** (Türkçe karakterler: ç ğ ı İ ö ş ü, ekranda mutlaka kontrol edilir).
- İkisi de HyperFrames'te hazır geliyor, `@font-face` gerekmiyor.

### Maskot: Pıtır

![Pıtır](assets/pitir-onizleme.png)

- **Kim:** Yuvarlak, turuncu, meraklı bir kıvılcım. Tepesindeki sarı yıldız "aklıma bir şey geldi" anlarında parlar. Konuşmaz, tepki verir: şaşırır, göz kırpar, el sallar.
- **Dosya:** `assets/pitir.svg`. Projeye `assets/pitir.svg` olarak kopyalanıp HTML'e satır içi (inline) gömülür ki parçaları canlandırılabilsin.
- **Canlandırılabilir parçalar** (`<g id>`): `pitir-kivilcim`, `pitir-govde`, `pitir-goz-sol` / `pitir-goz-sag`, `pitir-bebek-sol` / `pitir-bebek-sag`, `pitir-agiz`, `pitir-kol-sol` / `pitir-kol-sag`, `pitir-yanaklar`.
- **Hazır hareketler (GSAP):**
  - Göz kırpma: göz gruplarında `scaleY: 1 → 0.1 → 1`, toplam 0.15 sn, `transformOrigin: "50% 50%"`.
  - Zıplama (giriş): `#pitir` için `y: 120 → 0`, `ease: "back.out(2)"`, 0.5 sn.
  - El sallama: `pitir-kol-sag` için `rotation: 0 → -25 → 0` iki kez, `transformOrigin: "0% 100%"`.
  - Aha anı: `pitir-kivilcim` için `scale: 1 → 1.4 → 1` ve `rotation: 0 → 20`.
  - Bakış: bebekleri anlatılan nesneye doğru `x/y` ±8 px kaydır.
- **Kurallar:** Pıtır açılışta ve kapanışta görünür; arada en fazla 2-3 kez tepki için girer. Altyazının ve ana yazının üstüne binmez. Boyu 260-420 px. Güvenli alanın içinde, genelde alt köşede ya da konuya bakar şekilde yanda durur. Rengi ve oranları değişmez.

## Video kuralları

1. **Format:** 1080×1920, 30 fps, H.264 + AAC 48 kHz, `yuv420p`.
2. **Süre ve ton:** 30-60 sn, **anlatıcılı** (seslendirmeli açıklayıcı/eğitici). Sakin ama akıcı tempo: her sahne 3-6 sn, her 4-6 sn'de yeni bir görsel bilgi.
3. **Dil:** Türkçe, samimi, "sen" diliyle. Kısa cümleler. Ekrandaki başlık yazıları en fazla 6 kelime. Resmi kalıplar ("değerli takipçilerimiz", "bu videomuzda") kullanılmaz.
4. **Kelime kelime altyazı:** Her konuşmalı videoda var.
   - Zamanlar Whisper'dan gelir (aşağıdaki hat). Elle tahmin edilmez.
   - Gruplar 4-6 kelime (anlatıcı tonu), cümle sonunda veya 150 ms'den uzun duraklamada kırılır. Ekranda tek seferde tek grup görünür.
   - O an söylenen kelime `--vurgu-2` sarı bir kutuyla öne çıkar, diğerleri lacivert durur. Poppins 700, 64-78 px, `fitTextFontSize` ile `maxWidth: 900`.
   - Konum: alt kenarı y=1248 px'in üstünde (Reels güvenli alanı), ortalanmış, tam genişlikte kapsayıcı.
   - Altyazı metni konuşulanın aynısıdır. Whisper'ın yanlış yazdığı özel isimler düzeltilir ama zamanlar değişmez.
5. **Güvenli alan:** Bütün yazılar ve Pıtır x=120-888, y=288-1248 px aralığında kalır. Bu alanın dışına sadece doku ve dekor taşabilir.
6. **Ses:** Seslendirme net. Varsa müzik konuşmanın altında kalır (−20 dB civarı). Son karışım −14 LUFS, true peak −1 dB.
7. **Seslendirme kaynağı:** Tercih edilen, kullanıcının kendi ses kaydı. Kayıt yoksa ilerlemeden önce sorulur. Türkçe TTS kalitesi düşük, sessizce kullanılmaz.

## Araçlar ve yollar

```bash
# HyperFrames CLI (eklenti sürümü değişse de bulur)
HF="node $(ls -d ~/.claude/plugins/cache/hyperframes/hyperframes/*/skills/hyperframes/scripts/plugin-cli.mjs | tail -1)"
```

- **HyperFrames:** sahneleri HTML/CSS/GSAP ile çizer ve MP4'e render eder. Ayrıntılı kurallar için `/hyperframes` ve `/hyperframes-cli` skill'leri okunur. Dikey video için `references/types/vertical.md`, altyazı için `references/captions.md`.
- **Lemo-Opuscar:** film stilleri. Kullanıcı bir stil adı verirse (`/lemo-opuscar`), stilin `STYLE.md` dosyası bu dosyadaki renklerle birleştirilir. Renkler çakışırsa, video tek seferlik bir stil denemesi değilse marka renkleri kazanır. Render araçlarına her zaman `--size 1080x1920` verilir.
- **Whisper:** `whisper-cli` + `ggml-large-v3-turbo.bin`. Konteynerde model `/opt/whisper-models/`, Mac'te `~/whisper-models/` altında aranır, ya da `WHISPER_MODEL` ile verilir.
- **FFmpeg / yt-dlp:** ses, görüntü ve altyazıyı birleştirir. yt-dlp yalnızca kullanıcının hakkı olan ya da izin verdiği içerik için kullanılır.
- GSAP CDN'den yüklenmez, `npm install gsap` ile kurulup `assets/vendor/gsap.min.js` olarak kopyalanır. Bulut konteynerinde CDN kapalı olabilir, yerel dosya her yerde çalışır.

## Akış

1. **Brief:** Konu, hedef kitle, seslendirme dosyası (var mı?), varsa kullanılacak görüntüler. Eksik olanlar tek seferde sorulur.
2. **Metin:** 30-60 sn için 75-150 kelimelik bir seslendirme metni, sahne sahne. Ses kaydı yoksa kullanıcı bu metni okur.
3. **Proje:** `reels/<kisa-ad>/` altında `$HF init <kisa-ad> --skip-skills`. `assets/pitir.svg` kopyalanır, GSAP yerel kurulur, kök `data-width="1080" data-height="1920"` olur.
4. **Altyazı zamanları:**
   ```bash
   .claude/skills/reels/scripts/kelimeler.sh assets/seslendirme.wav reels/<kisa-ad>
   ```
   Bu komut `assets/transcript.json` (`[{id,text,start,end}]`) ve `assets/transcript.srt` yazar. JSON okunur ve hatalı kelimeler düzeltilir.
5. **Sahneler:** Her sahne bir alt-kompozisyon (`compositions/`). Seslendirme `<audio id="vo">` olarak eklenir. Altyazılar `data-track-kind="captions"` olan tek bir host içinde durur.
6. **Kontrol:** `$HF lint`, ardından `$HF check --json --safe-zone reels` ile hatasız olana kadar düzeltilir. Sonra `$HF snapshot` ile her sahnenin ortasındaki kareye bakılır.
7. **Render:** `$HF render --quality delivery -o <kisa-ad>.mp4`
8. **Ses seviyesi ve doğrulama:**
   ```bash
   ffmpeg -i <kisa-ad>.mp4 -c:v copy -af loudnorm=I=-14:TP=-1:LRA=11 -c:a aac -b:a 192k -ar 48000 <kisa-ad>-final.mp4
   ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration -of compact <kisa-ad>-final.mp4
   ```
   Çıktı 1080×1920, 30/1 ve 30-60 sn olmalı. Son olarak 3 kareye bakılır (başı, ortası, sonu).

## Kontrol listesi (teslimden önce)

- [ ] Renkler sadece paletten, zemin açık
- [ ] Pıtır açılışta ve kapanışta var, hiçbir yazının üstünde değil
- [ ] Her konuşulan kelime altyazıda, Whisper zamanlarıyla
- [ ] Türkçe karakterler doğru görünüyor (ı/İ, ş, ğ)
- [ ] Bütün yazılar y=288-1248, x=120-888 içinde
- [ ] 30-60 sn, 1080×1920, 30 fps, −14 LUFS
