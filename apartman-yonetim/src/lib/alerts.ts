// Otomatik Kontroller: sistemin ürettiği uyarılar (madde 15)
import { db } from "./db";
import { getUnitBalances } from "./balance";
import { ayAdi, bolumAdi } from "./format";

export type Alert = {
  level: "KRITIK" | "UYARI" | "BILGI" | "HUKUKI";
  text: string;
  link?: string;
};

export async function getAlerts(): Promise<Alert[]> {
  const alerts: Alert[] = [];
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  // 1) Bu ay aidat tanımlanmadı
  const thisMonthDue = await db.monthlyDue.findFirst({
    where: { type: "AYLIK", year, month },
  });
  if (!thisMonthDue || (thisMonthDue.amountDaire === 0 && thisMonthDue.amountDukkan === 0)) {
    alerts.push({
      level: "KRITIK",
      text: `${ayAdi(month)} ${year} için aidat tutarı tanımlanmadı.`,
      link: "/aidat",
    });
  }

  // 2) Ödeme gecikti (bakiyesi borçta olan bölümler)
  const balances = await getUnitBalances();
  for (const b of balances.filter((x) => x.balance > 0)) {
    alerts.push({
      level: "UYARI",
      text: `${b.type === "DUKKAN" ? "Dükkan" : "Daire " + b.no} (${b.residentName}) gecikmiş borç: ${b.balance.toFixed(2)} TL`,
      link: "/aidat",
    });
  }

  // 3) Dekont yüklendi ama onaylanmadı
  const pendingTx = await db.bankTransaction.count({ where: { status: "BEKLIYOR" } });
  if (pendingTx > 0) {
    alerts.push({
      level: "UYARI",
      text: `${pendingTx} banka hareketi / dekont onay bekliyor.`,
      link: "/banka",
    });
  }

  // 4) Banka açıklaması eksik
  const emptyDesc = await db.bankTransaction.count({
    where: { OR: [{ description: null }, { description: "" }] },
  });
  if (emptyDesc > 0) {
    alerts.push({
      level: "BILGI",
      text: `${emptyDesc} banka hareketinde açıklama eksik. Kişi eşleştirmesi zorlaşabilir.`,
      link: "/banka",
    });
  }

  // 5) Aynı tutarlı ödeme çakışması (aynı gün, aynı tutar, farklı işlem)
  const txs = await db.bankTransaction.findMany({ where: { status: "BEKLIYOR" } });
  const seen = new Map<string, number>();
  for (const t of txs) {
    const key = `${new Date(t.date).toDateString()}-${t.amount}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  if ([...seen.values()].some((c) => c > 1)) {
    alerts.push({
      level: "UYARI",
      text: "Aynı gün aynı tutarlı birden fazla banka ödemesi var — aynı kişi iki kere ödemiş olabilir, eşleştirmeyi kontrol edin.",
      link: "/banka",
    });
  }

  // 6) Gider belgesi eksik
  const noDocExpense = await db.expense.count({ where: { documentPath: null } });
  if (noDocExpense > 0) {
    alerts.push({
      level: "BILGI",
      text: `${noDocExpense} gider kaydında fatura/fiş belgesi eksik.`,
      link: "/giderler",
    });
  }

  // 7) Makbuz kesilmemiş ödeme var
  const noReceipt = await db.payment.count({ where: { receipt: null } });
  if (noReceipt > 0) {
    alerts.push({
      level: "UYARI",
      text: `${noReceipt} ödeme için henüz makbuz kesilmedi.`,
      link: "/makbuzlar",
    });
  }

  // 8) WhatsApp bildirimi gönderilmemiş karar var
  const unsentDecisions = await db.decision.count({ where: { whatsappSent: false } });
  if (unsentDecisions > 0) {
    alerts.push({
      level: "BILGI",
      text: `${unsentDecisions} karar için WhatsApp duyurusu henüz paylaşılmadı.`,
      link: "/kararlar",
    });
  }

  // 9) Noter işlemi gerekebilir
  const notary = await db.decision.count({ where: { notaryRequired: true } });
  if (notary > 0) {
    alerts.push({
      level: "HUKUKI",
      text: `${notary} karar için noter işlemi gerekebilir.`,
      link: "/kararlar",
    });
  }

  // 10) KVKK hatırlatması (sabit bilgi uyarısı)
  alerts.push({
    level: "HUKUKI",
    text: "KVKK: Toplu WhatsApp mesajlarında kişisel borç bilgisi paylaşmayın; borç bildirimleri yalnızca kişiye özel gönderilmelidir.",
    link: "/whatsapp",
  });

  return alerts;
}
