// WhatsApp Otomasyon Modülü
// Şablonlardan kişiye özel mesaj üretir, wa.me linkiyle paylaşır ve kaydeder.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { getUnitBalances, getCashSummary } from "@/lib/balance";
import { ayAdi, tl, bolumAdi } from "@/lib/format";
import { waLink, fillTemplate } from "@/lib/whatsapp";
import Badge from "@/components/Badge";

export const dynamic = "force-dynamic";

async function logMessage(formData: FormData) {
  "use server";
  await requireManager();
  await db.whatsappMessage.create({
    data: {
      type: String(formData.get("type") ?? "DUYURU"),
      recipient: String(formData.get("recipient") ?? "TOPLU"),
      phone: String(formData.get("phone") ?? "") || null,
      body: String(formData.get("body") ?? ""),
    },
  });
  revalidatePath("/whatsapp");
  revalidatePath("/");
  redirect("/whatsapp");
}

export default async function WhatsappPage() {
  const now = new Date();
  const ay = ayAdi(now.getMonth() + 1);
  const [templates, units, balances, bank, cash, log, due] = await Promise.all([
    db.messageTemplate.findMany(),
    db.unit.findMany({
      where: { active: true },
      include: { residents: { where: { active: true } } },
      orderBy: { id: "asc" },
    }),
    getUnitBalances(),
    db.bankAccount.findFirst({ where: { active: true } }),
    getCashSummary(),
    db.whatsappMessage.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    db.monthlyDue.findFirst({
      where: { type: "AYLIK", year: now.getFullYear(), month: now.getMonth() + 1 },
    }),
  ]);

  const balanceMap = new Map(balances.map((b) => [b.unitId, b]));
  const t = (key: string) => templates.find((x) => x.key === key)?.body ?? "";
  const iban = bank?.iban ?? "IBAN tanımlanmadı";

  // Toplu mesajlar (KVKK: kişisel borç bilgisi içermez)
  const topluHatirlatma = fillTemplate(t("AIDAT_HATIRLATMA"), {
    AdSoyad: "Kat Maliki",
    Ay: ay,
    Tutar: due ? `daire ${due.amountDaire} / dükkan ${due.amountDukkan}` : "[Tutar]",
    IBAN: iban,
    DaireNo: "[No]",
  });
  const ibanMesaji = fillTemplate(t("IBAN_PAYLASIM"), {
    Banka: bank?.bankName ?? "[Banka]",
    IBAN: iban,
    DaireNo: "[No]",
    Ay: ay,
  });
  const ozetMesaji = fillTemplate(t("AYLIK_OZET"), {
    Ay: ay,
    Gelir: String(cash.totalIncome),
    Gider: String(cash.totalExpense),
    Bakiye: String(cash.cash),
  });

  const topluMesajlar = [
    { type: "AIDAT_HATIRLATMA", title: "📢 Toplu Aidat Hatırlatma", body: topluHatirlatma },
    { type: "IBAN", title: "🏦 IBAN Paylaşımı", body: ibanMesaji },
    { type: "OZET", title: "📊 Aylık Gelir-Gider Özeti", body: ozetMesaji },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">💬 WhatsApp Mesajları</h1>

      <div className="hukuki-uyari">
        🔒 KVKK uyarısı: Toplu mesajlarda kişisel borç bilgisi paylaşılmaz. Borç
        bildirimleri yalnızca ilgili kişiye özel gönderilir. Telefon numaraları ve
        borç bilgileri kişisel veridir; yalnızca yönetim amacıyla kullanınız.
      </div>

      {/* Toplu mesajlar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {topluMesajlar.map((m) => (
          <div key={m.type} className="kart space-y-3">
            <h2 className="text-xl font-extrabold">{m.title}</h2>
            <textarea readOnly rows={5} className="girdi text-base" value={m.body} />
            <div className="flex flex-wrap gap-2">
              <a href={waLink(null, m.body)} target="_blank" className="buton-yesil text-base">
                📲 WhatsApp'ta Aç
              </a>
              <form action={logMessage}>
                <input type="hidden" name="type" value={m.type} />
                <input type="hidden" name="recipient" value="TOPLU" />
                <input type="hidden" name="body" value={m.body} />
                <button className="buton-gri text-base">✅ Gönderildi Kaydet</button>
              </form>
            </div>
          </div>
        ))}
      </div>

      {/* Kişiye özel mesajlar */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">👤 Kişiye Özel Mesajlar</h2>
        <div className="space-y-3">
          {units.map((u) => {
            const r = u.residents[0];
            const b = balanceMap.get(u.id);
            const borclu = (b?.balance ?? 0) > 0;
            const kisiselMesaj = borclu
              ? fillTemplate(t("BORC_BILDIRIM"), {
                  AdSoyad: r?.name ?? "",
                  Tutar: String(b?.balance ?? 0),
                  IBAN: iban,
                  DaireNo: u.no,
                })
              : fillTemplate(t("TESEKKUR"), {
                  AdSoyad: r?.name ?? "",
                  Tutar: String(b?.paid ?? 0),
                });
            return (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-gray-200 p-3"
              >
                <div className="text-lg font-bold">
                  {bolumAdi(u)} — {r?.name ?? "-"}
                  <div className="mt-1">
                    {borclu ? (
                      <Badge tone="borc">Borç: {tl(b!.balance)}</Badge>
                    ) : (
                      <Badge tone="odendi">Borcu yok</Badge>
                    )}
                    {!r?.whatsapp && <Badge tone="beklemede">WhatsApp no eksik</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={waLink(r?.whatsapp, kisiselMesaj)}
                    target="_blank"
                    className={borclu ? "buton-kirmizi text-base" : "buton-yesil text-base"}
                  >
                    {borclu ? "📲 Borç Bildir" : "📲 Teşekkür Gönder"}
                  </a>
                  <form action={logMessage}>
                    <input type="hidden" name="type" value={borclu ? "BORC_BILDIRIM" : "TESEKKUR"} />
                    <input type="hidden" name="recipient" value={r?.name ?? bolumAdi(u)} />
                    <input type="hidden" name="phone" value={r?.whatsapp ?? ""} />
                    <input type="hidden" name="body" value={kisiselMesaj} />
                    <button className="buton-gri text-base">✅ Kaydet</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Serbest duyuru */}
      <form action={logMessage} className="kart space-y-3">
        <h2 className="text-2xl font-extrabold">📣 Yönetim Duyurusu (Serbest Metin)</h2>
        <input type="hidden" name="type" value="DUYURU" />
        <input type="hidden" name="recipient" value="TOPLU" />
        <textarea name="body" rows={3} className="girdi" placeholder="Duyuru metnini yazın..." required />
        <button className="buton-mavi">✅ Kaydet (sonra WhatsApp'ta paylaşın)</button>
      </form>

      {/* Gönderim kayıtları */}
      <div className="kart">
        <h2 className="mb-3 text-2xl font-extrabold">🗒️ Gönderim Kayıtları</h2>
        {log.length === 0 && <p className="text-lg text-gray-500">Kayıt yok.</p>}
        <ul className="divide-y">
          {log.map((m) => (
            <li key={m.id} className="py-3 text-lg">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{m.recipient}</b>
                <span className="text-gray-500">
                  {new Date(m.createdAt).toLocaleString("tr-TR")}
                </span>
              </div>
              <div className="text-base text-gray-600">{m.body}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
