/**
 * 拾光小栈 · Cloudflare Pages 动态后端（_worker.js 高级模式）
 * 能力：公开读取数据 + 密码登录 + 邮箱验证码登录（Brevo API 发信）+ 令牌鉴权写入
 *       + 相册图片上传（存 KV 的 media:* 键，经 /media/<id> 公开读取）
 *
 * Pages 项目环境变量配置（Settings → 环境变量）：
 *   KV 绑定：BLOG_DATA
 *   D1 绑定：BLOG_VIEWS（表 views：slug TEXT PRIMARY KEY, views INTEGER）
 *   Secret：ADMIN_PASS（云端登录密码）
 *   Secret：API_SIGN（令牌签名密钥）
 *   Secret：BREVO_KEY（Brevo API Key，用于发送验证码邮件）
 *   Secret：MAIL_SENDER（已验证的发件邮箱，如 717583885@qq.com）
 *   变量：ADMIN_EMAILS（允许接收验证码的邮箱，逗号分隔）
 */

const NAMES = ["profile", "posts", "deleted-posts", "album", "music", "mood"];
const VIEW_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp"]);
const IMAGE_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
};
const EXT_OF_TYPE = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/bmp": "bmp",
};
const MEDIA_PATH = /^[a-f0-9]{32}\.(jpg|png|gif|webp|avif|bmp)$/;
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: JSON_HEADERS });
}

function cleanBase64(raw) {
  const s = String(raw || "");
  const comma = s.startsWith("data:") ? s.indexOf(",") : -1;
  return (comma >= 0 ? s.slice(comma + 1) : s).replace(/\s+/g, "");
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/* 按文件头识别图片类型，不信任客户端传来的 MIME/文件名 */
function sniffImageType(bytes) {
  if (bytes.length < 2) return "";
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 40)));
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return "image/gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image/webp";
  if (head.startsWith("BM")) return "image/bmp";
  if (head.slice(4, 8) === "ftyp" && (head.slice(8, 40).includes("avif") || head.slice(8, 40).includes("avis")))
    return "image/avif";
  return "";
}

async function handleUpload(request, env) {
  if (!(await verifyToken(request, env))) return json({ ok: false, message: "未登录或登录已过期" }, 401);

  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, message: "请求格式错误" }, 400); }

  const name = String(body.name || "");
  const extMatch = /\.([a-z0-9]+)$/i.exec(name);
  const ext = extMatch ? extMatch[1].toLowerCase() : "";
  if (!IMAGE_EXTENSIONS.has(ext)) {
    return json({ ok: false, message: "只支持图片文件（jpg/png/gif/webp/avif/bmp）" }, 415);
  }

  const b64 = cleanBase64(body.b64);
  if (!b64) return json({ ok: false, message: "缺少图片内容" }, 400);
  if (b64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8) {
    return json({ ok: false, message: "图片超过 12MB，请先压缩" }, 413);
  }

  let bytes;
  try { bytes = base64ToBytes(b64); }
  catch (e) { return json({ ok: false, message: "图片内容不是有效的 Base64" }, 400); }
  if (!bytes.length) return json({ ok: false, message: "图片内容为空" }, 400);
  if (bytes.length > MAX_IMAGE_BYTES) return json({ ok: false, message: "图片超过 12MB，请先压缩" }, 413);

  const type = sniffImageType(bytes);
  if (!type) return json({ ok: false, message: "文件内容不是受支持的图片格式" }, 415);

  const id = crypto.randomUUID().replace(/-/g, "") + "." + EXT_OF_TYPE[type];
  await env.BLOG_DATA.put("media:" + id, bytes, { metadata: { contentType: type } });
  return json({ ok: true, path: "/media/" + id, size: bytes.length, type });
}

async function serveMedia(pathname, env) {
  const id = pathname.slice("/media/".length);
  if (!MEDIA_PATH.test(id)) return json({ ok: false, message: "图片不存在" }, 404);

  const bytes = await env.BLOG_DATA.get("media:" + id, { type: "arrayBuffer", cacheTtl: 86400 });
  if (!bytes) return json({ ok: false, message: "图片不存在" }, 404);

  const ext = id.slice(id.lastIndexOf(".") + 1);
  return new Response(bytes, {
    headers: {
      "Content-Type": IMAGE_TYPES[ext] || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/* 文章浏览量：D1 强一致存储；GET 公开读取全部计数；POST {slug} 原子 +1（每次进入计一次） */
async function handleViews(request, env) {
  const db = env.BLOG_VIEWS;
  if (!db) return json({ ok: false, message: "浏览量存储未配置（缺少 D1 绑定 BLOG_VIEWS）" }, 500);

  if (request.method === "GET") {
    try {
      const res = await db.prepare("SELECT slug, views FROM views").all();
      const views = {};
      for (const row of res.results || []) {
        const n = Number(row.views);
        if (row.slug && Number.isFinite(n)) views[row.slug] = Math.max(0, Math.floor(n));
      }
      return json({ ok: true, data: views });
    } catch (e) {
      return json({ ok: false, message: "读取浏览量失败" }, 500);
    }
  }
  if (request.method !== "POST") return json({ ok: false, message: "不支持的请求方法" }, 405);

  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, message: "请求格式错误" }, 400); }
  const slug = String((body && body.slug) || "");
  if (!VIEW_SLUG_RE.test(slug)) return json({ ok: false, message: "文章标识不合法" }, 400);

  try {
    const row = await db
      .prepare("INSERT INTO views (slug, views) VALUES (?, 1) ON CONFLICT(slug) DO UPDATE SET views = views + 1 RETURNING views")
      .bind(slug)
      .first();
    return json({ ok: true, slug, views: Math.max(0, Number(row && row.views) || 1) });
  } catch (e) {
    return json({ ok: false, message: "浏览量保存失败" }, 500);
  }
}

function b64url(bytes) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmacSign(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))));
}

async function makeToken(env, days = 7) {
  const exp = Date.now() + days * 86400_000;
  const payload = b64url(new TextEncoder().encode(String(exp)));
  const sig = await hmacSign(env.API_SIGN, payload);
  return payload + "." + sig;
}

async function verifyToken(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  const expect = await hmacSign(env.API_SIGN, payload);
  if (sig !== expect) return false;
  return Number(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) > Date.now();
}

/* ---------------- 验证码：Brevo API 发信 ---------------- */
async function sendCode(env, email) {
  if (!env.BREVO_KEY) {
    return json({ ok: false, message: "Brevo API Key 未配置：注册 brevo.com 并验证发件人后，把 API Key 填入 Pages 环境变量 BREVO_KEY" }, 500);
  }
  const allow = String(env.ADMIN_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.includes(email)) {
    return json({ ok: false, message: "该邮箱不在管理员名单里" }, 403);
  }
  /* 60 秒重发冷却：冷却键 TTL 60s 自动消失 */
  const cd = await env.BLOG_DATA.get("code:cd:" + email);
  if (cd) return json({ ok: false, message: "发送太频繁，请 1 分钟后再试" }, 429);

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_KEY, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "拾光小栈", email: env.MAIL_SENDER },
      to: [{ email }],
      subject: "拾光小栈后台登录验证码",
      textContent: `你的后台登录验证码是：${code}\n\n5 分钟内有效。若非本人操作请忽略本邮件。`,
    }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return json({ ok: false, message: "Brevo 发送失败（" + r.status + "）：" + t.slice(0, 140) }, 502);
  }
  await env.BLOG_DATA.put("code:" + email, code, { expirationTtl: 300 });  /* 5 分钟有效 */
  await env.BLOG_DATA.put("code:cd:" + email, "1", { expirationTtl: 60 });
  return json({ ok: true, message: "验证码已发送到 " + email });
}

async function verifyCode(env, email, code) {
  const saved = await env.BLOG_DATA.get("code:" + email);
  if (!saved || saved !== code) {
    return json({ ok: false, message: "验证码错误或已过期" }, 403);
  }
  await env.BLOG_DATA.delete("code:" + email);
  await env.BLOG_DATA.delete("code:cd:" + email);
  return json({ ok: true, token: await makeToken(env) });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: JSON_HEADERS });

    const url = new URL(request.url);
    if (url.pathname === "/api/views") return await handleViews(request, env);
    const name = url.pathname.replace(/^\/api\//, "").replace(/\.json$/, "").replace(/^\//, "");

    if (url.pathname === "/api/upload") {
      if (request.method !== "POST") return json({ ok: false, message: "不支持的请求方法" }, 405);
      return await handleUpload(request, env);
    }
    if (url.pathname.startsWith("/media/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return json({ ok: false, message: "不支持的请求方法" }, 405);
      }
      return await serveMedia(url.pathname, env);
    }

    if (url.pathname === "/api/sendcode" && request.method === "POST") {
      let body;
      try { body = await request.json(); }
      catch (e) { return json({ ok: false, message: "请求格式错误" }, 400); }
      return await sendCode(env, String(body.email || "").trim().toLowerCase());
    }
    if (url.pathname === "/api/verifycode" && request.method === "POST") {
      let body;
      try { body = await request.json(); }
      catch (e) { return json({ ok: false, message: "请求格式错误" }, 400); }
      return await verifyCode(env, String(body.email || "").trim().toLowerCase(), String(body.code || "").trim());
    }

    if (url.pathname === "/api/login" && request.method === "POST") {
      let body;
      try { body = await request.json(); }
      catch (e) { return json({ ok: false, message: "请求格式错误" }, 400); }
      if (!env.ADMIN_PASS) return json({ ok: false, message: "Worker 未设置 ADMIN_PASS 变量" }, 500);
      /* 防爆破：同一 IP 连续错 5 次锁 10 分钟 */
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const failKey = "loginfail:" + ip;
      const fails = parseInt((await env.BLOG_DATA.get(failKey)) || "0");
      if (fails >= 5) return json({ ok: false, message: "尝试次数过多，请 10 分钟后再试" }, 429);
      if (String(body.password || "") === env.ADMIN_PASS) {
        await env.BLOG_DATA.delete(failKey);
        return json({ ok: true, token: await makeToken(env) });
      }
      await env.BLOG_DATA.put(failKey, String(fails + 1), { expirationTtl: 600 });
      return json({ ok: false, message: "密码不对（剩余尝试次数：" + (4 - fails) + "）" }, 403);
    }

    if (!NAMES.includes(name)) return json({ ok: false, message: "未知数据名称" }, 404);

    if (request.method === "GET") {
      try {
        const v = await env.BLOG_DATA.get("data:" + name);
        return json({ ok: true, data: v ? JSON.parse(v) : null });
      } catch (e) { return json({ ok: false, message: "读取失败" }, 500); }
    }

    if (request.method === "POST") {
      if (!(await verifyToken(request, env))) {
        return json({ ok: false, message: "未登录或登录已过期" }, 401);
      }
      try {
        const body = await request.json();
        const content = body.data !== undefined ? body.data : body;
        await env.BLOG_DATA.put("data:" + name, JSON.stringify(content));
        return json({ ok: true, message: "已保存，前台立即生效" });
      } catch (e) { return json({ ok: false, message: "保存失败：" + e.message }, 500); }
    }

    return json({ ok: false, message: "不支持的请求方法" }, 405);
  },
};
