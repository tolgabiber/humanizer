// Durum rozeti: borç kırmızı, ödendi yeşil, beklemede turuncu, bilgi mavi.
const STILLER: Record<string, string> = {
  borc: "bg-red-100 text-red-700",
  odendi: "bg-green-100 text-green-700",
  beklemede: "bg-orange-100 text-orange-700",
  bilgi: "bg-blue-100 text-blue-700",
  notr: "bg-gray-200 text-gray-700",
};

export default function Badge({
  tone,
  children,
}: {
  tone: "borc" | "odendi" | "beklemede" | "bilgi" | "notr";
  children: React.ReactNode;
}) {
  return <span className={`rozet ${STILLER[tone]}`}>{children}</span>;
}
