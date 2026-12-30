/* ============================================================
   跨年小站 · 夜空烟花引擎（Canvas 2D，无依赖）
   主题沿用旧版圣诞树三组选项：样式（经典 / 星钻 / 雪夜）、
   背景（极光 / 夜空 / 雪原）、灯光（暖金 / 冰蓝 / 玫粉）。
   ============================================================ */
(function () {
  'use strict';

  // 与旧版圣诞树完全一致的灯光色系（r,g,b 字符串）
  var LIGHT = {
    warm: { main: '255,217,138', alt0: '255,176,102', alt1: '255,246,214', glow: '255,205,120' },
    ice:  { main: '159,230,255', alt0: '120,190,255', alt1: '230,248,255', glow: '150,225,255' },
    rose: { main: '255,179,209', alt0: '255,140,190', alt1: '255,232,242', glow: '255,165,200' }
  };
  var LOOKS = ['classic', 'star', 'snow'];
  var BGS = ['aurora', 'night', 'snow'];
  var LIGHTS = ['warm', 'ice', 'rose'];

  function normTheme(t) {
    t = t && typeof t === 'object' ? t : {};
    return {
      look: LOOKS.indexOf(t.look) >= 0 ? t.look : 'classic',
      bg: BGS.indexOf(t.bg) >= 0 ? t.bg : 'aurora',
      light: LIGHTS.indexOf(t.light) >= 0 ? t.light : 'warm'
    };
  }
  function paletteFor(theme) {
    return LIGHT[normTheme(theme).light] || LIGHT.warm;
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }

  function starPoint(k) {
    var rad = (k % 2 === 0) ? 1 : 0.44;
    var a = -Math.PI / 2 + k * Math.PI / 5;
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  }

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d', { alpha: true });
    var W = 0, H = 0, DPR = 1;
    var stars = [], flakes = [], particles = [], shells = [], flashes = [];
    var ambientOn = opts.ambient !== false;
    var intensity = opts.intensity == null ? 1 : opts.intensity;
    var maxParticles = opts.maxParticles || 1500;
    var onBurst = opts.onBurst || null;
    var theme = normTheme(opts.theme);
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }
    var raf = 0, lastTs = 0, nextAmbient = 0, running = false;

    function applyBody() {
      try {
        document.body.classList.remove('bg-aurora', 'bg-night', 'bg-snow', 'lg-warm', 'lg-ice', 'lg-rose');
        document.body.classList.add('bg-' + theme.bg, 'lg-' + theme.light);
      } catch (e) { }
    }
    function makeStars() {
      stars = [];
      var n = Math.round(Math.min(130, (W * H) / 16000));
      for (var i = 0; i < n; i++) {
        stars.push({ x: Math.random() * W, y: Math.random() * H * 0.92,
          r: rand(0.4, 1.25), p: Math.random() * 6.28, sp: rand(0.4, 1.4), a: rand(0.22, 0.7) });
      }
      flakes = [];
      var fn = theme.bg === 'snow' ? Math.round(Math.min(90, (W * H) / 18000)) : 0;
      for (var k = 0; k < fn; k++) {
        flakes.push({ x: Math.random() * W, y: Math.random() * H,
          r: rand(1.1, 2.8), vy: rand(16, 42), vx: rand(-10, 10), p: Math.random() * 6.28 });
      }
    }
    function resize() {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, window.innerWidth);
      H = Math.max(1, window.innerHeight);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      makeStars();
      ensureRunning();
    }
    function ensureRunning() {
      if (running) return;
      running = true; lastTs = 0; raf = requestAnimationFrame(tick);
    }
    function pause() {
      if (!running) return;
      running = false; cancelAnimationFrame(raf);
    }
    function setTheme(t) {
      theme = normTheme(t);
      applyBody();
      makeStars();
      ensureRunning();
    }

    /** 升空一枚：xr/yr 为爆点在屏幕中的比例位置（0-1）；theme 可选，缺省沿用当前主题 */
    function launch(xr, yr, colorIdx, meta, rawTheme) {
      if (xr == null) xr = rand(0.12, 0.88);
      if (yr == null) yr = rand(0.16, 0.50);
      var th = normTheme(rawTheme || theme);
      var tx = Math.max(24, Math.min(W - 24, xr * W));
      var ty = Math.max(40, Math.min(H * 0.72, yr * H));
      var sx = Math.max(20, Math.min(W - 20, tx + rand(-W * 0.05, W * 0.05)));
      var sy = H + 6;
      shells.push({ sx: sx, sy: sy, tx: tx, ty: ty, x: sx, y: sy, px: sx, py: sy,
        t: 0, dur: rand(0.72, 0.98), meta: meta || null, emit: 0, theme: th });
      ensureRunning();
    }

    function explode(x, y, colorIdx, meta, rawTheme) {
      var th = normTheme(rawTheme || theme);
      var pal = paletteFor(th);
      var budget = maxParticles - particles.length;
      if (budget <= 8) budget = 8;

      var shape = th.look === 'star' ? 'star' : (th.look === 'snow' ? 'willow'
        : (Math.random() < 0.32 ? 'ring' : (Math.random() < 0.78 ? 'chrys' : 'willow')));
      var baseN = { ring: 64, chrys: 86, willow: 78, star: 84 }[shape] || 86;
      var n = Math.max(22, Math.min(Math.round(baseN * rand(0.9, 1.12) * intensity), budget));
      var power = Math.min(W, H) < 560 ? 0.72 : 1;
      var speedBase = rand(150, 235) * power;
      var longLife = shape === 'willow' ? 1.4 : 1;
      var maxDur = rand(1.15, 1.75) * longLife;
      var glitChance = th.look === 'star' ? 0.28 : 0.16;

      flashes.push({ x: x, y: y, t: 0, dur: 0.42, color: pal.glow, r: 98 * power });

      for (var i = 0; i < n; i++) {
        var u = (i + 0.5) / n;
        var ang = 0, sp = 1, dx = 0, dy = 0, grav = rand(38, 66), drag = rand(1.6, 2.2);

        if (shape === 'ring') {
          ang = Math.PI * 2 * i / n + rand(-0.07, 0.07); sp = rand(0.86, 1.02);
        } else if (shape === 'chrys') {
          ang = Math.PI * 2 * i / n + rand(-0.1, 0.1); sp = rand(0.3, 1.0);
        } else if (shape === 'willow') {
          ang = Math.PI * 2 * i / n + rand(-0.12, 0.12); sp = rand(0.28, 0.8); grav = 128; drag = 1.05;
        } else {
          var seg = Math.floor(u * 10) % 10, f = u * 10 - Math.floor(u * 10);
          var p0 = starPoint(seg), p1 = starPoint(seg + 1);
          dx = p0[0] + (p1[0] - p0[0]) * f;
          dy = p0[1] + (p1[1] - p0[1]) * f;
          sp = rand(1.02, 1.16); grav = rand(24, 42); drag = rand(1.5, 1.85);
        }
        var speed = sp * speedBase;
        var vx = (shape === 'star') ? dx * speed : Math.cos(ang) * speed;
        var vy = (shape === 'star') ? dy * speed : Math.sin(ang) * speed;
        var roll = Math.random();
        var col = roll < 0.12 ? pal.alt1 : (roll < 0.4 ? pal.alt0 : pal.main);
        particles.push({
          x: x, y: y, px: x, py: y, vx: vx, vy: vy,
          t: 0, dur: maxDur * rand(0.78, 1.12), size: rand(1.0, 2.3),
          col: col, glit: Math.random() < glitChance,
          grav: shape === 'willow' ? grav : grav * rand(0.9, 1.15),
          drag: drag, ph: Math.random() * 6.28
        });
      }
      var sparkN = Math.round(10 * intensity);
      for (var k = 0; k < sparkN; k++) {
        var a2 = Math.random() * 6.28, s2 = rand(20, 110) * power;
        particles.push({
          x: x, y: y, px: x, py: y, vx: Math.cos(a2) * s2, vy: Math.sin(a2) * s2,
          t: 0, dur: rand(0.5, 1.0), size: rand(0.9, 1.6), col: '255,255,255', glit: true,
          grav: 20, drag: 2.6, ph: Math.random() * 6.28
        });
      }
      // 雪夜样式：额外飘落的白色星点
      if (th.look === 'snow' && !reduced) {
        for (var q = 0; q < 24; q++) {
          particles.push({
            x: x + rand(-90, 90), y: y + rand(-70, 70), px: x, py: y,
            vx: rand(-24, 24), vy: rand(10, 60), t: 0, dur: rand(1.4, 2.4),
            size: rand(0.8, 1.8), col: '235,248,255', glit: true,
            grav: 22, drag: 1.1, ph: Math.random() * 6.28
          });
        }
      }
      if (onBurst) { try { onBurst(meta, x / W, y / H, th); } catch (e) { } }
      ensureRunning();
    }

    function burstAt(xr, yr, colorIdx, meta, rawTheme) {
      explode(xr * W, yr * H, colorIdx, meta, rawTheme);
    }

    function tick(ts) {
      if (!running) return;
      if (document.hidden) { running = false; return; }
      raf = requestAnimationFrame(tick);
      if (!lastTs) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (dt <= 0) return;

      if (ambientOn && !reduced && ts > nextAmbient) {
        var pair = Math.random() < 0.22 ? 2 : 1;
        for (var q = 0; q < pair; q++) launch(rand(0.1, 0.9), rand(0.14, 0.46));
        nextAmbient = ts + rand(1100, 2300) / Math.max(0.35, intensity);
      }

      ctx.clearRect(0, 0, W, H);

      // 极光背景：柔和的青绿/冰蓝光带
      if (theme.bg === 'aurora') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var a1 = 0.055 + 0.02 * Math.sin(ts * 0.0004);
        var g1 = ctx.createRadialGradient(W * 0.22, H * 0.18, 0, W * 0.22, H * 0.18, W * 0.55);
        g1.addColorStop(0, 'rgba(96,226,168,' + a1.toFixed(3) + ')');
        g1.addColorStop(1, 'rgba(96,226,168,0)');
        ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);
        var g2 = ctx.createRadialGradient(W * 0.82, H * 0.26, 0, W * 0.82, H * 0.26, W * 0.5);
        g2.addColorStop(0, 'rgba(120,180,255,' + (a1 * 0.8).toFixed(3) + ')');
        g2.addColorStop(1, 'rgba(120,180,255,0)');
        ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 星星
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var s = 0; s < stars.length; s++) {
        var st = stars[s];
        var tw = 0.62 + 0.38 * Math.sin(ts * 0.0011 * st.sp + st.p);
        ctx.fillStyle = 'rgba(214,228,255,' + (st.a * tw).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 6.2832); ctx.fill();
      }
      ctx.restore();

      // 雪原背景的飘雪
      if (flakes.length) {
        ctx.save();
        for (var fi = 0; fi < flakes.length; fi++) {
          var fl = flakes[fi];
          fl.y += fl.vy * dt; fl.x += (fl.vx + Math.sin(ts * 0.0008 + fl.p) * 8) * dt;
          if (fl.y > H + 6) { fl.y = -6; fl.x = Math.random() * W; }
          if (fl.x < -6) fl.x = W + 6; else if (fl.x > W + 6) fl.x = -6;
          ctx.fillStyle = 'rgba(232,245,255,.5)';
          ctx.beginPath(); ctx.arc(fl.x, fl.y, fl.r, 0, 6.2832); ctx.fill();
        }
        ctx.restore();
      }

      // 爆点光晕
      for (var f = flashes.length - 1; f >= 0; f--) {
        var flh = flashes[f];
        flh.t += dt;
        var fp = flh.t / flh.dur;
        if (fp >= 1) { flashes.splice(f, 1); continue; }
        var fr = flh.r * (0.35 + easeOutCubic(fp) * 1.5);
        var fa = (1 - fp) * (1 - fp) * 0.55;
        var g = ctx.createRadialGradient(flh.x, flh.y, 0, flh.x, flh.y, fr);
        g.addColorStop(0, 'rgba(' + flh.color + ',' + (fa * 0.85).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(' + flh.color + ',' + (fa * 0.28).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + flh.color + ',0)');
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(flh.x, flh.y, fr, 0, 6.2832); ctx.fill(); ctx.restore();
      }

      // 升空弹体
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (var i = shells.length - 1; i >= 0; i--) {
        var sh = shells[i];
        sh.t += dt;
        var tp = Math.min(1, sh.t / sh.dur);
        var ex = sh.sx + (sh.tx - sh.sx) * easeOutQuad(tp);
        var ey = sh.sy + (sh.ty - sh.sy) * easeOutCubic(tp);
        sh.px = sh.x; sh.py = sh.y; sh.x = ex; sh.y = ey;
        var pal = paletteFor(sh.theme);
        sh.emit += dt;
        if (sh.emit > 0.016) {
          sh.emit = 0;
          if (particles.length < maxParticles) {
            particles.push({
              x: ex + rand(-1.5, 1.5), y: ey + rand(-1, 3), px: ex, py: ey + 4,
              vx: rand(-14, 14), vy: rand(20, 70), t: 0, dur: rand(0.25, 0.5),
              size: rand(0.8, 1.6), col: pal.main, glit: false, grav: 12, drag: 2.4, ph: 0
            });
          }
        }
        ctx.strokeStyle = 'rgba(' + pal.alt1 + ',0.85)';
        ctx.lineWidth = 2.1;
        ctx.beginPath(); ctx.moveTo(sh.px, sh.py); ctx.lineTo(sh.x, sh.y); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.arc(sh.x, sh.y, 1.7, 0, 6.2832); ctx.fill();
        if (tp >= 1) {
          shells.splice(i, 1);
          explode(sh.x, sh.y, 0, sh.meta, sh.theme);
        }
      }
      ctx.restore();

      // 爆裂粒子
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (var j = particles.length - 1; j >= 0; j--) {
        var p = particles[j];
        p.t += dt;
        var lifeP = p.t / p.dur;
        if (lifeP >= 1) { particles.splice(j, 1); continue; }
        p.px = p.x; p.py = p.y;
        var damp = Math.exp(-p.drag * dt);
        p.vx *= damp; p.vy = p.vy * damp + p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        var alpha = Math.pow(1 - lifeP, 1.5);
        if (p.glit) alpha *= (0.55 + 0.45 * Math.sin(ts * 0.024 + p.ph));
        if (alpha <= 0.02) continue;
        ctx.strokeStyle = 'rgba(' + p.col + ',' + alpha.toFixed(3) + ')';
        ctx.lineWidth = p.size;
        ctx.beginPath(); ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x + (p.x - p.px) * 0.6, p.y + (p.y - p.py) * 0.6); ctx.stroke();
        if (p.glit && alpha > 0.4) {
          ctx.fillStyle = 'rgba(255,255,255,' + (alpha * 0.7).toFixed(3) + ')';
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        }
      }
      ctx.restore();

      if (!ambientOn && particles.length === 0 && shells.length === 0 && flashes.length === 0) {
        running = false; return;
      }
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause();
      else if (ambientOn || particles.length || shells.length) { lastTs = 0; ensureRunning(); }
    });
    window.addEventListener('resize', resize);

    applyBody();
    resize();
    nextAmbient = reduced ? Infinity : 300;
    ensureRunning();

    return {
      launch: launch,
      burstAt: burstAt,
      setTheme: setTheme,
      getTheme: function () { return theme; },
      setAmbient: function (on) { ambientOn = !!on; if (on) { nextAmbient = 0; ensureRunning(); } },
      setIntensity: function (v) { intensity = Number(v) || 1; },
      resize: resize,
      stats: function () { return { particles: particles.length, shells: shells.length, running: running }; }
    };
  }

  window.NYFireworks = { create: create, LIGHT: LIGHT, paletteFor: paletteFor, normTheme: normTheme };
})();
