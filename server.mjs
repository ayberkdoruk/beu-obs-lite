import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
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
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://cdn.beun.edu.tr https://cdn1.beun.edu.tr; frame-src blob:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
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
    const request = new Request(url, {
      method: req.method, headers: req.headers,
      ...(req.method === "POST" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
    });
    const response = await worker.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    Readable.fromWeb(response.body).on("error", () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(502);
    res.end("BEUN OBS unavailable");
  }
});
server.listen(port, host, () => console.log("BEUN OBS Lite  " + origin + "  (Ctrl+C)"));
