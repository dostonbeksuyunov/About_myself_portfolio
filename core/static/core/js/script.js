document.addEventListener('DOMContentLoaded', function () {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Mavzu: kunduzgi <-> tungi (boshlang'ich holatni <head> dagi skript qo'yadi)
  const themeToggle = document.getElementById('theme-toggle');
  const themeColorMeta = document.getElementById('meta-theme-color');
  function syncThemeUi() {
    const dark = root.getAttribute('data-theme') === 'dark';
    if (themeToggle) {
      const label = dark ? themeToggle.dataset.labelToLight : themeToggle.dataset.labelToDark;
      themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
      themeToggle.setAttribute('aria-label', label);
      themeToggle.setAttribute('title', label);
    }
    if (themeColorMeta) themeColorMeta.setAttribute('content', dark ? '#0b0f17' : '#fafaf7');
  }
  syncThemeUi();
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) { /* saqlab bo'lmasa ham ishlayveradi */ }
      syncThemeUi();
    });
  }

  // Qor: oq qor parchalari (canvas). Kam harakat rejimida ishlamaydi.
  const snowCanvas = document.getElementById('snow');
  if (snowCanvas && !reduceMotion && snowCanvas.getContext) {
    const ctx = snowCanvas.getContext('2d');
    const SPR = 96;                            // sprite o'lchami (px)
    let flakes = [], sprite = null, w = 0, h = 0, dpr = 1, raf = 0, last = 0;

    // Pastda yig'ilgan qor (ustunlar balandligi, px) va qor tozalovchi mashina
    const STEP = 6, MAXH = 30, REACH = 4, REPOSE = 2.2;   // ustun eni, max balandlik, tarqalish, yonbag'ir
    const MEAN_GO = 6, MAX_GO = 22;                       // mashina yo'lga chiqish chegarasi
    const LEN = 72, SPEED = 110;                          // mashina uzunligi va tezligi (px, px/s)
    let heights = new Float32Array(0), shadowCss = 'rgba(120,160,255,.5)', pc = {};
    const plow = { on: false, x: 0, dir: 1, mound: 0 };     // birinchi yurish: o'ngdan chapga
    const plowScale = () => (w < 640 ? 0.75 : 1);

    // Olti shoxli qor parchasi: bir marta chizib, keyin nusxalanadi
    const buildSprite = () => {
      const c = document.createElement('canvas');
      c.width = c.height = SPR;
      const g = c.getContext('2d');
      const cs = getComputedStyle(root);
      const shadow = cs.getPropertyValue('--snow-shadow').trim() || 'rgba(120,160,255,.5)';
      shadowCss = shadow;
      const tok = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
      pc = {
        body: tok('--plow-body', '#e8590c'), cab: tok('--plow-cab', '#f08c00'),
        blade: tok('--plow-blade', '#495057'), dark: tok('--plow-dark', '#1f2430'),
        glass: tok('--plow-glass', '#cfe3ff'), beacon: tok('--plow-beacon', '#ffd43b'),
      };
      g.translate(SPR / 2, SPR / 2);
      g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 5;
      g.shadowColor = shadow; g.shadowBlur = 5;
      for (let i = 0; i < 6; i++) {
        g.save(); g.rotate(i * Math.PI / 3);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -36);
        g.moveTo(0, -14); g.lineTo(-11, -25);
        g.moveTo(0, -14); g.lineTo(11, -25);
        g.moveTo(0, -26); g.lineTo(-7, -33);
        g.moveTo(0, -26); g.lineTo(7, -33);
        g.stroke(); g.restore();
      }
      sprite = c;
    };
    const make = (initial) => {
      const depth = Math.random();             // 0 — uzoq, 1 — yaqin
      const star = Math.random() < 0.6;
      return {
        star,
        x: Math.random() * w,
        y: initial ? Math.random() * h : -30 - Math.random() * 60,
        r: star ? 4 + depth * 6 : 1.2 + depth * 1.8,   // yulduzcha yarim kengligi / nuqta radiusi
        vy: 26 + depth * 48,
        sway: 10 + Math.random() * 24,
        phase: Math.random() * 6.2832,
        freq: 0.35 + Math.random() * 0.6,
        rot: Math.random() * 6.2832,
        spin: (Math.random() - 0.5) * 0.9,
        a: 0.6 + depth * 0.4,
      };
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      snowCanvas.width = Math.round(w * dpr); snowCanvas.height = Math.round(h * dpr);
      const target = Math.max(28, Math.min(90, Math.round(w * h / 15000)));
      while (flakes.length < target) flakes.push(make(true));
      flakes.length = target;
      const cols = Math.ceil(w / STEP) + 1;
      if (heights.length !== cols) {
        const old = heights; heights = new Float32Array(cols);
        for (let i = 0; i < cols && old.length; i++) heights[i] = old[Math.min(old.length - 1, Math.floor(i * old.length / cols))];
      }
    };
    // Qor parchasi yerga tushdi: atrofdagi ustunlarga qo'shiladi, tik joylar yonbag'irlanadi
    const land = (x, amt) => {
      const c = Math.max(0, Math.min(heights.length - 1, Math.floor(x / STEP)));
      for (let k = -REACH; k <= REACH; k++) {
        const i = c + k;
        if (i >= 0 && i < heights.length) heights[i] = Math.min(MAXH, heights[i] + amt * (1 - Math.abs(k) / (REACH + 1)));
      }
      const a = Math.max(0, c - REACH - 3), b = Math.min(heights.length - 2, c + REACH + 3);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = a; i <= b; i++) {
          const d = heights[i] - heights[i + 1], m = (Math.abs(d) - REPOSE) / 2;
          if (m > 0) { const s = d > 0 ? 1 : -1; heights[i] -= s * m; heights[i + 1] += s * m; }
        }
      }
    };
    const drawPlow = (x, dir, s, t) => {
      ctx.save();
      ctx.translate(dir > 0 ? x : x + LEN * s, h - 1);
      ctx.scale(dir * s, s);
      ctx.translate(0, Math.sin(t * 22) * 0.4);          // yo'l notekisligi
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      const poly = (pts, fill) => {
        ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
        ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      };
      poly([4, -9, 58, -9, 58, -14, 4, -14], pc.dark);                              // shassi
      poly([4, -14, 34, -14, 34, -26, 4, -26], pc.body);                            // kuzov
      poly([36, -14, 36, -32, 50, -32, 58, -22, 58, -14], pc.cab);                  // kabina
      poly([39, -29, 49, -29, 54, -22, 39, -22], pc.glass);                         // oyna
      poly([40, -34, 46, -34, 46, -32, 40, -32], Math.floor(t * 3) % 2 ? pc.beacon : pc.dark);   // mayoq
      poly([59, -4, 59, -22, 66, -25, 73, -5], pc.blade);                           // pichoq
      poly([59, -4, 73, -5, 73, -3, 59, -2], pc.dark);
      ctx.fillStyle = pc.dark;
      for (const cx of [14, 48]) {
        ctx.beginPath(); ctx.arc(cx, -6, 6, 0, 6.2832); ctx.fill();
      }
      ctx.fillStyle = pc.glass;
      for (const cx of [14, 48]) {
        ctx.beginPath(); ctx.arc(cx, -6, 2, 0, 6.2832); ctx.fill();
      }
      ctx.restore();
    };
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt; f.rot += f.spin * dt;
        if (f.y > h + 30) { flakes[i] = make(false); continue; }
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;
        const col = Math.floor(x / STEP);
        if (col >= 0 && col < heights.length && f.y + (f.star ? f.r * 0.6 : f.r) >= h - heights[col] - 1) {
          land(x, f.star ? 3 : 1.2);
          flakes[i] = make(false);
          continue;
        }
        ctx.globalAlpha = f.a;
        if (f.star) {
          ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot);
          ctx.drawImage(sprite, -f.r, -f.r, f.r * 2, f.r * 2);
          ctx.restore();
        } else {
          ctx.shadowColor = 'rgba(70,100,170,.45)'; ctx.shadowBlur = 3;
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.2832); ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
      ctx.globalAlpha = 1;

      // Mashina: yetarli qor yig'ilganda chiqadi, ostidagi qorni tozalab o'tadi
      const ps = plowScale(), span = LEN * ps;
      if (plow.on) {
        plow.x += plow.dir * SPEED * dt;
        const a = Math.max(0, Math.floor(plow.x / STEP)), b = Math.min(heights.length - 1, Math.ceil((plow.x + span) / STEP));
        let cleared = 0;
        for (let i = a; i <= b; i++) { if (heights[i] > cleared) cleared = heights[i]; heights[i] = 0; }
        plow.mound += (Math.min(16, cleared * 1.5) - plow.mound) * Math.min(1, dt * 6);
        if (plow.dir > 0 ? plow.x > w + 20 : plow.x < -span - 20) plow.on = false;
      }
      let sum = 0, max = 0;
      for (let i = 0; i < heights.length; i++) { sum += heights[i]; if (heights[i] > max) max = heights[i]; }
      if (!plow.on && (sum / heights.length > MEAN_GO || max >= MAX_GO)) {
        plow.on = true; plow.dir = -plow.dir; plow.mound = 0;
        plow.x = plow.dir > 0 ? -span - 10 : w + 10;
      }

      // Yig'ilgan qor
      if (max > 0.3) {
        ctx.shadowColor = shadowCss; ctx.shadowBlur = 6; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(0, h + 2);
        for (let i = 0; i < heights.length; i++) ctx.lineTo(i * STEP, h - heights[i]);
        ctx.lineTo((heights.length) * STEP, h + 2); ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
      }
      if (plow.on) {
        drawPlow(plow.x, plow.dir, ps, t);
        if (plow.mound > 1) {                                  // pichoq oldidagi surilayotgan qor uyumi
          const tip = plow.dir > 0 ? plow.x + span : plow.x;
          ctx.shadowColor = shadowCss; ctx.shadowBlur = 6; ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.ellipse(tip + plow.dir * 6 * ps, h, 8 * ps + plow.mound * 0.5, plow.mound, 0, Math.PI, 0); ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    };
    const start = () => { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    buildSprite(); resize(); start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    new MutationObserver(buildSprite).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }

  // Mobil menyu
  const navToggle = document.getElementById('nav-toggle');
  const navLinks = document.getElementById('nav-links');
  if (navToggle && navLinks) {
    const setOpen = (open) => {
      navToggle.classList.toggle('open', open);
      navLinks.classList.toggle('open', open);
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    navToggle.addEventListener('click', () => setOpen(!navLinks.classList.contains('open')));
    navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
  }

  // Menyuda hozirgi bo'limni ko'rsatish (scrollspy). /projects/ sahifalarida "Loyihalar" server tomonda belgilanadi.
  const spyLinks = Array.from(document.querySelectorAll('.nav-links a[data-section]'));
  const spySections = spyLinks
    .map(a => ({ link: a, el: document.getElementById(a.dataset.section) }))
    .filter(x => x.el);
  if (spySections.length) {
    const setActive = (active) => {
      spyLinks.forEach(a => {
        const on = a === active;
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
    };
    let ticking = false;
    const update = () => {
      ticking = false;
      const line = 140; // kapsula balandligi + zaxira
      let current = null;
      spySections.forEach(x => { if (x.el.getBoundingClientRect().top <= line) current = x.link; });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = spySections[spySections.length - 1].link;
      }
      setActive(current);
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    spyLinks.forEach(a => a.addEventListener('click', () => setActive(a)));
    update();
  }

  // "Menga yozing" dropdown: tashqariga bosilsa yoki Escape bosilsa yopiladi
  const hireMenu = document.getElementById('hire-menu');
  if (hireMenu) {
    document.addEventListener('click', (e) => {
      if (!hireMenu.contains(e.target)) hireMenu.removeAttribute('open');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hireMenu.removeAttribute('open');
    });
    hireMenu.querySelectorAll('.hire-dropdown a').forEach(a => {
      a.addEventListener('click', () => hireMenu.removeAttribute('open'));
    });
  }

  // Magnit effekti (Akromind uslubi): kursor tugma yaqiniga kelganda tugma va strelka kursor tomon siljiydi.
  // Faqat sichqonchali qurilmalarda va harakatni cheklash yoqilmagan bo'lsa ishlaydi.
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduceMotion) {
    const magEls = Array.from(document.querySelectorAll('.btn'));
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    let px = -1e4, py = -1e4, raf = 0;
    const reset = (el) => {
      if (!el.hasAttribute('data-mag-on')) return;
      el.removeAttribute('data-mag-on');
      el.style.transform = '';
      el.style.removeProperty('--ax');
      el.style.removeProperty('--ay');
    };
    const tick = () => {
      raf = 0;
      magEls.forEach((el) => {
        const r = el.getBoundingClientRect();
        const near = px > r.left - 24 && px < r.right + 24 && py > r.top - 24 && py < r.bottom + 24;
        if (!near || r.width === 0) { reset(el); return; }
        const dx = px - (r.left + r.width / 2);
        const dy = py - (r.top + r.height / 2);
        el.setAttribute('data-mag-on', '');
        el.style.transform = `translate3d(${clamp(dx * 0.25, 8).toFixed(1)}px, ${clamp(dy * 0.35, 8).toFixed(1)}px, 0)`;
        el.style.setProperty('--ax', `${(dx * 0.12).toFixed(1)}px`);
        el.style.setProperty('--ay', `${(dy * 0.12).toFixed(1)}px`);
      });
    };
    window.addEventListener('pointermove', (e) => {
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { px = py = -1e4; magEls.forEach(reset); });
  }

  // Scroll reveal (JS ishlamasa elementlar ko'rinaveradi — .reveal faqat JS bor paytda yashiriladi)
  const revealEls = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(el => el.classList.add('visible'));
  } else {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });
    revealEls.forEach(el => observer.observe(el));
  }

  // Galereya lightbox
  const lightbox = document.getElementById('lightbox');
  const links = Array.from(document.querySelectorAll('[data-lightbox]'));
  if (lightbox && links.length && typeof lightbox.showModal === 'function') {
    const img = document.getElementById('lightbox-img');
    let index = 0;
    const show = (i) => {
      index = (i + links.length) % links.length;
      img.src = links[index].getAttribute('href');
      img.alt = links[index].querySelector('img').alt;
    };
    links.forEach((a, i) => a.addEventListener('click', (e) => {
      e.preventDefault();
      show(i);
      lightbox.showModal();
    }));
    lightbox.querySelector('[data-lb-close]').addEventListener('click', () => lightbox.close());
    lightbox.querySelector('[data-lb-prev]').addEventListener('click', () => show(index - 1));
    lightbox.querySelector('[data-lb-next]').addEventListener('click', () => show(index + 1));
    lightbox.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') show(index - 1);
      if (e.key === 'ArrowRight') show(index + 1);
    });
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.close(); });
  }
});
