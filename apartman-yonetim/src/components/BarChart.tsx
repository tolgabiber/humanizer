// Aylık gelir-gider çubuk grafiği — harici kütüphane olmadan, sade div'lerle.
import { tl } from "@/lib/format";

export default function BarChart({
  data,
}: {
  data: { key: string; income: number; expense: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-lg text-gray-500">Henüz veri yok.</p>;
  }
  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)), 1);
  return (
    <div className="overflow-x-auto">
      <div className="flex items-end gap-3" style={{ minWidth: data.length * 70 }}>
        {data.map((d) => (
          <div key={d.key} className="flex flex-col items-center gap-1">
            <div className="flex items-end gap-1" style={{ height: 140 }}>
              <div
                className="w-6 rounded-t bg-green-500"
                style={{ height: `${(d.income / max) * 100}%` }}
                title={`Gelir: ${tl(d.income)}`}
              />
              <div
                className="w-6 rounded-t bg-red-500"
                style={{ height: `${(d.expense / max) * 100}%` }}
                title={`Gider: ${tl(d.expense)}`}
              />
            </div>
            <div className="text-sm font-bold text-gray-600">{d.key}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-4 text-base font-bold">
        <span className="text-green-700">■ Gelir</span>
        <span className="text-red-700">■ Gider</span>
      </div>
    </div>
  );
}
