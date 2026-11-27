// /api/entegrasyon — Excel/CSV, banka ekstresi, ERP, Google Sheets, e-Fatura içe aktarımı
import { Hono, type Context } from "hono";
import type { AppContext } from "../types";
import { requirePerm } from "../lib/auth";
import { audit } from "../lib/audit";
import { body, changed, csvResponse } from "../lib/http";
import { ADAPTERS, invoiceDueDate, parseUbl, parseWithAdapter, type ParsedRow } from "../lib/importers";
import { loadSettings } from "../lib/finance";
import { todayTR, toCSV } from "../lib/util";

const r = new Hono<AppContext>();
r.use("*", requirePerm("import"));

r.get("/adaptorler", (c) => c.json(ADAPTERS));

/** Genel şablon: kullanıcı Excel'de doldurup CSV olarak kaydeder. */
r.get("/sablon", () =>
  csvResponse("finans-aktarim-sablonu", toCSV(
    ["Tarih", "Tutar", "Yön", "Açıklama", "Cari", "Kategori", "Yöntem", "Vade", "Döviz"],
    [
      ["15.11.2026", "125000,00", "GELIR", "Fatura tahsilatı", "Yıldız İnşaat Ltd. Şti.", "SATIS", "EFT", "", "TRY"],
      ["20.11.2026", "48500,50", "GIDER", "Hammadde faturası", "Demir Çelik Tedarik A.Ş.", "TEDARIKCI", "HAVALE", "20.12.2026", "TRY"],
    ]
  ))
);

/** Cari adı / kodu ile eşleştirir, yoksa yeni cari açar. */
async function resolveContact(db: D1Database, cache: Map<string, number>, row: ParsedRow, kind: string): Promise<number | null> {
  const key = (row.contactCode || row.contact || "").toLocaleLowerCase("tr-TR").trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key)!;
  let found = await db.prepare("SELECT id FROM contacts WHERE lower(external_code) = ? OR lower(name) = ? LIMIT 1").bind(key, key).first<{ id: number }>();
  if (!found && row.contact) {
    found = await db.prepare("INSERT INTO contacts (name, kind, external_code) VALUES (?, ?, ?) RETURNING id")
      .bind(row.contact, kind, row.contactCode).first<{ id: number }>();
  }
  if (found) cache.set(key, found.id);
  return found?.id ?? null;
}

async function importRows(c: Context<AppContext>, adapterId: string, csv: string, accountId: number | null, preview: boolean) {
  const adapter = ADAPTERS.find((a) => a.id === adapterId);
  if (!adapter) return c.json({ hata: "Bilinmeyen aktarım türü" }, 400);
  const parsed = parseWithAdapter(adapter, csv);
  const valid = parsed.satirlar.filter((x) => !x.hata);
  if (preview) {
    return c.json({ kolonlar: parsed.kolonlar, toplam: parsed.satirlar.length, gecerli: valid.length, hatali: parsed.satirlar.filter((x) => x.hata).slice(0, 50), ornek: valid.slice(0, 50) });
  }
  const db = c.env.FINDB;
  const cats = new Map((await db.prepare("SELECT id, code, name FROM categories").all<{ id: number; code: string; name: string }>()).results
    .flatMap((x) => [[x.code.toLowerCase(), x.id], [x.name.toLocaleLowerCase("tr-TR"), x.id]] as [string, number][]));
  const contactCache = new Map<string, number>();
  let added = 0;
  let skipped = 0;
  for (const row of valid) {
    // Aynı tarih + tutar + yön + belge/açıklama varsa tekrar ekleme (mükerrer koruması)
    const dup = await db.prepare(
      "SELECT 1 FROM transactions WHERE date = ? AND amount = ? AND direction = ? AND COALESCE(document_no, description) = ? LIMIT 1"
    ).bind(row.date, row.amount, row.direction, row.documentNo ?? row.description).first();
    if (dup) { skipped++; continue; }
    const kind = adapter.mode === "cari_tedarikci" || row.direction === "GIDER" ? "TEDARIKCI" : "MUSTERI";
    const contactId = await resolveContact(db, contactCache, row, kind);
    const catId = row.category ? cats.get(row.category.toLocaleLowerCase("tr-TR")) ?? null : null;
    await db.prepare(
      `INSERT INTO transactions (direction, status, date, amount, currency, method, account_id, contact_id, category_id, document_no, description, source, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(row.direction, row.status, row.date, row.amount, row.currency, row.method, accountId, contactId, catId,
      row.documentNo, row.description, adapter.kaynak.toUpperCase(), c.get("user").id).run();
    added++;
  }
  await audit(c, "ICE_AKTAR", "transaction", null, { kaynak: adapter.ad, eklenen: added, mukerrer: skipped, hatali: parsed.satirlar.length - valid.length });
  changed(c, "islem");
  return c.json({ eklenen: added, mukerrerAtlandi: skipped, hatali: parsed.satirlar.length - valid.length });
}

r.post("/aktar", async (c) => {
  const b = await body<{ adaptor?: string; icerik?: string; hesap_id?: number; onizleme?: boolean }>(c);
  if (!b.icerik) return c.json({ hata: "Dosya içeriği boş." }, 400);
  return importRows(c, b.adaptor ?? "genel", b.icerik, b.hesap_id ?? null, !!b.onizleme);
});

/** Google Sheets: Dosya > Paylaş > Web'de yayınla > CSV bağlantısı */
r.post("/google-sheets", async (c) => {
  const b = await body<{ url?: string; adaptor?: string; hesap_id?: number; onizleme?: boolean }>(c);
  let url = b.url ?? "";
  // Normal paylaşım linkini CSV dışa aktarım linkine çevir
  const m = url.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  if (m && !/output=csv|format=csv/.test(url)) url = `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv`;
  if (!/^https:\/\/docs\.google\.com\//.test(url)) return c.json({ hata: "Geçerli bir Google Sheets bağlantısı girin." }, 400);
  const res = await fetch(url);
  if (!res.ok) return c.json({ hata: `Tablo okunamadı (${res.status}). Tablonun "Web'de yayınla" ile paylaşıldığından emin olun.` }, 400);
  return importRows(c, b.adaptor ?? "genel", await res.text(), b.hesap_id ?? null, !!b.onizleme);
});

/** e-Fatura / e-Arşiv (UBL-TR) ve e-İrsaliye XML içe aktarımı */
r.post("/efatura", async (c) => {
  const { xml, onizleme } = await body<{ xml?: string; onizleme?: boolean }>(c);
  if (!xml || !xml.includes("<")) return c.json({ hata: "XML içeriği boş." }, 400);
  const doc = parseUbl(xml);
  if (onizleme) return c.json(doc);
  const db = c.env.FINDB;
  const settings = await loadSettings(db);

  if (doc.tur === "IRSALIYE") {
    // Sipariş referansı eşleşirse sipariş "teslim edildi" olur
    const upd = doc.siparisNo
      ? await db.prepare("UPDATE orders SET status = 'TESLIM_EDILDI', delivery_date = ? WHERE order_no = ? AND status IN ('ACIK','TESLIM_BEKLIYOR') RETURNING id").bind(doc.tarih ?? todayTR(), doc.siparisNo).first<{ id: number }>()
      : null;
    await audit(c, "ICE_AKTAR", "e-irsaliye", upd?.id ?? null, doc);
    changed(c, "siparis");
    return c.json({ belge: doc, siparisGuncellendi: !!upd });
  }

  // Satıcı VKN bizim VKN'mizse satış faturası (alacak), değilse alış faturası (borç)
  const isSale = !!settings.sirket_vkn && doc.saticiVkn === settings.sirket_vkn;
  const partyName = isSale ? doc.aliciAd : doc.saticiAd;
  const partyVkn = isSale ? doc.aliciVkn : doc.saticiVkn;
  let contact = partyVkn ? await db.prepare("SELECT id, payment_term FROM contacts WHERE tax_no = ?").bind(partyVkn).first<{ id: number; payment_term: number }>() : null;
  if (!contact && partyName) {
    contact = await db.prepare("INSERT INTO contacts (name, kind, tax_no) VALUES (?, ?, ?) RETURNING id, payment_term")
      .bind(partyName, isSale ? "MUSTERI" : "TEDARIKCI", partyVkn).first<{ id: number; payment_term: number }>();
  }
  const exists = doc.belgeNo ? await db.prepare("SELECT id FROM transactions WHERE document_no = ?").bind(doc.belgeNo).first() : null;
  if (exists) return c.json({ hata: `${doc.belgeNo} numaralı fatura zaten kayıtlı.` }, 409);
  const vatRate = doc.tutar - doc.kdv > 0 ? Math.round((doc.kdv / (doc.tutar - doc.kdv)) * 100) : 20;
  const row = await db.prepare(
    `INSERT INTO transactions (direction, status, date, amount, currency, vat_rate, method, contact_id, category_id, document_no, description, source, created_by)
     VALUES (?, 'BEKLIYOR', ?, ?, ?, ?, 'HAVALE', ?, (SELECT id FROM categories WHERE code = ?), ?, ?, ?, ?) RETURNING id`
  ).bind(
    isSale ? "GELIR" : "GIDER", invoiceDueDate(doc, contact?.payment_term ?? 30), doc.tutar, doc.doviz, vatRate,
    contact?.id ?? null, isSale ? "SATIS" : "TEDARIKCI", doc.belgeNo,
    `${doc.profil === "EARSIVFATURA" ? "e-Arşiv" : "e-Fatura"} ${doc.belgeNo ?? ""} · ${partyName ?? ""}`, doc.profil === "EARSIVFATURA" ? "EARSIV" : "EFATURA", c.get("user").id
  ).first<{ id: number }>();
  await audit(c, "ICE_AKTAR", "e-fatura", row?.id ?? null, doc);
  changed(c, "islem");
  return c.json({ belge: doc, islemId: row?.id, yon: isSale ? "Satış faturası → bekleyen tahsilat" : "Alış faturası → bekleyen ödeme" });
});

export default r;
