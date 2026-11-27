-- ═══════════════════════════════════════════════════════════════════
-- FİNANS DASHBOARD — Veritabanı Şeması (Cloudflare D1 / SQLite)
-- ER diyagramı: docs/ER.md
--
-- Tasarım ilkeleri:
--  * Tüm para hareketleri tek tabloda (transactions). Gerçekleşen ve
--    planlanan (vadeli) kayıtlar status alanıyla ayrılır; nakit
--    projeksiyonu planlanan kayıtlardan otomatik hesaplanır.
--  * Tutarlar hareketin kendi para biriminde tutulur, raporlarda
--    exchange_rates tablosuyla TL'ye çevrilir.
--  * contacts / products / branches / projects tabloları ileride
--    CRM, stok, satın alma, üretim ve İK modüllerinin bağlanacağı
--    ortak ana verilerdir.
-- ═══════════════════════════════════════════════════════════════════

-- ── Kullanıcılar ve yetki ─────────────────────────────────────────
-- role: YONETICI | FINANS | MUHASEBE | SATIS | DEPO | ORTAK
CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,              -- PBKDF2-SHA256 "iter:salt:hash"
  name          TEXT NOT NULL,
  email         TEXT,
  phone         TEXT,
  role          TEXT NOT NULL DEFAULT 'ORTAK',
  totp_secret   TEXT,                        -- İki aşamalı doğrulama (NULL = kapalı)
  notify_email    INTEGER NOT NULL DEFAULT 1,
  notify_sms      INTEGER NOT NULL DEFAULT 0,
  notify_whatsapp INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Organizasyon boyutları (filtreleme) ───────────────────────────
CREATE TABLE branches (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE projects (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

-- Personel: satış temsilcisi ve maaş takibi için (ileride İK modülüne temel)
CREATE TABLE employees (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  title     TEXT,
  branch_id INTEGER REFERENCES branches(id),
  active    INTEGER NOT NULL DEFAULT 1
);

-- ── Para birimleri ve kurlar ──────────────────────────────────────
-- TCMB döviz satış kuru; cron her sabah günceller.
CREATE TABLE exchange_rates (
  currency   TEXT PRIMARY KEY,               -- USD, EUR, GBP ...
  rate       REAL NOT NULL,                  -- 1 birim = rate TL
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Hesaplar: kasa, banka, POS, kredi kartı ───────────────────────
-- type: KASA | BANKA | POS | KREDI_KARTI
CREATE TABLE accounts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  type            TEXT NOT NULL DEFAULT 'BANKA',
  bank_name       TEXT,
  iban            TEXT,
  currency        TEXT NOT NULL DEFAULT 'TRY',
  opening_balance REAL NOT NULL DEFAULT 0,   -- Açılış bakiyesi (kredi kartında borç negatif)
  credit_limit    REAL NOT NULL DEFAULT 0,   -- KMH / kredi kartı / rotatif limiti
  branch_id       INTEGER REFERENCES branches(id),
  active          INTEGER NOT NULL DEFAULT 1
);

-- ── Cariler: müşteri / tedarikçi ──────────────────────────────────
-- kind: MUSTERI | TEDARIKCI | HER_IKISI
CREATE TABLE contacts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'MUSTERI',
  tax_no       TEXT,                          -- VKN (10 hane) / TCKN (11 hane)
  tax_office   TEXT,
  phone        TEXT,
  email        TEXT,
  whatsapp     TEXT,
  city         TEXT,
  region       TEXT,                          -- Bölge bazlı satış analizi
  payment_term INTEGER NOT NULL DEFAULT 30,   -- Anlaşılan vade (gün)
  credit_limit REAL NOT NULL DEFAULT 0,       -- Müşteriye tanınan risk limiti
  external_code TEXT,                         -- Logo/Mikro/Netsis cari kodu
  active       INTEGER NOT NULL DEFAULT 1
);

-- ── Gelir / gider kategorileri ────────────────────────────────────
-- direction: GELIR | GIDER; has_vat: KDV'li gider mi (indirilecek KDV)
-- opex: işletme gideri mi (net kâr hesabında düşülür)
CREATE TABLE categories (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  code      TEXT NOT NULL UNIQUE,
  name      TEXT NOT NULL,
  direction TEXT NOT NULL,
  has_vat   INTEGER NOT NULL DEFAULT 1,
  opex      INTEGER NOT NULL DEFAULT 1,
  parent_id INTEGER REFERENCES categories(id),
  sort      INTEGER NOT NULL DEFAULT 0,
  active    INTEGER NOT NULL DEFAULT 1
);

-- ── Ürün / hizmetler ──────────────────────────────────────────────
-- vat_rate: Türkiye KDV oranları %0, %1, %10, %20
CREATE TABLE products (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  unit          TEXT NOT NULL DEFAULT 'Adet',
  vat_rate      REAL NOT NULL DEFAULT 20,
  price         REAL NOT NULL DEFAULT 0,
  cost          REAL NOT NULL DEFAULT 0,
  stock_qty     REAL NOT NULL DEFAULT 0,      -- Aşırı stok analizi için
  external_code TEXT,
  active        INTEGER NOT NULL DEFAULT 1
);

-- ── Para hareketleri (gerçekleşen + planlanan) ────────────────────
-- direction: GELIR | GIDER
-- status: BEKLIYOR (vadeli/planlanan) | GERCEKLESTI | IPTAL
-- method: NAKIT | HAVALE | EFT | FAST | POS | KREDI_KARTI | CEK | SENET | DIGER
CREATE TABLE transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  direction   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'GERCEKLESTI',
  date        TEXT NOT NULL,                  -- Gerçekleşme veya vade tarihi (YYYY-MM-DD)
  amount      REAL NOT NULL,                  -- KDV dahil brüt tutar
  currency    TEXT NOT NULL DEFAULT 'TRY',
  vat_rate    REAL NOT NULL DEFAULT 20,
  method      TEXT NOT NULL DEFAULT 'HAVALE',
  account_id  INTEGER REFERENCES accounts(id),
  -- Virman / kredi kartı borcu ödemesi: para account_id'den çıkar,
  -- counter_account_id'ye girer. Kâr-zararı etkilemez, sadece nakit yer değiştirir.
  counter_account_id INTEGER REFERENCES accounts(id),
  contact_id  INTEGER REFERENCES contacts(id),
  category_id INTEGER REFERENCES categories(id),
  project_id  INTEGER REFERENCES projects(id),
  branch_id   INTEGER REFERENCES branches(id),
  employee_id INTEGER REFERENCES employees(id),
  document_no TEXT,                           -- Fatura / dekont no
  description TEXT,
  -- 0: kesinleşmiş (faturası kesilmiş / sözleşmeli) → borç-alacak toplamlarına girer
  -- 1: bütçe tahmini → sadece nakit projeksiyonunda kullanılır
  forecast    INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'MANUEL', -- MANUEL | CSV | BANKA | EFATURA | LOGO ...
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT
);
CREATE INDEX idx_tx_date        ON transactions(date);
CREATE INDEX idx_tx_status_date ON transactions(status, date);
CREATE INDEX idx_tx_contact     ON transactions(contact_id);
CREATE INDEX idx_tx_account     ON transactions(account_id);

-- ── Çek ve senetler ───────────────────────────────────────────────
-- kind: CEK | SENET; type: ALINAN | VERILEN
-- status: PORTFOYDE | BANKADA_TAHSILDE | TAHSIL_EDILDI | ODENDI
--         | CIRO_EDILDI | KARSILIKSIZ | PROTESTOLU | IADE
CREATE TABLE cheques (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL DEFAULT 'CEK',
  type        TEXT NOT NULL,
  contact_id  INTEGER REFERENCES contacts(id),
  account_id  INTEGER REFERENCES accounts(id),
  bank_name   TEXT,
  branch_name TEXT,
  serial_no   TEXT,
  drawer      TEXT,                           -- Keşideci (asıl borçlu)
  amount      REAL NOT NULL,
  currency    TEXT NOT NULL DEFAULT 'TRY',
  issue_date  TEXT,
  due_date    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'PORTFOYDE',
  risk_flag   INTEGER NOT NULL DEFAULT 0,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_cheque_due ON cheques(due_date, status);

-- ── Siparişler ────────────────────────────────────────────────────
-- type: ALINAN (müşteriden) | VERILEN (tedarikçiye)
-- status: ACIK | TESLIM_BEKLIYOR | TESLIM_EDILDI | FATURALANACAK | FATURALANDI | IPTAL
CREATE TABLE orders (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no           TEXT,
  type               TEXT NOT NULL DEFAULT 'ALINAN',
  contact_id         INTEGER REFERENCES contacts(id),
  project_id         INTEGER REFERENCES projects(id),
  branch_id          INTEGER REFERENCES branches(id),
  employee_id        INTEGER REFERENCES employees(id),
  order_date         TEXT NOT NULL,
  delivery_date      TEXT,
  expected_cash_date TEXT,                    -- Tahmini tahsilat / ödeme günü
  amount             REAL NOT NULL,           -- KDV dahil
  currency           TEXT NOT NULL DEFAULT 'TRY',
  cost               REAL NOT NULL DEFAULT 0, -- Maliyet (kârlılık)
  status             TEXT NOT NULL DEFAULT 'ACIK',
  note               TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Satış satırları (analiz) ──────────────────────────────────────
CREATE TABLE sales (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL,
  invoice_no  TEXT,
  contact_id  INTEGER REFERENCES contacts(id),
  product_id  INTEGER REFERENCES products(id),
  branch_id   INTEGER REFERENCES branches(id),
  project_id  INTEGER REFERENCES projects(id),
  employee_id INTEGER REFERENCES employees(id),  -- Satış temsilcisi
  qty         REAL NOT NULL DEFAULT 1,
  amount      REAL NOT NULL,                  -- KDV hariç net satış
  cost        REAL NOT NULL DEFAULT 0,        -- Satılan malın maliyeti
  vat_rate    REAL NOT NULL DEFAULT 20,
  currency    TEXT NOT NULL DEFAULT 'TRY'
);
CREATE INDEX idx_sales_date ON sales(date);

-- ── Resmi tatiller (Türkiye) ──────────────────────────────────────
-- Vadesi tatile/hafta sonuna denk gelen çek, havale ve vergi ödemeleri
-- projeksiyonda bir sonraki iş gününe kaydırılır.
-- half_day=1: arife (yarım gün, bankalar öğleden sonra kapalı)
CREATE TABLE holidays (
  date     TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  half_day INTEGER NOT NULL DEFAULT 0
);

-- ── Vergi takvimi ─────────────────────────────────────────────────
-- months: '*' her ay; '2,5,8,11' gibi liste
CREATE TABLE tax_calendar (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  day_of_month INTEGER NOT NULL,             -- 31 → ayın son günü
  months       TEXT NOT NULL DEFAULT '*',
  category_code TEXT,                         -- İlgili gider kategorisi
  note         TEXT
);

-- ── Belge arşivi (R2 nesne anahtarı) ──────────────────────────────
CREATE TABLE documents (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  r2_key       TEXT NOT NULL,
  file_name    TEXT NOT NULL,
  mime         TEXT,
  size         INTEGER,
  related_type TEXT,                          -- transaction | cheque | order
  related_id   INTEGER,
  uploaded_by  INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Uyarılar ──────────────────────────────────────────────────────
-- level: KRITIK | UYARI | BILGI
CREATE TABLE alerts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  level      TEXT NOT NULL DEFAULT 'BILGI',
  code       TEXT NOT NULL,
  message    TEXT NOT NULL,
  due_date   TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Bildirim kutusu (SMS / e-posta / WhatsApp) ────────────────────
-- status: BEKLIYOR | GONDERILDI | HATA | SAGLAYICI_YOK
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  channel    TEXT NOT NULL,                   -- SMS | EMAIL | WHATSAPP
  recipient  TEXT NOT NULL,
  subject    TEXT,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'BEKLIYOR',
  error      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at    TEXT
);

-- ── İşlem kayıtları (audit log) ───────────────────────────────────
CREATE TABLE audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id),
  username   TEXT,
  action     TEXT NOT NULL,                   -- OLUSTUR | GUNCELLE | SIL | GIRIS | GIRIS_HATALI | ICE_AKTAR
  entity     TEXT NOT NULL,
  entity_id  INTEGER,
  detail     TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_audit_date ON audit_logs(created_at);

-- ── Ayarlar ───────────────────────────────────────────────────────
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
