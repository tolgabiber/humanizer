-- ═══════════════════════════════════════════════════════════════════
-- APARTMAN YÖNETİM PANELİ — Veritabanı şeması (Cloudflare D1 / SQLite)
-- ═══════════════════════════════════════════════════════════════════

-- Roller: YONETICI | DENETCI | KAT_MALIKI | KIRACI | GORUNTULEME
-- Kat maliki ve kiracı yalnızca unit_id'deki kendi bölümünü görür.
CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'GORUNTULEME',
  unit_id       INTEGER REFERENCES apartments(id),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Bağımsız bölümler (9 daire + 1 dükkan)
CREATE TABLE apartments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  no          TEXT NOT NULL,                 -- "1".."9", "Dükkan"
  type        TEXT NOT NULL DEFAULT 'DAIRE', -- DAIRE | DUKKAN
  coefficient REAL NOT NULL DEFAULT 1,       -- Gider paylaşım katsayısı
  arsa_payi   REAL,                          -- Tapudaki arsa payı (ör. 1/10 → 0.1); karar yeter sayısında kullanılır
  notes       TEXT,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE residents (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id  INTEGER NOT NULL REFERENCES apartments(id),
  name     TEXT NOT NULL,
  phone    TEXT,
  whatsapp TEXT,
  email    TEXT,
  is_owner INTEGER NOT NULL DEFAULT 1,       -- 1 malik, 0 kiracı
  active   INTEGER NOT NULL DEFAULT 1,
  notes    TEXT
);

-- Aidat tanımları: AYLIK (yıl + ay) veya TEK_SEFERLIK
CREATE TABLE monthly_dues (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  type          TEXT NOT NULL DEFAULT 'AYLIK',
  year          INTEGER NOT NULL,
  month         INTEGER,
  amount_daire  REAL NOT NULL DEFAULT 0,
  amount_dukkan REAL NOT NULL DEFAULT 0,
  due_date      TEXT,
  description   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_due_month ON monthly_dues(year, month) WHERE type = 'AYLIK';

-- Ödemeler. method: NAKIT | BANKA | FAST_EFT | ELDEN | DIGER
CREATE TABLE payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id     INTEGER NOT NULL REFERENCES apartments(id),
  due_id      INTEGER REFERENCES monthly_dues(id),
  amount      REAL NOT NULL,
  date        TEXT NOT NULL,
  method      TEXT NOT NULL DEFAULT 'NAKIT',
  description TEXT,
  bank_tx_id  INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Belgeler (fatura, fiş, dekont görseli) — D1'de saklanır, 1,5 MB'a kadar
CREATE TABLE documents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  data       BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Giderler. category: TEMIZLIK, ELEKTRIK, SU, ASANSOR, BAKIM_ONARIM, YONETIM,
-- NOTER, BANKA_MASRAFI, HUKUKI, DIGER
CREATE TABLE expenses (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  category        TEXT NOT NULL DEFAULT 'DIGER',
  amount          REAL NOT NULL,
  date            TEXT NOT NULL,
  description     TEXT,
  paid_by         TEXT,
  from_cash       INTEGER NOT NULL DEFAULT 1,
  shared          INTEGER NOT NULL DEFAULT 1,
  shop_multiplier REAL NOT NULL DEFAULT 1,
  document_id     INTEGER REFERENCES documents(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Makbuzlar (otomatik numara MKB-YYYY-0001)
CREATE TABLE receipts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  number        TEXT NOT NULL UNIQUE,
  payment_id    INTEGER NOT NULL UNIQUE REFERENCES payments(id),
  unit_id       INTEGER NOT NULL REFERENCES apartments(id),
  date          TEXT NOT NULL,
  payer_name    TEXT NOT NULL,
  amount        REAL NOT NULL,
  method        TEXT NOT NULL,
  description   TEXT,
  manager_name  TEXT NOT NULL,
  cancelled     INTEGER NOT NULL DEFAULT 0,
  cancel_reason TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Kararlar
CREATE TABLE decisions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  date            TEXT NOT NULL,
  text            TEXT NOT NULL,
  meeting_type    TEXT NOT NULL DEFAULT 'OLAGAN',   -- OLAGAN | OLAGANUSTU
  notary_required INTEGER NOT NULL DEFAULT 0,
  bank_required   INTEGER NOT NULL DEFAULT 0,
  legal_note      TEXT,
  manager_signed  INTEGER NOT NULL DEFAULT 0,
  whatsapp_sent   INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Oy: KABUL | RET | CEKIMSER | KATILMADI
CREATE TABLE decision_votes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  decision_id INTEGER NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  unit_id     INTEGER NOT NULL REFERENCES apartments(id),
  vote        TEXT NOT NULL DEFAULT 'KATILMADI',
  UNIQUE (decision_id, unit_id)
);

-- WhatsApp gönderim kayıtları ve şablonlar
CREATE TABLE whatsapp_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT NOT NULL,
  recipient  TEXT NOT NULL,
  phone      TEXT,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE message_templates (
  key   TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body  TEXT NOT NULL
);

-- Banka / IBAN. status: BEKLIYOR | ONAYLANDI | REDDEDILDI
CREATE TABLE bank_accounts (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  name               TEXT NOT NULL,
  bank_name          TEXT NOT NULL,
  iban               TEXT NOT NULL,
  description_format TEXT,
  active             INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE bank_transactions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id      INTEGER REFERENCES bank_accounts(id),
  date            TEXT NOT NULL,
  amount          REAL NOT NULL,
  description     TEXT,
  matched_unit_id INTEGER REFERENCES apartments(id),
  document_id     INTEGER REFERENCES documents(id),
  status          TEXT NOT NULL DEFAULT 'BEKLIYOR',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER,
  username   TEXT,
  action     TEXT NOT NULL,      -- OLUSTUR | GUNCELLE | SIL | IPTAL | GIRIS | GIRIS_HATALI
  entity     TEXT NOT NULL,
  entity_id  INTEGER,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
