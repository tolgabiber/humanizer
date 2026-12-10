---
name: fasikul-hazirlama
description: 9. sınıf için Maarif Modeli'ne uygun, yazdırılabilir fasikül, çalışma föyü ya da eksik giderme kitapçığı hazırlamak için kullan. "Fasikül hazırla", "çalışma kâğıdı", "föy", "yaprak test", "yazdırılabilir", "PDF test", "eksik giderme fasikülü", "haftalık fasikül" isteklerinde devreye girer. Konu özeti, çözümlü örnek, kademeli sorular, cevap anahtarı ve öz değerlendirme içeren A4 baskıya hazır HTML/PDF üretir.
---

# Fasikül Hazırlama

Müfredat haritası: `../egitim-kocu/references/mufredat-9.md`
Şablon: `assets/fasikul-sablon.html` (A4, baskı uyumlu, cevap anahtarı ayrı sayfada)

## 1. Fasikül türünü belirle

| Tür | İçerik | Uzunluk |
|---|---|---|
| **Konu fasikülü** | Özet + çözümlü örnek + kademeli sorular | 4–6 sayfa |
| **Haftalık fasikül** | O haftanın işlenen konuları + karma tekrar | 3–4 sayfa |
| **Eksik giderme fasikülü** | `eksik-tespiti` raporundaki 🔴/🟡 konulara odaklı, hata türüne göre etkinlik | 3–5 sayfa |
| **Yazılı hazırlık fasikülü** | Sınav kapsamı + deneme formatında sorular + puanlama anahtarı | 4–6 sayfa |

Eksik bilgileri tek mesajda sor: ders, tema/konular, tür, hedef kitle (öğrenci kendisi / öğretmen sınıfa dağıtacak), seviye.
Kullanıcı daha önce bir fasikül tasarımı paylaştıysa veya ortamda haftalık fasikül aracı varsa **o tasarımı ve stili koru**. Yeni bir tasarım icat etme.

## 2. İçerik iskeleti

Her fasikül bu bölümlerden oluşur. Türüne göre olmayan bölümü çıkar:

1. **Kapak bandı:** Ders · Tema · Konu · Ad Soyad / Sınıf / No / Tarih alanları
2. **Bu fasikülde neler öğreneceğim?** 2–4 öğrenme hedefi, öğrenci diliyle
3. **Hazırlık:** 2–3 ön bilgi sorusu ("Hatırlıyor musun?")
4. **Konu özeti:** Kutular, tablolar, kavram haritası. Kısa ve görsel olsun, kitap kopyası olmasın.
5. **Dikkat kutusu:** Sık yapılan hatalar / kavram yanılgıları
6. **Çözümlü örnekler:** 2–4 tane, adım numaralı
7. **Alıştırmalar, üç kademe:**
   - 🟢 **Temel** (bilgi/uygulama): 4–6 soru
   - 🟡 **Orta** (bağlam içinde uygulama, yorum): 4–6 soru
   - 🔴 **İleri** (senaryo, gerekçelendirme, problem çözme): 2–3 soru
   - Soru biçimlerini karıştır: boşluk doldurma, doğru-yanlış + düzeltme, eşleştirme, kısa cevap, açık uçlu, en fazla birkaç çoktan seçmeli.
8. **Beceri köşesi (isteğe bağlı):** 1 küçük etkinlik (mini araştırma, tablo/grafik yorumlama, günlük hayat problemi)
9. **Öz değerlendirme:** "Yapabiliyorum / Biraz desteğe ihtiyacım var / Tekrar etmeliyim" tablosu, öğrenme hedefi başına bir satır
10. **Cevap anahtarı:** Ayrı sayfada (`.sayfa-sonu`). Açık uçlular için kısa puanlama ölçütü.

Eksik giderme fasikülünde 7. bölümü **hata türüne göre** kur:
- Kavram (K) → tanım eşleştirme, örnek/örnek değil ayırma, kendi cümlesiyle açıklama
- İşlem (I) → çözümlü örnek + "boşluklu çözüm" (adımların bir kısmı boş) + benzer soru
- Okuma (O) → "Soruda ne isteniyor? Altını çiz" etkinlikli sorular
- Dikkat (D) → "Hatayı bul" soruları (yanlış çözülmüş örneği düzelt)

## 3. Üretim

1. İçeriği önce düz metin olarak planla (bölüm başlıkları + soru sayıları). Kullanıcı yalnızca "hazırla" dediyse onay bekleme, doğrudan üret.
2. `assets/fasikul-sablon.html` dosyasını oku. `{{...}}` yer tutucularını doldur, `<!-- TEKRARLA -->` bloklarını çoğalt. CSS'e dokunma (renk değişikliği istenirse `:root` değişkenlerini değiştir).
3. Matematik ifadeleri için düz HTML kullan (`x<sup>2</sup>`, `√`, `·`, `÷`, `≤`). Kesirleri `<span class="kesir"><span>a</span><span>b</span></span>` ile yaz.
4. Grafik/şekil gerekirse sade inline SVG çiz. Gerçek fotoğraf ya da telifli görsel kullanma.
5. Dosya adı: `fasikul-[ders]-[konu]-[tur].html` (Türkçe karakter olmadan, küçük harf, tire ile).
6. **PDF:** Ortamda Chromium/Playwright varsa HTML'i A4 PDF'e çevir (`page.pdf({format:'A4', printBackground:true})`). Yoksa kullanıcıya "tarayıcıda aç → Yazdır → PDF olarak kaydet" de.
7. Word (.docx) istenirse ve bir docx skill'i varsa aynı içerikle onu kullan.

## 4. Kalite kontrol (teslimden önce)

- [ ] Her soru bir öğrenme hedefine bağlı, hedefsiz soru yok
- [ ] Kademeler gerçekten zorlaşıyor
- [ ] Bütün sayısal cevaplar tek tek kontrol edildi
- [ ] Cevap anahtarındaki numaralar soru numaralarıyla eşleşiyor
- [ ] Bilgiler müfredat kapsamında, üst sınıf konusu sızmadı
- [ ] Yazım ve noktalama doğru (Türkçe karakterler: ç ğ ı İ ö ş ü)
- [ ] Baskıda soru ortadan bölünmüyor (şablondaki `.soru` sınıfı bunu engeller)

## Kurallar

- Ders kitabı ya da yayınevi metinlerini kopyalama. Özgün içerik üret.
- Gerçek bir yayınevinin ya da MEB'in logosunu/adını "resmî materyal" izlenimi verecek biçimde kullanma. Öğretmen kendi okul adını eklemek isterse ekle.
- Fasikül öğretmen için hazırlanıyorsa cevap anahtarı ayrı sayfada kalsın (öğrenci nüshasından kolayca çıkarılabilsin).
