/*
 * 云端相册上传回归测试（零依赖，Node 内置 test runner）
 * 运行：node --test scripts/test_cloud_upload.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function makeKv() {
  const store = new Map();
  return {
    store,
    async get(key, opts) {
      const value = store.get(key);
      if (value === undefined) return null;
      if (opts && opts.type === "arrayBuffer") {
        if (value instanceof Uint8Array) {
          return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
        }
        return new TextEncoder().encode(String(value)).buffer;
      }
      return value instanceof Uint8Array ? new TextDecoder().decode(value) : String(value);
    },
    async put(key, value) {
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

async function loadWorker() {
  const source = fs.readFileSync(path.join(ROOT, "cloudflare/worker.js"), "utf8");
  const mod = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  return mod.default;
}

function makeEnv() {
  return { BLOG_DATA: makeKv(), ADMIN_PASS: "test-pass", API_SIGN: "test-sign-secret" };
}

async function login(worker, env) {
  const res = await worker.fetch(
    new Request("https://api.example/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: env.ADMIN_PASS }),
    }),
    env
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.token);
  return data.token;
}

function uploadRequest(token, body) {
  return new Request("https://api.example/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
}

test("云端上传：登录后可上传图片并从 /media 读取", async () => {
  const worker = await loadWorker();
  const env = makeEnv();
  const token = await login(worker, env);
  const res = await worker.fetch(uploadRequest(token, { name: "shot.png", b64: PNG_B64 }), env);
  const text = await res.clone().text();
  assert.equal(res.status, 200, text);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.path, /^\/media\/[a-f0-9]{32}\.png$/);

  const image = await worker.fetch(new Request("https://api.example" + data.path), env);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.equal(image.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(PNG_B64, "base64"));
});

test("云端上传：无令牌返回 401，非图片内容被拒绝", async () => {
  const worker = await loadWorker();
  const env = makeEnv();

  const anon = await worker.fetch(uploadRequest("", { name: "shot.png", b64: PNG_B64 }), env);
  assert.equal(anon.status, 401);

  const token = await login(worker, env);
  const notImage = await worker.fetch(
    uploadRequest(token, { name: "evil.png", b64: Buffer.from("<html>not an image</html>").toString("base64") }),
    env
  );
  assert.equal(notImage.status, 415);
});

function loadAdmin({ hostname, cfToken = "", cloudApi = "", adminPat = "" }) {
  const storage = new Map();
  if (cfToken) storage.set("cfToken", cfToken);
  if (adminPat) storage.set("adminPat", adminPat);
  const statusEl = { textContent: "", style: {} };
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return { ok: true, status: 200, json: async () => ({ ok: true, path: "/media/abc123.png" }) };
  };
  const ctx = {
    console,
    URL,
    TextEncoder,
    TextDecoder,
    setTimeout,
    clearTimeout,
    crypto: globalThis.crypto,
    fetch,
    window: { CLOUD_API: cloudApi },
    location: { hostname },
    sessionStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
      addEventListener() {},
      querySelector(sel) {
        return sel === "#adminStatus" ? statusEl : { style: {}, textContent: "", addEventListener() {}, querySelector() { return null; } };
      },
      querySelectorAll() {
        return [];
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/js/admin.js"), "utf8"), ctx, { filename: "admin.js" });
  return { ctx, calls, statusEl };
}

test("后台：云端登录模式下走 /api/upload 并得到可用的图片地址", async () => {
  const { ctx, calls } = loadAdmin({
    hostname: "cxjback.dpdns.org",
    cfToken: "cloud-token",
    cloudApi: "https://api.example",
  });
  const url = await vm.runInContext("uploadImage('shot.png', 'AAAA')", ctx);
  assert.equal(url, "https://api.example/media/abc123.png");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.example/api/upload");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, "Bearer cloud-token");
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body, { name: "shot.png", b64: "AAAA" });
});

test("后台：本地模式仍走本地 /api/upload，不误发到云端", async () => {
  const { ctx, calls } = loadAdmin({ hostname: "127.0.0.1", cloudApi: "https://api.example" });
  await vm.runInContext("uploadImage('shot.png', 'AAAA')", ctx);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/upload");
});
