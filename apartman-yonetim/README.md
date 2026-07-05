# 🏢 Apartman Yönetim Paneli

9 daire + 1 dükkanlı apartman için web tabanlı yönetim sistemi. Aidat takibi,
gider yönetimi, apartman kararları, makbuz (PDF), WhatsApp bilgilendirme ve
banka/IBAN süreçlerini tek panelden yönetir.

> Ana amaç muhasebe programı olmak değil; yöneticinin günlük işini
> kolaylaştırmak, **kimin ödediğini/ödemediğini anlık göstermek**, kararları
> düzenli paylaşmak ve hukuken riskli işlemlerde yöneticiyi önceden uyarmaktır.

## 🌍 İnternete Kurulum (Önerilen — Vercel + Neon, ücretsiz)

Uygulama internete kurulunca herkes telefonundan web adresiyle girer;
Android/iPhone'da **"Ana ekrana ekle"** denildiğinde kendi ikonuyla normal bir
uygulama gibi açılır (PWA). Uygulama mağazası gerekmez.

1. **Veritabanı (Neon):** https://neon.tech → Google ile ücretsiz hesap açın →
   yeni proje oluşturun → **Connection string** değerini kopyalayın
   (`postgresql://...` ile başlar).
2. **Sunucu (Vercel):** https://vercel.com → GitHub ile giriş yapın →
   **Add New → Project** → bu depoyu seçin (Import).
3. Proje ayarlarında:
   - **Root Directory:** `apartman-yonetim`
   - **Environment Variables:**
     - `DATABASE_URL` → Neon'dan kopyaladığınız adres
     - `SESSION_SECRET` → kendi uyduracağınız uzun rastgele bir metin
4. **Deploy** butonuna basın. Derleme sırasında tablolar otomatik oluşturulur
   ve demo verisi yüklenir (`vercel.json` içindeki buildCommand).
5. Size verilen `https://....vercel.app` adresini WhatsApp'tan paylaşın.
   Telefonda Chrome ile açıp **⋮ → Ana ekrana ekle** deyin.

**Demo giriş:** kullanıcı adı `yonetici`, şifre `yonetici123`
(İnternete açtıktan sonra şifreyi mutlaka değiştirin!)

## 💻 Bilgisayarda Çalıştırma (Geliştirme)

Gereksinim: Node.js 18+ ve bir PostgreSQL bağlantısı (Neon'daki veritabanını
bilgisayardan da kullanabilirsiniz).

```bash
cd apartman-yonetim
cp .env.example .env        # DATABASE_URL ve SESSION_SECRET değerlerini yazın
npm run kurulum             # kurulum + tablolar + demo verisi
npm run dev                 # http://localhost:3000
```

## 📦 İlk Kurulum Verisi (Seed)

- 9 daire + 1 dükkan ve malikleri (SEKA MÜH., GÜNDÜZ TÜRK, ERKAN ORMAN,
  EZGİ CAVDAR, HASAN B. ASLAN, ALİ ALİM, ERŞAHİN ASLAN, TOLGA BİBER,
  NECDET AYDEMİR, Dükkan/ANIL AYDIN)
- 2023 aidat kuralı: Mart–Eylül daire 100 TL / dükkan 200 TL,
  Ekim–Aralık daire 200 TL / dükkan 400 TL, tek seferlik 200/400 TL
- 2024 boş aidat takip şablonu (tutarlar panelden tanımlanır)
- Temizlik ve elektrik örnek giderleri
- Örnek karar, WhatsApp mesaj şablonları, banka hesabı

## 🗂️ Klasör Yapısı

```
apartman-yonetim/
├── prisma/
│   ├── schema.prisma      # Veritabanı şeması (15+ tablo)
│   └── seed.ts            # Demo verisi
├── public/uploads/        # Yüklenen dekont/fatura görselleri
└── src/
    ├── middleware.ts      # Oturum kontrolü
    ├── lib/               # db, auth, bakiye, whatsapp, uyarılar, audit
    ├── components/        # Nav, StatCard, Badge, BarChart, PrintButton...
    └── app/
        ├── page.tsx       # Ana Panel (Dashboard)
        ├── giris/         # Giriş / çıkış
        ├── daireler/      # Bağımsız bölüm takibi
        ├── aidat/         # Aidat tanımlama + Excel benzeri takip + ödeme
        ├── giderler/      # Gider takibi + belge arşivi
        ├── kararlar/      # Kararlar, oylama, yeter sayısı, duyuru
        ├── makbuzlar/     # Makbuz listesi + PDF + WhatsApp paylaşımı
        ├── whatsapp/      # Mesaj şablonları ve gönderim kayıtları
        ├── banka/         # IBAN, dekont onayı, kişi eşleştirme
        └── raporlar/      # Raporlar + CSV/PDF dışa aktarım
```

## 🧩 Modüller

| Modül | Özet |
|---|---|
| **Ana Panel** | Toplam tahsilat/gider, kasa, bu ay ödeyen/ödemeyen, geciken borçlar, bakiye kartları, gelir-gider grafiği, kritik uyarılar, son kararlar, son WhatsApp mesajları, onay bekleyen banka ödemeleri |
| **Daireler** | Malik/kiracı, telefon, WhatsApp, e-posta, katsayı, borç/alacak, not, aktif/pasif |
| **Aidat** | Aylık ve tek seferlik aidat tanımı, daire/dükkan farklı tutar, kısmi/fazla ödeme, otomatik bakiye, otomatik makbuz, Excel benzeri yıllık tablo |
| **Giderler** | 10 kategori, fatura/fiş görseli, kim ödedi, kasadan mı, paylaştırma, belge arşivi |
| **Kararlar** | Oylama (kabul/ret/çekimser), yeter sayısı kontrolü, KMK uyarıları, noter/banka uyarısı, PDF tutanak, WhatsApp duyurusu |
| **Makbuzlar** | Otomatik numara (MKB-YYYY-0001), PDF çıktı, WhatsApp paylaşımı, iptal logu |
| **WhatsApp** | Toplu hatırlatma, kişisel borç bildirimi, teşekkür, IBAN paylaşımı, aylık özet, duyuru; tüm gönderimler loglanır |
| **Banka** | IBAN kartı, açıklama formatı, dekont yükleme+onay, kişi eşleştirme, çakışma uyarısı |
| **Raporlar** | Aylık gelir-gider, borçlu listesi, kategori analizi, kasa defteri, karar özeti, CSV (Excel) ve PDF dışa aktarım |

## ⚠️ Otomatik Kontroller

Sistem şu durumlarda panelde uyarı üretir: bu ay aidat tanımlanmadı · ödeme
gecikti · dekont onaylanmadı · banka açıklaması eksik · aynı tutarlı ödeme
çakışması · gider belgesi eksik · makbuz kesilmemiş ödeme · duyurulmamış
karar · noter gerekebilir · KVKK hatırlatması.

## ⚖️ Hukuki Bilgilendirme

Sistem kesin hukuki danışmanlık vermez; Kat Mülkiyeti Kanunu (yeter sayısı,
ortak gider, noter, tebligat) ve KVKK açısından **uyarı** üretir. Her hukuki
ekranda şu ibare sabittir:

> "Bu ekran hukuki bilgilendirme amaçlıdır. Kesin işlem öncesi avukat, mali
> müşavir veya ilgili kurumdan görüş alınmalıdır."

## 📱 WhatsApp Entegrasyonu

MVP'de mesajlar `wa.me` linkiyle telefonunuzdaki WhatsApp üzerinden gönderilir
(ücretsiz, API onayı gerektirmez). Mimari, ileride WhatsApp Business API'ye
geçişe hazırdır: tüm mesaj üretimi `src/lib/whatsapp.ts` içinde tek noktada
toplanmıştır; API entegrasyonunda yalnızca bu dosyaya gönderim fonksiyonu
eklenir.

## 🖨️ PDF Üretimi

Makbuz ve karar tutanağı sayfaları yazdırma dostudur: **PDF / Yazdır**
butonuyla tarayıcının "PDF olarak kaydet" özelliği kullanılır. Ek kütüphane
gerektirmez, telefonda da çalışır.

## 🎨 Tasarım

- Temel yazı 17px (≈15 punto üzeri), rakamlar ve durumlar **kalın**
- Renk kodu: 🔴 borç · 🟢 ödendi · 🟠 beklemede · 🔵 bilgi ·
  🟡 hukuki uyarı zemini · kırmızı zemin kritik hata
- Mobil uyumlu, büyük butonlar, kart görünümü + Excel benzeri tablo

## 🔐 Yetki ve Güvenlik

- Roller: Yönetici, Denetçi, Kat Maliki, Kiracı, Sadece Görüntüleme
- Yazma işlemleri yönetici yetkisi ister (`requireManager`)
- Silme/iptal işlemleri `audit_logs` tablosuna loglanır
- Şifreler scrypt ile özetlenir, oturum HMAC imzalı çerezle taşınır

## 🛠️ Teknik

Next.js 14 (App Router, Server Actions) · TypeScript · Tailwind CSS ·
Prisma ORM · PostgreSQL (Neon/Supabase ücretsiz planlarıyla uyumlu).
Dekont/fatura görselleri veritabanında saklanır (bulut sunucularda kalıcı
disk olmadığı için), `/dosya/[id]` üzerinden yalnızca giriş yapmış
kullanıcılara sunulur. PWA manifesti sayesinde telefonda "Ana ekrana ekle"
ile uygulama gibi kullanılır.

## 🗄️ Veritabanı Tabloları

`users`, `apartments`, `residents`, `monthly_dues`, `payments`, `expenses`,
`receipts`, `decisions`, `decision_votes`, `whatsapp_messages`,
`message_templates`, `bank_accounts`, `bank_transactions`, `documents`,
`audit_logs`, `settings`
