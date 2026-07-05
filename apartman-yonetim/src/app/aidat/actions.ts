"use server";
// Aidat modülü sunucu işlemleri
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";

/** Aylık aidat tanımla veya güncelle */
export async function saveDue(formData: FormData) {
  await requireManager();
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const amountDaire = Number(formData.get("amountDaire"));
  const amountDukkan = Number(formData.get("amountDukkan"));
  const dueDateRaw = String(formData.get("dueDate") ?? "");

  const existing = await db.monthlyDue.findFirst({
    where: { type: "AYLIK", year, month },
  });
  const data = {
    amountDaire,
    amountDukkan,
    dueDate: dueDateRaw ? new Date(dueDateRaw) : null,
    description: String(formData.get("description") ?? "") || null,
  };
  if (existing) {
    await db.monthlyDue.update({ where: { id: existing.id }, data });
    await logAction("GUNCELLE", "monthly_due", existing.id);
  } else {
    const created = await db.monthlyDue.create({
      data: { type: "AYLIK", year, month, ...data },
    });
    await logAction("OLUSTUR", "monthly_due", created.id);
  }
  revalidatePath("/aidat");
  redirect(`/aidat?yil=${year}`);
}

/** Tek seferlik ek ödeme tanımla */
export async function saveOneTimeDue(formData: FormData) {
  await requireManager();
  const year = Number(formData.get("year"));
  const created = await db.monthlyDue.create({
    data: {
      type: "TEK_SEFERLIK",
      year,
      amountDaire: Number(formData.get("amountDaire")),
      amountDukkan: Number(formData.get("amountDukkan")),
      description: String(formData.get("description") ?? "") || "Tek seferlik ek ödeme",
    },
  });
  await logAction("OLUSTUR", "monthly_due", created.id, "Tek seferlik");
  revalidatePath("/aidat");
  redirect(`/aidat?yil=${year}`);
}

/** Ödeme kaydet; istenirse otomatik makbuz kes */
export async function savePayment(formData: FormData) {
  await requireManager();
  const unitId = Number(formData.get("unitId"));
  const dueId = formData.get("dueId") ? Number(formData.get("dueId")) : null;
  const amount = Number(formData.get("amount"));
  const method = String(formData.get("method") ?? "NAKIT");
  const description = String(formData.get("description") ?? "") || null;
  const dateRaw = String(formData.get("date") ?? "");

  const payment = await db.payment.create({
    data: {
      unitId,
      dueId,
      amount,
      method,
      description,
      date: dateRaw ? new Date(dateRaw) : new Date(),
    },
  });
  await logAction("OLUSTUR", "payment", payment.id, `${amount} TL tahsilat`);

  let receiptId: number | null = null;
  if (formData.get("createReceipt") === "on") {
    receiptId = await createReceiptForPayment(payment.id);
  }
  revalidatePath("/");
  revalidatePath("/aidat");
  revalidatePath("/makbuzlar");
  if (receiptId) redirect(`/makbuzlar/${receiptId}`);
  redirect("/aidat");
}

/** Bir ödeme için otomatik numaralı makbuz oluşturur. */
export async function createReceiptForPayment(paymentId: number): Promise<number> {
  const payment = await db.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { unit: { include: { residents: true } }, receipt: true },
  });
  if (payment.receipt) return payment.receipt.id;

  // Makbuz sayacını artır (otomatik makbuz numarası)
  const counter = await db.setting.findUnique({ where: { key: "makbuz_sayac" } });
  const next = (counter ? parseInt(counter.value, 10) : 0) + 1;
  await db.setting.upsert({
    where: { key: "makbuz_sayac" },
    update: { value: String(next) },
    create: { key: "makbuz_sayac", value: String(next) },
  });
  const managerSetting = await db.setting.findUnique({ where: { key: "yonetici_adi" } });
  const number = `MKB-${new Date().getFullYear()}-${String(next).padStart(4, "0")}`;

  const receipt = await db.receipt.create({
    data: {
      number,
      paymentId,
      unitId: payment.unitId,
      date: payment.date,
      payerName: payment.unit.residents.find((r) => r.active)?.name ?? "-",
      amount: payment.amount,
      method: payment.method,
      description: payment.description,
      managerName: managerSetting?.value ?? "Yönetici",
    },
  });
  await logAction("OLUSTUR", "receipt", receipt.id, number);
  return receipt.id;
}

/** Makbuzu kesilmemiş bir ödeme için sonradan makbuz kes */
export async function createReceiptAction(formData: FormData) {
  await requireManager();
  const paymentId = Number(formData.get("paymentId"));
  const id = await createReceiptForPayment(paymentId);
  revalidatePath("/makbuzlar");
  redirect(`/makbuzlar/${id}`);
}
