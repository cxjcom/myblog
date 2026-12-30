/* ============================================================
   文章数据 —— 唯一数据源
   新增文章步骤：
   1. 在 posts/ 目录新建 <slug>.html（可复制 posts/_template.html）
   2. 在下方 BUILTIN_POSTS 数组最前面加一条元数据
   列表、搜索、归档、RSS 都会自动更新（RSS 需手动同步 feed.xml）。
   ============================================================ */
window.BUILTIN_POSTS = [
  {
    slug: "build-log-2026",
    title: "建站日志：这个博客是怎么长出来的",
    date: "2026-10-26",
    tags: ["随笔", "工具"],
    cover: "g1",
    featured: true,
    minutes: 6,
    words: 1700,
    summary: "三周、53 次提交、32 个版本标签：从一行 HTML 到相册音乐空间与自动部署的完整记录，含翻车与回滚实录。",
    keywords: "建站 博客 git 回滚 github pages 静态站",
  },
  {
    slug: "hello-world",
    title: "你好，世界：我的博客正式开张",
    date: "2026-10-24",
    tags: ["随笔"],
    cover: "g1",
    featured: true,
    minutes: 4,
    words: 1500,
    summary: "搭建这座小站的过程与心情，以及我为什么想在互联网上拥有一个完全属于自己的角落。",
    keywords: "建站 开张 上线 github pages 静态博客",
  },
  {
    slug: "why-i-write",
    title: "为什么我要开始写博客",
    date: "2026-10-18",
    tags: ["随笔", "思考"],
    cover: "g5",
    featured: true,
    minutes: 5,
    words: 1900,
    summary: "写作是思考的显影液。聊聊输出如何倒逼输入，以及我希望坚持写作能带来的三个变化。",
    keywords: "写作 输出 思考 复利 记录",
  },
  {
    slug: "frontend-roadmap",
    title: "2026 前端学习路线（个人重制版）",
    date: "2026-10-10",
    tags: ["技术"],
    cover: "g2",
    featured: false,
    minutes: 7,
    words: 2600,
    summary: "从 HTML/CSS 基础到工程化与 AI 辅助开发，一份我亲测有效、持续更新的前端学习路线图。",
    keywords: "前端 javascript css react 学习路线 入门 教程",
  },
  {
    slug: "productivity-tools",
    title: "我的效率工具箱（2026 版）",
    date: "2026-09-28",
    tags: ["工具"],
    cover: "g4",
    featured: false,
    minutes: 6,
    words: 2100,
    summary: "覆盖笔记、任务、终端与自动化的个人工具清单，以及我挑选工具时遵循的三条原则。",
    keywords: "效率 工具 软件 清单 obsidian vs code 终端",
  },
  {
    slug: "reading-notes",
    title: "秋日读书笔记：最近读完的三本书",
    date: "2026-09-15",
    tags: ["读书"],
    cover: "g3",
    featured: false,
    minutes: 5,
    words: 1800,
    summary: "《置身事内》《夜晚的潜水艇》《纳瓦尔宝典》——三本气质迥异的书，带来三种不同的收获。",
    keywords: "读书 书评 笔记 摘抄",
  },
  {
    slug: "letter-to-future",
    title: "写给一年后的自己",
    date: "2026-09-01",
    tags: ["生活"],
    cover: "g6",
    featured: false,
    minutes: 3,
    words: 1200,
    summary: "一封慢递信：关于健康、创作与勇气的几个约定，明年今日拆封对账。",
    keywords: "目标 计划 年度 慢递 信",
  },
];
/* 内置文章（posts/*.html）的元数据快照；window.POSTS 会在下方合并自定义文章后重写 */
window.POSTS = [...window.BUILTIN_POSTS];

/* ============================================================
   自定义文章：仓库 data/posts.json（所有人可见）
   已删除的内置文章：data/deleted-posts.json / 云端 data:deleted-posts（slug 列表）
   ============================================================ */
const POSTS_ROOT = /\/posts\//.test(location.pathname) ? "../" : "./";
function customPostUrl(slug) {
  return POSTS_ROOT + "post.html?slug=" + encodeURIComponent(slug);
}

/* ============================================================
   浏览量：云端 KV（/api/views）优先；本地开发走 /api/views；
   都不可用时退回浏览器 localStorage，保证页面仍可显示计数
   ============================================================ */
window.VIEWS = {};
const VIEWS_LOCAL_KEY = "blog.views.local.v1";
const VIEWS_KNOWN_KEY = "blog.views.known.v1";
const VIEWS_DEDUPE_KEY = "blog.views.dedupe.v1";
const VIEWS_DEDUPE_MS = 24 * 60 * 60 * 1000; /* 同一浏览器同一篇文章每天只计一次 */
const IS_LOCAL_HOST = ["127.0.0.1", "localhost"].includes(location.hostname);

function readLocalViewExtras() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWS_LOCAL_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}

function writeLocalViewExtras(v) {
  try { localStorage.setItem(VIEWS_LOCAL_KEY, JSON.stringify(v)); } catch (e) {}
}

/* 本机已知的最新服务端计数：KV 读取有最长约 60 秒延迟，展示时取 max 避免数字回退 */
function readKnownViews() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWS_KNOWN_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}

function writeKnownViews(v) {
  try { localStorage.setItem(VIEWS_KNOWN_KEY, JSON.stringify(v)); } catch (e) {}
}

function readViewDedupe() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWS_DEDUPE_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}

function writeViewDedupe(v) {
  try { localStorage.setItem(VIEWS_DEDUPE_KEY, JSON.stringify(v)); } catch (e) {}
}

function normalizeViewCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

window.formatPostViews = function (n) {
  return normalizeViewCount(n).toLocaleString("zh-CN");
};
window.getPostViews = function (slug) {
  return normalizeViewCount((window.VIEWS || {})[slug]);
};
window.postViewsHTML = function (slug) {
  const safe = String(slug == null ? "" : slug).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return `<span class="post-views"><span data-view-count="${safe}">${window.formatPostViews(window.getPostViews(slug))}</span> 浏览</span>`;
};

function syncViewBadges(slug) {
  if (!slug) return;
  const value = window.formatPostViews(window.getPostViews(slug));
  [...document.querySelectorAll("[data-view-count]")].forEach((el) => {
    if (el.dataset.viewCount === String(slug)) el.textContent = value;
  });
}

window.VIEWS_READY = (async () => {
  let base = {};
  let cloudOk = false;
  if (!IS_LOCAL_HOST) {
    try {
      const cloud = await cfGet("views");
      if (cloud && typeof cloud === "object" && !Array.isArray(cloud)) {
        base = cloud;
        cloudOk = true;
      }
    } catch (e) {}
  }
  if (!Object.keys(base).length) {
    try {
      const r = await fetch(POSTS_ROOT + "data/views.json?v=" + Date.now(), { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        if (j && typeof j === "object" && !Array.isArray(j)) base = j;
      }
    } catch (e) {}
  }
  const out = {};
  Object.keys(base).forEach((k) => {
    const n = normalizeViewCount(base[k]);
    if (n) out[k] = n;
  });
  /* 云端可用时以云端为准；只有云端不可用才叠加本机兜底计数 */
  const extras = cloudOk ? {} : readLocalViewExtras();
  Object.keys(extras).forEach((k) => {
    const n = normalizeViewCount(extras[k]);
    if (n) out[k] = (out[k] || 0) + n;
  });
  const known = readKnownViews();
  Object.keys(known).forEach((k) => {
    const n = normalizeViewCount(known[k]);
    if (n > (out[k] || 0)) out[k] = n;
  });
  window.VIEWS = out;
  return out;
})();

window.recordPostView = async function (slug) {
  if (!slug) return 0;
  try { await window.VIEWS_READY; } catch (e) {}
  /* 去重：同一浏览器同一篇文章 24 小时内只计一次（刷新/重复点进不增加） */
  const now = Date.now();
  const dedupe = readViewDedupe();
  const last = Number(dedupe[slug]) || 0;
  if (last > 0 && now >= last && now - last < VIEWS_DEDUPE_MS) {
    syncViewBadges(slug);
    return window.getPostViews(slug);
  }
  let count = null;
  if (IS_LOCAL_HOST) {
    try {
      const r = await fetch("/api/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j && j.ok) count = normalizeViewCount(j.views);
    } catch (e) {}
  } else if (window.CLOUD_API) {
    try {
      const base = String(window.CLOUD_API).replace(/\/+$/, "");
      const r = await fetch(base + "/api/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j && j.ok) count = normalizeViewCount(j.views);
    } catch (e) {}
  }
  if (count === null) {
    /* 没有云端/本地接口时，至少在本机浏览器里累计 */
    const extras = readLocalViewExtras();
    extras[slug] = normalizeViewCount(extras[slug]) + 1;
    writeLocalViewExtras(extras);
    count = window.getPostViews(slug) + 1;
  } else {
    /* 服务器已记录：清掉该文章的本机兜底增量，避免之后重复叠加 */
    const extras = readLocalViewExtras();
    if (Object.prototype.hasOwnProperty.call(extras, slug)) {
      delete extras[slug];
      writeLocalViewExtras(extras);
    }
    const known = readKnownViews();
    known[slug] = Math.max(normalizeViewCount(known[slug]), count);
    writeKnownViews(known);
    dedupe[slug] = Date.now();
    writeViewDedupe(dedupe);
  }
  window.VIEWS[slug] = count;
  syncViewBadges(slug);
  return count;
};

/* ============================================================
   全文搜索：标题 / 摘要 / 标签 / 关键词 + 正文
   内置文章正文按需抓取 posts/<slug>.html，自定义文章直接用 body
   ============================================================ */
function htmlToPlainText(html) {
  const s = String(html || "");
  try {
    const doc = new DOMParser().parseFromString(s, "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  } catch (e) {
    return s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }
}

function postSearchText(p) {
  if (!p) return Promise.resolve("");
  if (typeof p.__searchText === "string") return Promise.resolve(p.__searchText);
  if (p.__searchTextPromise) return p.__searchTextPromise;
  p.__searchTextPromise = (async () => {
    let text = "";
    if (p.body) {
      text = htmlToPlainText(p.body);
    } else {
      try {
        const r = await fetch(POSTS_ROOT + "posts/" + encodeURIComponent(p.slug) + ".html", { cache: "force-cache" });
        if (r.ok) {
          const doc = new DOMParser().parseFromString(await r.text(), "text/html");
          const bodyEl = doc.querySelector(".post-body");
          text = ((bodyEl ? bodyEl.textContent : doc.body.textContent) || "").replace(/\s+/g, " ").trim();
        }
      } catch (e) {}
    }
    p.__searchText = text;
    return text;
  })();
  return p.__searchTextPromise;
}

window.searchPosts = async function (query) {
  const tokens = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const posts = Array.isArray(window.POSTS) ? window.POSTS : [];
  if (!tokens.length) return [];
  await Promise.all(posts.map(postSearchText));
  const matches = [];
  for (const p of posts) {
    const meta = [p.title || "", p.summary || "", (p.tags || []).join(" "), p.keywords || ""].join(" ").toLowerCase();
    const body = String(p.__searchText || "").toLowerCase();
    if (!tokens.every((t) => (meta + " " + body).includes(t))) continue;
    let snippet = "";
    if (tokens.some((t) => !meta.includes(t) && body.includes(t))) {
      const text = p.__searchText || "";
      const lower = text.toLowerCase();
      let pos = -1;
      for (const t of tokens) {
        const i = lower.indexOf(t);
        if (i >= 0 && (pos < 0 || i < pos)) pos = i;
      }
      if (pos >= 0) {
        const start = Math.max(0, pos - 42);
        const end = Math.min(text.length, pos + 96);
        snippet = (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
      }
    }
    matches.push({ post: p, snippet });
  }
  return matches;
};

/* 把仓库文章与本机覆盖合并进 window.POSTS；列表页等待 POSTS_READY 后再渲染 */
window.POSTS_READY = (async () => {
  const viewsReady = window.VIEWS_READY;
  /* 已删除的内置文章：云端 KV 优先，回退 data/deleted-posts.json */
  let deleted = null;
  try {
    const cloudDeleted = await cfGet("deleted-posts");
    if (Array.isArray(cloudDeleted)) deleted = cloudDeleted;
  } catch (e) {}
  if (!deleted) {
    try {
      const r = await fetch(POSTS_ROOT + "data/deleted-posts.json?v=" + Date.now(), { cache: "no-store" });
      if (r.ok) {
        const list = await r.json();
        if (Array.isArray(list)) deleted = list;
      }
    } catch (e) {}
  }
  const hidden = new Set((deleted || []).map(String));
  window.HIDDEN_BUILTIN_POSTS = [...hidden];

  let repoPosts = [];
  try { repoPosts = (await cfGet("posts")) || []; } catch (e) {}
  if (!repoPosts.length) {
    try {
      const r = await fetch(POSTS_ROOT + "data/posts.json?v=" + Date.now(), { cache: "no-store" });
      if (r.ok) repoPosts = await r.json();
    } catch (e) {}
  }
  /* 防御：缺 slug/title/date 的脏数据直接丢弃，避免排序/渲染报错 */
  window.REPO_POSTS = (Array.isArray(repoPosts) ? repoPosts : []).filter(
    (p) => p && p.slug && p.title && p.date
  );
  const customs = window.REPO_POSTS.map((p) => ({ ...p, custom: true, url: customPostUrl(p.slug) }));
  const builtins = window.BUILTIN_POSTS.filter((p) => p && !hidden.has(String(p.slug)));
  const byDate = (a, b) => String(b.date || "").localeCompare(String(a.date || ""));
  try { await viewsReady; } catch (e) {}
  window.POSTS = [...customs, ...builtins].sort(byDate);
  document.dispatchEvent(new CustomEvent("postsready"));
  return window.POSTS;
})();

/* 站主发布/删除：把完整自定义文章列表推送到仓库（需本地 dev_server） */
async function syncPostsRepo(list) {
  try {
    const r = await fetch(POSTS_ROOT + "api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(list),
    });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok && d.ok !== false, pushed: !!d.pushed, message: d.message || "" };
  } catch (e) {
    return { ok: false, pushed: false, message: "" };
  }
}
