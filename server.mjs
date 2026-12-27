import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { sessionFor } from "./sessions.mjs";
import worker from "./worker/src/index.js";

const host = "127.0.0.1";
const port = 8799;
const origin = "http://" + host + ":" + port;
const assets = new Set(["index.html", "app.js", "i18n.js", "parser.js", "prefs.js", "style.css", "utilities.css", "coast.svg"]);
const mime = { js: "text/javascript", html: "text/html", css: "text/css", svg: "image/svg+xml" };

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://cdn.beun.edu.tr https://cdn1.beun.edu.tr; object-src 'none'; frame-src blob:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
  try {
    if (req.headers.host !== host + ":" + port || !req.url.startsWith("/") || req.url.startsWith("//")) {
      return res.writeHead(403).end();
    }
    const url = new URL(req.url, origin);
    if (url.origin !== origin || (req.headers.origin && req.headers.origin !== origin)) return res.writeHead(403).end();
    const file = url.pathname.slice(1) || "index.html";
    if (assets.has(file) && req.method === "GET") {
      const body = await readFile(new URL(file, import.meta.url));
      res.setHeader("Content-Type", mime[file.split(".").pop()] + "; charset=utf-8");
      return res.end(body);
    }
    if (!["GET", "POST"].includes(req.method)) return res.writeHead(405).end();
    if (req.method === "POST") {
      if (req.headers.origin !== origin) return res.writeHead(403).end();
      if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers["content-type"] || "")) return res.writeHead(415).end();
      const size = Number(req.headers["content-length"]);
      if (!Number.isFinite(size) || size > 2 * 1024 * 1024) return res.writeHead(413).end();
    }
    let jar;
    if (url.pathname.startsWith("/oibs/")) {
      if (!req.headers["x-obs-referer"] || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) {
        return res.writeHead(403).end();
      }
      const session = sessionFor(url.pathname, req.method, req.headers);
      if (session.cookie) res.setHeader("Set-Cookie", session.cookie);
      if (!session.jar) return res.writeHead(401, { "X-OBS-Final-Url": "/oibs/std/login.aspx" }).end();
      jar = session.jar;
    }
    const request = new Request(url, {
      method: req.method, headers: req.headers,
      ...(req.method === "POST" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
    });
    const response = await worker.fetch(request, jar);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    Readable.fromWeb(response.body).on("error", () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(502);
    res.end("BEUN OBS unavailable");
  }
});
server.listen(port, host, () => console.log("BEUN OBS Lite  " + origin + "  (Ctrl+C)"));
