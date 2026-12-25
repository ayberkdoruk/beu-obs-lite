import { test } from "node:test";
import assert from "node:assert/strict";
import proxy from "../worker/src/index.js";

const local = "http://127.0.0.1:8799";
const obs = "https://obs.beun.edu.tr";
const login = "/oibs/std/login.aspx";
const headers = { Origin: local, "X-OBS-Referer": obs + login, "X-OBS-Cookie": "fixture=test" };

test("OBS post and redirect stay on BEUN and update the session", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) return new Response(null, {
      status: 302, headers: { Location: "index.aspx", "Set-Cookie": "fixture=next; Secure; HttpOnly" },
    });
    return new Response("ok");
  });
  const res = await proxy.fetch(new Request(local + login, { headers, method: "POST", body: "test" }));
  assert.equal(calls[0].url, obs + login);
  assert.equal(calls[0].init.headers.get("cookie"), "fixture=test");
  assert.equal(calls[1].url, obs + "/oibs/std/index.aspx");
  assert.equal(calls[1].init.method, "GET");
  assert.equal(calls[1].init.body, undefined);
  assert.equal(calls[1].init.headers.get("cookie"), "fixture=next");
  assert.equal(res.headers.get("X-OBS-Set-Cookie"), "fixture=next");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});

test("reject requests from other origins and block external redirects", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.redirect("https://example.invalid/"));
  const foreign = new Request(local + login, { headers: { ...headers, Origin: "https://example.invalid" } });
  assert.equal((await proxy.fetch(foreign)).status, 403);
  assert.equal((await proxy.fetch(new Request(local + "/__site/file", { headers }))).status, 404);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal((await proxy.fetch(new Request(local + login, { headers }))).status, 502);
  assert.equal(mock.mock.callCount(), 1);
});

test("university homepage receives no student information", async t => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://beun.edu.tr/");
    assert.equal(new Headers(init.headers).has("Cookie"), false);
    assert.equal(new Headers(init.headers).has("X-OBS-Cookie"), false);
    assert.equal(init.redirect, "error");
    return new Response("news");
  });
  const res = await proxy.fetch(new Request(local + "/__site/home", { headers }));
  assert.equal(await res.text(), "news");
});
