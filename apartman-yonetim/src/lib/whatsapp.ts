// WhatsApp yardımcıları: wa.me link üretimi ve şablon doldurma.
// İleride WhatsApp Business API entegrasyonu için sendWhatsapp() fonksiyonu
// tek nokta olacak şekilde tasarlandı.

/** Telefonu wa.me formatına çevirir (90XXXXXXXXXX). */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let p = phone.replace(/\D/g, "");
  if (p.startsWith("0")) p = "9" + p; // 05xx -> 905xx
  if (p.length === 10) p = "90" + p; // 5xx -> 905xx
  return p.length >= 11 ? p : null;
}

/** wa.me paylaşım linki üretir. Telefon yoksa genel paylaşım linki döner. */
export function waLink(phone: string | null | undefined, message: string): string {
  const p = normalizePhone(phone);
  const text = encodeURIComponent(message);
  return p ? `https://wa.me/${p}?text=${text}` : `https://wa.me/?text=${text}`;
}

/** Şablondaki [YerTutucu] alanlarını doldurur. */
export function fillTemplate(body: string, values: Record<string, string>): string {
  let result = body;
  for (const [key, value] of Object.entries(values)) {
    result = result.split(`[${key}]`).join(value);
  }
  return result;
}
