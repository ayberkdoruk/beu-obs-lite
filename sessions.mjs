import { randomUUID } from "node:crypto";

const sessions = new Map();
const idleLimit = 20 * 60 * 1000;

function purge(now) {
  for (const [id, session] of sessions) {
    if (now - session.lastUsed >= idleLimit) sessions.delete(id);
  }
}
setInterval(() => purge(Date.now()), 60_000).unref();

// Sekme anahtarı tek başına oturuma erişim sağlamaz. Her sekmenin ayrıca
// tarayıcı tarafından gönderilen, JavaScript'e kapalı bir çerezi vardır.
export function sessionFor(path, method, headers, now = Date.now()) {
  const tab = headers["x-obs-tab"];
  if (!/^[a-f0-9-]{36}$/.test(tab)) return {};
  purge(now);
  const prefix = "beun_" + tab + "=";
  const id = headers.cookie?.split(/;\s*/).find(pair => pair.startsWith(prefix))?.slice(prefix.length);
  let session = sessions.get(id);
  if (session?.tab !== tab) session = undefined;

  // İlk açılış, çıkış ve güvenlik kodu yenileme yeni bir giriş sayfası ister.
  // Eski oturumu OBS'ye bağlanmadan önce iptal et.
  if (method === "GET" && path === "/oibs/std/login.aspx") {
    if (session) sessions.delete(id);
    if (sessions.size >= 64) sessions.delete(sessions.keys().next().value);
    const token = randomUUID();
    const jar = new Map();
    sessions.set(token, { tab, jar, lastUsed: now });
    return { jar, cookie: prefix + token + "; Path=/oibs/; HttpOnly; SameSite=Strict" };
  }
  if (!session) return {};
  session.lastUsed = now;
  return { jar: session.jar };
}
