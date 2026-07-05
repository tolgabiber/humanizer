// Makbuz detay: yazdırılabilir (PDF) makbuz + WhatsApp paylaşımı + iptal
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";
import { tl, tarih, bolumAdi, ODEME_YONTEMLERI } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

async function cancelReceipt(formData: FormData) {
  "use server";
  await requireManager();
  const id = Number(formData.get("id"));
  const reason = String(formData.get("reason") ?? "").trim() || "Sebep belirtilmedi";
  await db.receipt.update({
    where: { id },
    data: { cancelled: true, cancelReason: reason },
  });
  // İptal işlemi loglanır
  await logAction("IPTAL", "receipt", id, reason);
  revalidatePath(`/makbuzlar/${id}`);
  redirect(`/makbuzlar/${id}`);
}

export default async function MakbuzDetayPage({
  params,
}: {
  params: { id: string };
}) {
  const receipt = await db.receipt.findUnique({
    where: { id: Number(params.id) },
    include: {
      unit: { include: { residents: true } },
      payment: { include: { due: true } },
    },
  });
  if (!receipt) notFound();

  const resident = receipt.unit.residents.find((r) => r.active);
  const waText =
    `Sayın ${receipt.payerName}, ${tl(receipt.amount)} tutarındaki ödemeniz için ` +
    `${receipt.number} numaralı makbuzunuz düzenlenmiştir. ` +
    `Tarih: ${tarih(receipt.date)}. Teşekkür ederiz. Apartman Yönetimi`;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Yazdırılabilir makbuz */}
      <div className="kart border-4 border-gray-800 print:shadow-none">
        <div className="border-b-4 border-gray-800 pb-3 text-center">
          <h1 className="text-2xl font-extrabold">TAHSİLAT MAKBUZU</h1>
          <div className="text-xl font-bold text-gray-600">{receipt.number}</div>
        </div>
        {receipt.cancelled && (
          <div className="kritik-uyari mt-3 text-center text-2xl">
            ❌ BU MAKBUZ İPTAL EDİLMİŞTİR
            <div className="text-lg">Sebep: {receipt.cancelReason}</div>
          </div>
        )}
        <table className="mt-4 w-full text-lg">
          <tbody>
            {[
              ["Tarih", tarih(receipt.date)],
              ["Ödeyen", receipt.payerName],
              ["Bağımsız Bölüm", bolumAdi(receipt.unit)],
              ["Ödeme Yöntemi", ODEME_YONTEMLERI[receipt.method] ?? receipt.method],
              [
                "Dönem",
                receipt.payment.due
                  ? receipt.payment.due.type === "TEK_SEFERLIK"
                    ? `${receipt.payment.due.year} Tek Seferlik`
                    : `${receipt.payment.due.year}/${receipt.payment.due.month}`
                  : "-",
              ],
              ["Açıklama", receipt.description ?? "-"],
            ].map(([k, v]) => (
              <tr key={k} className="border-b">
                <td className="py-2 font-bold">{k}</td>
                <td className="py-2 text-right">{v}</td>
              </tr>
            ))}
            <tr>
              <td className="py-3 text-xl font-extrabold">TUTAR</td>
              <td className="py-3 text-right text-3xl font-extrabold text-green-700">
                {tl(receipt.amount)}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-6 flex justify-between text-lg">
          <div>
            <div className="font-bold">Düzenleyen</div>
            <div>{receipt.managerName}</div>
          </div>
          <div className="text-right">
            <div className="font-bold">İmza</div>
            <div className="mt-6 w-32 border-b-2 border-gray-400" />
          </div>
        </div>
      </div>

      <div className="yazdirma-gizle space-y-4">
        <div className="flex flex-wrap gap-3">
          <PrintButton label="🖨️ Makbuzu PDF Yap / Yazdır" />
          <a href={waLink(resident?.whatsapp, waText)} target="_blank" className="buton-yesil">
            📲 WhatsApp ile Gönder
          </a>
        </div>
        <p className="text-base text-gray-500">
          İpucu: "PDF Yap / Yazdır" penceresinde hedef olarak "PDF olarak kaydet"
          seçin, ardından PDF dosyasını WhatsApp'tan ekleyebilirsiniz.
        </p>
        {!receipt.cancelled && (
          <form action={cancelReceipt} className="kart space-y-3">
            <h2 className="text-xl font-extrabold text-red-700">Makbuzu İptal Et</h2>
            <input type="hidden" name="id" value={receipt.id} />
            <input name="reason" className="girdi" placeholder="İptal sebebi (loglanır)" required />
            <button className="buton-kirmizi">❌ İptal Et</button>
          </form>
        )}
      </div>
    </div>
  );
}
