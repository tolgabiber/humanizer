// Türkçe biçimlendirme yardımcıları

export const AYLAR = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

export function ayAdi(month: number | null | undefined): string {
  if (!month || month < 1 || month > 12) return "-";
  return AYLAR[month - 1];
}

export function tl(amount: number): string {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function tarih(d: Date | string | null | undefined): string {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("tr-TR", {
    day: "2-digit", month: "long", year: "numeric",
  });
}

export const ODEME_YONTEMLERI: Record<string, string> = {
  NAKIT: "Nakit",
  BANKA: "Banka",
  FAST_EFT: "FAST / EFT",
  ELDEN: "Elden",
  DIGER: "Diğer",
};

export const GIDER_KATEGORILERI: Record<string, string> = {
  TEMIZLIK: "Temizlik",
  ELEKTRIK: "Elektrik",
  SU: "Su",
  ASANSOR: "Asansör",
  BAKIM_ONARIM: "Bakım-Onarım",
  YONETIM: "Yönetim",
  NOTER: "Noter",
  BANKA_MASRAFI: "Banka Masrafı",
  HUKUKI: "Hukuki Gider",
  DIGER: "Diğer",
};

export const OY_TURLERI: Record<string, string> = {
  KABUL: "Kabul",
  RET: "Ret",
  CEKIMSER: "Çekimser",
  KATILMADI: "Katılmadı",
};

export const ROLLER: Record<string, string> = {
  YONETICI: "Yönetici",
  DENETCI: "Denetçi",
  KAT_MALIKI: "Kat Maliki",
  KIRACI: "Kiracı",
  GORUNTULEME: "Sadece Görüntüleme",
};

/** Bağımsız bölüm etiketi: "Daire 3" / "Dükkan" */
export function bolumAdi(unit: { no: string; type: string }): string {
  return unit.type === "DUKKAN" ? `Dükkan (${unit.no === "Dükkan" ? "" : unit.no})`.replace(" ()", "") : `Daire ${unit.no}`;
}
