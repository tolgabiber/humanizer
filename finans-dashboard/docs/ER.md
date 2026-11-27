# Veritabanı Şeması ve ER Diyagramı

Veritabanı: **Cloudflare D1** (SQLite uyumlu). Şema dosyası: `migrations/0001_init.sql`.
Yeni şema değişiklikleri `migrations/0002_*.sql` gibi yeni dosyalarla eklenir;
`npm run db:migrate:prod` yalnızca uygulanmamış dosyaları çalıştırır.

## ER diyagramı

GitHub bu diyagramı otomatik çizer (Mermaid).

```mermaid
erDiagram
    users ||--o{ audit_logs : "yaptı"
    users ||--o{ transactions : "oluşturdu"
    users ||--o{ documents : "yükledi"

    branches ||--o{ accounts : ""
    branches ||--o{ employees : ""
    branches ||--o{ transactions : ""
    branches ||--o{ orders : ""
    branches ||--o{ sales : ""

    projects ||--o{ transactions : ""
    projects ||--o{ orders : ""
    projects ||--o{ sales : ""

    employees ||--o{ transactions : "personel"
    employees ||--o{ orders : "temsilci"
    employees ||--o{ sales : "temsilci"

    accounts ||--o{ transactions : "account_id"
    accounts ||--o{ transactions : "counter_account_id (virman)"
    accounts ||--o{ cheques : "tahsil/ödeme hesabı"

    contacts ||--o{ transactions : "cari"
    contacts ||--o{ cheques : "keşide/lehtar"
    contacts ||--o{ orders : ""
    contacts ||--o{ sales : "müşteri"

    categories ||--o{ transactions : ""
    categories ||--o{ categories : "üst kategori"
    products ||--o{ sales : ""

    exchange_rates ||..o{ transactions : "currency"
    exchange_rates ||..o{ accounts : "currency"
    holidays ||..|| tax_calendar : "iş günü kaydırma"
    alerts ||..o{ notifications : "günlük özet"

    users {
        int id PK
        text username UK
        text password_hash "PBKDF2"
        text role "YONETICI|FINANS|MUHASEBE|SATIS|DEPO|ORTAK"
        text totp_secret "2FA"
        int notify_email
        int notify_sms
        int notify_whatsapp
    }
    accounts {
        int id PK
        text type "KASA|BANKA|POS|KREDI_KARTI"
        text currency
        real opening_balance
        real credit_limit "KMH / kart limiti"
    }
    contacts {
        int id PK
        text kind "MUSTERI|TEDARIKCI|HER_IKISI"
        text tax_no "VKN/TCKN"
        text region
        int payment_term
        real credit_limit
        text external_code "ERP kodu"
    }
    categories {
        int id PK
        text code UK
        text direction "GELIR|GIDER"
        int has_vat "indirilecek KDV"
        int opex "işletme gideri"
    }
    transactions {
        int id PK
        text direction "GELIR|GIDER"
        text status "BEKLIYOR|GERCEKLESTI|IPTAL"
        text date "gerçekleşme / vade"
        real amount "KDV dahil"
        text currency
        real vat_rate
        text method "NAKIT|HAVALE|EFT|FAST|POS|KREDI_KARTI|CEK|SENET"
        int forecast "1 = bütçe tahmini"
        text source "MANUEL|CSV|BANKA|LOGO|EFATURA..."
    }
    cheques {
        int id PK
        text kind "CEK|SENET"
        text type "ALINAN|VERILEN"
        text due_date
        text status "PORTFOYDE|BANKADA_TAHSILDE|TAHSIL_EDILDI|ODENDI|CIRO_EDILDI|KARSILIKSIZ|PROTESTOLU|IADE"
        int risk_flag
    }
    orders {
        int id PK
        text type "ALINAN|VERILEN"
        text status "ACIK|TESLIM_BEKLIYOR|TESLIM_EDILDI|FATURALANACAK|FATURALANDI|IPTAL"
        text delivery_date
        text expected_cash_date
        real amount
        real cost
    }
    sales {
        int id PK
        text date
        real qty
        real amount "KDV hariç"
        real cost
        real vat_rate
    }
    products {
        int id PK
        real vat_rate
        real price
        real cost
        real stock_qty
    }
    holidays {
        text date PK
        text name
        int half_day "arife"
    }
    tax_calendar {
        int id PK
        int day_of_month
        text months
        text category_code
    }
    exchange_rates {
        text currency PK
        real rate
    }
    alerts {
        int id PK
        text level
        text code
        text message
    }
    notifications {
        int id PK
        text channel "SMS|EMAIL|WHATSAPP"
        text status
    }
    audit_logs {
        int id PK
        text action
        text entity
        text detail "silinen kaydın tamamı"
        text ip
    }
    documents {
        int id PK
        text r2_key
        text related_type
        int related_id
    }
    branches { int id PK }
    projects { int id PK }
    employees { int id PK }
    settings { text key PK }
```

## Tasarım kararları

| Karar | Neden |
|---|---|
| Gerçekleşen ve planlanan hareketler aynı tabloda (`transactions.status`) | Nakit projeksiyonu, takvim ve raporlar tek kaynaktan beslenir; vadeli kayıt "tahsil edildi" yapılınca yeni kayıt açılmaz, durumu değişir (kısmi tahsilatta kalan ayrı kayıt olur). |
| `forecast` alanı | Faturası kesilmiş (kesinleşmiş) alacak/borç ile bütçe tahmini ayrılır. Toplam Borç / Alacak yalnızca kesinleşmiş kayıtları, projeksiyon ikisini de kullanır. |
| `counter_account_id` | Kasa→banka, POS→banka virmanı ve kredi kartı borç ödemesi çift kayıt gerektirmeden doğru bakiye üretir. Nakit hesapları arası virman nakit akışından otomatik düşülür. |
| Tutar kendi para biriminde, raporda TL'ye çevrilir | Döviz hesap bakiyesi bozulmaz; TCMB kuru değişince tüm TL karşılıkları güncellenir. |
| `holidays` tablosu | Dini bayramlar her yıl değişir; kodu değiştirmeden yeni yıl eklenir. Vade kaydırma (VUK m.18) buradan beslenir. |
| `categories.has_vat` / `opex` | KDV raporu (indirilecek KDV) ve net kâr hesabı kategori tanımından otomatik çıkar. |
| Ana veride silme = pasife alma | Geçmiş raporlarda cari/hesap adı kaybolmaz. |
| `audit_logs.detail` silinen kaydın tamamını tutar | Hatalı silme geri alınabilir, denetimde kanıt olur. |
| `contacts.external_code`, `products.external_code` | Logo / Mikro / Netsis kodlarıyla eşleştirme; ileride çift yönlü entegrasyon. |

## Gelecek modüller için bağlantı noktaları

| Modül | Bağlanacağı tablolar |
|---|---|
| CRM | `contacts` (görüşme, fırsat tabloları `contact_id` ile) |
| Stok / depo | `products.stock_qty` yerine `stock_movements` tablosu; `orders` teslimleri hareket üretir |
| Satın alma | `orders` (type = VERILEN) + onay akışı tablosu |
| Üretim | `products` (reçete), `projects` (iş emri) |
| İnsan kaynakları | `employees` (bordro → `transactions` MAAS/SGK/MUHTASAR kategorileri) |
