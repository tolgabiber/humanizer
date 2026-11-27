-- ═══════════════════════════════════════════════════════════════════
-- ÖRNEK TEST VERİSİ
-- Tüm tarihler date('now') göreli üretilir: sistem hangi gün kurulursa
-- kurulsun son 12 ayın gerçekleşen hareketleri ve önümüzdeki 12 ayın
-- planlanan tahsilat/ödemeleri gerçekçi görünür.
-- Kullanıcı hesapları ilk girişte uygulama tarafından oluşturulur.
-- ═══════════════════════════════════════════════════════════════════

INSERT INTO settings (key, value) VALUES
  ('sirket_adi', 'Örnek Ticaret A.Ş.'),
  ('dusuk_kasa_esigi', '250000'),      -- Toplam nakit bu tutarın altına inerse uyarı
  ('buyuk_gecikme_tutari', '50000'),   -- Bu tutarın üstündeki gecikmeler "büyük" sayılır
  ('uyari_gun_once', '7');             -- Vadeler kaç gün önceden uyarılsın

INSERT INTO exchange_rates (currency, rate) VALUES
  ('TRY', 1), ('USD', 42.50), ('EUR', 49.20), ('GBP', 56.10);

INSERT INTO branches (name) VALUES ('Merkez (İstanbul)'), ('Ankara Şubesi');
INSERT INTO projects (name) VALUES ('Genel'), ('Yıldız Konut Projesi'), ('İhracat');

INSERT INTO employees (name, title, branch_id) VALUES
  ('Ahmet Kaya',  'Satış Müdürü',        1),
  ('Selin Demir', 'Satış Temsilcisi',    1),
  ('Murat Öz',    'Bölge Satış Temsilcisi', 2),
  ('Zeynep Ak',   'Finans Uzmanı',       1);

-- Hesaplar (açılış bakiyeleri 12 ay önceki durumdur)
INSERT INTO accounts (name, type, bank_name, iban, currency, opening_balance, credit_limit, branch_id) VALUES
  ('Merkez Kasa',            'KASA',        NULL,           NULL,                                  'TRY',   40000,      0, 1),
  ('İş Bankası TL',          'BANKA',       'İş Bankası',   'TR33 0006 4000 0011 2345 6789 01',    'TRY',       0, 500000, 1),
  ('Garanti BBVA TL',        'BANKA',       'Garanti BBVA', 'TR55 0006 2000 1234 5678 9012 34',    'TRY',   40000, 250000, 1),
  ('Garanti POS',            'POS',         'Garanti BBVA', NULL,                                  'TRY',       0,      0, 1),
  ('Şirket Kredi Kartı',     'KREDI_KARTI', 'İş Bankası',   NULL,                                  'TRY',  -84000, 300000, 1),
  ('İş Bankası USD',         'BANKA',       'İş Bankası',   'TR12 0006 4000 0021 2345 6789 99',    'USD',    3000,      0, 1);

-- Cariler
INSERT INTO contacts (name, kind, tax_no, tax_office, phone, email, whatsapp, city, region, payment_term, credit_limit, external_code) VALUES
  ('Yıldız İnşaat Ltd. Şti.',  'MUSTERI',   '1234567890', 'Kozyatağı',  '0532 111 11 11', 'finans@yildizinsaat.example', '0532 111 11 11', 'İstanbul', 'Marmara',     45, 900000, '120.01.001'),
  ('Ege Gıda San. A.Ş.',       'MUSTERI',   '2345678901', 'Karşıyaka',  '0533 222 22 22', 'muhasebe@egegida.example',    '0533 222 22 22', 'İzmir',    'Ege',         30, 600000, '120.01.002'),
  ('Karadeniz Market Zinciri', 'MUSTERI',   '3456789012', 'Hızırbey',   '0534 333 33 33', 'odeme@karadenizmarket.example','0534 333 33 33','Trabzon',  'Karadeniz',   15, 250000, '120.01.003'),
  ('Akdeniz Turizm A.Ş.',      'MUSTERI',   '4567890123', 'Muratpaşa',  '0535 444 44 44', 'finans@akdenizturizm.example','0535 444 44 44', 'Antalya',  'Akdeniz',     60, 500000, '120.01.004'),
  ('Anadolu Toptan Ltd. Şti.', 'MUSTERI',   '5678901234', 'Çankaya',    '0536 555 55 55', 'cari@anadolutoptan.example',  '0536 555 55 55', 'Ankara',   'İç Anadolu',  30, 400000, '120.01.005'),
  ('Global Export LLC',        'MUSTERI',   NULL,         NULL,         '+49 30 1234567', 'ap@globalexport.example',     NULL,             'Berlin',   'Yurt Dışı',   60, 0,      '120.02.001'),
  ('Demir Çelik Tedarik A.Ş.', 'TEDARIKCI', '6789012345', 'Gebze',      '0537 666 66 66', 'tahsilat@demircelik.example', NULL,             'Kocaeli',  'Marmara',     30, 0,      '320.01.001'),
  ('Ofis Dünyası Ltd. Şti.',   'TEDARIKCI', '7890123456', 'Şişli',      '0538 777 77 77', NULL,                          NULL,             'İstanbul', 'Marmara',     15, 0,      '320.01.002'),
  ('Lojistik Express A.Ş.',    'TEDARIKCI', '8901234567', 'Bornova',    '0539 888 88 88', NULL,                          NULL,             'İzmir',    'Ege',         30, 0,      '320.01.003'),
  ('Kimya Hammadde San. A.Ş.', 'TEDARIKCI', '9012345678', 'Dilovası',   '0541 999 99 99', NULL,                          NULL,             'Kocaeli',  'Marmara',     45, 0,      '320.01.004'),
  ('Marmara Plaza Yönetimi',   'TEDARIKCI', '1122334455', 'Ataşehir',   '0216 000 00 00', NULL,                          NULL,             'İstanbul', 'Marmara',      0, 0,      '320.02.001');

-- Gelir kategorileri
INSERT INTO categories (code, name, direction, has_vat, opex, sort) VALUES
  ('SATIS',         'Satış Tahsilatı',  'GELIR', 1, 0, 1),
  ('CARI_TAHSILAT', 'Cari Tahsilat',    'GELIR', 1, 0, 2),
  ('VERGI_IADESI',  'Vergi İadesi',     'GELIR', 0, 0, 3),
  ('FAIZ_GELIRI',   'Faiz Geliri',      'GELIR', 0, 0, 4),
  ('DIGER_GELIR',   'Diğer Gelirler',   'GELIR', 1, 0, 5);

-- Gider kategorileri
-- has_vat: KDV raporunda "indirilecek KDV" hesabına girer
-- opex: net kâr hesabında işletme gideri olarak düşülür
--       (tedarikçi = satılan malın maliyeti, vergiler/kredi anaparası/kart ödemesi hariç)
INSERT INTO categories (code, name, direction, has_vat, opex, sort) VALUES
  ('TEDARIKCI',    'Tedarikçi Ödemeleri',     'GIDER', 1, 0, 10),
  ('MAAS',         'Personel Maaşları',       'GIDER', 0, 1, 11),
  ('SGK',          'SGK Primleri',            'GIDER', 0, 1, 12),
  ('KDV',          'KDV Ödemesi',             'GIDER', 0, 0, 13),
  ('MUHTASAR',     'Muhtasar (Stopaj)',       'GIDER', 0, 1, 14),
  ('KURUMLAR',     'Kurumlar / Geçici Vergi', 'GIDER', 0, 0, 15),
  ('ELEKTRIK',     'Elektrik',                'GIDER', 1, 1, 16),
  ('SU',           'Su',                      'GIDER', 1, 1, 17),
  ('DOGALGAZ',     'Doğalgaz',                'GIDER', 1, 1, 18),
  ('INTERNET',     'İnternet',                'GIDER', 1, 1, 19),
  ('TELEFON',      'Telefon',                 'GIDER', 1, 1, 20),
  ('KIRA',         'Kira',                    'GIDER', 1, 1, 21),
  ('ARAC',         'Araç Giderleri',          'GIDER', 1, 1, 22),
  ('YAKIT',        'Yakıt',                   'GIDER', 1, 1, 23),
  ('BAKIM',        'Bakım-Onarım',            'GIDER', 1, 1, 24),
  ('KK_ODEME',     'Kredi Kartı Ödemesi',     'GIDER', 0, 0, 25),
  ('KREDI_TAKSIT', 'Banka Kredi Taksiti',     'GIDER', 0, 0, 26),
  ('FAIZ',         'Faiz Ödemeleri',          'GIDER', 0, 1, 27),
  ('LEASING',      'Leasing Ödemeleri',       'GIDER', 1, 1, 28),
  ('MUHASEBE',     'Muhasebe / Müşavirlik',   'GIDER', 1, 1, 29),
  ('OFIS',         'Ofis Giderleri',          'GIDER', 1, 1, 30),
  ('KARGO',        'Kargo',                   'GIDER', 1, 1, 31),
  ('REKLAM',       'Reklam',                  'GIDER', 1, 1, 32),
  ('YAZILIM',      'Yazılım Abonelikleri',    'GIDER', 1, 1, 33),
  ('DIGER_GIDER',  'Diğer Giderler',          'GIDER', 1, 1, 34),
  ('VIRMAN',       'Hesaplar Arası Virman',   'GIDER', 0, 0, 99);

-- Ürünler (KDV: %20 genel, %10 tarımsal ürün örneği)
INSERT INTO products (name, unit, vat_rate, price, cost, stock_qty, external_code) VALUES
  ('Endüstriyel Boya 20L',         'Adet',  20,  4500, 2700,  420, '153.001'),
  ('Zemin Kaplama',                'm²',    20,   950,  540, 1600, '153.002'),
  ('İzolasyon Paketi',             'Paket', 20, 12500, 7600,   35, '153.003'),
  ('Uygulama Hizmeti',             'Saat',  20,  1800,  850,    0, '600.001'),
  ('Tarımsal Kaplama Malzemesi',   'Kg',    10,  3200, 2100,  600, '153.004');

-- ═══ TEKRARLAYAN HAREKETLER: geçmiş 12 ay + gelecek 12 ay ═══════════
-- m.n > 0 geçmiş ay, m.n < 0 gelecek ay. Bugünden önceki tarihler
-- GERCEKLESTI, sonrakiler BEKLIYOR olarak yazılır.
-- Gelecekte 3 aydan sonraki tahsilatlar henüz sözleşmeye bağlanmadığı
-- için %85 oranında öngörülür (temkinli CFO yaklaşımı).
WITH RECURSIVE m(n) AS (SELECT -12 UNION ALL SELECT n + 1 FROM m WHERE n < 11),
tpl(direction, cat, day, amount, currency, method, acc, counter, contact, project, branch, emp, descr) AS (VALUES
  -- Tahsilatlar
  ('GELIR','SATIS',         10, 380000, 'TRY', 'EFT',         2, NULL, 1,    2,    1, 1,    'Yıldız İnşaat hakediş tahsilatı'),
  ('GELIR','CARI_TAHSILAT', 15, 290000, 'TRY', 'HAVALE',      3, NULL, 2,    1,    1, 2,    'Ege Gıda fatura tahsilatı'),
  ('GELIR','CARI_TAHSILAT',  5, 165000, 'TRY', 'FAST',        2, NULL, 3,    1,    2, 3,    'Karadeniz Market cari tahsilat'),
  ('GELIR','SATIS',         20, 230000, 'TRY', 'EFT',         3, NULL, 4,    1,    1, 2,    'Akdeniz Turizm sözleşme tahsilatı'),
  ('GELIR','CARI_TAHSILAT', 25, 180000, 'TRY', 'HAVALE',      2, NULL, 5,    1,    2, 3,    'Anadolu Toptan cari tahsilat'),
  ('GELIR','SATIS',         18, 204000, 'TRY', 'EFT',         2, NULL, 6,    3,    1, 1,    'Global Export ihracat bedeli (USD 4.800 TL karşılığı)'),
  ('GELIR','SATIS',          7,  32000, 'TRY', 'POS',         4, NULL, NULL, 1,    1, NULL, 'Mağaza POS tahsilatı'),
  ('GELIR','SATIS',         14,  32000, 'TRY', 'POS',         4, NULL, NULL, 1,    1, NULL, 'Mağaza POS tahsilatı'),
  ('GELIR','SATIS',         21,  32000, 'TRY', 'POS',         4, NULL, NULL, 1,    1, NULL, 'Mağaza POS tahsilatı'),
  ('GELIR','SATIS',         28,  32000, 'TRY', 'POS',         4, NULL, NULL, 1,    1, NULL, 'Mağaza POS tahsilatı'),
  ('GELIR','SATIS',         22,  38000, 'TRY', 'KREDI_KARTI', 4, NULL, NULL, 1,    1, NULL, 'Sanal POS kredi kartı tahsilatı'),
  ('GELIR','SATIS',         12,  22000, 'TRY', 'NAKIT',       1, NULL, NULL, 1,    1, NULL, 'Peşin nakit satış'),
  -- Ödemeler
  ('GIDER','MAAS',           1, 430000, 'TRY', 'HAVALE',      2, NULL, NULL, 1,    1, NULL, 'Personel maaş ödemesi'),
  ('GIDER','SGK',           31, 152000, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'SGK prim ödemesi'),
  ('GIDER','MUHTASAR',      26,  68000, 'TRY', 'EFT',         3, NULL, NULL, 1,    1, NULL, 'Muhtasar ve prim hizmet beyannamesi'),
  ('GIDER','KDV',           28,  64000, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'KDV beyannamesi ödemesi'),
  ('GIDER','KIRA',           3,  85000, 'TRY', 'HAVALE',      3, NULL, 11,   1,    1, NULL, 'Merkez ofis kirası'),
  ('GIDER','ELEKTRIK',      12,  19500, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'Elektrik faturası'),
  ('GIDER','SU',            14,   4200, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'Su faturası'),
  ('GIDER','DOGALGAZ',      16,  11800, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'Doğalgaz faturası'),
  ('GIDER','INTERNET',       8,   3600, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'İnternet aboneliği'),
  ('GIDER','TELEFON',        9,   6400, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'Kurumsal hat faturası'),
  ('GIDER','MUHASEBE',       6,  26000, 'TRY', 'HAVALE',      3, NULL, NULL, 1,    1, NULL, 'Mali müşavirlik ücreti'),
  ('GIDER','YAZILIM',        2,  14500, 'TRY', 'KREDI_KARTI', 5, NULL, NULL, 1,    1, NULL, 'Yazılım abonelikleri'),
  ('GIDER','REKLAM',        11,  42000, 'TRY', 'KREDI_KARTI', 5, NULL, NULL, 1,    1, NULL, 'Dijital reklam harcaması'),
  ('GIDER','YAKIT',         13,  27500, 'TRY', 'KREDI_KARTI', 5, NULL, NULL, 1,    1, NULL, 'Araç yakıt harcaması'),
  ('GIDER','KK_ODEME',      19,  84000, 'TRY', 'EFT',         2, 5,    NULL, 1,    1, NULL, 'Kredi kartı ekstre ödemesi'),
  ('GIDER','KREDI_TAKSIT',  24,  96000, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'İş Bankası ticari kredi taksiti (anapara)'),
  ('GIDER','FAIZ',          24,  31000, 'TRY', 'EFT',         2, NULL, NULL, 1,    1, NULL, 'Ticari kredi faizi'),
  ('GIDER','LEASING',       21,  33500, 'TRY', 'EFT',         3, NULL, NULL, 1,    1, NULL, 'Araç/makine leasing taksiti'),
  ('GIDER','KARGO',         17,  15800, 'TRY', 'EFT',         3, NULL, 9,    1,    1, NULL, 'Kargo ve lojistik faturası'),
  ('GIDER','OFIS',           4,  12500, 'TRY', 'HAVALE',      3, NULL, 8,    1,    1, NULL, 'Ofis sarf malzemesi'),
  ('GIDER','TEDARIKCI',     20, 245000, 'TRY', 'EFT',         3, NULL, 7,    2,    1, NULL, 'Demir Çelik hammadde ödemesi'),
  ('GIDER','TEDARIKCI',     27, 180000, 'TRY', 'HAVALE',      2, NULL, 10,   1,    1, NULL, 'Kimya Hammadde ödemesi'),
  -- Virmanlar (kâr-zararı etkilemez): POS ve kasa bakiyeleri bankaya aktarılır
  ('GIDER','VIRMAN',        29, 166000, 'TRY', 'HAVALE',      4, 2,    NULL, 1,    1, NULL, 'POS hesabından bankaya aktarım'),
  ('GIDER','VIRMAN',        13,  14000, 'TRY', 'NAKIT',       1, 2,    NULL, 1,    1, NULL, 'Kasadan bankaya nakit yatırma'),
  ('GIDER','ARAC',           7,   9800, 'TRY', 'EFT',         3, NULL, NULL, 1,    1, NULL, 'Araç sigorta ve kasko'),
  ('GIDER','BAKIM',         23,   7500, 'TRY', 'NAKIT',       1, NULL, NULL, 1,    1, NULL, 'Bakım-onarım')
)
INSERT INTO transactions (direction, status, date, amount, currency, method, account_id, counter_account_id,
                          contact_id, category_id, project_id, branch_id, employee_id, description, source, forecast)
SELECT direction,
       CASE WHEN d <= date('now') THEN 'GERCEKLESTI' ELSE 'BEKLIYOR' END,
       d,
       ROUND(amount
             * (1 + (((abs(n) * 37 + day) % 11) - 5) / 100.0)                 -- ±%5 dalgalanma
             * (CASE WHEN direction = 'GELIR' AND n < -3 THEN 0.85 ELSE 1 END)  -- temkinli gelecek gelir
             , 0),
       currency, method, acc, counter, contact,
       (SELECT id FROM categories WHERE code = cat),
       project, branch, emp,
       descr || CASE WHEN d > date('now') THEN ' (planlanan)' ELSE '' END,
       'MANUEL',
       CASE WHEN d > date('now', '+45 day') THEN 1 ELSE 0 END   -- 45 günden uzağı bütçe tahmini
FROM (
  SELECT m.n, tpl.*,
         CASE WHEN tpl.day = 31
              THEN date('now', 'start of month', (-m.n) || ' months', '+1 month', '-1 day')
              ELSE date('now', 'start of month', (-m.n) || ' months', '+' || (tpl.day - 1) || ' days')
         END AS d
  FROM m CROSS JOIN tpl
);

-- ═══ TEK SEFERLİK ve GECİKMİŞ HAREKETLER ══════════════════════════
-- Gecikmiş alacaklar (vadesi geçmiş ama tahsil edilmemiş)
INSERT INTO transactions (direction, status, date, amount, method, account_id, contact_id, category_id, project_id, description) VALUES
  ('GELIR','BEKLIYOR', date('now','-12 day'),  96000, 'HAVALE', 2, 3, (SELECT id FROM categories WHERE code='CARI_TAHSILAT'), 1, 'GECİKMİŞ: Karadeniz Market fatura vadesi'),
  ('GELIR','BEKLIYOR', date('now','-35 day'), 145000, 'EFT',    3, 4, (SELECT id FROM categories WHERE code='SATIS'),         1, 'GECİKMİŞ: Akdeniz Turizm yaz sezonu bakiyesi'),
  ('GELIR','BEKLIYOR', date('now','-5 day'),   42000, 'HAVALE', 2, 5, (SELECT id FROM categories WHERE code='CARI_TAHSILAT'), 1, 'GECİKMİŞ: Anadolu Toptan cari vade');

-- Bugünün hareketleri
INSERT INTO transactions (direction, status, date, amount, method, account_id, contact_id, category_id, description) VALUES
  ('GELIR','GERCEKLESTI', date('now'), 18500, 'POS',   4, NULL, (SELECT id FROM categories WHERE code='SATIS'), 'Bugünkü POS tahsilatı'),
  ('GELIR','GERCEKLESTI', date('now'),  9500, 'NAKIT', 1, 5,    (SELECT id FROM categories WHERE code='CARI_TAHSILAT'), 'Anadolu Toptan elden tahsilat'),
  ('GIDER','GERCEKLESTI', date('now'),  7300, 'EFT',   2, 9,    (SELECT id FROM categories WHERE code='KARGO'), 'Acil sevkiyat kargo ödemesi');

-- Önümüzdeki dönemin büyük kalemleri (nakit sıkışıklığı senaryosu)
INSERT INTO transactions (direction, status, date, amount, method, account_id, contact_id, category_id, project_id, description) VALUES
  ('GIDER','BEKLIYOR', date('now','+9 day'),  380000, 'EFT',    2, 7,    (SELECT id FROM categories WHERE code='TEDARIKCI'), 2, 'Demir Çelik yıl sonu stok alımı (planlanan)'),
  ('GIDER','BEKLIYOR', date('now','+45 day'), 650000, 'EFT',    2, NULL, (SELECT id FROM categories WHERE code='DIGER_GIDER'), 1, 'Yeni üretim makinesi peşinatı (planlanan)'),
  ('GELIR','BEKLIYOR', date('now','+26 day'),  48600, 'HAVALE', 2, NULL, (SELECT id FROM categories WHERE code='VERGI_IADESI'), 1, 'KDV iadesi (planlanan)');

-- ═══ ÇEK ve SENETLER ═══════════════════════════════════════════════
INSERT INTO cheques (kind, type, contact_id, account_id, bank_name, branch_name, serial_no, drawer, amount, issue_date, due_date, status, risk_flag, note) VALUES
  ('CEK',  'ALINAN',  1, 2,    'Ziraat Bankası', 'Kadıköy',   'A-104522', 'Yıldız İnşaat Ltd. Şti.',  185000, date('now','-40 day'), date('now','+4 day'),  'PORTFOYDE',        0, NULL),
  ('CEK',  'ALINAN',  2, 3,    'Akbank',         'Alsancak',  'B-778001', 'Ege Gıda San. A.Ş.',        96000, date('now','-25 day'), date('now','+11 day'), 'BANKADA_TAHSILDE', 0, 'Tahsile verildi'),
  ('CEK',  'ALINAN',  3, 2,    'Halkbank',       'Trabzon',   'C-330912', 'Karadeniz Market Zinciri',  64000, date('now','-60 day'), date('now','-6 day'),  'PORTFOYDE',        1, 'VADESİ GEÇTİ — keşideci ile görüşülmeli'),
  ('CEK',  'ALINAN',  4, 3,    'QNB',            'Antalya',   'D-556433', 'Akdeniz Turizm A.Ş.',      118000, date('now','-30 day'), date('now','+26 day'), 'PORTFOYDE',        0, NULL),
  ('CEK',  'ALINAN',  5, 2,    'Yapı Kredi',     'Kızılay',   'E-119004', 'Anadolu Toptan Ltd. Şti.',  48000, date('now','-90 day'), date('now','-30 day'), 'KARSILIKSIZ',      1, 'KARŞILIKSIZ — avukata iletildi'),
  ('CEK',  'ALINAN',  1, 2,    'Ziraat Bankası', 'Kadıköy',   'A-104530', 'Yıldız İnşaat Ltd. Şti.',  210000, date('now','-10 day'), date('now','+52 day'), 'PORTFOYDE',        0, NULL),
  ('SENET','ALINAN',  1, NULL, NULL,             NULL,        'S-2026-14','Yıldız İnşaat Ltd. Şti.',   75000, date('now','-20 day'), date('now','+17 day'), 'PORTFOYDE',        0, NULL),
  ('SENET','ALINAN',  4, NULL, NULL,             NULL,        'S-2026-21','Akdeniz Turizm A.Ş.',       52000, date('now','-70 day'), date('now','-14 day'), 'PROTESTOLU',       1, 'Protesto edildi'),
  ('CEK',  'VERILEN', 7, 2,    'İş Bankası',     'Ataşehir',  'F-880123', 'Örnek Ticaret A.Ş.',       160000, date('now','-15 day'), date('now','+7 day'),  'PORTFOYDE',        0, 'Demir Çelik''e verilen çek'),
  ('CEK',  'VERILEN', 10, 2,   'İş Bankası',     'Ataşehir',  'F-880124', 'Örnek Ticaret A.Ş.',        95000, date('now','-5 day'),  date('now','+21 day'), 'PORTFOYDE',        0, NULL),
  ('CEK',  'VERILEN', 7, 2,    'İş Bankası',     'Ataşehir',  'F-880125', 'Örnek Ticaret A.Ş.',       140000, date('now','-2 day'),  date('now','+38 day'), 'PORTFOYDE',        0, NULL),
  ('SENET','VERILEN', 9, NULL, NULL,             NULL,        'S-2026-08','Örnek Ticaret A.Ş.',        36000, date('now','-30 day'), date('now','+33 day'), 'PORTFOYDE',        0, NULL),
  ('CEK',  'ALINAN',  2, 3,    'Akbank',         'Alsancak',  'B-777950', 'Ege Gıda San. A.Ş.',        88000, date('now','-75 day'), date('now','-15 day'), 'TAHSIL_EDILDI',    0, NULL);

-- ═══ SİPARİŞLER ════════════════════════════════════════════════════
INSERT INTO orders (order_no, type, contact_id, project_id, branch_id, employee_id, order_date, delivery_date, expected_cash_date, amount, cost, status, note) VALUES
  ('SP-2026-101', 'ALINAN',  1, 2, 1, 1, date('now','-20 day'), date('now','+5 day'),  date('now','+50 day'), 540000, 338000, 'TESLIM_BEKLIYOR', 'Şantiye teslimi'),
  ('SP-2026-102', 'ALINAN',  2, 1, 1, 2, date('now','-15 day'), date('now','-2 day'),  date('now','+28 day'), 198000, 121000, 'FATURALANACAK',   'Teslim edildi, fatura kesilecek'),
  ('SP-2026-103', 'ALINAN',  5, 1, 2, 3, date('now','-10 day'), date('now','+12 day'), date('now','+42 day'), 256000, 171000, 'ACIK',            NULL),
  ('SP-2026-104', 'ALINAN',  3, 1, 2, 3, date('now','-30 day'), date('now','-20 day'), date('now','-5 day'),   85000,  57500, 'FATURALANDI',     'Tahsilat gecikti'),
  ('SP-2026-105', 'ALINAN',  4, 1, 1, 2, date('now','-8 day'),  NULL,                  NULL,                  167000, 104000, 'IPTAL',           'Müşteri iptal etti'),
  ('SP-2026-106', 'ALINAN',  6, 3, 1, 1, date('now','-6 day'),  date('now','+20 day'), date('now','+80 day'), 680000, 455000, 'ACIK',            'İhracat — USD 16.000 karşılığı'),
  ('SP-2026-107', 'ALINAN',  1, 2, 1, 1, date('now','-45 day'), date('now','-30 day'), date('now','+15 day'), 312000, 268000, 'FATURALANDI',     'Düşük marjlı iş'),
  ('SA-2026-051', 'VERILEN', 7, 2, 1, NULL, date('now','-12 day'), date('now','+9 day'),  date('now','+39 day'), 232000, 0, 'TESLIM_BEKLIYOR', 'Hammadde siparişi'),
  ('SA-2026-052', 'VERILEN', 8, 1, 1, NULL, date('now','-5 day'),  date('now','+3 day'),  date('now','+18 day'),  23500, 0, 'ACIK',            'Ofis ekipmanı'),
  ('SA-2026-053', 'VERILEN', 10, 1, 1, NULL, date('now','-25 day'), date('now','-3 day'),  date('now','+20 day'), 146000, 0, 'TESLIM_EDILDI',   'Kimyasal hammadde');

-- ═══ SATIŞLAR: 12 aylık analiz verisi ══════════════════════════════
-- Son 3 ayda maliyetler %12 artmış (kârlılık düşüşü senaryosu)
WITH RECURSIVE m(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM m WHERE n < 11),
combo(contact, product, emp, branch, project, qty, day) AS (VALUES
  (1, 1, 1, 1, 2,   76,  6),
  (1, 3, 1, 1, 2,   18, 19),
  (2, 2, 2, 1, 1,  300,  9),
  (2, 4, 2, 1, 1,  120, 23),
  (3, 1, 3, 2, 1,   28, 11),
  (3, 5, 3, 2, 1,   40, 17),
  (4, 2, 2, 1, 1,  220, 14),
  (4, 3, 2, 1, 1,   12, 26),
  (5, 4, 3, 2, 1,   90,  4),
  (5, 2, 3, 2, 1,  180, 21),
  (6, 1, 1, 1, 3,   80, 15)
)
INSERT INTO sales (date, invoice_no, contact_id, product_id, branch_id, project_id, employee_id, qty, amount, cost, vat_rate)
SELECT min(date('now', 'start of month', '-' || m.n || ' months', '+' || (c.day - 1) || ' days'), date('now')),
       'GIB' || strftime('%Y', 'now') || printf('%06d', m.n * 100 + c.day + c.product),
       c.contact, c.product, c.branch, c.project, c.emp,
       ROUND(c.qty * (1 + ((m.n * 13 + c.day) % 9 - 4) / 20.0), 0),
       ROUND(c.qty * (1 + ((m.n * 13 + c.day) % 9 - 4) / 20.0) * p.price, 2),
       ROUND(c.qty * (1 + ((m.n * 13 + c.day) % 9 - 4) / 20.0) * p.cost * (CASE WHEN m.n <= 2 THEN 1.12 ELSE 1 END), 2),
       p.vat_rate
FROM m CROSS JOIN combo c JOIN products p ON p.id = c.product;

-- ═══ VERGİ TAKVİMİ (Türkiye) ═══════════════════════════════════════
-- Son gün resmi tatil veya hafta sonuna denk gelirse uygulama
-- bir sonraki iş gününe kaydırır (VUK m.18).
INSERT INTO tax_calendar (name, day_of_month, months, category_code, note) VALUES
  ('KDV Beyannamesi ve Ödemesi',          28, '*',      'KDV',      'İzleyen ayın 28''i'),
  ('Muhtasar ve Prim Hizmet Beyannamesi', 26, '*',      'MUHTASAR', 'İzleyen ayın 26''sı'),
  ('Damga Vergisi Beyannamesi',           26, '*',      'MUHTASAR', 'Muhtasar ile birlikte'),
  ('SGK Prim Ödemesi',                    31, '*',      'SGK',      'İzleyen ayın son günü'),
  ('Ba-Bs Formları',                      31, '*',      NULL,       'İzleyen ayın son günü (bildirim)'),
  ('Geçici Vergi Beyannamesi',            17, '5,8,11', 'KURUMLAR', '1., 2. ve 3. dönem'),
  ('Kurumlar Vergisi Beyannamesi',        30, '4',      'KURUMLAR', 'Nisan sonu, beyan ve ödeme'),
  ('e-Defter Berat Yükleme',              31, '*',      NULL,       'Üçüncü ayın sonuna kadar');

-- ═══ RESMİ TATİLLER (2025–2027) ════════════════════════════════════
-- Dini bayram tarihleri Diyanet takvimine göredir; yeni yıllar
-- Ayarlar > Resmi Tatiller ekranından eklenmelidir.
INSERT INTO holidays (date, name, half_day) VALUES
  ('2025-01-01','Yılbaşı',0), ('2025-03-29','Ramazan Bayramı Arifesi',1),
  ('2025-03-30','Ramazan Bayramı 1. Gün',0), ('2025-03-31','Ramazan Bayramı 2. Gün',0), ('2025-04-01','Ramazan Bayramı 3. Gün',0),
  ('2025-04-23','Ulusal Egemenlik ve Çocuk Bayramı',0), ('2025-05-01','Emek ve Dayanışma Günü',0),
  ('2025-05-19','Atatürk''ü Anma, Gençlik ve Spor Bayramı',0), ('2025-06-05','Kurban Bayramı Arifesi',1),
  ('2025-06-06','Kurban Bayramı 1. Gün',0), ('2025-06-07','Kurban Bayramı 2. Gün',0),
  ('2025-06-08','Kurban Bayramı 3. Gün',0), ('2025-06-09','Kurban Bayramı 4. Gün',0),
  ('2025-07-15','Demokrasi ve Milli Birlik Günü',0), ('2025-08-30','Zafer Bayramı',0),
  ('2025-10-28','Cumhuriyet Bayramı Arifesi',1), ('2025-10-29','Cumhuriyet Bayramı',0),

  ('2026-01-01','Yılbaşı',0), ('2026-03-19','Ramazan Bayramı Arifesi',1),
  ('2026-03-20','Ramazan Bayramı 1. Gün',0), ('2026-03-21','Ramazan Bayramı 2. Gün',0), ('2026-03-22','Ramazan Bayramı 3. Gün',0),
  ('2026-04-23','Ulusal Egemenlik ve Çocuk Bayramı',0), ('2026-05-01','Emek ve Dayanışma Günü',0),
  ('2026-05-19','Atatürk''ü Anma, Gençlik ve Spor Bayramı',0), ('2026-05-26','Kurban Bayramı Arifesi',1),
  ('2026-05-27','Kurban Bayramı 1. Gün',0), ('2026-05-28','Kurban Bayramı 2. Gün',0),
  ('2026-05-29','Kurban Bayramı 3. Gün',0), ('2026-05-30','Kurban Bayramı 4. Gün',0),
  ('2026-07-15','Demokrasi ve Milli Birlik Günü',0), ('2026-08-30','Zafer Bayramı',0),
  ('2026-10-28','Cumhuriyet Bayramı Arifesi',1), ('2026-10-29','Cumhuriyet Bayramı',0),

  ('2027-01-01','Yılbaşı',0), ('2027-03-08','Ramazan Bayramı Arifesi',1),
  ('2027-03-09','Ramazan Bayramı 1. Gün',0), ('2027-03-10','Ramazan Bayramı 2. Gün',0), ('2027-03-11','Ramazan Bayramı 3. Gün',0),
  ('2027-04-23','Ulusal Egemenlik ve Çocuk Bayramı',0), ('2027-05-01','Emek ve Dayanışma Günü',0),
  ('2027-05-15','Kurban Bayramı Arifesi',1), ('2027-05-16','Kurban Bayramı 1. Gün',0),
  ('2027-05-17','Kurban Bayramı 2. Gün',0), ('2027-05-18','Kurban Bayramı 3. Gün',0),
  ('2027-05-19','Kurban Bayramı 4. Gün / Gençlik ve Spor Bayramı',0),
  ('2027-07-15','Demokrasi ve Milli Birlik Günü',0), ('2027-08-30','Zafer Bayramı',0),
  ('2027-10-28','Cumhuriyet Bayramı Arifesi',1), ('2027-10-29','Cumhuriyet Bayramı',0);
