// ═══════════════════════════════════════════════════════════════════
// Entegrasyon katmanı: dış kaynaklardan veri içe aktarma
//
// Mimari: Her kaynak bir "Adapter"dır. Adapter, dosyadaki kolon adlarını
// standart alanlara eşler ve satırın yönünü (gelir/gider) belirler.
// Yeni bir ERP eklemek = ADAPTERS listesine bir kayıt eklemek.
//
// Desteklenen kaynaklar:
//  * Genel Excel/CSV şablonu, banka hesap hareketi (ekstre)
//  * Logo, Mikro, Netsis, ETA, Nebim, Paraşüt cari hesap ekstreleri
//  * Google Sheets ("Web'de yayınla → CSV" bağlantısı)
//  * e-Fatura / e-Arşiv (UBL-TR XML), e-İrsaliye (DespatchAdvice XML)
// ═══════════════════════════════════════════════════════════════════
import { parseAmount, parseCSV, parseDate, todayTR, addDays } from "./util";

type Field = "tarih" | "vade" | "tutar" | "borc" | "alacak" | "yon" | "aciklama" | "cari" | "cari_kod" | "belge_no" | "kategori" | "yontem" | "doviz";

/**
 * mode:
 *  genel          → "Yön" kolonu (GELIR/GIDER) veya tutar işareti belirler
 *  banka          → Banka ekstresi: Alacak/+ = hesaba giriş, Borç/- = çıkış
 *  cari_musteri   → Müşteri ekstresi: Borç = kesilen fatura (bekleyen tahsilat), Alacak = tahsilat
 *  cari_tedarikci → Tedarikçi ekstresi: Alacak = gelen fatura (bekleyen ödeme), Borç = ödeme
 */
type Mode = "genel" | "banka" | "cari_musteri" | "cari_tedarikci";

export interface Adapter {
  id: string;
  ad: string;
  aciklama: string;
  mode: Mode;
  kaynak: string;
}

const SYNONYMS: Record<Field, string[]> = {
  tarih: ["tarih", "islem tarihi", "fis tarihi", "evrak tarihi", "belge tarihi", "fatura tarihi", "date", "valor"],
  vade: ["vade", "vade tarihi", "son odeme tarihi", "due date"],
  tutar: ["tutar", "islem tutari", "miktar", "amount", "toplam", "genel toplam"],
  borc: ["borc", "borc tutari", "cikan", "cikis"],
  alacak: ["alacak", "alacak tutari", "giren", "giris"],
  yon: ["yon", "tur", "islem turu", "tip", "gelir/gider"],
  aciklama: ["aciklama", "islem aciklamasi", "detay", "description", "not"],
  cari: ["cari", "cari adi", "cari unvan", "cari unvani", "unvan", "musteri", "tedarikci", "firma", "karsi taraf", "gonderen", "alici"],
  cari_kod: ["cari kod", "cari kodu", "hesap kodu"],
  belge_no: ["belge no", "evrak no", "fis no", "fatura no", "dekont no", "referans"],
  kategori: ["kategori", "gider turu", "masraf turu", "hesap"],
  yontem: ["yontem", "odeme sekli", "odeme yontemi", "kanal"],
  doviz: ["doviz", "para birimi", "currency", "doviz cinsi"],
};

export const ADAPTERS: Adapter[] = [
  { id: "genel", ad: "Genel Excel / CSV şablonu", kaynak: "Excel", mode: "genel", aciklama: "Kolonlar: Tarih; Tutar; Yön (GELIR/GIDER); Açıklama; Cari; Kategori; Yöntem; Vade" },
  { id: "banka", ad: "Banka hesap hareketleri", kaynak: "Banka", mode: "banka", aciklama: "İnternet şubesinden indirilen ekstre: Tarih; Açıklama; Tutar (veya Borç/Alacak); Bakiye" },
  { id: "logo_musteri", ad: "Logo — müşteri cari ekstresi", kaynak: "Logo", mode: "cari_musteri", aciklama: "Logo Tiger/Go cari hesap ekstresi (Excel'e aktar → CSV)" },
  { id: "logo_tedarikci", ad: "Logo — tedarikçi cari ekstresi", kaynak: "Logo", mode: "cari_tedarikci", aciklama: "Logo Tiger/Go satıcı cari ekstresi" },
  { id: "mikro_musteri", ad: "Mikro — müşteri cari föyü", kaynak: "Mikro", mode: "cari_musteri", aciklama: "Mikro cari hesap föyü (Excel çıktısı)" },
  { id: "mikro_tedarikci", ad: "Mikro — tedarikçi cari föyü", kaynak: "Mikro", mode: "cari_tedarikci", aciklama: "Mikro satıcı cari föyü" },
  { id: "netsis_musteri", ad: "Netsis — müşteri cari ekstresi", kaynak: "Netsis", mode: "cari_musteri", aciklama: "Netsis cari hareket raporu" },
  { id: "netsis_tedarikci", ad: "Netsis — tedarikçi cari ekstresi", kaynak: "Netsis", mode: "cari_tedarikci", aciklama: "Netsis satıcı cari hareket raporu" },
  { id: "eta_musteri", ad: "ETA — müşteri cari ekstresi", kaynak: "ETA", mode: "cari_musteri", aciklama: "ETA:SQL cari ekstre" },
  { id: "nebim_musteri", ad: "Nebim — müşteri cari ekstresi", kaynak: "Nebim", mode: "cari_musteri", aciklama: "Nebim V3 cari hesap hareketleri" },
  { id: "parasut_musteri", ad: "Paraşüt — müşteri hesap ekstresi", kaynak: "Paraşüt", mode: "cari_musteri", aciklama: "Paraşüt müşteri ekstresi (Excel)" },
  { id: "parasut_tedarikci", ad: "Paraşüt — tedarikçi hesap ekstresi", kaynak: "Paraşüt", mode: "cari_tedarikci", aciklama: "Paraşüt tedarikçi ekstresi (Excel)" },
];

/** Türkçe karakterleri sadeleştirir: "Açıklama" → "aciklama" */
function norm(s: string): string {
  return s.toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim();
}

export interface ParsedRow {
  satir: number;
  direction: "GELIR" | "GIDER";
  status: "GERCEKLESTI" | "BEKLIYOR";
  date: string;
  amount: number;
  currency: string;
  description: string;
  contact: string | null;
  contactCode: string | null;
  documentNo: string | null;
  category: string | null;
  method: string;
  hata?: string;
}

export function parseWithAdapter(adapter: Adapter, csv: string): { kolonlar: Record<string, string>; satirlar: ParsedRow[] } {
  const rows = parseCSV(csv);
  if (rows.length < 2) return { kolonlar: {}, satirlar: [] };
  const header = rows[0].map(norm);
  const idx: Partial<Record<Field, number>> = {};
  const matched: Record<string, string> = {};
  for (const [field, syns] of Object.entries(SYNONYMS) as [Field, string[]][]) {
    // Önce birebir, sonra "içerir" eşleşmesi
    let i = header.findIndex((h) => syns.includes(h));
    if (i < 0) i = header.findIndex((h) => syns.some((s) => h.startsWith(s)));
    if (i >= 0 && !Object.values(idx).includes(i)) { idx[field] = i; matched[field] = rows[0][i]; }
  }
  const today = todayTR();
  const get = (r: string[], f: Field) => (idx[f] !== undefined ? r[idx[f]!] ?? "" : "");

  const out: ParsedRow[] = rows.slice(1).map((r, n) => {
    const date = parseDate(get(r, "tarih"));
    const due = parseDate(get(r, "vade"));
    const borc = parseAmount(get(r, "borc"));
    const alacak = parseAmount(get(r, "alacak"));
    const tutar = parseAmount(get(r, "tutar"));
    let direction: "GELIR" | "GIDER" = "GELIR";
    let amount = 0;
    let status: ParsedRow["status"] = "GERCEKLESTI";
    let effDate = date ?? today;

    switch (adapter.mode) {
      case "genel": {
        const yon = norm(get(r, "yon"));
        amount = Math.abs(tutar || alacak || borc);
        direction = yon.startsWith("gid") || yon.startsWith("ode") || yon === "cikis" || tutar < 0 || (borc > 0 && !alacak) ? "GIDER" : "GELIR";
        if (due && due > today) { status = "BEKLIYOR"; effDate = due; }
        break;
      }
      case "banka":
        if (alacak || borc) { direction = alacak > 0 ? "GELIR" : "GIDER"; amount = alacak || borc; }
        else { direction = tutar < 0 ? "GIDER" : "GELIR"; amount = Math.abs(tutar); }
        break;
      case "cari_musteri":
        // Borç: müşteriye fatura kesildi → vade tarihinde tahsil edilecek
        if (borc > 0) { direction = "GELIR"; amount = borc; status = "BEKLIYOR"; effDate = due ?? date ?? today; }
        else { direction = "GELIR"; amount = alacak || Math.abs(tutar); }
        break;
      case "cari_tedarikci":
        // Alacak: tedarikçiden fatura geldi → vade tarihinde ödenecek
        if (alacak > 0) { direction = "GIDER"; amount = alacak; status = "BEKLIYOR"; effDate = due ?? date ?? today; }
        else { direction = "GIDER"; amount = borc || Math.abs(tutar); }
        break;
    }
    // Cari ekstrelerindeki fatura satırları: vadesi geçmişse de "bekliyor" kalır
    // (tahsil edildiği bilinmiyor); kullanıcı sonradan eşleştirir.
    const desc = get(r, "aciklama");
    const yontem = norm(get(r, "yontem")).toUpperCase().replace(/ /g, "_");
    const guessMethod = /FAST/i.test(desc) ? "FAST" : /EFT/i.test(desc) ? "EFT" : /HAVALE/i.test(desc) ? "HAVALE" : /POS/i.test(desc) ? "POS" : /CEK|ÇEK/i.test(desc) ? "CEK" : "HAVALE";
    const row: ParsedRow = {
      satir: n + 2,
      direction,
      status,
      date: effDate,
      amount: Math.round(amount * 100) / 100,
      currency: (get(r, "doviz") || "TRY").toUpperCase().replace("TL", "TRY"),
      description: desc || `${adapter.kaynak} aktarımı`,
      contact: get(r, "cari") || null,
      contactCode: get(r, "cari_kod") || null,
      documentNo: get(r, "belge_no") || null,
      category: get(r, "kategori") || null,
      method: ["NAKIT", "HAVALE", "EFT", "FAST", "POS", "KREDI_KARTI", "CEK", "SENET"].includes(yontem) ? yontem : guessMethod,
    };
    if (!date) row.hata = "Tarih okunamadı";
    else if (!row.amount) row.hata = "Tutar sıfır veya okunamadı";
    return row;
  });
  return { kolonlar: matched, satirlar: out };
}

// ── e-Fatura / e-Arşiv / e-İrsaliye (UBL-TR) ─────────────────────
const tag = (xml: string, path: string): string | null => {
  // Basit XPath benzeri: "cac:LegalMonetaryTotal/cbc:PayableAmount"
  let scope = xml;
  const parts = path.split("/");
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i].replace(/^[a-z]+:/i, "");
    const re = new RegExp(`<(?:[\\w]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w]+:)?${name}>`);
    const m = scope.match(re);
    if (!m) return null;
    scope = m[1];
  }
  return scope.trim();
};

export interface UblDocument {
  tur: "FATURA" | "IRSALIYE";
  belgeNo: string | null;
  tarih: string | null;
  vade: string | null;
  saticiAd: string | null;
  saticiVkn: string | null;
  aliciAd: string | null;
  aliciVkn: string | null;
  tutar: number;
  kdv: number;
  doviz: string;
  siparisNo: string | null;
  profil: string | null;    // TICARIFATURA, TEMELFATURA, EARSIVFATURA
}

export function parseUbl(xml: string): UblDocument {
  const isDespatch = /<(?:\w+:)?DespatchAdvice\b/.test(xml);
  const partyName = (p: string) => tag(xml, `${p}/cac:Party/cac:PartyName/cbc:Name`)
    ?? ([tag(xml, `${p}/cac:Party/cac:Person/cbc:FirstName`), tag(xml, `${p}/cac:Party/cac:Person/cbc:FamilyName`)].filter(Boolean).join(" ") || null);
  const partyId = (p: string) => {
    const block = tag(xml, `${p}/cac:Party`) ?? "";
    return block.match(/schemeID="(?:VKN|TCKN)"[^>]*>(\d{10,11})</)?.[1] ?? null;
  };
  const supplier = isDespatch ? "cac:DespatchSupplierParty" : "cac:AccountingSupplierParty";
  const customer = isDespatch ? "cac:DeliveryCustomerParty" : "cac:AccountingCustomerParty";
  const payable = xml.match(/<(?:\w+:)?PayableAmount[^>]*currencyID="(\w+)"[^>]*>([\d.]+)</);
  return {
    tur: isDespatch ? "IRSALIYE" : "FATURA",
    belgeNo: tag(xml, "cbc:ID"),
    tarih: tag(xml, "cbc:IssueDate"),
    vade: tag(xml, "cac:PaymentMeans/cbc:PaymentDueDate") ?? tag(xml, "cac:PaymentTerms/cbc:PaymentDueDate"),
    saticiAd: partyName(supplier),
    saticiVkn: partyId(supplier),
    aliciAd: partyName(customer),
    aliciVkn: partyId(customer),
    tutar: payable ? parseFloat(payable[2]) : 0,
    kdv: parseFloat(tag(xml, "cac:TaxTotal/cbc:TaxAmount") ?? "0") || 0,
    doviz: payable?.[1] ?? "TRY",
    siparisNo: tag(xml, "cac:OrderReference/cbc:ID"),
    profil: tag(xml, "cbc:ProfileID"),
  };
}

/** Faturanın vadesi yoksa cari vadesi (gün) eklenir. */
export function invoiceDueDate(doc: UblDocument, paymentTerm: number): string {
  return doc.vade ?? addDays(doc.tarih ?? todayTR(), paymentTerm);
}
