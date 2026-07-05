// Bakiye hesaplama: tahakkuk (aidat borcu) - tahsilat (ödemeler)
// Pozitif sonuç = borç, negatif sonuç = fazla ödeme (alacak)
import { db } from "./db";

export type UnitBalance = {
  unitId: number;
  no: string;
  type: string;
  residentName: string;
  charged: number; // Toplam tahakkuk
  paid: number; // Toplam ödenen
  balance: number; // charged - paid (pozitif: borç)
};

/** Bir aidat tanımının belirli bir bölüme düşen tutarı */
export function dueAmountForUnit(
  due: { amountDaire: number; amountDukkan: number },
  unit: { type: string }
): number {
  return unit.type === "DUKKAN" ? due.amountDukkan : due.amountDaire;
}

/** Tüm bağımsız bölümlerin bakiye özetini hesaplar. */
export async function getUnitBalances(): Promise<UnitBalance[]> {
  const [units, dues, payments] = await Promise.all([
    db.unit.findMany({
      where: { active: true },
      include: { residents: { where: { active: true } } },
      orderBy: { id: "asc" },
    }),
    db.monthlyDue.findMany(),
    db.payment.findMany(),
  ]);

  return units.map((unit) => {
    const charged = dues.reduce((sum, d) => sum + dueAmountForUnit(d, unit), 0);
    const paid = payments
      .filter((p) => p.unitId === unit.id)
      .reduce((sum, p) => sum + p.amount, 0);
    return {
      unitId: unit.id,
      no: unit.no,
      type: unit.type,
      residentName: unit.residents[0]?.name ?? "-",
      charged,
      paid,
      balance: charged - paid,
    };
  });
}

/** Bu ay aidatını ödeyen / ödemeyen bölümler */
export async function getMonthlyStatus(year: number, month: number) {
  const due = await db.monthlyDue.findFirst({
    where: { type: "AYLIK", year, month },
  });
  const units = await db.unit.findMany({
    where: { active: true },
    include: { residents: { where: { active: true } } },
    orderBy: { id: "asc" },
  });
  if (!due || (due.amountDaire === 0 && due.amountDukkan === 0)) {
    return { due: null, paidUnits: [], unpaidUnits: units };
  }
  const payments = await db.payment.findMany({ where: { dueId: due.id } });
  const paidByUnit = new Map<number, number>();
  for (const p of payments) {
    paidByUnit.set(p.unitId, (paidByUnit.get(p.unitId) ?? 0) + p.amount);
  }
  const paidUnits = units.filter(
    (u) => (paidByUnit.get(u.id) ?? 0) >= dueAmountForUnit(due, u)
  );
  const unpaidUnits = units.filter(
    (u) => (paidByUnit.get(u.id) ?? 0) < dueAmountForUnit(due, u)
  );
  return { due, paidUnits, unpaidUnits };
}

/** Kasa özeti: toplam tahsilat, toplam gider, bakiye */
export async function getCashSummary() {
  const [payments, expenses] = await Promise.all([
    db.payment.aggregate({ _sum: { amount: true } }),
    db.expense.aggregate({ _sum: { amount: true } }),
  ]);
  const totalIncome = payments._sum.amount ?? 0;
  const totalExpense = expenses._sum.amount ?? 0;
  return { totalIncome, totalExpense, cash: totalIncome - totalExpense };
}

/** Aylık gelir-gider serisi (grafik için, son 12 ay) */
export async function getMonthlySeries() {
  const [payments, expenses] = await Promise.all([
    db.payment.findMany({ select: { amount: true, date: true } }),
    db.expense.findMany({ select: { amount: true, date: true } }),
  ]);
  const series = new Map<string, { income: number; expense: number }>();
  const add = (d: Date, field: "income" | "expense", amount: number) => {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const row = series.get(key) ?? { income: 0, expense: 0 };
    row[field] += amount;
    series.set(key, row);
  };
  payments.forEach((p) => add(new Date(p.date), "income", p.amount));
  expenses.forEach((e) => add(new Date(e.date), "expense", e.amount));
  return [...series.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([key, v]) => ({ key, ...v }));
}
