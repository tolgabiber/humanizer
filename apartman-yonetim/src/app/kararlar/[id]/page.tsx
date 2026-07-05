// Karar detayı: oylama, yeter sayısı kontrolü, PDF (yazdır) ve WhatsApp duyurusu
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { tarih, bolumAdi, OY_TURLERI } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import Badge from "@/components/Badge";
import LegalNotice from "@/components/LegalNotice";
import PrintButton from "@/components/PrintButton";
import { saveVotes, markWhatsappSent } from "../actions";

export const dynamic = "force-dynamic";

export default async function KararDetayPage({
  params,
}: {
  params: { id: string };
}) {
  const decision = await db.decision.findUnique({
    where: { id: Number(params.id) },
    include: { votes: { include: { unit: { include: { residents: true } } }, orderBy: { unitId: "asc" } } },
  });
  if (!decision) notFound();

  const toplam = decision.votes.length;
  const katilan = decision.votes.filter((v) => v.vote !== "KATILMADI").length;
  const kabul = decision.votes.filter((v) => v.vote === "KABUL").length;
  const ret = decision.votes.filter((v) => v.vote === "RET").length;
  const cekimser = decision.votes.filter((v) => v.vote === "CEKIMSER").length;

  // KMK m.30: kat malikleri kurulu, sayı ve arsa payı çoğunluğu ile toplanır
  // ve oy çokluğu ile karar verir. Burada sadeleştirilmiş sayı çoğunluğu kontrolü yapılır.
  const toplantiYeterli = katilan > toplam / 2;
  const kararYeterli = kabul > katilan / 2 && katilan > 0;

  const duyuruMetni =
    `Sayın kat malikleri, ${tarih(decision.date)} tarihli ` +
    `${decision.meetingType === "OLAGAN" ? "olağan" : "olağanüstü"} toplantıda alınan karar: ` +
    `"${decision.title}" — ${decision.text} Bilgilerinize sunarız. Apartman Yönetimi`;

  return (
    <div className="space-y-6">
      {/* Yazdırılabilir karar tutanağı */}
      <div className="kart print:shadow-none">
        <div className="mb-4 border-b-4 border-gray-800 pb-3 text-center">
          <h1 className="text-2xl font-extrabold">APARTMAN KARAR TUTANAĞI</h1>
          <p className="text-lg">
            {decision.meetingType === "OLAGAN" ? "Olağan" : "Olağanüstü"} Toplantı —{" "}
            {tarih(decision.date)}
          </p>
        </div>
        <h2 className="text-2xl font-extrabold">{decision.title}</h2>
        <p className="mt-3 whitespace-pre-wrap text-lg leading-relaxed">{decision.text}</p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-gray-100 p-3 text-center">
            <div className="text-base font-bold text-gray-500">Katılan</div>
            <div className="text-2xl font-extrabold">{katilan}/{toplam}</div>
          </div>
          <div className="rounded-xl bg-green-100 p-3 text-center">
            <div className="text-base font-bold text-green-700">Kabul</div>
            <div className="text-2xl font-extrabold text-green-700">{kabul}</div>
          </div>
          <div className="rounded-xl bg-red-100 p-3 text-center">
            <div className="text-base font-bold text-red-700">Ret</div>
            <div className="text-2xl font-extrabold text-red-700">{ret}</div>
          </div>
          <div className="rounded-xl bg-orange-100 p-3 text-center">
            <div className="text-base font-bold text-orange-700">Çekimser</div>
            <div className="text-2xl font-extrabold text-orange-700">{cekimser}</div>
          </div>
        </div>

        {/* Yeter sayısı kontrolü */}
        <div className="mt-4 space-y-2">
          {!toplantiYeterli && (
            <div className="kritik-uyari">
              ⚠️ Toplantı yeter sayısı eksik olabilir: katılım ({katilan}/{toplam})
              sayı çoğunluğunun altında. KMK m.30 uyarınca toplantı ve karar yeter
              sayılarını kontrol edin.
            </div>
          )}
          {toplantiYeterli && !kararYeterli && (
            <div className="kritik-uyari">
              ⚠️ Karar yeter sayısı eksik olabilir: kabul oyu ({kabul}) katılanların
              çoğunluğunu sağlamıyor.
            </div>
          )}
          {toplantiYeterli && kararYeterli && (
            <div className="rounded-xl border-2 border-green-400 bg-green-100 p-4 text-lg font-semibold text-green-900">
              ✅ Sayı çoğunluğuna göre toplantı ve karar yeter sayısı sağlanmış görünüyor.
              (Arsa payı çoğunluğu ayrıca kontrol edilmelidir.)
            </div>
          )}
          {decision.notaryRequired && (
            <div className="hukuki-uyari">
              📜 Bu karar için noter işlemi gerekebilir (örn. karar defteri onayı,
              vekaletname). İşlem öncesi noterden teyit alınız.
            </div>
          )}
          {decision.bankRequired && (
            <div className="hukuki-uyari">
              🏦 Bu karar banka işlemi gerektirebilir (apartman adına hesap/işlem).
              Banka şubesinden gerekli belgeleri öğreniniz.
            </div>
          )}
          {decision.legalNote && (
            <div className="hukuki-uyari">⚖️ Hukuki not: {decision.legalNote}</div>
          )}
        </div>

        <div className="mt-6 flex justify-between text-lg">
          <div>
            <div className="font-bold">Yönetici İmzası</div>
            <div className="mt-1">
              {decision.managerSigned ? "✅ İmzalandı" : "⬜ İmza bekliyor"}
            </div>
          </div>
          <div className="text-right text-gray-500">
            Karar No: {decision.id} · Oluşturma: {tarih(decision.createdAt)}
          </div>
        </div>
      </div>

      <div className="yazdirma-gizle space-y-6">
        <LegalNotice />
        <div className="flex flex-wrap gap-3">
          <PrintButton label="🖨️ Kararı PDF Yap / Yazdır" />
        </div>

        {/* Oylama tablosu */}
        <form action={saveVotes} className="kart space-y-3">
          <input type="hidden" name="decisionId" value={decision.id} />
          <h2 className="text-2xl font-extrabold">🗳️ Kat Maliki Oyları</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {decision.votes.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-3 rounded-xl border-2 border-gray-200 p-3">
                <div className="text-lg font-bold">
                  {bolumAdi(v.unit)}
                  <div className="text-base font-semibold text-gray-500">
                    {v.unit.residents.find((r) => r.active)?.name ?? "-"}
                  </div>
                </div>
                <select name={`vote-${v.unitId}`} defaultValue={v.vote} className="girdi w-40">
                  {Object.entries(OY_TURLERI).map(([k, val]) => (
                    <option key={k} value={k}>{val}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <button className="buton-yesil">💾 Oyları Kaydet</button>
        </form>

        {/* WhatsApp duyurusu */}
        <div className="kart space-y-3">
          <h2 className="text-2xl font-extrabold">💬 WhatsApp Karar Duyurusu</h2>
          {decision.whatsappSent ? (
            <Badge tone="odendi">Duyuru paylaşıldı olarak işaretlendi</Badge>
          ) : (
            <Badge tone="beklemede">Henüz paylaşılmadı</Badge>
          )}
          <textarea readOnly className="girdi" rows={4} value={duyuruMetni} />
          <div className="hukuki-uyari">
            🔒 KVKK: Toplu duyuruda kişisel borç bilgisi veya kişisel veri
            paylaşmayınız.
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={waLink(null, duyuruMetni)} target="_blank" className="buton-yesil">
              📲 WhatsApp'ta Paylaş
            </a>
            <form action={markWhatsappSent}>
              <input type="hidden" name="decisionId" value={decision.id} />
              <input type="hidden" name="body" value={duyuruMetni} />
              <button className="buton-gri">✅ Paylaşıldı Olarak İşaretle</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
