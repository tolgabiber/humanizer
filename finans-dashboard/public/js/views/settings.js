// Ayarlar & Güvenlik: profil, şifre, iki aşamalı doğrulama, görünüm,
// kullanıcılar ve roller, işlem kayıtları, bildirimler, yedekleme, sistem ayarları
import { api } from "../api.js";
import { can, refresh } from "../app.js";
import { badge, confirmAction, formDialog, h, pageHead, table, toast } from "../ui.js";

let tab = "hesabim";

export async function render(root) {
  const tabs = [["hesabim", "Hesabım"], ["gorunum", "Görünüm"]];
  if (can("admin")) tabs.push(["kullanicilar", "Kullanıcılar & Roller"], ["audit", "İşlem Kayıtları"], ["bildirim", "Bildirimler"], ["yedek", "Yedekleme"], ["sistem", "Sistem Ayarları"]);
  const body = h("div");
  root.replaceChildren(pageHead("Ayarlar & Güvenlik"), h("div", { class: "tabs" }, tabs.map(([k, l]) => h("button", { class: k === tab ? "on" : "", onclick: () => { tab = k; render(root); } }, l))), body);
  await TABS[tab](body);
}

const TABS = {
  async hesabim(el) {
    const me = await api("/auth/me");
    const check = (k, label) => h("label", { class: "check" }, h("input", { type: "checkbox", id: "p-" + k, checked: me[k] ? true : null }), label);
    const email = h("input", { id: "p-email", value: me.email ?? "", type: "email" });
    const phone = h("input", { id: "p-phone", value: me.phone ?? "", placeholder: "05XX XXX XX XX" });
    el.append(
      h("div", { class: "grid cols-2" },
        h("div", { class: "card" }, h("h2", {}, "👤 Profil ve bildirim tercihleri"),
          h("p", {}, h("b", {}, me.name), " · ", badge(me.rolAdi, "info")),
          h("div", { class: "form", style: { gridTemplateColumns: "1fr" } },
            h("div", { class: "field" }, h("label", { for: "p-email" }, "E-posta"), email),
            h("div", { class: "field" }, h("label", { for: "p-phone" }, "Cep telefonu (SMS / WhatsApp)"), phone),
            check("notify_email", "Günlük uyarıları e-posta ile al"), check("notify_sms", "SMS ile al"), check("notify_whatsapp", "WhatsApp ile al"),
            h("button", { class: "btn primary", onclick: async () => {
              await api("/auth/profil", { method: "PUT", body: { email: email.value, phone: phone.value, notify_email: document.getElementById("p-notify_email").checked, notify_sms: document.getElementById("p-notify_sms").checked, notify_whatsapp: document.getElementById("p-notify_whatsapp").checked } });
              toast("Kaydedildi");
            } }, "Kaydet"))),
        h("div", { class: "card" }, h("h2", {}, "🔑 Şifre değiştir"),
          h("button", { class: "btn primary", onclick: () => formDialog("Şifre değiştir", [
            { ad: "Mevcut şifre", k: "eski", tip: "password", zorunlu: true },
            { ad: "Yeni şifre", k: "yeni", tip: "password", zorunlu: true, ipucu: "En az 8 karakter, harf ve rakam" },
            { ad: "Yeni şifre (tekrar)", k: "yeni2", tip: "password", zorunlu: true },
          ], async (v) => {
            if (v.yeni !== v.yeni2) throw new Error("Yeni şifreler aynı değil.");
            await api("/auth/sifre", { method: "POST", body: { eski: v.eski, yeni: v.yeni } }); toast("Şifre değiştirildi");
          }) }, "Şifremi değiştir"),
          h("h2", { class: "section" }, "🛡️ İki aşamalı doğrulama"),
          me.iki_asama
            ? h("div", {}, h("p", {}, badge("✅ Açık", "good"), " Girişte telefonunuzdaki doğrulama kodu istenir."),
                h("button", { class: "btn", onclick: () => formDialog("İki aşamalı doğrulamayı kapat", [{ ad: "Şifreniz", k: "sifre", tip: "password", zorunlu: true }], async (v) => { await api("/auth/2fa/kapat", { method: "POST", body: v }); toast("Kapatıldı"); refresh(); }) }, "Kapat"))
            : h("div", {}, h("p", {}, badge("Kapalı", "warn"), " Hesabınızı korumak için açmanızı öneririz (Google Authenticator, Microsoft Authenticator vb.)."),
                h("button", { class: "btn primary", onclick: setup2fa }, "Etkinleştir")))),
    );
  },

  async gorunum(el) {
    const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* yoksay */ } };
    const font = document.documentElement.dataset.font ?? "";
    const theme = document.documentElement.dataset.theme ?? "";
    el.append(h("div", { class: "card" },
      h("h2", {}, "Yazı büyüklüğü"),
      h("div", { class: "seg" }, [["", "Normal"], ["buyuk", "Büyük"], ["cok-buyuk", "Çok büyük"]].map(([v, l]) => h("button", { class: font === v ? "on" : "", onclick: () => { document.documentElement.dataset.font = v; if (!v) delete document.documentElement.dataset.font; set("fd-yazi", v); render(el.parentElement); } }, l))),
      h("h2", { class: "section" }, "Tema"),
      h("div", { class: "seg" }, [["", "Cihaz ayarı"], ["light", "☀️ Açık"], ["dark", "🌙 Koyu"]].map(([v, l]) => h("button", { class: theme === v ? "on" : "", onclick: () => { if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; set("fd-tema", v); render(el.parentElement); } }, l))),
      h("p", { class: "muted section" }, "Telefonda uygulama gibi kullanmak için: tarayıcı menüsü → “Ana ekrana ekle”.")));
  },

  async kullanicilar(el) {
    const [users, roles] = await Promise.all([api("/yonetim/kullanicilar"), api("/yonetim/roller")]);
    const roleName = Object.fromEntries(roles.map((r) => [r.id, r.ad]));
    const roleOpts = roles.map((r) => [r.id, r.ad]);
    const editUser = (u) => formDialog(u ? `Kullanıcı: ${u.username}` : "Yeni kullanıcı", [
      ...(u ? [] : [{ ad: "Kullanıcı adı", k: "username", zorunlu: true }]),
      { ad: "Ad soyad", k: "name", zorunlu: true, deger: u?.name },
      { ad: "Rol", k: "role", tip: "select", bos: false, secenek: roleOpts, deger: u?.role ?? "ORTAK" },
      { ad: "E-posta", k: "email", deger: u?.email }, { ad: "Telefon", k: "phone", deger: u?.phone },
      { ad: u ? "Yeni şifre (boş = değişmez)" : "Şifre", k: "sifre", tip: "password", zorunlu: !u, ipucu: "En az 8 karakter, harf ve rakam" },
      ...(u ? [{ ad: "Aktif", k: "active", tip: "check", deger: u.active }, { ad: "İki aşamalı doğrulamayı sıfırla (telefon kaybı)", k: "iki_asama_sifirla", tip: "check" }] : []),
    ], async (v) => {
      const body = { ...v, active: v.active === undefined ? undefined : !!v.active, iki_asama_sifirla: !!v.iki_asama_sifirla };
      if (!body.sifre) delete body.sifre;
      if (u) await api(`/yonetim/kullanicilar/${u.id}`, { method: "PUT", body }); else await api("/yonetim/kullanicilar", { method: "POST", body });
      toast("Kaydedildi"); refresh();
    });
    el.append(
      h("div", { class: "card" }, h("div", { class: "page-head" }, h("h2", { style: { margin: 0, marginRight: "auto" } }, "Kullanıcılar"), h("button", { class: "btn primary", onclick: () => editUser(null) }, "➕ Kullanıcı ekle")),
        table([
          { ad: "Kullanıcı", k: "username" }, { ad: "Ad", k: "name" }, { ad: "Rol", k: (u) => roleName[u.role] },
          { ad: "2FA", k: (u) => (u.iki_asama ? badge("Açık", "good") : badge("Kapalı", "warn")) },
          { ad: "Durum", k: (u) => (u.active ? badge("Aktif", "good") : badge("Pasif", "muted")) },
          { ad: "", k: (u) => h("button", { class: "btn sm", onclick: () => editUser(u) }, "✏️ Düzenle") },
        ], users)),
      h("div", { class: "card section" }, h("h2", {}, "Roller ve yetkiler"),
        table([{ ad: "Rol", k: "ad" }, { ad: "Yetkiler", k: (r) => r.yetkiler.map(permName).join(", ") }], roles)),
    );
  },

  async audit(el) {
    const logs = await api("/yonetim/audit", { query: { limit: 300 } });
    const ACT = { OLUSTUR: "good", GUNCELLE: "info", SIL: "crit", PASIF: "warn", GIRIS: "muted", GIRIS_HATALI: "crit", ICE_AKTAR: "info" };
    el.append(h("div", { class: "card" }, h("h2", {}, "İşlem kayıtları (son 300)"),
      h("p", { class: "muted small" }, "Her ekleme, değişiklik, silme, giriş ve içe aktarma kim tarafından, ne zaman ve hangi IP'den yapıldığıyla saklanır. Silinen kayıtların tüm içeriği burada durur."),
      table([
        { ad: "Zaman", k: (l) => new Date(l.created_at + "Z").toLocaleString("tr-TR") },
        { ad: "Kullanıcı", k: "username" }, { ad: "İşlem", k: (l) => badge(l.action, ACT[l.action] ?? "muted") },
        { ad: "Kayıt", k: (l) => `${l.entity}${l.entity_id ? " #" + l.entity_id : ""}` },
        { ad: "Ayrıntı", k: (l) => (l.detail ?? "").slice(0, 160) }, { ad: "IP", k: "ip" },
      ], logs)));
  },

  async bildirim(el) {
    const list = await api("/yonetim/bildirimler");
    const ST = { GONDERILDI: "good", BEKLIYOR: "info", HATA: "crit", SAGLAYICI_YOK: "warn" };
    el.append(
      h("div", { class: "card" }, h("h2", {}, "Bildirim kanalları"),
        h("p", {}, "E-posta (Resend), SMS (Netgsm / İleti Merkezi vb.) ve WhatsApp Business (Meta Cloud API) anahtarları güvenlik için Cloudflare'de gizli değişken olarak tanımlanır — README'deki “Bildirimler” bölümüne bakın."),
        h("div", { class: "btn-row" },
          h("button", { class: "btn", onclick: () => formDialog("Test bildirimi gönder", [
            { ad: "Kanal", k: "kanal", tip: "select", bos: false, secenek: [["EMAIL", "E-posta"], ["SMS", "SMS"], ["WHATSAPP", "WhatsApp"]] },
            { ad: "Alıcı (e-posta veya telefon)", k: "alici", zorunlu: true },
          ], async (v) => { const r = await api("/yonetim/bildirimler/test", { method: "POST", body: v }); toast(r.durum === "GONDERILDI" ? "Gönderildi" : r.durum === "SAGLAYICI_YOK" ? "Sağlayıcı anahtarı tanımlı değil" : "Gönderilemedi", r.durum !== "GONDERILDI"); refresh(); }) }, "📨 Test gönder"),
          h("button", { class: "btn", onclick: async () => { const r = await api("/yonetim/bildirimler/tekrar-dene", { method: "POST" }); toast(JSON.stringify(r)); refresh(); } }, "🔁 Bekleyenleri yeniden dene"))),
      h("div", { class: "card section" }, h("h2", {}, "Gönderim geçmişi"),
        list.length ? table([
          { ad: "Zaman", k: (n) => new Date(n.created_at + "Z").toLocaleString("tr-TR") }, { ad: "Kanal", k: "channel" }, { ad: "Alıcı", k: "recipient" },
          { ad: "Durum", k: (n) => badge(n.status, ST[n.status] ?? "muted") }, { ad: "Konu", k: "subject" }, { ad: "Hata", k: "error" },
        ], list) : h("div", { class: "empty-state" }, "Henüz bildirim yok.")));
  },

  async yedek(el) {
    const r2 = await api("/yonetim/yedekler");
    el.append(h("div", { class: "card" }, h("h2", {}, "💾 Yedekleme"),
      h("p", {}, "Üç katmanlı koruma: (1) Cloudflare D1 son 30 günü dakika hassasiyetinde saklar (Time Travel), (2) R2 bağlıysa her sabah tam yedek alınır ve 90 gün tutulur, (3) istediğiniz an aşağıdan tam yedeği indirebilirsiniz."),
      h("a", { class: "btn primary", href: "/api/yonetim/yedek" }, "⬇️ Tam yedeği indir (JSON)"),
      h("h3", { class: "section" }, "Otomatik R2 yedekleri"),
      r2.etkin ? table([{ ad: "Dosya", k: "ad" }, { ad: "Boyut", k: (o) => `${Math.round(o.boyut / 1024)} KB` }, { ad: "Tarih", k: (o) => new Date(o.tarih).toLocaleString("tr-TR") }], r2.dosyalar)
        : h("div", { class: "info-box" }, r2.mesaj)));
  },

  async sistem(el) {
    const rows = await api("/ana-veri/ayarlar");
    const LABELS = { sirket_adi: "Şirket adı", sirket_vkn: "Şirket VKN (e-Fatura yön tespiti)", dusuk_kasa_esigi: "Düşük nakit uyarı eşiği (TL)", buyuk_gecikme_tutari: "Büyük gecikme tutarı (TL)", uyari_gun_once: "Vade uyarısı kaç gün önce" };
    const all = Object.keys(LABELS).map((k) => ({ key: k, value: rows.find((r) => r.key === k)?.value ?? "" }));
    el.append(h("div", { class: "card" }, h("h2", {}, "Sistem ayarları"),
      table([{ ad: "Ayar", k: (r) => LABELS[r.key] }, { ad: "Değer", k: "value" }, { ad: "", k: (r) => h("button", { class: "btn sm", onclick: () => formDialog(LABELS[r.key], [{ ad: "Değer", k: "value", deger: r.value, zorunlu: true }], async (v) => {
        if (rows.some((x) => x.key === r.key)) await api(`/ana-veri/ayarlar/${r.key}`, { method: "PUT", body: v });
        else await api("/ana-veri/ayarlar", { method: "POST", body: { key: r.key, value: v.value } });
        toast("Kaydedildi"); refresh();
      }) }, "✏️") }], all)));
  },
};

const PERM = { "read:finance": "Finans görüntüleme", "read:sales": "Satış görüntüleme", "read:orders": "Sipariş görüntüleme", "read:master": "Tanımları görüntüleme", "write:finance": "Tahsilat/ödeme/çek girişi", "write:orders": "Sipariş girişi", "write:sales": "Satış girişi", "write:master": "Tanım düzenleme", import: "İçe aktarma", admin: "Yönetim" };
const permName = (p) => PERM[p] ?? p;

async function setup2fa() {
  const s = await api("/auth/2fa/baslat", { method: "POST" });
  const qrBox = h("div", { style: { background: "#fff", padding: "12px", borderRadius: "12px", width: "fit-content" } });
  await loadQr().then(() => {
    const q = window.qrcode(0, "M"); q.addData(s.uri); q.make();
    qrBox.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: false }); // kütüphane çıktısı, kullanıcı verisi içermez
  }).catch(() => qrBox.append("QR kodu yüklenemedi; anahtarı elle girin."));
  formDialog("İki aşamalı doğrulamayı etkinleştir", [
    { ad: "Uygulamadaki 6 haneli kod", k: "kod", zorunlu: true },
  ], async (v) => {
    await api("/auth/2fa/etkinlestir", { method: "POST", body: v });
    toast("İki aşamalı doğrulama açıldı"); refresh();
  }, {
    submitText: "Doğrula ve aç",
    extra: h("div", { class: "section" },
      h("p", {}, "1) Telefonunuzda Google Authenticator veya Microsoft Authenticator uygulamasını açın. 2) QR kodu okutun. 3) Uygulamanın gösterdiği 6 haneli kodu yukarıya yazın."),
      qrBox,
      h("p", { class: "small" }, "Elle giriş anahtarı: ", h("code", { style: { fontSize: "1rem", wordBreak: "break-all" } }, s.gizliAnahtar))),
  });
}

function loadQr() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = "/vendor/qrcode-generator-1.4.4.js";
    sc.onload = res; sc.onerror = rej;
    document.head.append(sc);
  });
}

