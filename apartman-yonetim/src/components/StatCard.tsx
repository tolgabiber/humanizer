// Ana paneldeki büyük istatistik kartı — büyük rakam, kalın yazı.
const RENKLER: Record<string, string> = {
  yesil: "border-green-500 text-green-700",
  kirmizi: "border-red-500 text-red-700",
  turuncu: "border-orange-500 text-orange-700",
  mavi: "border-blue-500 text-blue-700",
};

export default function StatCard({
  title,
  value,
  color = "mavi",
  sub,
}: {
  title: string;
  value: string;
  color?: "yesil" | "kirmizi" | "turuncu" | "mavi";
  sub?: string;
}) {
  return (
    <div className={`kart border-l-8 ${RENKLER[color]}`}>
      <div className="text-lg font-bold text-gray-600">{title}</div>
      <div className={`text-3xl font-extrabold ${RENKLER[color].split(" ")[1]}`}>
        {value}
      </div>
      {sub && <div className="mt-1 text-base font-semibold text-gray-500">{sub}</div>}
    </div>
  );
}
