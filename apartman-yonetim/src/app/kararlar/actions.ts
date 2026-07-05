"use server";
// Kararlar modülü sunucu işlemleri
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { logAction } from "@/lib/audit";

export async function saveDecision(formData: FormData) {
  await requireManager();
  const dateRaw = String(formData.get("date") ?? "");
  const decision = await db.decision.create({
    data: {
      title: String(formData.get("title") ?? "").trim(),
      date: dateRaw ? new Date(dateRaw) : new Date(),
      text: String(formData.get("text") ?? ""),
      meetingType: String(formData.get("meetingType") ?? "OLAGAN"),
      notaryRequired: formData.get("notaryRequired") === "on",
      bankRequired: formData.get("bankRequired") === "on",
      legalNote: String(formData.get("legalNote") ?? "") || null,
      managerSigned: formData.get("managerSigned") === "on",
    },
  });
  // Tüm bölümler için varsayılan "katılmadı" oyu oluştur
  const units = await db.unit.findMany({ where: { active: true } });
  for (const u of units) {
    await db.decisionVote.create({
      data: { decisionId: decision.id, unitId: u.id, vote: "KATILMADI" },
    });
  }
  await logAction("OLUSTUR", "decision", decision.id, decision.title);
  revalidatePath("/kararlar");
  redirect(`/kararlar/${decision.id}`);
}

export async function saveVotes(formData: FormData) {
  await requireManager();
  const decisionId = Number(formData.get("decisionId"));
  const votes = await db.decisionVote.findMany({ where: { decisionId } });
  for (const v of votes) {
    const newVote = formData.get(`vote-${v.unitId}`);
    if (newVote && newVote !== v.vote) {
      await db.decisionVote.update({
        where: { id: v.id },
        data: { vote: String(newVote) },
      });
    }
  }
  await logAction("GUNCELLE", "decision_votes", decisionId, "Oylar güncellendi");
  revalidatePath(`/kararlar/${decisionId}`);
  redirect(`/kararlar/${decisionId}`);
}

export async function markWhatsappSent(formData: FormData) {
  await requireManager();
  const decisionId = Number(formData.get("decisionId"));
  const body = String(formData.get("body") ?? "");
  await db.decision.update({
    where: { id: decisionId },
    data: { whatsappSent: true },
  });
  await db.whatsappMessage.create({
    data: { type: "KARAR_DUYURU", recipient: "TOPLU", body },
  });
  await logAction("OLUSTUR", "whatsapp_message", decisionId, "Karar duyurusu");
  revalidatePath(`/kararlar/${decisionId}`);
  revalidatePath("/");
  redirect(`/kararlar/${decisionId}`);
}
