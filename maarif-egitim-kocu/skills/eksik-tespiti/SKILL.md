---
name: eksik-tespiti
description: 9. sınıf öğrencisinin bir dersteki eksiklerini bulmak için kullan. Tanılayıcı (seviye tespit) testi hazırlar, sınav kâğıdı/deneme sonucu/cevapları analiz eder, hataları türüne göre sınıflandırır, konu bazlı ustalık haritası ve telafi planı çıkarır. "Eksiğimi bul", "nerede hata yapıyorum", "seviye tespit", "deneme sonucumu yorumla", "yazılım kötü geldi" isteklerinde devreye girer.
---

# Eksik Tespiti

Müfredat haritası: `../egitim-kocu/references/mufredat-9.md`

## Giriş yolları

| Elinde ne var? | Ne yap? |
|---|---|
| Hiçbir şey | **A. Tanılayıcı test** hazırla |
| Okunmuş sınav kâğıdı / fotoğraf / öğrencinin çözümleri | **B. Hata analizi** (soru soru) |
| Çok sorulu sonuç (deneme, cevap tablosu) | **C. Betikle analiz** |
| Öğretmen sınıf geneli sonuç | C + sınıf düzeyinde özet ve "en çok yanlış yapılan 3 kavram" |

## A. Tanılayıcı test

- Seçilen tema(lar)ın her alt konusu için **2 soru** (1 temel, 1 uygulama/bağlam), toplam 10–16 soru.
- Ön koşul kavramlara (önceki sınıflardan) 2–3 soru ekle. Eksik bazen 9. sınıfta değil, daha geride olur.
- Her soru tek bir kavramı ölçsün. Birden fazla beceri karışırsa hatanın kaynağı bulunamaz.
- Soru–konu eşleme tablosunu sakla (betik için gerekir).
- Öğrenciden her soru için **emin misin? (emin / tahmin)** işaretlemesini iste. "Tahminle doğru" olan cevap da eksik sayılır.

## B. Hata analizi: hata türleri

Her yanlış ya da boş soruyu şu türlerden birine koy:

| Kod | Tür | İşaret | Telafi |
|---|---|---|---|
| **K** | Kavram eksiği / yanılgısı | Tanımı bilmiyor ya da yanlış biliyor | `konu-anlatimi` ile kavramı yeniden kur |
| **I** | İşlem / uygulama hatası | Yöntem doğru, adımda hata var | Benzer soru tekrarı, adım kontrol listesi |
| **O** | Okuma / anlama | Soruyu yanlış anlamış, bağlamı kaçırmış | Soru kökünü altını çizerek okuma, "ne isteniyor?" yazdırma |
| **D** | Dikkat | Bildiği yerde işaret/birim/kopyalama hatası | Kontrol rutini (birim, işaret, soru kökü) |
| **S** | Süre | Boş veya yarım bırakılmış | Süreli mini setler, soru seçme stratejisi |
| **N** | Ön koşul eksiği | Alt sınıf konusundan kaynaklanıyor | Ön koşulu kısa telafiyle kapat |

Öğrenciye **"Bu soruda nasıl düşündün?"** diye sormak sınıflandırmayı en güvenilir hâle getirir. Emin değilsen sor.

## C. Betikle analiz

Çok sayıda soru varsa hesaplamayı elle yapma, `scripts/eksik_analizi.py` betiğini kullan.

CSV biçimi (başlık satırı zorunlu, `;` ya da `,` ayraç olabilir):
```
soru,konu,dogru_cevap,ogrenci_cevap,puan,hata_turu,emin
1,Üslü ifadeler,B,B,5,,emin
2,Üslü ifadeler,C,A,5,I,emin
3,Köklü ifadeler,açık uçlu,,10,S,
4,Fonksiyon,açık uçlu,6/10,10,K,tahmin
```
- `puan`: sorunun tam puanı. Açık uçluda `ogrenci_cevap` alanına alınan puanı `6/10` biçiminde yazabilirsin.
- `hata_turu` ve `emin` isteğe bağlıdır.

Çalıştırma:
```bash
python3 scripts/eksik_analizi.py sonuc.csv            # Markdown rapor
python3 scripts/eksik_analizi.py sonuc.csv --json     # makine okunur çıktı
```
Betik konu bazlı başarı yüzdesini, ustalık düzeyini, hata türü dağılımını ve öncelik sırasını verir. Yorum ve telafi planını sen yazarsın.

## Ustalık düzeyleri

| Başarı | Düzey | Anlamı |
|---|---|---|
| %85+ | 🟢 Ustalaştı | Zenginleştirme sorularına geç |
| %60–84 | 🟡 Gelişiyor | Hedefli pekiştirme |
| %0–59 | 🔴 Eksik | Konuyu yeniden öğren |

"Tahminle doğru" cevaplar bir düzey düşük değerlendirilir.

## Rapor formatı

```markdown
# Eksik Tespit Raporu – [Ders] – [Tarih]
**Genel:** X/Y puan (%Z) · Güçlü yön: … · Öncelikli eksik: …

## Konu haritası
| Konu | Başarı | Düzey | Baskın hata |

## Hata türleri
(Dağılım ve 2–3 cümlelik yorum: ör. "Hataların yarısı dikkat kaynaklı, yani konuyu biliyorsun. Kontrol rutini en hızlı puan kazandıracak şey.")

## Telafi planı (öncelik sırasıyla)
1. [Konu] – [Hata türü] → yapılacak iş, süre, kaynak/skill
2. …

## 1 hafta sonra kontrol
(Aynı kavramları ölçen 5 soruluk mini test önerisi)
```

Rapordan sonra öner: "İstersen bu eksikler için **eksik giderme fasikülü** hazırlayayım" (`fasikul-hazirlama`).

## Kurallar

- Sonucu öğrenciye **etiket olarak değil yol haritası olarak** sun: "Matematikte kötüsün" değil, "Köklü ifadelerde sadeleştirme adımı eksik, şununla kapanır" de.
- Önce güçlü yönü söyle, sonra eksikleri sırala.
- Tek sınavdan kesin hüküm çıkarma. Az soruyla ölçülmüş konular için "daha fazla veri gerek" notu düş.
