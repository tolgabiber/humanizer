/**
 * İlk Kurulum Verisi (Demo)
 * - 9 daire + 1 dükkan ve malik isimleri
 * - 2023 aidat kuralı (Mart-Eylül 100/200, Ekim-Aralık 200/400, tek seferlik 200/400)
 * - 2024 boş aidat takip şablonu
 * - Örnek yönetici hesabı (kullanıcı: yonetici, şifre: yonetici123)
 * - Örnek karar, WhatsApp mesaj şablonları, banka hesabı
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "crypto";

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function main() {
  const existing = await prisma.unit.count();
  if (existing > 0) {
    console.log("Veri zaten mevcut, seed atlandı.");
    return;
  }

  // ── Bağımsız bölümler ve malikler ──
  const malikler: Array<{ no: string; type: string; name: string; coeff: number }> = [
    { no: "1", type: "DAIRE", name: "SEKA MÜH.", coeff: 1 },
    { no: "2", type: "DAIRE", name: "GÜNDÜZ TÜRK", coeff: 1 },
    { no: "3", type: "DAIRE", name: "ERKAN ORMAN", coeff: 1 },
    { no: "4", type: "DAIRE", name: "EZGİ CAVDAR", coeff: 1 },
    { no: "5", type: "DAIRE", name: "HASAN B. ASLAN", coeff: 1 },
    { no: "6", type: "DAIRE", name: "ALİ ALİM", coeff: 1 },
    { no: "7", type: "DAIRE", name: "ERŞAHİN ASLAN", coeff: 1 },
    { no: "8", type: "DAIRE", name: "TOLGA BİBER", coeff: 1 },
    { no: "9", type: "DAIRE", name: "NECDET AYDEMİR", coeff: 1 },
    { no: "Dükkan", type: "DUKKAN", name: "ANIL AYDIN", coeff: 2 },
  ];

  for (const m of malikler) {
    await prisma.unit.create({
      data: {
        no: m.no,
        type: m.type,
        coefficient: m.coeff,
        residents: { create: { name: m.name, isOwner: true } },
      },
    });
  }
  console.log("10 bağımsız bölüm ve malikler oluşturuldu.");

  // ── 2023 aidat kuralı ──
  // Mart-Eylül: daire 100 / dükkan 200
  for (let month = 3; month <= 9; month++) {
    await prisma.monthlyDue.create({
      data: { type: "AYLIK", year: 2023, month, amountDaire: 100, amountDukkan: 200 },
    });
  }
  // Ekim-Aralık: daire 200 / dükkan 400
  for (let month = 10; month <= 12; month++) {
    await prisma.monthlyDue.create({
      data: { type: "AYLIK", year: 2023, month, amountDaire: 200, amountDukkan: 400 },
    });
  }
  // Tek seferlik ek ödeme
  await prisma.monthlyDue.create({
    data: {
      type: "TEK_SEFERLIK",
      year: 2023,
      amountDaire: 200,
      amountDukkan: 400,
      description: "2023 tek seferlik ek ödeme",
    },
  });

  // ── 2024 boş aidat takip şablonu (tutarlar sonradan tanımlanır) ──
  for (let month = 1; month <= 12; month++) {
    await prisma.monthlyDue.create({
      data: {
        type: "AYLIK",
        year: 2024,
        month,
        amountDaire: 0,
        amountDukkan: 0,
        description: "Tutar henüz tanımlanmadı",
      },
    });
  }
  console.log("2023 aidat kuralı ve 2024 şablonu oluşturuldu.");

  // ── Örnek giderler ──
  await prisma.expense.create({
    data: {
      title: "Apartman merdiven temizliği",
      category: "TEMIZLIK",
      amount: 300,
      date: new Date("2023-04-05"),
      paidBy: "Yönetici",
      description: "Aylık merdiven temizlik ücreti",
    },
  });
  await prisma.expense.create({
    data: {
      title: "Apartman merdiven elektriği",
      category: "ELEKTRIK",
      amount: 150,
      date: new Date("2023-04-20"),
      paidBy: "Yönetici",
      description: "Ortak alan elektrik faturası",
    },
  });

  // ── Örnek yönetici hesabı ──
  await prisma.user.create({
    data: {
      username: "yonetici",
      passwordHash: hashPassword("yonetici123"),
      name: "Apartman Yöneticisi",
      role: "YONETICI",
    },
  });
  console.log("Yönetici hesabı: kullanıcı adı 'yonetici', şifre 'yonetici123'");

  // ── Örnek karar ──
  const units = await prisma.unit.findMany();
  const decision = await prisma.decision.create({
    data: {
      title: "Aidat artışı kararı",
      date: new Date("2023-10-01"),
      text:
        "2023 Ekim ayından itibaren aylık aidatın daireler için 200 TL, " +
        "dükkan için 400 TL olarak güncellenmesine karar verilmiştir. " +
        "Toplanan aidatlar apartman ortak giderlerinde kullanılacaktır.",
      meetingType: "OLAGAN",
      legalNote:
        "KMK m.20 gereği kat malikleri ortak giderlere katılmakla yükümlüdür. " +
        "Karar defterine işlenmesi önerilir.",
      managerSigned: true,
      whatsappSent: false,
    },
  });
  for (const u of units) {
    await prisma.decisionVote.create({
      data: { decisionId: decision.id, unitId: u.id, vote: "KABUL" },
    });
  }

  // ── Banka hesabı ──
  await prisma.bankAccount.create({
    data: {
      name: "Apartman Yönetimi Ortak Hesabı",
      bankName: "Örnek Banka",
      iban: "TR00 0000 0000 0000 0000 0000 00",
      descriptionFormat: "Daire [No] [Ay] aidatı",
    },
  });

  // ── WhatsApp mesaj şablonları ──
  const templates = [
    {
      key: "AIDAT_HATIRLATMA",
      title: "Aidat Hatırlatma",
      body:
        "Sayın [AdSoyad], [Ay] ayı apartman aidatınız [Tutar] TL'dir. " +
        "Ödeme sonrası dekontu bu hatta iletebilirsiniz. IBAN: [IBAN]. " +
        "Açıklama: Daire [DaireNo] [Ay] aidatı.",
    },
    {
      key: "TESEKKUR",
      title: "Ödeme Teşekkür",
      body:
        "Sayın [AdSoyad], [Tutar] TL tutarındaki ödemeniz alınmıştır. " +
        "Teşekkür ederiz. Apartman Yönetimi",
    },
    {
      key: "BORC_BILDIRIM",
      title: "Borç Bildirimi (Kişisel)",
      body:
        "Sayın [AdSoyad], apartman aidat borcunuz [Tutar] TL'dir. " +
        "En kısa sürede ödemenizi rica ederiz. IBAN: [IBAN]. " +
        "Açıklama: Daire [DaireNo] aidat ödemesi.",
    },
    {
      key: "KARAR_DUYURU",
      title: "Karar Duyurusu",
      body:
        "Sayın kat malikleri, [Tarih] tarihli toplantıda alınan karar: " +
        "[KararMetni] Bilgilerinize sunarız. Apartman Yönetimi",
    },
    {
      key: "IBAN_PAYLASIM",
      title: "IBAN Paylaşımı",
      body:
        "Apartman aidat ödemeleri için hesap bilgilerimiz: [Banka] - IBAN: [IBAN]. " +
        "Açıklama kısmına lütfen 'Daire [DaireNo] [Ay] aidatı' yazınız.",
    },
    {
      key: "AYLIK_OZET",
      title: "Aylık Gelir-Gider Özeti",
      body:
        "[Ay] ayı özeti: Toplam tahsilat [Gelir] TL, toplam gider [Gider] TL, " +
        "kasa bakiyesi [Bakiye] TL. Detay için yönetime başvurabilirsiniz.",
    },
  ];
  for (const t of templates) {
    await prisma.messageTemplate.create({ data: t });
  }

  // ── Ayarlar ──
  await prisma.setting.createMany({
    data: [
      { key: "apartman_adi", value: "Apartman Yönetimi" },
      { key: "yonetici_adi", value: "Apartman Yöneticisi" },
      { key: "makbuz_sayac", value: "0" },
    ],
  });

  console.log("Seed tamamlandı.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
