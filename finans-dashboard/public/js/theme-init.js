// Kayıtlı tema ve yazı boyutu tercihini sayfa çizilmeden önce uygular.
try {
  var t = localStorage.getItem("fd-tema");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  var f = localStorage.getItem("fd-yazi");
  if (f) document.documentElement.dataset.font = f;
} catch (e) { /* gizli sekme vb. */ }
