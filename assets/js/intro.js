/* ============================================================
   拾光小栈 · 首页进入动画「霓虹星门」
   星轨环 + 星门溢光 + 超空间星流与代码星流 Canvas + 终端启动日志。
   动画结束后显示「进入博客」，点击后以穿越星门效果进入首页。
   ============================================================ */
"use strict";

(function () {
  const INTRO_PLAYED_KEY = "intro.played.v1";

  function markIntroPlayed() {
    try {
      sessionStorage.setItem(INTRO_PLAYED_KEY, "1");
    } catch (e) {}
  }

  function initIntro() {
    const gate = document.getElementById("introGate");
    if (!gate) return;

    const root = document.documentElement;
    if (root.classList.contains("intro-skipped")) return;
    const btn = document.getElementById("introEnter");
    const fill = document.getElementById("introFill");
    const percent = document.getElementById("introPercent");
    const status = document.getElementById("introStatus");
    const progress = document.getElementById("introProgress");
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const BOOT_MS = 2600;
    const TAU = Math.PI * 2;

    let ready = false;
    let leaving = false;
    let rafId = 0;

    /* 锁住背景页面的滚动、焦点与读屏，避免进入前误操作 */
    const siblings = [...document.body.children].filter(
      (el) => el !== gate && !["SCRIPT", "STYLE", "LINK", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)
    );
    siblings.forEach((el) => { el.inert = true; });
    root.classList.add("intro-open");
    gate.focus({ preventScroll: true });

    /* ---------------- 超空间星流 Canvas ---------------- */
    const warpCanvas = gate.querySelector(".intro-warp");
    const orbEl = gate.querySelector(".intro-orb");
    const warpCtx = warpCanvas && warpCanvas.getContext ? warpCanvas.getContext("2d") : null;
    const WARP_COLORS = [
      [236, 255, 242],
      [23, 247, 0],
      [0, 229, 255],
      [165, 255, 195],
      [255, 255, 255],
      [23, 247, 0],
    ];
    let warpW = 0;
    let warpH = 0;
    let warpDpr = 1;
    let warpCx = 0;
    let warpCy = 0;
    let warpRadius = 1;
    let warpStars = [];
    let warpRaf = 0;
    let warpLast = 0;
    const CODE_SNIPPETS = [
      "const day = write(code, life);",
      "function dream() { return dream; }",
      "while (alive) { keep_writing(); }",
      "hello_world",
      "git push origin main",
      "<article>...</article>",
      "if (idea) { write(); }",
      "read(); think(); write();",
      "const blog = new Garden();",
      "await publish(idea);",
      "import { curiosity } from './life';",
      "console.log('hello, world');",
      "try { again(); } catch (e) { learn(); }",
      "npm run deploy",
      "SELECT * FROM memories;",
      "let light = gather();",
      "01010110",
      "0x2f",
    ];
    const CODE_LIFE = 4.5;
    let codeStream = [];
    let codeCount = 0;
    let codeSlot = 0;
    let codeSpawnAcc = 0;
    let codeAngles = [];
    const CODE_FONT_BASE = 26;
    const CODE_FONT_STACK = "ui-monospace, 'Cascadia Code', Consolas, monospace";
    const CODE_PALETTE = [WARP_COLORS[0], WARP_COLORS[1], WARP_COLORS[2]];
    const codeSprites = new Map();

    const rand = (min, max) => min + Math.random() * (max - min);
    const rgba = (c, a) => "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";

    function makeWarpStar(initial) {
      return {
        a: Math.random() * TAU,
        r: initial ? rand(0.025, 1.06) : rand(0.012, 0.05),
        speed: rand(0.55, 1.5),
        size: rand(0.55, 2.25),
        alpha: rand(0.24, 0.78),
        color: (Math.random() * WARP_COLORS.length) | 0,
        big: Math.random() < 0.09,
      };
    }

    function seedWarp() {
      const count = Math.max(48, Math.min(150, Math.round((warpW * warpH) / 11000)));
      warpStars = Array.from({ length: count }, () => makeWarpStar(true));
    }

    function resizeWarp() {
      if (!warpCtx) return;
      warpW = window.innerWidth;
      warpH = window.innerHeight;
      /* 桌面端用 1x 画布兼顾清晰与流畅；手机高 DPI 屏最多 1.5x */
      warpDpr = Math.min(window.devicePixelRatio || 1, warpW > 900 ? 1 : 1.5);
      warpCanvas.width = Math.round(warpW * warpDpr);
      warpCanvas.height = Math.round(warpH * warpDpr);
      warpCtx.setTransform(warpDpr, 0, 0, warpDpr, 0, 0);
      const rect = orbEl ? orbEl.getBoundingClientRect() : null;
      if (rect && rect.width) {
        warpCx = rect.left + rect.width / 2;
        warpCy = rect.top + rect.height / 2;
      } else {
        warpCx = warpW / 2;
        warpCy = warpH * 0.46;
      }
      warpRadius = Math.hypot(Math.max(warpCx, warpW - warpCx), Math.max(warpCy, warpH - warpCy)) * 1.08;
      if (!warpStars.length) seedWarp();
      if (!codeStream.length) seedCodeStream();
    }

    function makeCodeParticle(slot) {
      return {
        /* 每个方向固定一个角度槽：任意时刻四象限释放数量完全相等 */
        baseAngle: codeAngles[slot % codeCount],
        age: 0,
        text: CODE_SNIPPETS[slot % CODE_SNIPPETS.length],
        color: slot % CODE_PALETTE.length,
        scale: rand(0.9, 1.16),
        alpha: rand(0.68, 0.98),
      };
    }

    /* 代码从第一帧就存在：按固定时距、固定数量释放，并均匀铺满 360° */
    function seedCodeStream() {
      codeCount = Math.max(24, Math.min(40, Math.max(1, Math.round(warpW / 144)) * 4));
      codeAngles = Array.from(
        { length: codeCount },
        (_, i) => ((i * 17) % codeCount) * TAU / codeCount
      );
      codeSlot = 0;
      codeSpawnAcc = (CODE_LIFE / codeCount) * 0.5;
      codeStream = [];
      for (let i = 0; i < codeCount; i++) {
        const p = makeCodeParticle(codeSlot++);
        p.age = CODE_LIFE - ((i + 0.5) / codeCount) * CODE_LIFE;
        codeStream.push(p);
      }
    }

    /* 把代码预渲染成小画布，逐帧只做 drawImage，不再每帧重复排字 */
    function getCodeSprite(text, colorIndex) {
      const key = colorIndex + "|" + text;
      let sprite = codeSprites.get(key);
      if (sprite) return sprite;
      const c = document.createElement("canvas");
      const g = c.getContext("2d");
      const font = "700 " + CODE_FONT_BASE + "px " + CODE_FONT_STACK;
      g.font = font;
      const w = Math.ceil(g.measureText(text).width) + 14;
      const h = Math.ceil(CODE_FONT_BASE * 1.36);
      c.width = w;
      c.height = h;
      g.font = font;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = rgba(CODE_PALETTE[colorIndex % CODE_PALETTE.length], 1);
      g.fillText(text, w / 2, h / 2 + CODE_FONT_BASE * 0.03);
      sprite = { canvas: c, width: w, height: h };
      codeSprites.set(key, sprite);
      return sprite;
    }

    /* 首次绘制前一次性预热所有代码精灵，避免动画第一帧临时生成导致掉帧 */
    function warmCodeSprites() {
      for (let c = 0; c < CODE_PALETTE.length; c++) {
        for (const text of CODE_SNIPPETS) getCodeSprite(text, c);
      }
    }

    function drawWarp(dt) {
      if (!warpCtx) return;
      /* 光线全程不降速：按钮出现后也保持与启动阶段相同的释放速度 */
      const boost = leaving ? 10.4 : 1.32;
      warpCtx.clearRect(0, 0, warpW, warpH);
      warpCtx.save();
      warpCtx.globalCompositeOperation = "lighter";
      warpCtx.lineCap = "round";
      for (const s of warpStars) {
        if (dt > 0) {
          s.r += (0.035 + s.r * 0.85) * s.speed * dt * boost;
          if (s.r > 1.08) {
            Object.assign(s, makeWarpStar(false));
            continue;
          }
        }
        const r = s.r;
        const cos = Math.cos(s.a);
        const sin = Math.sin(s.a);
        const headX = warpCx + cos * r * warpRadius;
        const headY = warpCy + sin * r * warpRadius;
        const trail = (0.012 + r * 0.075) * (leaving ? 1.8 : 1);
        const tailR = Math.max(0.01, r - trail);
        const tailX = warpCx + cos * tailR * warpRadius;
        const tailY = warpCy + sin * tailR * warpRadius;
        if (
          (headX < -90 && tailX < -90) ||
          (headX > warpW + 90 && tailX > warpW + 90) ||
          (headY < -90 && tailY < -90) ||
          (headY > warpH + 90 && tailY > warpH + 90)
        ) continue;

        const color = WARP_COLORS[s.color % WARP_COLORS.length];
        const alpha = Math.min(1, s.alpha * (0.18 + Math.min(1, r) * 0.82) * (leaving ? 1.45 : 1));
        const width = s.size * (0.45 + r * 0.7);
        if (s.big) {
          warpCtx.strokeStyle = rgba(color, alpha * 0.11);
          warpCtx.lineWidth = width * 3.5;
          warpCtx.beginPath();
          warpCtx.moveTo(tailX, tailY);
          warpCtx.lineTo(headX, headY);
          warpCtx.stroke();
        }
        warpCtx.strokeStyle = rgba(color, alpha);
        warpCtx.lineWidth = width;
        warpCtx.beginPath();
        warpCtx.moveTo(headX, headY);
        warpCtx.lineTo(tailX, tailY);
        warpCtx.stroke();
        if (s.big) {
          warpCtx.fillStyle = rgba(color, Math.min(1, alpha * 1.15));
          warpCtx.beginPath();
          warpCtx.arc(headX, headY, Math.max(0.55, s.size * 0.5), 0, TAU);
          warpCtx.fill();
          warpCtx.fillStyle = rgba(color, alpha * 0.15);
          warpCtx.beginPath();
          warpCtx.arc(headX, headY, s.size * 4.4, 0, TAU);
          warpCtx.fill();
        }
      }

      if (dt > 0) {
        const codeDt = dt * (leaving ? 3.6 : 1);
        for (const p of codeStream) p.age += codeDt;
        codeStream = codeStream.filter((p) => p.age < CODE_LIFE);
        codeSpawnAcc += codeDt;
        const interval = CODE_LIFE / codeCount;
        while (codeSpawnAcc >= interval) {
          codeSpawnAcc -= interval;
          codeStream.push(makeCodeParticle(codeSlot++));
        }
      }

      for (const p of codeStream) {
        const prog = p.age / CODE_LIFE;
        if (prog <= 0.1 || prog >= 0.999) continue;
        const fade = Math.max(0, Math.min(1, (prog - 0.1) / 0.18, (1 - prog) / 0.16));
        if (fade <= 0) continue;
        const angle = p.baseAngle + prog * 0.16;
        const radius = warpRadius * (0.035 + 0.965 * Math.pow(prog, 1.9));
        const x = warpCx + Math.cos(angle) * radius;
        const y = warpCy + Math.sin(angle) * radius;
        if (x < -360 || x > warpW + 360 || y < -160 || y > warpH + 160) continue;
        const small = warpW < 700;
        const size = (small ? 6.5 : 8.2) * p.scale + (small ? 8.5 : 13.5) * Math.pow(prog, 1.35);
        const alpha = Math.min(1, p.alpha * fade * (0.45 + prog * 0.55) * (leaving ? 1.15 : 1));
        const sprite = getCodeSprite(p.text, p.color);
        const ratio = size / CODE_FONT_BASE;
        warpCtx.save();
        warpCtx.translate(x, y);
        warpCtx.rotate(Math.sin(p.baseAngle) * 0.18 + (prog - 0.5) * 0.08);
        warpCtx.globalAlpha = alpha;
        warpCtx.drawImage(
          sprite.canvas,
          -sprite.width * ratio * 0.5,
          -sprite.height * ratio * 0.5,
          sprite.width * ratio,
          sprite.height * ratio
        );
        warpCtx.restore();
      }
      warpCtx.restore();
    }

    function warpFrame(now) {
      if (!warpLast) warpLast = now;
      const dt = Math.min(0.05, (now - warpLast) / 1000);
      warpLast = now;
      drawWarp(dt);
      warpRaf = requestAnimationFrame(warpFrame);
    }

    function onWarpResize() {
      resizeWarp();
      if (reduce) drawWarp(0);
    }

    if (warpCtx) {
      resizeWarp();
      warmCodeSprites();
      if (reduce) drawWarp(0);
      else warpRaf = requestAnimationFrame(warpFrame);
      window.addEventListener("resize", onWarpResize, { passive: true });
    }

    let lastProgressStep = -1;
    function setProgress(value) {
      const v = Math.max(0, Math.min(1, value));
      if (fill) fill.style.transform = "scaleX(" + v.toFixed(4) + ")";
      const n = Math.round(v * 100);
      if (n === lastProgressStep) return;
      lastProgressStep = n;
      if (percent) percent.textContent = n + "%";
      if (progress) progress.setAttribute("aria-valuenow", String(n));
    }

    function finishBoot() {
      if (ready || leaving) return;
      ready = true;
      setProgress(1);
      if (status) status.textContent = "欢迎回来 · 旅程即将开始";
      gate.classList.add("is-ready");
      if (btn) {
        btn.disabled = false;
        btn.focus({ preventScroll: true });
      }
    }

    function startBoot() {
      if (reduce) {
        finishBoot();
        return;
      }
      let start = 0;
      const tick = (now) => {
        if (leaving) return;
        if (!start) start = now;
        const p = Math.min(1, (now - start) / BOOT_MS);
        setProgress(p);
        if (p < 1) rafId = requestAnimationFrame(tick);
        else finishBoot();
      };
      rafId = requestAnimationFrame(tick);
    }

    function leave() {
      if (!ready || leaving) return;
      leaving = true;
      markIntroPlayed();
      cancelAnimationFrame(rafId);
      gate.classList.add("is-leaving");

      const cleanup = () => {
        cancelAnimationFrame(warpRaf);
        window.removeEventListener("resize", onWarpResize);
        gate.remove();
        root.classList.remove("intro-open");
        siblings.forEach((el) => { el.inert = false; });
        const main = document.getElementById("main");
        if (main) {
          main.setAttribute("tabindex", "-1");
          main.focus({ preventScroll: true });
        }
        document.dispatchEvent(new CustomEvent("intro:closed"));
      };

      if (reduce) cleanup();
      else setTimeout(cleanup, 980);
    }

    if (btn) btn.addEventListener("click", leave);
    document.addEventListener("keydown", (e) => {
      if (!ready || leaving) return;
      if (e.key === "Escape") {
        e.preventDefault();
        leave();
      }
    });

    startBoot();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initIntro);
  } else {
    initIntro();
  }
})();
