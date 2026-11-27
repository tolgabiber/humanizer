-- İlk kurulum verisi (demo). Yönetici hesabı ilk girişte uygulama tarafından açılır:
-- kullanıcı adı: yonetici · şifre: yonetici123

INSERT INTO apartments (no, type, coefficient) VALUES
  ('1','DAIRE',1), ('2','DAIRE',1), ('3','DAIRE',1), ('4','DAIRE',1), ('5','DAIRE',1),
  ('6','DAIRE',1), ('7','DAIRE',1), ('8','DAIRE',1), ('9','DAIRE',1), ('Dükkan','DUKKAN',2);

INSERT INTO residents (unit_id, name, is_owner) VALUES
  (1,'SEKA MÜH.',1), (2,'GÜNDÜZ TÜRK',1), (3,'ERKAN ORMAN',1), (4,'EZGİ CAVDAR',1),
  (5,'HASAN B. ASLAN',1), (6,'ALİ ALİM',1), (7,'ERŞAHİN ASLAN',1), (8,'TOLGA BİBER',1),
  (9,'NECDET AYDEMİR',1), (10,'ANIL AYDIN',1);

-- 2023: Mart–Eylül daire 100 / dükkan 200; Ekim–Aralık 200 / 400; tek seferlik 200 / 400
INSERT INTO monthly_dues (type, year, month, amount_daire, amount_dukkan) VALUES
  ('AYLIK',2023,3,100,200), ('AYLIK',2023,4,100,200), ('AYLIK',2023,5,100,200), ('AYLIK',2023,6,100,200),
  ('AYLIK',2023,7,100,200), ('AYLIK',2023,8,100,200), ('AYLIK',2023,9,100,200),
  ('AYLIK',2023,10,200,400), ('AYLIK',2023,11,200,400), ('AYLIK',2023,12,200,400);
INSERT INTO monthly_dues (type, year, month, amount_daire, amount_dukkan, description) VALUES
  ('TEK_SEFERLIK',2023,NULL,200,400,'2023 tek seferlik ek ödeme');

-- 2024 boş takip şablonu (tutarlar panelden girilir)
INSERT INTO monthly_dues (type, year, month, amount_daire, amount_dukkan, description) VALUES
  ('AYLIK',2024,1,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,2,0,0,'Tutar henüz tanımlanmadı'),
  ('AYLIK',2024,3,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,4,0,0,'Tutar henüz tanımlanmadı'),
  ('AYLIK',2024,5,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,6,0,0,'Tutar henüz tanımlanmadı'),
  ('AYLIK',2024,7,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,8,0,0,'Tutar henüz tanımlanmadı'),
  ('AYLIK',2024,9,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,10,0,0,'Tutar henüz tanımlanmadı'),
  ('AYLIK',2024,11,0,0,'Tutar henüz tanımlanmadı'), ('AYLIK',2024,12,0,0,'Tutar henüz tanımlanmadı');

INSERT INTO expenses (title, category, amount, date, paid_by, description) VALUES
  ('Apartman merdiven temizliği','TEMIZLIK',300,'2023-04-05','Yönetici','Aylık merdiven temizlik ücreti'),
  ('Apartman merdiven elektriği','ELEKTRIK',150,'2023-04-20','Yönetici','Ortak alan elektrik faturası');

INSERT INTO decisions (title, date, text, meeting_type, legal_note, manager_signed) VALUES
  ('Aidat artışı kararı','2023-10-01',
   '2023 Ekim ayından itibaren aylık aidatın daireler için 200 TL, dükkan için 400 TL olarak güncellenmesine karar verilmiştir. Toplanan aidatlar apartman ortak giderlerinde kullanılacaktır.',
   'OLAGAN','KMK m.20 gereği kat malikleri ortak giderlere katılmakla yükümlüdür. Karar defterine işlenmesi önerilir.',1);
INSERT INTO decision_votes (decision_id, unit_id, vote) SELECT 1, id, 'KABUL' FROM apartments;

INSERT INTO bank_accounts (name, bank_name, iban, description_format) VALUES
  ('Apartman Yönetimi Ortak Hesabı','Örnek Banka','TR00 0000 0000 0000 0000 0000 00','Daire [No] [Ay] aidatı');

INSERT INTO message_templates (key, title, body) VALUES
  ('AIDAT_HATIRLATMA','Aidat Hatırlatma','Sayın [AdSoyad], [Ay] ayı apartman aidatınız [Tutar] TL''dir. Ödeme sonrası dekontu bu hatta iletebilirsiniz. IBAN: [IBAN]. Açıklama: Daire [DaireNo] [Ay] aidatı.'),
  ('TESEKKUR','Ödeme Teşekkür','Sayın [AdSoyad], [Tutar] TL tutarındaki ödemeniz alınmıştır. Teşekkür ederiz. Apartman Yönetimi'),
  ('BORC_BILDIRIM','Borç Bildirimi (Kişisel)','Sayın [AdSoyad], apartman aidat borcunuz [Tutar] TL''dir. En kısa sürede ödemenizi rica ederiz. IBAN: [IBAN]. Açıklama: Daire [DaireNo] aidat ödemesi.'),
  ('KARAR_DUYURU','Karar Duyurusu','Sayın kat malikleri, [Tarih] tarihli toplantıda alınan karar: [KararMetni] Bilgilerinize sunarız. Apartman Yönetimi'),
  ('IBAN_PAYLASIM','IBAN Paylaşımı','Apartman aidat ödemeleri için hesap bilgilerimiz: [Banka] - IBAN: [IBAN]. Açıklama kısmına lütfen ''Daire [DaireNo] [Ay] aidatı'' yazınız.'),
  ('AYLIK_OZET','Aylık Gelir-Gider Özeti','[Ay] ayı özeti: Toplam tahsilat [Gelir] TL, toplam gider [Gider] TL, kasa bakiyesi [Bakiye] TL. Detay için yönetime başvurabilirsiniz.'),
  ('DUYURU','Yönetim Duyurusu','Sayın sakinlerimiz, [Metin] Apartman Yönetimi');

INSERT INTO settings (key, value) VALUES
  ('apartman_adi','Apartman Yönetimi'),
  ('yonetici_adi','Apartman Yöneticisi'),
  ('makbuz_sayac','0');
