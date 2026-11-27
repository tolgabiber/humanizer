# API Dokümantasyonu

Temel adres: `https://<alan-adiniz>/api` · Biçim: JSON · Hata yanıtı: `{ "hata": "açıklama" }`

**Kimlik doğrulama:** `POST /api/auth/login` başarılı olunca `fd_oturum` adlı HttpOnly çerez
verilir (12 saat). Sunucudan sunucuya erişimde aynı anahtar `Authorization: Bearer <anahtar>`
başlığıyla gönderilebilir. Oturumsuz istek `401`, yetkisiz istek `403` döner.

## Ortak filtre parametreleri

Liste ve rapor uç noktaları aynı sorgu parametrelerini kabul eder:

| Parametre | Anlamı | Örnek |
|---|---|---|
| `donem` | `gun`, `hafta`, `ay`, `yil` | `?donem=ay` |
| `bas`, `bit` | Özel tarih aralığı (YYYY-AA-GG) | `?bas=2026-01-01&bit=2026-03-31` |
| `cari` | Müşteri / tedarikçi id | `?cari=3` |
| `banka` | Hesap id | `?banka=2` |
| `proje`, `sube`, `personel`, `urun`, `kategori` | İlgili id | `?proje=2` |
| `yon` | `GELIR` / `GIDER` | |
| `durum` | `BEKLIYOR` / `GERCEKLESTI` | |
| `ara` | Açıklamada metin arama | `?ara=kira` |

## Yetki matrisi

| İzin | Yönetici | Finans | Muhasebe | Satış | Depo | Ortak |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| read:finance (dashboard, nakit, çek, rapor, analiz) | ✔ | ✔ | ✔ | | | ✔ |
| read:sales / read:orders | ✔ | ✔ | ✔ | ✔ | sipariş | ✔ |
| write:finance (işlem, çek) | ✔ | ✔ | ✔ | | | |
| write:orders | ✔ | ✔ | | ✔ | ✔ | |
| write:sales | ✔ | | ✔ | ✔ | | |
| write:master (cari, hesap, ürün, kur) | ✔ | ✔ | ✔ | | | |
| import (entegrasyon) | ✔ | ✔ | ✔ | | | |
| admin (kullanıcı, audit, yedek, tatil, vergi takvimi) | ✔ | | | | | |

## Kimlik ve güvenlik — `/api/auth`

| Yöntem | Yol | Gövde | Açıklama |
|---|---|---|---|
| POST | `/auth/login` | `{kullanici, sifre, kod?}` | 2FA açıksa ilk yanıt `{ikiAsama:true}`; ardından `kod` ile tekrar. 15 dk'da 10 hatalı denemede `429`. |
| POST | `/auth/logout` | | Oturumu sonlandırır |
| GET | `/auth/me` | | Kullanıcı, rol, yetkiler |
| POST | `/auth/sifre` | `{eski, yeni}` | En az 8 karakter, harf + rakam |
| PUT | `/auth/profil` | `{email, phone, notify_email, notify_sms, notify_whatsapp}` | Bildirim tercihleri |
| POST | `/auth/2fa/baslat` | | `{gizliAnahtar, uri}` (otpauth, QR için) |
| POST | `/auth/2fa/etkinlestir` | `{kod}` | |
| POST | `/auth/2fa/kapat` | `{sifre}` | |

## Dashboard ve nakit

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/dashboard` | 15 kart (`kartlar`), hesap bakiyeleri, kurlar, 90 günlük seri, risk seviyesi ve nedenleri |
| GET | `/hesaplar/bakiyeler` | Hesap bazında bakiye, TL karşılığı, kullanılabilir limit |
| GET | `/nakit/takvim?ay=2026-11` | Her gün için tahsilat türleri (çek, senet, EFT, FAST, havale, POS, kredi kartı, nakit, cari, vergi iadesi, diğer) ve gider kalemleri |
| GET | `/projeksiyon?gun=90` | `gun`: 1–365. `gecikenDahil=1`, `siparisHaric=1`, `tahminHaric=1`. Gün sonu bakiye, en düşük bakiye, nakit açığı tarihi, finansman ihtiyacı |
| GET | `/analiz` | AI bulguları, müşteri/tedarikçi risk puanları, kredi dönemleri, masraf önerileri. `?yenile=1` önbelleği atlar |
| GET | `/uyarilar` | Anlık uyarı listesi (seviye, kod, başlık, mesaj, tarih, tutar) |

## İşlemler — `/api/islemler`

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/islemler` | Filtreli liste + `ozet {adet, gelir, gider}`; `limit` (≤1000), `offset`, `sira=artan` |
| GET | `/islemler/:id` | Tek kayıt |
| POST | `/islemler` | Yeni hareket (aşağıdaki gövde) |
| PUT | `/islemler/:id` | Kısmi güncelleme |
| POST | `/islemler/:id/gerceklesti` | `{tarih?, tutar?, hesap_id?}` — tahsil edildi / ödendi. `tutar` küçükse kalan bekleyen kayıt olarak kalır |
| DELETE | `/islemler/:id` | Siler; eski kaydın tamamı audit log'a yazılır |

```json
{
  "direction": "GELIR",
  "date": "2026-12-10",
  "amount": 75000.5,
  "currency": "TRY",
  "vat_rate": 20,
  "method": "EFT",
  "account_id": 2,
  "contact_id": 1,
  "category_id": 1,
  "project_id": 2,
  "document_no": "GIB2026000123",
  "description": "Hakediş tahsilatı",
  "forecast": 0
}
```
`status` verilmezse tarih bugünden sonraysa `BEKLIYOR`, değilse `GERCEKLESTI` olur.

## Çek ve senet — `/api/cekler`

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/cekler?tur=ALINAN&durum=acik` | `durum`: `acik`, `riskli` veya durum kodu. Her satırda `renk` (KIRMIZI/TURUNCU/SARI/YESIL/GRI) ve `etiket`; `ozet` |
| POST | `/cekler` | `{kind, type, amount, due_date, contact_id, bank_name, serial_no, drawer, account_id, ...}` |
| PUT | `/cekler/:id` | Güncelleme |
| POST | `/cekler/:id/durum` | `{durum, tarih?, hesap_id?}` — TAHSIL_EDILDI / ODENDI otomatik banka hareketi oluşturur |
| DELETE | `/cekler/:id` | |

## Sipariş — `/api/siparisler`

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/siparisler?tur=ALINAN` | Liste (kâr, marj, teslim gecikmesi) ve özet |
| POST / PUT / DELETE | `/siparisler[/:id]` | |
| POST | `/siparisler/:id/durum` | `{durum}` — FATURALANDI olunca tahmini nakit tarihine bekleyen hareket açılır |

## Satış — `/api/satis`

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/satis/analiz?grup=ay` | `grup`: gun, hafta, ay, yil, urun, musteri, bolge, temsilci, sube. Ciro, maliyet, brüt kâr, marj; özet (net kâr), dönem toplamları, 12 aylık trend |
| GET | `/satis` | Satış satırları |
| POST | `/satis` | `{date, contact_id, product_id, qty, amount, cost, vat_rate, employee_id, ...}` |

## Raporlar — `/api/raporlar`

`GET /raporlar` rapor listesini döner. `GET /raporlar/:id` → `{baslik, aciklama, kolonlar, satirlar, toplam}`.
`?format=csv` eklenirse Excel'in doğrudan açtığı CSV indirilir (UTF-8 BOM, `;` ayraç, ondalık virgül).

| id | Rapor | Ek parametre |
|---|---|---|
| `nakit-akis` | Nakit akış (günlük projeksiyon) | `gun` |
| `gelir-gider` | Aylık veya kategori bazında gelir-gider | `kirilim=kategori` |
| `borc-alacak` | Cari bazında açık alacak/borç, çekler, net | |
| `banka-hareketleri` | Banka/POS hareketleri | `banka` |
| `tahsilat` / `odeme` | Gerçekleşen + bekleyen + geciken, performans oranı | |
| `cek` | Çek/senet listesi | `tur` |
| `siparis` | Sipariş, kâr, marj | |
| `satis` | Satış satırları, KDV, brüt kâr | |
| `kdv` | Hesaplanan / indirilecek / ödenecek / devreden KDV | |
| `vergi-takvimi` | Son günler (tatil kaydırmalı) ve planlanan ödeme | `bas`, `bit` |

## Ana veri — `/api/ana-veri/:tur`

`tur`: `cariler`, `hesaplar`, `kategoriler`, `urunler`, `subeler`, `projeler`, `personel`,
`kurlar`, `tatiller`, `vergi-takvimi`, `ayarlar`.
`GET` (aktifler; `?tumu=1` pasifler dahil) · `POST` · `PUT /:anahtar` · `DELETE /:anahtar`
(aktif alanı olan tablolarda pasife alır).

## Entegrasyon — `/api/entegrasyon`

| Yöntem | Yol | Gövde |
|---|---|---|
| GET | `/entegrasyon/adaptorler` | Desteklenen kaynaklar |
| GET | `/entegrasyon/sablon` | Excel/CSV şablonu |
| POST | `/entegrasyon/aktar` | `{adaptor, icerik (CSV metni), hesap_id?, onizleme?}` |
| POST | `/entegrasyon/google-sheets` | `{url, adaptor, hesap_id?, onizleme?}` |
| POST | `/entegrasyon/efatura` | `{xml, onizleme?}` — e-Fatura, e-Arşiv, e-İrsaliye (UBL-TR) |

Adaptörler: `genel`, `banka`, `logo_musteri`, `logo_tedarikci`, `mikro_musteri`, `mikro_tedarikci`,
`netsis_musteri`, `netsis_tedarikci`, `eta_musteri`, `nebim_musteri`, `parasut_musteri`, `parasut_tedarikci`.
Aynı tarih + tutar + yön + belge no/açıklama ile gelen satırlar mükerrer sayılıp atlanır.

## Yönetim — `/api/yonetim` (admin)

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/yonetim/roller` | Roller ve izinleri |
| GET / POST / PUT | `/yonetim/kullanicilar[/:id]` | `{username, name, role, sifre, email, phone, active, iki_asama_sifirla}` |
| GET | `/yonetim/audit?islem=SIL&kullanici=...&tablo=...` | İşlem kayıtları |
| GET | `/yonetim/bildirimler` | Bildirim geçmişi |
| POST | `/yonetim/bildirimler/test` | `{kanal: EMAIL\|SMS\|WHATSAPP, alici}` |
| POST | `/yonetim/bildirimler/tekrar-dene` | Bekleyen/hatalı bildirimleri yeniden gönderir |
| GET | `/yonetim/yedek` | Tam yedek (JSON indirme, şifre özetleri hariç) |
| GET | `/yonetim/yedekler` | R2'deki otomatik yedekler |
| POST | `/yonetim/kur-guncelle` | TCMB kurlarını çeker (write:master) |
| POST | `/yonetim/gunluk-gorev` | Cron görevlerini elle çalıştırır |

## Canlı güncelleme

`GET /api/canli` (WebSocket, oturum çerezi gerekir). Veri değiştiğinde sunucu
`{"topic":"islem","at":1764259200000}` mesajı yayınlar; istemci açık ekranı yeniler.
`ping` gönderilirse `pong` döner.

## Örnek: curl

```bash
# Giriş ve çerezi sakla
curl -c c.txt -H 'Content-Type: application/json' \
  -d '{"kullanici":"yonetici","sifre":"Yonetici123"}' https://ALAN/api/auth/login

# 30 günlük projeksiyon
curl -b c.txt 'https://ALAN/api/projeksiyon?gun=30'

# Bu ayın tahsilat raporunu Excel olarak indir
curl -b c.txt -o tahsilat.csv 'https://ALAN/api/raporlar/tahsilat?donem=ay&format=csv'
```
