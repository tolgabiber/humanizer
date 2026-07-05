"use client";
// Tarayıcının yazdırma penceresini açar (PDF olarak kaydetme dahil).
export default function PrintButton({ label = "🖨️ PDF / Yazdır" }: { label?: string }) {
  return (
    <button className="buton-mavi yazdirma-gizle" onClick={() => window.print()}>
      {label}
    </button>
  );
}
