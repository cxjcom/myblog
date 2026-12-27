/* ============================================================
   拾光小栈 · 首页进入动画「霓虹星门」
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
      cancelAnimationFrame(rafId);
      root.classList.remove("intro-open");
      gate.classList.add("is-leaving");

      const cleanup = () => {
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
