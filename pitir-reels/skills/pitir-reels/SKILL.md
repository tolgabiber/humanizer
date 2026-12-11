---
name: pitir-reels
description: Pıtır maskotlu Instagram Reels videosu yapar. "/pitir-reels", "Pıtır'la reels yap", "reels yap", "dikey video", "kısa video üret", "şu konuyu reels'e çevir", "bu sese altyazı koy" denince kullan. Açık + canlı marka renkleri, kelime kelime Türkçe altyazı, 30-60 sn anlatıcılı format; HyperFrames ile çizer, Whisper ile altyazılar, FFmpeg ile birleştirir. Hazır araç seti (proje iskeleti, seslendirme, altyazı motoru, Pıtır hareketleri, açılış/kapanış sahneleri) içerir.
---

# Pıtır Reels

Her Reels bu dosyadaki marka ve kurallarla yapılır. Kullanıcı tek bir videoda başka bir şey isterse o videoda onun dediği geçerlidir, kurallar değişmez.

`SK` bu skill'in klasörüdür (skill yüklenirken "Base directory for this skill" olarak verilir). Aşağıdaki bütün betikler `$SK/scripts/` altındadır.

## Marka

### Renkler (açık + canlı)

| Token | HEX | Kullanım |
| --- | --- | --- |
| `ZEMIN` | `#FFF8EE` | Arka plan (krem) |
| `MUREKKEP` | `#1B2240` | Bütün yazılar, konturlar (koyu lacivert) |
| `VURGU` | `#FF7A1A` | Rozetler, butonlar, kalpler gibi dolgu alanları, Pıtır'ın gövdesi (turuncu) |
| `VURGU2` | `#FFC94A` | O an söylenen altyazı kelimesinin kutusu, alt çizgi vurgusu, parıltılar (sarı) |
| `PEMBE` | `#FF4F8B` | Çok az: yanaklar, "yanlış/durdu" işaretleri |
| `YUZEY` | `#FFFFFF` | Kartlar, çipler, konu çizimlerinin dolgusu |

- Zemin her zaman açık. Koyu zemin sadece tek bir sahnede, bilinçli bir kontrast için kullanılır.
- **Turuncu asla yazı rengi olmaz.** Krem zeminde okunmuyor (kontrast 2.6). Turuncu bir zeminin üstüne yazı gerekirse yazı lacivert olur.
- Bir karede en fazla iki vurgu rengi bulunur.
- Konunun kendisi bir renk gerektiriyorsa (örneğin "kanı mavi") o tek öğe için paletten çıkılır ve kullanıcıya bu sapma söylenir.

### Yazı tipleri

- Başlıklar: **Montserrat 900**, `letter-spacing: -0.03em`. Ekrandaki başlık en fazla 6 kelime.
- Gövde, çip ve altyazı: **Poppins 700**.
- İkisi de HyperFrames'te hazır gelir. Türkçe karakterler (ç ğ ı İ ö ş ü) her renderda karelerde kontrol edilir.

### Maskot: Pıtır

![Pıtır](assets/pitir-onizleme.png)

- **Kim:** Yuvarlak, turuncu, meraklı bir kıvılcım. Tepesindeki sarı yıldız "aklıma bir şey geldi" anlarında parlar. Konuşmaz, tepki verir: şaşırır, göz kırpar, el sallar.
- **Dosya:** `assets/pitir.svg`. Sahneye `k.pitir(ROOT, "s1", sol, ust, genislik)` ile satır içi gömülür. Parça id'leri sahne önekini alır: `s1-pitir-goz-sol` gibi.
- **Parçalar:** `pitir`, `pitir-kivilcim`, `pitir-govde`, `pitir-goz-sol` / `-sag`, `pitir-bebek-sol` / `-sag`, `pitir-agiz`, `pitir-kol-sol` / `-sag`, `pitir-yanaklar`.
- **Hazır hareketler** (`reels_kit`): `pitir_giris` (zıplayarak gelir), `goz_kirp`, `aha` (yıldız parlar), `el_salla` (aynı sahnede ikinci kez sallatırken `ilk=False`), `sasir` (gözler büyür, ağız açılır).
- **Kurallar:** Pıtır açılışta ve kapanışta görünür; arada en fazla 2-3 kez tepki için girer. Altyazının ve başlıkların üstüne binmez. Boyu 220-420 px. Güvenli alanın içinde durur. Rengi ve oranları değişmez.

## Video kuralları

1. **Format:** 1080×1920, 30 fps, H.264 + AAC 48 kHz, `yuv420p`.
2. **Süre ve ton:** 30-60 sn, anlatıcılı (seslendirmeli açıklayıcı/eğitici). Her sahne 3-6 sn ve sahne geçişleri cümle başlarına denk gelir.
3. **Dil:** Türkçe, samimi, "sen" diliyle, kısa cümleler. "Değerli takipçilerimiz", "bu videomuzda" gibi resmi kalıplar kullanılmaz. Anlatılan bilgi doğru olmalı; emin olunmayan bilgi kullanılmaz.
4. **Kelime kelime altyazı:** Her konuşmalı videoda var.
   - Zamanlar Whisper'dan gelir, elle tahmin edilmez.
   - Gruplar en fazla 4 kelime, cümle sonunda ve 150 ms'den uzun duraklamada kırılır. Ekranda tek seferde tek grup görünür.
   - O an söylenen kelime sarı kutuda öne çıkar. Poppins 700, 64 px, lacivert.
   - Yer: x 120-888, y 1050-1240 bandı.
   - Whisper'ın yanlış yazdığı kelimeler `kelimeleri_oku(duzeltmeler=..., birlestir=...)` ile düzeltilir, zamanlar değişmez.
5. **Yerleşim** (güvenli alan x 120-888, y 288-1248):
   - Başlık: y 300-520
   - Konu çizimi / kartlar: y 520-1030
   - Altyazı: y 1050-1240
   - Bu alanın dışına sadece dekor taşabilir.
6. **İlk kare:** Başlık daha ilk karede ekranda durur (kanca). Siyah ekran ya da logoyla başlanmaz.
7. **Ses:** Seslendirme net. Varsa müzik konuşmanın altında kalır (−20 dB civarı). Son karışım −14 LUFS, true peak −1 dB.
8. **Seslendirme kaynağı:** Tercih edilen, kullanıcının kendi kaydı. Kayıt yoksa ilerlemeden önce sorulur. Türkçe yerel TTS yok (HyperFrames'in Kokoro'su Türkçe bilmiyor); geçici robotik ses (`seslendirme.sh`, espeak-ng) sadece kullanıcı onaylarsa kullanılır.

## Akış

```bash
SK=<bu skill'in klasörü>
HF="node $(ls -d ~/.claude/plugins/cache/hyperframes/hyperframes/*/skills/hyperframes/scripts/plugin-cli.mjs | tail -1)"
```

1. **Brief:** Konu, hedef kitle, kendi ses kaydı var mı, kullanılacak görüntüler. Eksikler tek seferde sorulur.
2. **Metin:** 30 sn için 55-65 kelime, 60 sn için 120-140 kelime. Her satır bir cümle, ilk cümle kanca, son cümle takip çağrısı. Bilgiler doğrulanır.
3. **Proje:**
   ```bash
   $SK/scripts/yeni.sh <kisa-ad>
   ```
   `reels/<kisa-ad>/` klasörünü açar; GSAP, Pıtır, `tools/reels_kit.py` ve `tools/yap.py` şablonunu kopyalar. Metin `assets/vo/metin.txt` dosyasına yazılır.
4. **Ses:** Kullanıcının kaydı `assets/seslendirme.wav` olarak konur. Kayıt yoksa ve kullanıcı onaylarsa geçici ses üretilir:
   ```bash
   $SK/scripts/seslendirme.sh reels/<ad> 172
   ```
   Hız 172 iken yaklaşık 2 kelime/sn çıkar. Süre hedefi tutmazsa hız ya da metin ayarlanır.
5. **Altyazı zamanları:**
   ```bash
   $SK/scripts/kelimeler.sh reels/<ad>/assets/seslendirme.wav reels/<ad>
   ```
   Çıktı okunur; yanlış duyulan kelimeler `yap.py` içindeki `duzeltmeler` / `birlestir` listelerine yazılır.
6. **Sahneler:** `tools/yap.py` doldurulur. Hazır parçalar: `k.kanca(...)` açılış, `k.kapanis(...)` kapanış, `k.ara_sahne(...)` boş kalıp, `k.cumleler(words)` sahne sınırları. Konu çizimleri SVG olarak yazılır. Tam bir örnek: `$SK/ornek/ahtapot_yap.py` (ahtapot, damla, EKG, element kartları, yürüme animasyonu).
   ```bash
   cd reels/<ad> && python3 tools/yap.py
   ```
7. **Kontrol:** Önce `$HF lint`, ardından `$HF check --json --safe-zone reels` çalıştırılır ve hatasız olana kadar düzeltilir. Sonra `$HF snapshot --at <her sahnenin kilit anları>` alınıp karelere **bakılır**. Çizimler tanınıyor mu, bir şey üst üste biniyor mu, animasyon doğru kelimede mi?
8. **Render ve teslim:**
   ```bash
   $HF render --quality delivery -o <ad>.mp4
   ffmpeg -nostdin -i <ad>.mp4 -c:v copy -af loudnorm=I=-14:TP=-1:LRA=11 -c:a aac -b:a 192k -ar 48000 <ad>-final.mp4
   ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration -of compact <ad>-final.mp4
   ```
   Son dosyadan başı, ortası ve sonu kare olarak çekilip bakılır.

## Bilinen tuzaklar

- **ffmpeg her zaman `-nostdin` ile çalıştırılır.** Bir `while read` döngüsü içindeyken ffmpeg döngünün okuduğu metni yutar ve cümleler bozulur.
- GSAP CDN'den yüklenmez, `assets/vendor/gsap.min.js` yerel kopyası kullanılır (`yeni.sh` hazırlar).
- Aynı öğeye ikinci bir `fromTo` uygulanmaz, ikincisi `tl.to` olur. Yoksa ileri-geri sararken öğe başlangıç durumunda kalır. Lint bunu `gsap_repeated_fromto_without_baseline` olarak uyarır.
- SVG çizgi çizimi (`strokeDasharray`) için yolun uzunluğu tahmin edilmez, `getTotalLength()` ile ölçülür. Bir şeyin belli bir kelimede olması gerekiyorsa (EKG'nin düzleşmesi gibi) o kısım ayrı bir yol olur ve o kelimenin zamanında başlar.
- Ahtapot gibi kollu çizimlerde kollar geniş açılı, kıvrık ve kalın (~44 px) çizilir. İnce ve dik kollar denizanası gibi görünür.
- Lint'in `timeline_track_too_dense` uyarısı altyazı dosyasında beklenir, çünkü bütün altyazılar tek izde durur.

## Kurulum (yeni bir bilgisayarda)

Mac:
```bash
brew install ffmpeg yt-dlp whisper-cpp espeak-ng node
mkdir -p ~/whisper-models && curl -L -o ~/whisper-models/ggml-large-v3-turbo.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin
claude plugin marketplace add heygen-com/hyperframes && claude plugin install hyperframes@hyperframes
claude plugin marketplace add lemomo-ai/lemo-opuscar && claude plugin install lemo-opuscar@lemolab
claude plugin marketplace add tolgabiber/humanizer && claude plugin install pitir-reels@tolgabiber
```

Whisper modeli `/opt/whisper-models/`, `~/whisper-models/` ya da Homebrew'un `share/whisper-cpp/` klasöründe aranır. Başka bir yerdeyse `WHISPER_MODEL` ortam değişkeniyle verilir.

## Lemo-Opuscar ile

Kullanıcı bir film stili adı verirse (`/lemo-opuscar`), stilin `STYLE.md` dosyası bu kurallarla birleştirilir. Video tek seferlik bir stil denemesi değilse marka renkleri ve Pıtır kazanır. Lemo render araçlarına her zaman `--size 1080x1920` verilir.

## Teslimden önce kontrol listesi

- [ ] Renkler paletten, zemin açık, turuncu yazı yok
- [ ] Başlık ilk karede ekranda
- [ ] Pıtır açılışta ve kapanışta var, hiçbir yazının üstünde değil
- [ ] Her konuşulan kelime altyazıda, Whisper zamanlarıyla, düzeltmeleri yapılmış
- [ ] Türkçe karakterler doğru görünüyor (ı/İ, ş, ğ)
- [ ] Bütün yazılar ve Pıtır güvenli alanda; `check --safe-zone reels` hatasız
- [ ] 30-60 sn, 1080×1920, 30 fps, −14 LUFS
