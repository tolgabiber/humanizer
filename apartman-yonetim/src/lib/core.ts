// İş mantığı: bakiye, bu ay ödeyen/ödemeyen, kasa, uyarılar, makbuz
import { ayAdi, bolumAdi, round2, settings, todayTR, tl } from "./util";

export interface Unit { id: number; no: string; type: string; coefficient: number; arsa_payi: number | null; active: number; resident: string | null; resident_id: number | null; phone: string | null; whatsapp: string | null; email: string | null; is_owner: number | null; notes: string | null }
export interface Due { id: number; type: string; year: number; month: number | null; amount_daire: number; amount_dukkan: number; due_date: string | null; description: string | null }

export const dueFor = (d: Due, u: { type: string }) => (u.type === "DUKKAN" ? d.amount_dukkan : d.amount_daire);

export async function loadUnits(db: D1Database, onlyActive = true): Promise<Unit[]> {
  const { results } = await db.prepare(
    `SELECT a.*, r.id AS resident_id, r.name AS resident, r.phone, r.whatsapp, r.email, r.is_owner
     FROM apartments a
     LEFT JOIN residents r ON r.id = (SELECT id FROM residents WHERE unit_id = a.id AND active = 1 ORDER BY is_owner DESC, id LIMIT 1)
     ${onlyActive ? "WHERE a.active = 1" : ""} ORDER BY a.id`
  ).all<Unit>();
  return results;
}

/** Vadesi gelmiş aidatlar: bu ay ve öncesi + tek seferlikler */
export async function chargeableDues(db: D1Database): Promise<Due[]> {
  const t = todayTR();
  const y = +t.slice(0, 4), m = +t.slice(5, 7);
  const { results } = await db.prepare(
    "SELECT * FROM monthly_dues WHERE type = 'TEK_SEFERLIK' OR year < ? OR (year = ? AND month <= ?)"
  ).bind(y, y, m).all<Due>();
  return results;
}

export interface Balance { unitId: number; no: string; type: string; bolum: string; resident: string; charged: number; paid: number; balance: number }

/** Bakiye = tahakkuk eden aidat − ödenen. Pozitif = borç, negatif = fazla ödeme (alacak). */
export async function unitBalances(db: D1Database): Promise<Balance[]> {
  const [units, dues, paid] = await Promise.all([
    loadUnits(db),
    chargeableDues(db),
    db.prepare("SELECT unit_id, SUM(amount) AS s FROM payments GROUP BY unit_id").all<{ unit_id: number; s: number }>(),
  ]);
  const paidMap = new Map(paid.results.map((p) => [p.unit_id, p.s]));
  return units.map((u) => {
    const charged = dues.reduce((s, d) => s + dueFor(d, u), 0);
    const p = paidMap.get(u.id) ?? 0;
    return { unitId: u.id, no: u.no, type: u.type, bolum: bolumAdi(u), resident: u.resident ?? "-", charged: round2(charged), paid: round2(p), balance: round2(charged - p) };
  });
}

export async function cashSummary(db: D1Database) {
  const r = await db.prepare(
    "SELECT (SELECT COALESCE(SUM(amount),0) FROM payments) AS gelir, (SELECT COALESCE(SUM(amount),0) FROM expenses) AS gider"
  ).first<{ gelir: number; gider: number }>();
  return { toplamTahsilat: round2(r!.gelir), toplamGider: round2(r!.gider), kasa: round2(r!.gelir - r!.gider) };
}

export async function monthStatus(db: D1Database) {
  const t = todayTR();
  const y = +t.slice(0, 4), m = +t.slice(5, 7);
  const due = await db.prepare("SELECT * FROM monthly_dues WHERE type = 'AYLIK' AND year = ? AND month = ?").bind(y, m).first<Due>();
  const units = await loadUnits(db);
  if (!due || (due.amount_daire === 0 && due.amount_dukkan === 0)) return { tanimli: false, ay: `${ayAdi(m)} ${y}`, odeyenler: [], odemeyenler: units.map(slim) };
  const { results } = await db.prepare("SELECT unit_id, SUM(amount) AS s FROM payments WHERE due_id = ? GROUP BY unit_id").bind(due.id).all<{ unit_id: number; s: number }>();
  const paid = new Map(results.map((r) => [r.unit_id, r.s]));
  return {
    tanimli: true,
    ay: `${ayAdi(m)} ${y}`,
    odeyenler: units.filter((u) => (paid.get(u.id) ?? 0) >= dueFor(due, u)).map(slim),
    odemeyenler: units.filter((u) => (paid.get(u.id) ?? 0) < dueFor(due, u)).map((u) => ({ ...slim(u), kalan: round2(dueFor(due, u) - (paid.get(u.id) ?? 0)) })),
  };
}
const slim = (u: Unit) => ({ id: u.id, bolum: bolumAdi(u), ad: u.resident ?? "-" });

export async function monthlySeries(db: D1Database) {
  const { results } = await db.prepare(
    `SELECT ay, SUM(gelir) AS gelir, SUM(gider) AS gider FROM (
       SELECT strftime('%Y-%m', date) AS ay, amount AS gelir, 0 AS gider FROM payments
       UNION ALL SELECT strftime('%Y-%m', date), 0, amount FROM expenses
     ) GROUP BY ay ORDER BY ay DESC LIMIT 12`
  ).all<{ ay: string; gelir: number; gider: number }>();
  return results.reverse();
}

export interface Alert { seviye: "KRITIK" | "UYARI" | "BILGI" | "HUKUKI"; metin: string; link: string }

/** Otomatik kontroller (madde 15) */
export async function alerts(db: D1Database): Promise<Alert[]> {
  const t = todayTR();
  const y = +t.slice(0, 4), m = +t.slice(5, 7);
  const out: Alert[] = [];
  const due = await db.prepare("SELECT amount_daire, amount_dukkan FROM monthly_dues WHERE type='AYLIK' AND year=? AND month=?").bind(y, m).first<{ amount_daire: number; amount_dukkan: number }>();
  if (!due || (!due.amount_daire && !due.amount_dukkan)) out.push({ seviye: "KRITIK", metin: `${ayAdi(m)} ${y} için aidat tutarı tanımlanmadı.`, link: "aidat" });

  for (const b of (await unitBalances(db)).filter((x) => x.balance > 0)) {
    out.push({ seviye: "UYARI", metin: `${b.bolum} (${b.resident}) ödeme gecikti: ${tl(b.balance)} TL borç.`, link: "aidat" });
  }
  const q = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())?.n ?? 0;
  const pending = await q("SELECT COUNT(*) n FROM bank_transactions WHERE status='BEKLIYOR'");
  if (pending) out.push({ seviye: "UYARI", metin: `${pending} dekont / banka hareketi yüklendi ama onaylanmadı.`, link: "banka" });
  const noDesc = await q("SELECT COUNT(*) n FROM bank_transactions WHERE description IS NULL OR trim(description) = ''");
  if (noDesc) out.push({ seviye: "BILGI", metin: `${noDesc} banka hareketinde açıklama eksik; kişi eşleştirmesi zorlaşabilir.`, link: "banka" });
  const dup = await q(
    `SELECT COUNT(*) n FROM (SELECT p.unit_id FROM payments p
       JOIN apartments a ON a.id = p.unit_id JOIN monthly_dues d ON d.id = p.due_id
       GROUP BY p.unit_id, p.due_id
       HAVING COUNT(*) > 1 AND SUM(p.amount) > MAX(CASE WHEN a.type = 'DUKKAN' THEN d.amount_dukkan ELSE d.amount_daire END))`
  );
  const dupBank = await q("SELECT COUNT(*) n FROM (SELECT date, amount FROM bank_transactions WHERE status='BEKLIYOR' GROUP BY date, amount HAVING COUNT(*) > 1)");
  if (dup || dupBank) out.push({ seviye: "UYARI", metin: "Aynı kişi aynı dönem için iki kez ödeme yapmış olabilir; ödeme ve banka kayıtlarını kontrol edin.", link: dup ? "aidat" : "banka" });
  const noDoc = await q("SELECT COUNT(*) n FROM expenses WHERE document_id IS NULL");
  if (noDoc) out.push({ seviye: "BILGI", metin: `${noDoc} gider kaydında fatura/fiş belgesi eksik.`, link: "giderler" });
  const noRec = await q("SELECT COUNT(*) n FROM payments p WHERE NOT EXISTS (SELECT 1 FROM receipts r WHERE r.payment_id = p.id)");
  if (noRec) out.push({ seviye: "UYARI", metin: `${noRec} ödeme için makbuz kesilmedi.`, link: "makbuzlar" });
  const unsent = await q("SELECT COUNT(*) n FROM decisions WHERE whatsapp_sent = 0");
  if (unsent) out.push({ seviye: "BILGI", metin: `${unsent} karar için WhatsApp duyurusu gönderilmedi.`, link: "kararlar" });
  const notary = await q("SELECT COUNT(*) n FROM decisions WHERE notary_required = 1");
  if (notary) out.push({ seviye: "HUKUKI", metin: `${notary} karar için noter işlemi gerekebilir.`, link: "kararlar" });
  const quorum = await q(
    `SELECT COUNT(*) n FROM decisions d WHERE
       (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id AND v.vote <> 'KATILMADI') * 2 <= (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id)
    OR (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id AND v.vote = 'KABUL') * 2 <= (SELECT COUNT(*) FROM decision_votes v WHERE v.decision_id = d.id AND v.vote <> 'KATILMADI')`
  );
  if (quorum) out.push({ seviye: "HUKUKI", metin: `${quorum} kararda toplantı veya karar yeter sayısı eksik olabilir.`, link: "kararlar" });
  out.push({ seviye: "HUKUKI", metin: "KVKK: Toplu WhatsApp mesajlarında kişisel borç bilgisi paylaşmayın; borç bildirimi yalnızca kişiye özel gönderilir.", link: "whatsapp" });
  const rank = { KRITIK: 0, UYARI: 1, HUKUKI: 2, BILGI: 3 };
  return out.sort((a, b) => rank[a.seviye] - rank[b.seviye]);
}

/** Bir ödeme için otomatik numaralı makbuz keser (varsa mevcut olanı döner). */
export async function createReceipt(db: D1Database, paymentId: number): Promise<number> {
  const existing = await db.prepare("SELECT id FROM receipts WHERE payment_id = ?").bind(paymentId).first<{ id: number }>();
  if (existing) return existing.id;
  const p = await db.prepare(
    `SELECT p.*, (SELECT name FROM residents WHERE unit_id = p.unit_id AND active = 1 ORDER BY is_owner DESC, id LIMIT 1) AS payer
     FROM payments p WHERE p.id = ?`
  ).bind(paymentId).first<{ id: number; unit_id: number; amount: number; date: string; method: string; description: string | null; payer: string | null }>();
  if (!p) throw new Error("Ödeme bulunamadı");
  const s = await settings(db);
  // Sayaç artırma ve makbuz ekleme tek atomik grupta
  const year = p.date.slice(0, 4);
  const res = await db.batch([
    db.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'makbuz_sayac'"),
    db.prepare(
      `INSERT INTO receipts (number, payment_id, unit_id, date, payer_name, amount, method, description, manager_name)
       VALUES ('MKB-' || ? || '-' || printf('%04d', (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'makbuz_sayac')), ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    ).bind(year, p.id, p.unit_id, p.date, p.payer ?? "-", p.amount, p.method, p.description, s.yonetici_adi ?? "Yönetici"),
  ]);
  return (res[1].results[0] as { id: number }).id;
}
