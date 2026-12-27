/* ============================================================
   拾光小栈 · 首页进入动画「霓虹星门」
   星轨环 + 星门溢光 + 超空间星流 Canvas + 终端启动日志。
   动画结束后显示「进入博客」，点击后以穿越星门效果进入首页。
   ============================================================ */
"use strict";

(function () {
  function initIntro() {
    const gate = document.getElementById("introGate");
    if (!gate) return;

    const root = document.documentElement;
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
    let codeBursts = [];
    let codeTrickle = 0;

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
      const count = Math.max(90, Math.min(280, Math.round((warpW * warpH) / 5200)));
      warpStars = Array.from({ length: count }, () => makeWarpStar(true));
    }

    function resizeWarp() {
      if (!warpCtx) return;
      warpW = window.innerWidth;
      warpH = window.innerHeight;
      warpDpr = Math.min(window.devicePixelRatio || 1, 1.6);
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
    }

    function releaseCodeBurst(count, power) {
      if (!warpCtx) return;
      const small = warpW < 700;
      const total = Math.round(count * (small ? 0.58 : 1));
      const scale = Math.max(0.72, Math.min(1.25, warpW / 1280));
      for (let i = 0; i < total; i++) {
        codeBursts.push({
          text: CODE_SNIPPETS[(Math.random() * CODE_SNIPPETS.length) | 0],
          angle: Math.random() * TAU,
          radius: rand(34, small ? 72 : 116),
          speed: rand(165, 520) * power * (small ? 0.82 : 1),
          delay: Math.random() < 0.3 ? rand(0, 0.32) : 0,
          age: 0,
          life: rand(1.15, 2.05) * (power > 1 ? 0.92 : 1),
          size: rand(9, 16.5) * scale * (Math.random() < 0.14 ? 1.35 : 1),
          rotation: rand(-0.5, 0.5),
          alpha: rand(0.52, 0.95) * (power > 1 ? 1 : 0.86),
          color: (Math.random() * WARP_COLORS.length) | 0,
          weight: Math.random() < 0.28 ? 800 : 600,
        });
      }
    }

    function drawWarp(dt) {
      if (!warpCtx) return;
      const boost = leaving ? 9 : ready ? 0.55 : 1.15;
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
        if (r > 0.05) {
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
        warpCtx.fillStyle = rgba(color, Math.min(1, alpha * 1.15));
        warpCtx.beginPath();
        warpCtx.arc(headX, headY, Math.max(0.55, s.size * 0.5), 0, TAU);
        warpCtx.fill();
        if (s.big) {
          warpCtx.fillStyle = rgba(color, alpha * 0.15);
          warpCtx.beginPath();
          warpCtx.arc(headX, headY, s.size * 4.4, 0, TAU);
          warpCtx.fill();
        }
      }

      if (dt > 0) {
        for (const p of codeBursts) {
          if (p.delay > 0) {
            p.delay -= dt;
            continue;
          }
          p.age += dt;
          p.radius += (p.speed + p.age * 145) * dt;
        }
        codeBursts = codeBursts.filter((p) => p.delay > 0 || p.age < p.life);

        if (ready && !leaving) {
          codeTrickle -= dt;
          if (codeTrickle <= 0) {
            releaseCodeBurst(warpW < 700 ? 10 : 20, 0.68);
            codeTrickle = rand(1.05, 1.7);
          }
        }
      }

      for (const p of codeBursts) {
        if (p.delay > 0) continue;
        const fade = Math.min(1, p.age / 0.12, (p.life - p.age) / 0.55);
        if (fade <= 0) continue;
        const x = warpCx + Math.cos(p.angle) * p.radius;
        const y = warpCy + Math.sin(p.angle) * p.radius;
        const color = WARP_COLORS[p.color % WARP_COLORS.length];
        const alpha = Math.min(1, p.alpha * fade * (leaving ? 1.08 : 1));
        warpCtx.save();
        warpCtx.translate(x, y);
        warpCtx.rotate(p.rotation);
        warpCtx.font = p.weight + " " + p.size.toFixed(1) + "px ui-monospace, 'Cascadia Code', Consolas, monospace";
        warpCtx.textAlign = "center";
        warpCtx.textBaseline = "middle";
        warpCtx.lineJoin = "round";
        warpCtx.strokeStyle = rgba(color, alpha * 0.16);
        warpCtx.lineWidth = Math.max(2, p.size * 0.22);
        warpCtx.strokeText(p.text, 0, 0);
        warpCtx.fillStyle = rgba(color, alpha);
        warpCtx.fillText(p.text, 0, 0);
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
      if (reduce) drawWarp(0);
      else warpRaf = requestAnimationFrame(warpFrame);
      window.addEventListener("resize", onWarpResize, { passive: true });
    }

    function setProgress(value) {
      const v = Math.max(0, Math.min(1, value));
      const n = Math.round(v * 100);
      if (fill) fill.style.width = n + "%";
      if (percent) percent.textContent = n + "%";
      if (progress) progress.setAttribute("aria-valuenow", String(n));
    }

    function finishBoot() {
      if (ready || leaving) return;
      ready = true;
      codeTrickle = 1.1;
      if (!reduce && warpCtx) releaseCodeBurst(warpW < 700 ? 88 : 160, 1);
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
      if (!reduce && warpCtx) releaseCodeBurst(warpW < 700 ? 105 : 230, 1.55);
      cancelAnimationFrame(rafId);
      root.classList.remove("intro-open");
      gate.classList.add("is-leaving");

      const cleanup = () => {
        cancelAnimationFrame(warpRaf);
        window.removeEventListener("resize", onWarpResize);
        gate.remove();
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
