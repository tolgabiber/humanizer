// Ayarlar: şifre, görünüm, apartman bilgileri, kullanıcılar (rol + daire), işlem kayıtları, örnek verileri temizleme
import { api } from "../api.js";
import { isManager, refresh, session } from "../app.js";
import { badge, formDialog, h, pageHead, table, toast } from "../ui.js";

const ROLES = [["YONETICI", "Yönetici"], ["DENETCI", "Denetçi"], ["KAT_MALIKI", "Kat Maliki"], ["KIRACI", "Kiracı"], ["GORUNTULEME", "Sadece Görüntüleme"]];

export async function render(root) {
  const u = session.user;
  root.replaceChildren(
    pageHead("⚙️ Ayarlar"),
    h("div", { class: "grid cols-2" },
      h("div", { class: "card" }, h("h2", {}, "👤 Hesabım"),
        h("p", {}, h("b", {}, u.name), " · ", badge(u.rolAdi, "info"), u.bolum ? [" · ", badge(u.bolum, "muted")] : null),
        h("button", { class: "btn primary", onclick: () => formDialog("🔑 Şifre değiştir", [
          { ad: "Mevcut şifre", k: "eski", tip: "password", zorunlu: true },
          { ad: "Yeni şifre", k: "yeni", tip: "password", zorunlu: true, ipucu: "En az 8 karakter, harf ve rakam" },
          { ad: "Yeni şifre (tekrar)", k: "yeni2", tip: "password", zorunlu: true },
        ], async (v) => {
          if (v.yeni !== v.yeni2) throw new Error("Yeni şifreler aynı değil.");
          await api("/auth/sifre", { method: "POST", body: { eski: v.eski, yeni: v.yeni } }); toast("Şifre değiştirildi");
        }) }, "🔑 Şifremi değiştir")),
      h("div", { class: "card" }, h("h2", {}, "🔠 Görünüm"),
        h("p", { class: "muted" }, "Yazı büyüklüğü"),
        h("div", { class: "seg" }, [["", "Normal"], ["buyuk", "Büyük"], ["cok-buyuk", "Çok büyük"]].map(([v, l]) => h("button", { class: (document.documentElement.dataset.font ?? "") === v ? "on" : "", onclick: () => {
          if (v) document.documentElement.dataset.font = v; else delete document.documentElement.dataset.font;
          try { localStorage.setItem("apt-yazi", v); } catch { /* yoksay */ }
          render(root);
        } }, l))),
        h("p", { class: "muted section" }, "Telefonda uygulama gibi kullanmak için: tarayıcı menüsü → “Ana ekrana ekle”."))),
  );
  if (!isManager()) return;

  const [s, users, units, logs] = await Promise.all([api("/ayarlar"), api("/kullanicilar"), api("/daireler"), api("/audit")]);
  const unitOpts = units.map((x) => [x.id, `${x.bolum} — ${x.resident ?? ""}`]);
  const editUser = (x) => formDialog(x ? `Kullanıcı: ${x.username}` : "➕ Yeni kullanıcı", [
    ...(x ? [] : [{ ad: "Kullanıcı adı", k: "username", zorunlu: true, ipucu: "Örn: daire5" }]),
    { ad: "Ad soyad", k: "name", zorunlu: true, deger: x?.name },
    { ad: "Rol", k: "role", tip: "select", bos: false, secenek: ROLES, deger: x?.role ?? "KAT_MALIKI" },
    { ad: "Daire (kat maliki / kiracı için)", k: "unit_id", tip: "select", bos: "—", secenek: unitOpts, deger: x?.unit_id ?? "" },
    { ad: x ? "Yeni şifre (boş = değişmez)" : "Şifre", k: "sifre", tip: "password", zorunlu: !x, ipucu: "En az 8 karakter, harf ve rakam" },
    ...(x ? [{ ad: "Aktif", k: "active", tip: "check", deger: !!x.active }] : []),
  ], async (v) => {
    const body = { ...v, active: x ? !!v.active : true };
    if (!body.sifre) delete body.sifre;
    if (x) await api(`/kullanicilar/${x.id}`, { method: "PUT", body }); else await api("/kullanicilar", { method: "POST", body });
    toast("Kaydedildi"); refresh();
  });

  root.append(
    h("div", { class: "card section" }, h("h2", {}, "🏢 Apartman bilgileri"),
      h("p", {}, "Apartman adı: ", h("b", {}, s.apartman_adi), h("br"), "Yönetici adı (makbuzlarda): ", h("b", {}, s.yonetici_adi)),
      h("button", { class: "btn", onclick: () => formDialog("Apartman bilgileri", [
        { ad: "Apartman adı", k: "apartman_adi", zorunlu: true, deger: s.apartman_adi, wide: true },
        { ad: "Yönetici adı (makbuzlarda görünür)", k: "yonetici_adi", zorunlu: true, deger: s.yonetici_adi, wide: true },
      ], async (v) => { await api("/ayarlar", { method: "PUT", body: v }); toast("Kaydedildi"); location.reload(); }) }, "✏️ Düzenle")),
    h("div", { class: "card section" },
      h("div", { class: "page-head" }, h("h2", { style: { margin: 0, marginRight: "auto" } }, "👥 Kullanıcılar"), h("button", { class: "btn primary", onclick: () => editUser(null) }, "➕ Kullanıcı ekle")),
      h("p", { class: "muted small" }, "Yönetici: tüm işlemler · Denetçi: rapor ve belgeleri görür · Kat maliki: kendi borcu, makbuzu, kararlar, duyurular · Kiracı: kendi ödemeleri ve duyurular · Sadece görüntüleme: genel bilgiler."),
      table([
        { ad: "Kullanıcı", k: "username" }, { ad: "Ad", k: "name" }, { ad: "Rol", k: "rolAdi" }, { ad: "Daire", k: "bolum" },
        { ad: "Durum", k: (x) => (x.active ? badge("Aktif", "good") : badge("Pasif", "muted")) },
        { ad: "", k: (x) => h("button", { class: "btn sm", onclick: () => editUser(x) }, "✏️") },
      ], users)),
    h("div", { class: "card section" }, h("h2", {}, "🗒️ İşlem kayıtları (son 300)"),
      h("p", { class: "muted small" }, "Ekleme, değişiklik, silme, iptal ve girişler kim tarafından ve ne zaman yapıldığıyla saklanır; silinen kaydın içeriği de tutulur."),
      table([
        { ad: "Zaman", k: (l) => new Date(l.created_at + "Z").toLocaleString("tr-TR") }, { ad: "Kullanıcı", k: "username" },
        { ad: "İşlem", k: (l) => badge(l.action, { SIL: "crit", IPTAL: "crit", GIRIS_HATALI: "crit", OLUSTUR: "good", GUNCELLE: "info" }[l.action] ?? "muted") },
        { ad: "Kayıt", k: (l) => `${l.entity}${l.entity_id ? " #" + l.entity_id : ""}` }, { ad: "Ayrıntı", k: (l) => (l.detail ?? "").slice(0, 140) },
      ], logs)),
    h("div", { class: "card section", style: { borderLeft: "6px solid var(--critical)" } }, h("h2", {}, "🧹 Örnek verileri temizle"),
      h("p", {}, "Gerçek kullanıma başlarken demo ödeme, gider, karar, aidat, banka ve WhatsApp kayıtlarını siler. Daireler, kişiler, kullanıcılar, banka hesabı ve mesaj şablonları korunur. Geri alınamaz."),
      h("button", { class: "btn danger", onclick: () => formDialog("Örnek verileri temizle", [{ ad: "Onaylamak için TEMIZLE yazın", k: "onay", zorunlu: true }], async (v) => {
        await api("/ornek-verileri-temizle", { method: "POST", body: v }); toast("Örnek veriler temizlendi"); location.hash = "#/aidat";
      }, { submitText: "Kalıcı olarak sil" }) }, "🧹 Örnek verileri temizle")),
  );
}
