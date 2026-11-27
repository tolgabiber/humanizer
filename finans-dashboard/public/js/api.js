// API istemcisi: JSON istekleri, oturum düşerse giriş ekranına döner.
export class ApiError extends Error {}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export async function api(path, { method = "GET", body, query } = {}) {
  let url = "/api" + path;
  if (query) {
    const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== "" && v !== undefined && v !== null));
    if ([...qs].length) url += (url.includes("?") ? "&" : "?") + qs;
  }
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !path.startsWith("/auth/login")) {
    onUnauthorized();
    throw new ApiError("Oturum süresi doldu.");
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(data?.hata ?? `İstek başarısız (${res.status})`);
  return data;
}

/** CSV indirme bağlantısı (Excel) */
export function downloadUrl(path, query = {}) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== "" && v != null));
  return "/api" + path + (path.includes("?") ? "&" : "?") + qs;
}
