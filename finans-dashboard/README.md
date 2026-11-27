# 💼 Finans Dashboard

Cloudflare üzerinde çalışan, kurumsal ölçekte tasarlanmış finans yönetim sistemi:
nakit, tahsilat, ödeme, çek/senet, sipariş, satış, nakit projeksiyonu, yapay zeka
destekli risk analizi, otomatik uyarılar ve raporlar tek merkezde.

- Bilgisayarda ve telefonda çalışır; telefonda "Ana ekrana ekle" ile uygulama gibi açılır.
- Büyük, kalın ve okunaklı yazı; yazı boyutu Ayarlar'dan bir kademe daha büyütülebilir.
- Açık ve koyu tema.
- Türkiye'ye özel: TL ve döviz (TCMB kuru), KDV oranları (%0/1/10/20), resmi tatiller
  ve bayramlar, vergi takvimi (KDV, muhtasar, SGK, geçici/kurumlar vergisi), vadenin
  tatile denk gelmesinde sonraki iş gününe kaydırma (VUK m.18), çek/senet süreçleri,
  e-Fatura / e-Arşiv / e-İrsaliye (UBL-TR).

## Ekranlar

| Ekran | İçerik |
|---|---|
| **Ana Panel** | Bugünkü kasa, banka bakiyesi, toplam nakit, bugünkü tahsilat/ödeme, bekleyen tahsilat/ödeme, 7/30/90 günlük nakit durumu, risk seviyesi (yeşil-sarı-kırmızı + nedenleri), kullanılabilir kredi limiti, toplam borç, toplam alacak, net işletme sermayesi; 90 günlük nakit grafiği, banka bazında bakiyeler, kritik uyarılar, 12 aylık satış ve kârlılık, yaklaşan çekler |
| **Günlük Nakit Akışı** | Takvim. Her gün çek, senet, EFT, FAST, havale, POS, kredi kartı, nakit, cari tahsilat, vergi iadesi, diğer gelirler ve tüm gider kalemleri ayrı ayrı |
| **Nakit Projeksiyonu** | 7, 15, 30, 60, 90, 180, 365 gün; her günün sonundaki tahmini bakiye, nakit açığı tarihi, finansman ihtiyacı |
| **Tahsilat & Ödemeler** | Tüm hareketler, filtreleme, vadeli kayıt, kısmi tahsilat |
| **Çek & Senet** | Alınan/verilen, vadeler, vadesi geçen, riskli, karşılıksız/protestolu; renk kodlu. Tahsil edildi işaretlenince banka hareketi otomatik oluşur |
| **Siparişler** | Alınan/verilen, teslim bekleyen, faturalanacak, iptal; teslim ve tahmini nakit tarihleri, sipariş kârlılığı |
| **Satış Analizi** | Günlük/haftalık/aylık/yıllık; ürün, müşteri, bölge, temsilci, şube bazında; brüt kâr, net kâr, kârlılık oranı |
| **Yapay Zeka Analizi** | Nakit sıkışıklığı, ödeme riski, tahsilat gecikmesi, müşteri ve tedarikçi risk puanı, borç yoğunlaşması, likidite, aşırı stok, kârlılık düşüşü, nakit açığı tarihi, finansman ihtiyacı, kredi dönemi, tahsilatı hızlandırılacak müşteriler, azaltılabilecek masraflar |
| **Uyarılar** | Ödeme günü, çek/senet vadesi, kredi taksiti, maaş günü, vergi günü, elektrik/su faturası, kredi kartı ekstresi, düşük kasa, negatif nakit günü, büyük tahsilat gecikmesi |
| **Raporlar** | Nakit akış, gelir-gider, borç-alacak, banka hareketleri, tahsilat, ödeme, çek, sipariş, satış, KDV, vergi takvimi — Excel ve PDF |
| **Entegrasyon** | Excel/CSV, banka ekstresi, Logo, Mikro, Netsis, ETA, Nebim, Paraşüt, Google Sheets, e-Fatura/e-Arşiv/e-İrsaliye |
| **Tanımlar** | Cariler, hesaplar, ürünler, kategoriler, şube, proje, personel, kurlar, resmi tatiller, vergi takvimi |
| **Ayarlar & Güvenlik** | Profil, şifre, iki aşamalı doğrulama, görünüm, kullanıcılar ve roller, işlem kayıtları, bildirimler, yedekleme |

Tüm listelerde aynı filtre çubuğu kullanılır: gün, hafta, ay, yıl, özel aralık, müşteri,
tedarikçi, banka, proje, ürün, personel, şube.

## Mimari

```
Tarayıcı / telefon (PWA)
   │  HTTPS + WebSocket
   ▼
Cloudflare Worker  (src/index.ts, Hono)
   ├─ /api/*            REST API (rol bazlı yetki)
   ├─ /api/canli        Durable Object "LiveHub" → açık ekranlar anında yenilenir
   ├─ statik dosyalar   public/ (Workers Static Assets)
   ├─ scheduled()       Cron 06:00 TSİ: TCMB kuru, uyarılar, bildirimler, analiz, yedek
   └─ queue()           Bildirim kuyruğu tüketicisi (opsiyonel)
        │
        ├─ D1   (FINDB)     ana veritabanı
        ├─ KV   (SESSIONS)  oturumlar, giriş deneme sınırı, analiz önbelleği
        ├─ R2   (BACKUPS)   günlük yedek, belge arşivi          [opsiyonel]
        ├─ AI   (AI)        Workers AI yönetici özeti            [opsiyonel]
        └─ Queues           SMS / e-posta / WhatsApp kuyruğu      [opsiyonel]
```

Opsiyonel servisler tanımlı değilse uygulama hata vermez; ilgili özellik sade
haliyle çalışır (örneğin AI yoksa yönetici özeti kural motorundan üretilir).

### Klasör yapısı

```
finans-dashboard/
├── wrangler.toml            Cloudflare yapılandırması
├── migrations/0001_init.sql Veritabanı şeması
├── seed/seed.sql            Örnek test verisi (tarihler kurulum gününe göre)
├── reset-local.sh           Yerel veritabanını sıfırlar
├── docs/
│   ├── ER.md                ER diyagramı ve tasarım kararları
│   └── API.md               API dokümantasyonu
├── src/
│   ├── index.ts             Worker girişi, rota bağlama, cron, kuyruk
│   ├── jobs.ts              Günlük görevler
│   ├── types.ts
│   ├── lib/                 İş mantığı (rotalardan bağımsız, test edilebilir)
│   │   ├── finance.ts       Bakiye, dashboard, projeksiyon, takvim
│   │   ├── analysis.ts      Yapay zeka / kural motoru
│   │   ├── alerts.ts        Uyarılar + bildirim kuyruğu
│   │   ├── notify.ts        E-posta / SMS / WhatsApp sağlayıcıları
│   │   ├── importers.ts     CSV / ERP / UBL-TR adaptörleri
│   │   ├── holidays.ts      İş günü ve tatil kaydırma
│   │   ├── tax.ts           Vergi takvimi
│   │   ├── rates.ts         TCMB kurları
│   │   ├── auth.ts          Şifre, oturum, 2FA, yetkiler
│   │   ├── live.ts          Durable Object canlı yayın
│   │   └── ...
│   └── routes/              API uç noktaları (modül başına bir dosya)
└── public/                  Arayüz (derleme adımı yok)
    ├── index.html, css/app.css, sw.js, manifest.webmanifest
    ├── vendor/              Chart.js, QR kod (CDN bağımlılığı yok)
    └── js/views/            Ekran başına bir modül
```

### Yeni modül eklemek (CRM, stok, satın alma, üretim, İK)

1. `migrations/0002_crm.sql` — yeni tablolar (`contacts`, `products`, `employees`'e bağlanır).
2. `src/routes/crm.ts` — Hono router; `requirePerm(...)` ile yetki.
3. `src/index.ts` — `api.route("/crm", crmRoutes)`.
4. `src/lib/auth.ts` — gerekiyorsa yeni izin (`read:crm`) ve rollere ekleme.
5. `public/js/views/crm.js` + `public/js/app.js` içindeki `ROUTES` listesine bir satır.

## Kurulum

### A) Bilgisayarda deneme (5 dakika)

Gerekenler: [Node.js 20+](https://nodejs.org).

```bash
cd finans-dashboard
npm install
npm run db:migrate      # şemayı yerel D1'e kurar
npm run db:seed         # örnek veriyi yükler
npm run dev             # http://localhost:8787
```

Örnek veriyi sıfırlamak için: `./reset-local.sh`

### B) Cloudflare'e yayınlama (ücretsiz plan yeterli)

1. [dash.cloudflare.com](https://dash.cloudflare.com) üzerinden ücretsiz hesap açın.
2. Terminalde giriş yapın: `npx wrangler login`
3. Veritabanını ve oturum deposunu oluşturun:
   ```bash
   npx wrangler d1 create finans-db
   npx wrangler kv namespace create SESSIONS
   ```
   Çıktıdaki `database_id` ve `id` değerlerini `wrangler.toml` içindeki
   `00000000-...` yazan yerlere yapıştırın.
4. Şemayı kurun (örnek veri isteğe bağlı):
   ```bash
   npm run db:migrate:prod
   npm run db:seed:prod       # gerçek kullanımda bu adımı atlayın
   ```
5. Yayınlayın: `npm run deploy` → `https://finans-dashboard.<hesabınız>.workers.dev`
6. İlk girişte demo kullanıcılar oluşur. **Hemen** Ayarlar → Hesabım'dan şifreyi
   değiştirin, iki aşamalı doğrulamayı açın ve gerekmeyen demo kullanıcıları pasife alın.
7. Ayarlar → Sistem Ayarları'na şirket adı ve **şirket VKN'si** girin (e-Fatura yön tespiti).
8. Kendi alan adınızı bağlamak için: Workers → finans-dashboard → Settings → Domains.

Ek güvenlik için Cloudflare Zero Trust **Access** ile panele yalnızca şirket
e-postalarının erişmesini sağlayabilirsiniz (50 kullanıcıya kadar ücretsiz).

### Demo kullanıcılar (ilk girişte otomatik oluşur)

| Kullanıcı | Şifre | Rol |
|---|---|---|
| yonetici | Yonetici123 | Yönetici — tüm işlemler |
| finans | Finans123 | Finans |
| muhasebe | Muhasebe123 | Muhasebe |
| satis | Satis123 | Satış — finans verilerini görmez |
| depo | Depo123 | Depo — yalnızca siparişler |
| ortak | Ortak123 | Ortak — yalnızca görüntüleme |

### Opsiyonel servisler

`wrangler.toml` dosyasında ilgili satırların başındaki `#` işaretini kaldırın:

| Servis | Ne kazandırır | Not |
|---|---|---|
| `[ai]` Workers AI | Analiz ekranında Türkçe yönetici özeti | Ücretsiz günlük kota yeterli |
| `[[r2_buckets]]` R2 | Her sabah tam yedek, 90 gün saklama | `npx wrangler r2 bucket create finans-yedek` |
| `[[queues...]]` Queues | Bildirimlerin kuyrukla, yeniden denemeli gönderimi | Workers Paid plan |

### Bildirimler (SMS / e-posta / WhatsApp)

Anahtarlar koda veya `wrangler.toml`'a yazılmaz; şifreli gizli değişken olarak girilir:

```bash
npx wrangler secret put EMAIL_API_KEY      # resend.com API anahtarı
npx wrangler secret put EMAIL_FROM         # ör. "Finans <finans@sirketiniz.com>"
npx wrangler secret put WHATSAPP_TOKEN     # Meta WhatsApp Cloud API
npx wrangler secret put WHATSAPP_PHONE_ID
npx wrangler secret put SMS_API_URL        # SMS sağlayıcınızın HTTP API adresi
npx wrangler secret put SMS_API_KEY
```

Kullanıcılar Ayarlar → Hesabım'dan hangi kanaldan uyarı alacağını seçer. Her sabah
06:00'da kritik ve önemli uyarıların özeti gönderilir. SMS sağlayıcısının (Netgsm,
İleti Merkezi vb.) istek biçimi farklıysa `src/lib/notify.ts` içindeki `sendSms`
fonksiyonu uyarlanır. WhatsApp'ta 24 saat dışındaki mesajlar için Meta onaylı şablon
gerekir. Anahtar olmadan da Uyarılar ekranındaki "WhatsApp ile paylaş" düğmesi çalışır.

## Finansal hesaplama kuralları

| Gösterge | Tanım |
|---|---|
| Toplam nakit | Kasa + banka + POS hesap bakiyeleri (döviz TCMB kuruyla TL'ye) |
| Bekleyen tahsilat / ödeme | Vadesi geçmiş + 30 gün içinde vadesi gelen kesinleşmiş kayıtlar ve portföydeki çek/senetler |
| Toplam borç | Kesinleşmiş bekleyen ödemeler + verilen çek/senetler + kredi kartı borcu |
| Toplam alacak | Kesinleşmiş bekleyen tahsilatlar + portföy/tahsildeki alınan çek/senetler |
| Net işletme sermayesi | Toplam nakit + toplam alacak − toplam borç |
| Kullanılabilir kredi | KMH, kredi kartı ve rotatif limitlerinin kullanılmamış kısmı |
| Nakit projeksiyonu | Bugünkü nakit + bekleyen tahsilat − bekleyen ödeme, gün gün. **Temkinli:** vadesi geçmiş alacaklar ve vadesi geçmiş alınan çekler dahil edilmez; vadesi geçmiş borçlar bugün ödenecek kabul edilir; banka/çek/vergi vadeleri tatil ve hafta sonunda sonraki iş gününe kayar; henüz faturalanmamış siparişler tahmini nakit tarihine eklenir |
| Risk seviyesi | 🔴 30 gün içinde nakit eksiye düşüyor veya 90 günlük açık kredi limitlerini aşıyor · 🟡 90 gün içinde açık var, nakit güvenlik eşiğinin altına iniyor veya gecikmiş alacak nakdin %25'ini aşıyor · 🟢 diğer |
| Brüt kâr | Net satış (KDV hariç) − satılan malın maliyeti |
| Net kâr | Brüt kâr − dönemin işletme giderleri (KDV hariç; vergi, kredi anaparası, kart ödemesi ve virman hariç) |
| KDV raporu | Hesaplanan KDV (satışlar) − indirilecek KDV (KDV'li gider ödemeleri); negatifse devreder. Tahmini hesaptır, beyanname için mali müşavir kayıtları esastır |

## Güvenlik

- Rol bazlı yetki (Yönetici, Finans, Muhasebe, Satış, Depo, Ortak) hem API'de hem menüde uygulanır.
- Şifreler PBKDF2-SHA256 (100.000 tur, kullanıcıya özel tuz) ile saklanır.
- İki aşamalı doğrulama (TOTP — Google / Microsoft Authenticator).
- 15 dakikada 10 hatalı girişte geçici kilit; hatalı girişler kayıt altına alınır.
- Oturum çerezi HttpOnly, Secure, SameSite=Lax; 12 saat sonra sona erer.
- İçerik Güvenlik Politikası (CSP): yalnızca kendi alan adından script; tüm kullanıcı verisi
  arayüzde metin olarak basılır (HTML enjeksiyonu engellenir).
- Her ekleme, güncelleme, silme, giriş ve içe aktarma audit log'a yazılır; silinen kaydın tamamı saklanır.
- Yedekleme: D1 Time Travel (30 gün, dakika hassasiyetinde geri dönüş) + R2 günlük yedek + elle indirilen tam yedek.
- Finansal veriler servis çalışanı tarafından önbelleğe alınmaz.

## Test

Bu depoda yapılan doğrulamalar:

- `npm run typecheck` — TypeScript tip denetimi.
- Yerel Cloudflare ortamında (`wrangler dev`) tüm API uç noktaları: giriş, 2FA, rol yetkileri
  (ortak yazamaz, satış finans verisini göremez), işlem ekleme/güncelleme/kısmi tahsilat/silme,
  çek tahsili → otomatik banka hareketi, sipariş faturalama → bekleyen tahsilat, 11 rapor ve CSV,
  banka ekstresi ve Logo aktarımı (mükerrer koruması), e-Fatura XML, günlük görev.
- Chromium ile 13 ekranın masaüstü (açık tema) ve mobil (koyu tema) açılışı, konsol hatası ve
  yatay taşma kontrolü, takvim gün ayrıntısı ve form ile kayıt ekleme.

## Bilinen sınırlar ve sonraki adımlar

- Dini bayram tarihleri 2025–2027 için yüklüdür; sonraki yıllar Tanımlar → Resmi Tatiller'den eklenmelidir.
- Logo / Mikro / Netsis / Paraşüt entegrasyonu şu an dosya (CSV) aktarımıyla çalışır; doğrudan API bağlantısı
  için `src/lib/importers.ts` adaptör yapısı genişletilebilir. Banka API'leri (açık bankacılık) aynı yapıya eklenir.
- Belge arşivi tablosu (`documents`) ve R2 bağlantısı hazırdır; fatura/dekont yükleme ekranı sonraki sürüme bırakıldı.
- Çoklu şirket (holding) kullanımı için tablolara `company_id` eklenmesi önerilir.
