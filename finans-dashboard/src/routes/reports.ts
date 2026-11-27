// /api/raporlar — standart finans raporları
// Her rapor { baslik, kolonlar, satirlar, toplam } döner.
// ?format=csv → Excel ile açılan CSV indirir. PDF arayüzde yazdırma ile alınır.
import { Hono } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { buildWhere, resolveRange } from "../lib/filters";
import { buildProjection, loadAccountBalances } from "../lib/finance";
import { taxDeadlines } from "../lib/tax";
import { csvResponse } from "../lib/http";
import { addDays, loadRates, round2, todayTR, toCSV, toTRY } from "../lib/util";
import { CHEQUE_STATUS } from "./cheques";
import { ORDER_STATUS } from "./orders";

type Cell = string | number | null;
interface Column { ad: string; tip?: "para" | "sayi" | "tarih" | "yuzde" }
interface Report { baslik: string; aciklama?: string; kolonlar: Column[]; satirlar: Cell[][]; toplam?: Cell[] }
type Builder = (db: D1Database, q: Record<string, string>) => Promise<Report>;

const sumCol = (rows: Cell[][], i: number) => round2(rows.reduce((s, r) => s + (typeof r[i] === "number" ? (r[i] as number) : 0), 0));

const METHOD_LABEL: Record<string, string> = { NAKIT: "Nakit", HAVALE: "Havale", EFT: "EFT", FAST: "FAST", POS: "POS", KREDI_KARTI: "Kredi Kartı", CEK: "Çek", SENET: "Senet", DIGER: "Diğer" };

const TX_JOINS = `LEFT JOIN accounts a ON a.id = t.account_id
  LEFT JOIN contacts c ON c.id = t.contact_id
  LEFT JOIN categories cat ON cat.id = t.category_id
  LEFT JOIN exchange_rates r ON r.currency = t.currency`;

/** Tahsilat ve ödeme raporlarının ortak gövdesi */
function flowReport(direction: "GELIR" | "GIDER"): Builder {
  return async (db, q) => {
    const range = resolveRange(q, 30);
    const { where, binds } = buildWhere({ ...q, bas: range.bas, bit: range.bit }, "t", ["cari", "banka", "proje", "sube", "personel", "kategori", "durum", "yontem"]);
    const { results } = await db.prepare(
      `SELECT t.date, c.name AS cari, cat.name AS kategori, t.method, a.name AS hesap, t.description, t.status,
              t.amount * COALESCE(r.rate,1) AS tutar
       FROM transactions t ${TX_JOINS} ${where} AND t.direction = ? AND t.status <> 'IPTAL'
         AND t.counter_account_id IS NULL
       ORDER BY t.date`
    ).bind(...binds, direction).all<Record<string, string | number>>();
    const today = todayTR();
    const rows: Cell[][] = results.map((x) => [
      x.date as string, x.cari as string, x.kategori as string, METHOD_LABEL[x.method as string] ?? x.method,
      x.hesap as string, x.description as string,
      x.status === "GERCEKLESTI" ? "Gerçekleşti" : (x.date as string) < today ? "Gecikmiş" : "Bekliyor",
      round2(x.tutar as number),
    ]);
    const done = rows.filter((r) => r[6] === "Gerçekleşti");
    const late = rows.filter((r) => r[6] === "Gecikmiş");
    return {
      baslik: direction === "GELIR" ? "Tahsilat Raporu" : "Ödeme Raporu",
      aciklama: `${range.bas} – ${range.bit} · Gerçekleşen: ${sumCol(done, 7).toLocaleString("tr-TR")} TL · Geciken: ${sumCol(late, 7).toLocaleString("tr-TR")} TL · Performans: %${rows.length ? Math.round((done.length / rows.length) * 100) : 0} zamanında`,
      kolonlar: [{ ad: "Tarih", tip: "tarih" }, { ad: "Cari" }, { ad: "Kategori" }, { ad: "Yöntem" }, { ad: "Hesap" }, { ad: "Açıklama" }, { ad: "Durum" }, { ad: "Tutar (TL)", tip: "para" }],
      satirlar: rows,
      toplam: ["TOPLAM", null, null, null, null, null, null, sumCol(rows, 7)],
    };
  };
}

const REPORTS: Record<string, { ad: string; builder: Builder }> = {
  "nakit-akis": {
    ad: "Nakit Akış Raporu",
    builder: async (db, q) => {
      const p = await buildProjection(db, Math.min(365, +(q.gun ?? 90)));
      const rows: Cell[][] = p.series.map((d) => [d.date, d.holiday ?? (d.weekend ? "Hafta sonu" : ""), d.inflow, d.outflow, round2(d.inflow - d.outflow), d.balance]);
      return {
        baslik: `Nakit Akış Raporu (${p.days} gün)`,
        aciklama: `Başlangıç nakit: ${p.startBalance.toLocaleString("tr-TR")} TL · En düşük: ${p.minBalance.toLocaleString("tr-TR")} TL (${p.minDate})${p.firstNegativeDate ? ` · Nakit açığı: ${p.firstNegativeDate}` : ""}`,
        kolonlar: [{ ad: "Tarih", tip: "tarih" }, { ad: "Not" }, { ad: "Giriş", tip: "para" }, { ad: "Çıkış", tip: "para" }, { ad: "Net", tip: "para" }, { ad: "Gün Sonu Bakiye", tip: "para" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, sumCol(rows, 2), sumCol(rows, 3), sumCol(rows, 4), p.endBalance],
      };
    },
  },
  "gelir-gider": {
    ad: "Gelir Gider Raporu",
    builder: async (db, q) => {
      const range = resolveRange(q, 365);
      const { where, binds } = buildWhere({ ...q, bas: range.bas, bit: range.bit }, "t", ["proje", "sube", "cari", "banka"]);
      const byCat = q.kirilim === "kategori";
      const { results } = await db.prepare(
        `SELECT ${byCat ? "COALESCE(cat.name,'Diğer')" : "strftime('%Y-%m', t.date)"} AS k,
                SUM(CASE WHEN t.direction='GELIR' THEN t.amount * COALESCE(r.rate,1) ELSE 0 END) AS gelir,
                SUM(CASE WHEN t.direction='GIDER' THEN t.amount * COALESCE(r.rate,1) ELSE 0 END) AS gider
         FROM transactions t ${TX_JOINS} ${where} AND t.status = 'GERCEKLESTI' AND t.counter_account_id IS NULL
         GROUP BY k ORDER BY ${byCat ? "gider DESC, gelir DESC" : "k"}`
      ).bind(...binds).all<{ k: string; gelir: number; gider: number }>();
      const rows: Cell[][] = results.map((x) => [x.k, round2(x.gelir), round2(x.gider), round2(x.gelir - x.gider)]);
      return {
        baslik: "Gelir Gider Raporu",
        aciklama: `${range.bas} – ${range.bit} · Gerçekleşen hareketler (virman ve kart ödemeleri hariç)`,
        kolonlar: [{ ad: byCat ? "Kategori" : "Ay" }, { ad: "Gelir", tip: "para" }, { ad: "Gider", tip: "para" }, { ad: "Fark", tip: "para" }],
        satirlar: rows,
        toplam: ["TOPLAM", sumCol(rows, 1), sumCol(rows, 2), sumCol(rows, 3)],
      };
    },
  },
  "borc-alacak": {
    ad: "Borç Alacak Raporu",
    builder: async (db) => {
      const today = todayTR();
      const { results } = await db.prepare(
        `SELECT c.name, c.kind,
           COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.contact_id=c.id AND t.direction='GELIR' AND t.status='BEKLIYOR' AND t.forecast=0),0) AS alacak,
           COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.contact_id=c.id AND t.direction='GELIR' AND t.status='BEKLIYOR' AND t.date < ?1),0) AS geciken,
           COALESCE((SELECT SUM(q.amount) FROM cheques q WHERE q.contact_id=c.id AND q.type='ALINAN' AND q.status IN ('PORTFOYDE','BANKADA_TAHSILDE')),0) AS cek_alacak,
           COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.contact_id=c.id AND t.direction='GIDER' AND t.status='BEKLIYOR' AND t.forecast=0),0) AS borc,
           COALESCE((SELECT SUM(q.amount) FROM cheques q WHERE q.contact_id=c.id AND q.type='VERILEN' AND q.status='PORTFOYDE'),0) AS cek_borc
         FROM contacts c WHERE c.active = 1 ORDER BY c.kind, c.name`
      ).bind(today).all<{ name: string; kind: string; alacak: number; geciken: number; cek_alacak: number; borc: number; cek_borc: number }>();
      const rows: Cell[][] = results
        .filter((x) => x.alacak || x.cek_alacak || x.borc || x.cek_borc)
        .map((x) => [x.name, x.kind === "MUSTERI" ? "Müşteri" : x.kind === "TEDARIKCI" ? "Tedarikçi" : "Her ikisi", round2(x.alacak), round2(x.geciken), round2(x.cek_alacak), round2(x.borc), round2(x.cek_borc), round2(x.alacak + x.cek_alacak - x.borc - x.cek_borc)]);
      return {
        baslik: "Borç Alacak Raporu",
        aciklama: "Kesinleşmiş açık bakiyeler (bütçe tahminleri hariç)",
        kolonlar: [{ ad: "Cari" }, { ad: "Tür" }, { ad: "Alacak", tip: "para" }, { ad: "Geciken", tip: "para" }, { ad: "Çek Alacağı", tip: "para" }, { ad: "Borç", tip: "para" }, { ad: "Verilen Çek", tip: "para" }, { ad: "Net", tip: "para" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, sumCol(rows, 2), sumCol(rows, 3), sumCol(rows, 4), sumCol(rows, 5), sumCol(rows, 6), sumCol(rows, 7)],
      };
    },
  },
  "banka-hareketleri": {
    ad: "Banka Hareketleri",
    builder: async (db, q) => {
      const range = resolveRange(q, 30);
      const rates = await loadRates(db);
      const accounts = await loadAccountBalances(db, rates);
      const { where, binds } = buildWhere({ ...q, bas: range.bas, bit: range.bit }, "t", ["banka", "cari", "proje", "sube"]);
      const { results } = await db.prepare(
        `SELECT t.date, a.name AS hesap, a.type, c.name AS cari, t.description, t.method, t.direction, t.amount, t.currency, t.counter_account_id, ca.name AS karsi
         FROM transactions t ${TX_JOINS} LEFT JOIN accounts ca ON ca.id = t.counter_account_id
         ${where} AND t.status = 'GERCEKLESTI' AND a.type IN ('BANKA','POS')
         ORDER BY t.date, t.id`
      ).bind(...binds).all<{ date: string; hesap: string; cari: string | null; description: string | null; method: string; direction: string; amount: number; currency: string; karsi: string | null }>();
      const rows: Cell[][] = results.map((x) => [
        x.date, x.hesap, x.cari ?? x.karsi ?? "", x.description ?? "", METHOD_LABEL[x.method] ?? x.method, x.currency,
        x.direction === "GELIR" ? round2(x.amount) : null, x.direction === "GIDER" ? round2(x.amount) : null,
      ]);
      const bal = accounts.filter((a) => a.type === "BANKA" || a.type === "POS").map((a) => `${a.name}: ${a.balance.toLocaleString("tr-TR")} ${a.currency}`).join(" · ");
      return {
        baslik: "Banka Hareketleri",
        aciklama: `${range.bas} – ${range.bit} · Güncel bakiyeler: ${bal}`,
        kolonlar: [{ ad: "Tarih", tip: "tarih" }, { ad: "Hesap" }, { ad: "Cari / Karşı Hesap" }, { ad: "Açıklama" }, { ad: "Yöntem" }, { ad: "Döviz" }, { ad: "Giriş", tip: "para" }, { ad: "Çıkış", tip: "para" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, null, null, null, null, sumCol(rows, 6), sumCol(rows, 7)],
      };
    },
  },
  tahsilat: { ad: "Tahsilat Raporu", builder: flowReport("GELIR") },
  odeme: { ad: "Ödeme Raporu", builder: flowReport("GIDER") },
  cek: {
    ad: "Çek / Senet Raporu",
    builder: async (db, q) => {
      const range = resolveRange(q, 3650);
      const parts = ["q.due_date BETWEEN ? AND ?"];
      const binds: (string | number)[] = [q.bas ? range.bas : "1900-01-01", q.bit ? range.bit : "2999-12-31"];
      if (q.tur) { parts.push("q.type = ?"); binds.push(q.tur); }
      if (q.cari) { parts.push("q.contact_id = ?"); binds.push(+q.cari); }
      const { results } = await db.prepare(
        `SELECT q.due_date, q.kind, q.type, q.serial_no, c.name AS cari, q.bank_name, q.status, q.amount, q.currency
         FROM cheques q LEFT JOIN contacts c ON c.id = q.contact_id WHERE ${parts.join(" AND ")} ORDER BY q.due_date`
      ).bind(...binds).all<Record<string, string | number>>();
      const rows: Cell[][] = results.map((x) => [x.due_date as string, x.kind === "SENET" ? "Senet" : "Çek", x.type === "ALINAN" ? "Alınan" : "Verilen", x.serial_no as string, x.cari as string, x.bank_name as string, CHEQUE_STATUS[x.status as string] ?? (x.status as string), round2(x.amount as number), x.currency as string]);
      return {
        baslik: "Çek / Senet Raporu",
        kolonlar: [{ ad: "Vade", tip: "tarih" }, { ad: "Cins" }, { ad: "Tür" }, { ad: "Seri No" }, { ad: "Cari" }, { ad: "Banka" }, { ad: "Durum" }, { ad: "Tutar", tip: "para" }, { ad: "Döviz" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, null, null, null, null, null, sumCol(rows, 7), null],
      };
    },
  },
  siparis: {
    ad: "Sipariş Raporu",
    builder: async (db, q) => {
      const { where, binds } = buildWhere(q, "o", ["cari", "proje", "sube", "personel", "durum"], "order_date");
      const { results } = await db.prepare(
        `SELECT o.order_no, o.order_date, o.type, c.name AS cari, o.status, o.delivery_date, o.expected_cash_date, o.amount, o.cost
         FROM orders o LEFT JOIN contacts c ON c.id = o.contact_id ${where} ORDER BY o.order_date DESC`
      ).bind(...binds).all<Record<string, string | number>>();
      const rows: Cell[][] = results.map((x) => {
        const kar = x.type === "ALINAN" ? round2((x.amount as number) - (x.cost as number)) : null;
        return [x.order_no as string, x.order_date as string, x.type === "ALINAN" ? "Alınan" : "Verilen", x.cari as string, ORDER_STATUS[x.status as string] ?? (x.status as string), x.delivery_date as string, x.expected_cash_date as string, round2(x.amount as number), kar, kar !== null && x.amount ? round2((kar / (x.amount as number)) * 100) : null];
      });
      return {
        baslik: "Sipariş Raporu",
        kolonlar: [{ ad: "Sipariş No" }, { ad: "Tarih", tip: "tarih" }, { ad: "Tür" }, { ad: "Cari" }, { ad: "Durum" }, { ad: "Teslim", tip: "tarih" }, { ad: "Tahmini Nakit", tip: "tarih" }, { ad: "Tutar", tip: "para" }, { ad: "Kâr", tip: "para" }, { ad: "Marj %", tip: "yuzde" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, null, null, null, null, null, sumCol(rows, 7), sumCol(rows, 8), null],
      };
    },
  },
  satis: {
    ad: "Satış Raporu",
    builder: async (db, q) => {
      const range = resolveRange(q, 30);
      const { where, binds } = buildWhere({ ...q, bas: range.bas, bit: range.bit }, "s", ["cari", "proje", "sube", "personel", "urun"]);
      const { results } = await db.prepare(
        `SELECT s.date, s.invoice_no, c.name AS cari, c.region, p.name AS urun, e.name AS temsilci, s.qty, s.amount, s.cost, s.vat_rate
         FROM sales s LEFT JOIN contacts c ON c.id = s.contact_id LEFT JOIN products p ON p.id = s.product_id LEFT JOIN employees e ON e.id = s.employee_id
         ${where} ORDER BY s.date`
      ).bind(...binds).all<Record<string, string | number>>();
      const rows: Cell[][] = results.map((x) => {
        const kar = round2((x.amount as number) - (x.cost as number));
        return [x.date as string, x.invoice_no as string, x.cari as string, x.region as string, x.urun as string, x.temsilci as string, x.qty as number, round2(x.amount as number), round2(((x.amount as number) * (x.vat_rate as number)) / 100), kar, x.amount ? round2((kar / (x.amount as number)) * 100) : 0];
      });
      return {
        baslik: "Satış Raporu",
        aciklama: `${range.bas} – ${range.bit} · Tutarlar KDV hariç`,
        kolonlar: [{ ad: "Tarih", tip: "tarih" }, { ad: "Fatura No" }, { ad: "Müşteri" }, { ad: "Bölge" }, { ad: "Ürün" }, { ad: "Temsilci" }, { ad: "Miktar", tip: "sayi" }, { ad: "Net Satış", tip: "para" }, { ad: "KDV", tip: "para" }, { ad: "Brüt Kâr", tip: "para" }, { ad: "Marj %", tip: "yuzde" }],
        satirlar: rows,
        toplam: ["TOPLAM", null, null, null, null, null, sumCol(rows, 6), sumCol(rows, 7), sumCol(rows, 8), sumCol(rows, 9), null],
      };
    },
  },
  kdv: {
    ad: "KDV Raporu",
    builder: async (db, q) => {
      const range = resolveRange({ ...q, bas: q.bas ?? addDays(todayTR(), -365).slice(0, 8) + "01" }, 365);
      // Hesaplanan KDV: satışlar (KDV hariç tutar × oran)
      const { results: out } = await db.prepare(
        `SELECT strftime('%Y-%m', date) AS ay, SUM(amount * vat_rate / 100.0) AS kdv, SUM(amount) AS matrah
         FROM sales WHERE date BETWEEN ? AND ? GROUP BY ay`
      ).bind(range.bas, range.bit).all<{ ay: string; kdv: number; matrah: number }>();
      // İndirilecek KDV: KDV'li gider kategorilerindeki gerçekleşen ödemeler (KDV dahil tutardan ayrıştırılır)
      const { results: inp } = await db.prepare(
        `SELECT strftime('%Y-%m', t.date) AS ay, SUM(t.amount * COALESCE(r.rate,1) * t.vat_rate / (100.0 + t.vat_rate)) AS kdv
         FROM transactions t JOIN categories cat ON cat.id = t.category_id AND cat.has_vat = 1
         LEFT JOIN exchange_rates r ON r.currency = t.currency
         WHERE t.direction = 'GIDER' AND t.status = 'GERCEKLESTI' AND t.date BETWEEN ? AND ?
         GROUP BY ay`
      ).bind(range.bas, range.bit).all<{ ay: string; kdv: number }>();
      const months = [...new Set([...out.map((x) => x.ay), ...inp.map((x) => x.ay)])].sort();
      let carry = 0;
      const rows: Cell[][] = months.map((m) => {
        const h = out.find((x) => x.ay === m)?.kdv ?? 0;
        const i = inp.find((x) => x.ay === m)?.kdv ?? 0;
        const net = h - i - carry;
        const pay = Math.max(0, net);
        carry = Math.max(0, -net);
        return [m, round2(out.find((x) => x.ay === m)?.matrah ?? 0), round2(h), round2(i), round2(pay), round2(carry)];
      });
      return {
        baslik: "KDV Raporu",
        aciklama: "Tahmini hesaplama: satış faturaları (hesaplanan) ve KDV'li gider ödemeleri (indirilecek). Beyanname için mali müşavir kayıtları esastır.",
        kolonlar: [{ ad: "Dönem" }, { ad: "Satış Matrahı", tip: "para" }, { ad: "Hesaplanan KDV", tip: "para" }, { ad: "İndirilecek KDV", tip: "para" }, { ad: "Ödenecek KDV", tip: "para" }, { ad: "Devreden KDV", tip: "para" }],
        satirlar: rows,
        toplam: ["TOPLAM", sumCol(rows, 1), sumCol(rows, 2), sumCol(rows, 3), sumCol(rows, 4), null],
      };
    },
  },
  "vergi-takvimi": {
    ad: "Vergi Takvimi",
    builder: async (db, q) => {
      const today = todayTR();
      const list = await taxDeadlines(db, q.bas ?? today, q.bit ?? addDays(today, 365));
      const rates = await loadRates(db);
      const { results: planned } = await db.prepare(
        `SELECT cat.code, strftime('%Y-%m', t.date) AS ay, SUM(t.amount) AS s, t.currency FROM transactions t JOIN categories cat ON cat.id = t.category_id
         WHERE t.status = 'BEKLIYOR' AND cat.code IN ('KDV','MUHTASAR','SGK','KURUMLAR') GROUP BY cat.code, ay`
      ).all<{ code: string; ay: string; s: number; currency: string }>();
      const rows: Cell[][] = list.map((t) => {
        const p = planned.find((x) => x.code === t.kategori && x.ay === t.tarih.slice(0, 7));
        return [t.tarih, t.ad, t.kaydirildi ? `${t.asilTarih} tatil/hafta sonu → kaydırıldı` : "", t.not, p ? round2(toTRY(p.s, p.currency, rates)) : null];
      });
      return {
        baslik: "Vergi Takvimi",
        aciklama: "Son günler resmi tatil ve hafta sonları dikkate alınarak hesaplanmıştır (VUK m.18).",
        kolonlar: [{ ad: "Son Gün", tip: "tarih" }, { ad: "Yükümlülük" }, { ad: "Kaydırma" }, { ad: "Not" }, { ad: "Planlanan Ödeme", tip: "para" }],
        satirlar: rows,
      };
    },
  },
};

const r = new Hono<AppContext>();
r.use("*", requirePerm("read:finance"));

r.get("/", (c) => c.json(Object.entries(REPORTS).map(([id, x]) => ({ id, ad: x.ad }))));

r.get("/:id", async (c) => {
  const def = REPORTS[c.req.param("id")];
  if (!def) return c.json({ hata: "Rapor bulunamadı" }, 404);
  const report = await def.builder(c.env.FINDB, c.req.query());
  if (c.req.query("format") === "csv") {
    const rows = report.toplam ? [...report.satirlar, report.toplam] : report.satirlar;
    return csvResponse(`${c.req.param("id")}-${todayTR()}`, toCSV(report.kolonlar.map((k) => k.ad), rows));
  }
  return c.json(report);
});

export default r;
