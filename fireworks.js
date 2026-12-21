/* ============================================================
   跨年小站 · 夜空烟花引擎（Canvas 2D，无依赖）
   思路参考 MIT 开源的 fireworks-js：升空弹体 → 爆裂粒子 → 重力 / 阻尼 / 闪烁衰减；
   这里重写为带“愿望”负载、可指定爆点与配色的轻量版本。
   ============================================================ */
(function () {
  'use strict';

  // 7 套低饱和偏高级的烟花配色（r,g,b 字符串，方便拼 rgba）
  var PALETTE = [
    { main: '255,214,132', alt: ['255,158,92', '255,244,205'] },   // 香槟金
    { main: '255,146,150', alt: ['255,110,140', '255,208,198'] },  // 珊瑚粉
    { main: '143,232,198', alt: ['111,214,232', '217,255,240'] },  // 薄荷
    { main: '143,201,255', alt: ['120,157,255', '222,238,255'] },  // 夜空蓝
    { main: '199,166,255', alt: ['240,166,255', '238,224,255'] },  // 雾紫
    { main: '255,176,102', alt: ['255,123,84', '255,227,184'] },   // 琥珀橙
    { main: '255,238,200', alt: ['191,226,255', '255,255,255'] }   // 冰白金
  ];

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pickColor() { return (Math.random() * PALETTE.length) | 0; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d', { alpha: true });
    var W = 0, H = 0, DPR = 1;
    var stars = [];
    var particles = [];
    var shells = [];
    var flashes = [];
    var ambientOn = opts.ambient !== false;
    var intensity = opts.intensity == null ? 1 : opts.intensity;
    var maxParticles = opts.maxParticles || 1700;
    var onBurst = opts.onBurst || null;
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }
    var raf = 0, lastTs = 0, nextAmbient = 0, running = false;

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

    function makeStars() {
      stars = [];
      var n = Math.round(Math.min(130, (W * H) / 16000));
      for (var i = 0; i < n; i++) {
        stars.push({
          x: Math.random() * W, y: Math.random() * H * 0.92,
          r: rand(0.4, 1.25), p: Math.random() * 6.28, sp: rand(0.4, 1.4), a: rand(0.22, 0.7)
        });
      }
    }

    function ensureRunning() {
      if (running) return;
      running = true;
      lastTs = 0;
      raf = requestAnimationFrame(tick);
    }
    function pause() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
    }

    /** 升空一枚：xr/yr 为爆点在屏幕中的比例位置（0-1） */
    function launch(xr, yr, colorIdx, meta) {
      if (xr == null) xr = rand(0.12, 0.88);
      if (yr == null) yr = rand(0.16, 0.50);
      var tx = Math.max(24, Math.min(W - 24, xr * W));
      var ty = Math.max(40, Math.min(H * 0.72, yr * H));
      var sx = Math.max(20, Math.min(W - 20, tx + rand(-W * 0.05, W * 0.05)));
      var sy = H + 6;
      shells.push({
        sx: sx, sy: sy, tx: tx, ty: ty, x: sx, y: sy, px: sx, py: sy,
        t: 0, dur: rand(0.72, 0.98), color: colorIdx == null ? pickColor() : (colorIdx | 0),
        meta: meta || null, emit: 0
      });
      ensureRunning();
    }

    function explode(x, y, colorIdx, meta) {
      var pal = PALETTE[((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length];
      var budget = maxParticles - particles.length;
      if (budget <= 8) budget = 8;
      var shapeRoll = Math.random();
      var shape = shapeRoll < 0.32 ? 'ring' : (shapeRoll < 0.82 ? 'chrys' : 'willow');
      var baseN = shape === 'ring' ? 62 : (shape === 'willow' ? 74 : 86);
      var n = Math.max(24, Math.min(Math.round(baseN * (shape === 'ring' ? 1 : rand(0.85, 1.25)) * intensity), budget));
      var power = Math.min(W, H) < 560 ? 0.72 : 1;
      var maxDur = rand(1.15, 1.75);

      flashes.push({ x: x, y: y, t: 0, dur: 0.42, color: pal.main, r: (shape === 'willow' ? 120 : 96) * power });

      for (var i = 0; i < n; i++) {
        var ang = (Math.PI * 2 * i) / n + rand(-0.08, 0.08);
        var sp;
        if (shape === 'ring') sp = rand(0.86, 1.02);
        else if (shape === 'willow') sp = rand(0.3, 0.78);
        else sp = rand(0.32, 1.0);
        var speed = sp * rand(150, 235) * power;
        var col = Math.random() < 0.22 ? pal.alt[0] : (Math.random() < 0.45 ? pal.alt[1] : pal.main);
        var glit = Math.random() < 0.16;
        particles.push({
          x: x, y: y, px: x, py: y,
          vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
          t: 0, dur: maxDur * rand(0.78, 1.12),
          size: rand(1.0, 2.3) * (shape === 'willow' ? 0.9 : 1),
          col: col, glit: glit,
          grav: shape === 'willow' ? 128 : rand(38, 66),
          drag: shape === 'willow' ? 1.05 : rand(1.6, 2.2),
          ph: Math.random() * 6.28
        });
      }
      // 中心闪粉
      var sparkN = Math.round(10 * intensity);
      for (var k = 0; k < sparkN; k++) {
        var a2 = Math.random() * 6.28, s2 = rand(20, 110) * power;
        particles.push({
          x: x, y: y, px: x, py: y, vx: Math.cos(a2) * s2, vy: Math.sin(a2) * s2,
          t: 0, dur: rand(0.5, 1.0), size: rand(0.9, 1.6), col: '255,255,255', glit: true,
          grav: 20, drag: 2.6, ph: Math.random() * 6.28
        });
      }
      if (onBurst) { try { onBurst(meta, x / W, y / H, colorIdx); } catch (e) { } }
      ensureRunning();
    }

    function burstAt(xr, yr, colorIdx, meta) {
      explode(xr * W, yr * H, colorIdx == null ? pickColor() : colorIdx, meta);
    }

    function tick(ts) {
      if (!running) return;
      if (document.hidden) { running = false; return; }
      raf = requestAnimationFrame(tick);
      if (!lastTs) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (dt <= 0) return;

      // 自动氛围烟花
      if (ambientOn && !reduced && ts > nextAmbient) {
        var pair = Math.random() < 0.22 ? 2 : 1;
        for (var q = 0; q < pair; q++) launch(rand(0.1, 0.9), rand(0.14, 0.46));
        nextAmbient = ts + rand(1100, 2300) / Math.max(0.35, intensity);
      }

      ctx.clearRect(0, 0, W, H);

      // 星星
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var s = 0; s < stars.length; s++) {
        var st = stars[s];
        var tw = 0.62 + 0.38 * Math.sin(ts * 0.0011 * st.sp + st.p);
        ctx.fillStyle = 'rgba(214,228,255,' + (st.a * tw).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.restore();

      // 爆点光晕
      for (var f = flashes.length - 1; f >= 0; f--) {
        var fl = flashes[f];
        fl.t += dt;
        var fp = fl.t / fl.dur;
        if (fp >= 1) { flashes.splice(f, 1); continue; }
        var fr = fl.r * (0.35 + easeOutCubic(fp) * 1.5);
        var fa = (1 - fp) * (1 - fp) * 0.55;
        var g = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr);
        g.addColorStop(0, 'rgba(' + fl.color + ',' + (fa * 0.85).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(' + fl.color + ',' + (fa * 0.28).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + fl.color + ',0)');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fr, 0, 6.2832);
        ctx.fill();
        ctx.restore();
      }

      // 升空弹体
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (var i = shells.length - 1; i >= 0; i--) {
        var sh = shells[i];
        sh.t += dt;
        var tp = Math.min(1, sh.t / sh.dur);
        var ex = sh.sx + (sh.tx - sh.sx) * easeOutQuad(tp);
        var ey = sh.sy + (sh.ty - sh.sy) * easeOutCubic(tp);
        sh.px = sh.x; sh.py = sh.y; sh.x = ex; sh.y = ey;

        var pal = PALETTE[sh.color % PALETTE.length];
        // 尾迹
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
        ctx.strokeStyle = 'rgba(' + pal.alt[1] + ',0.85)';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(sh.px, sh.py);
        ctx.lineTo(sh.x, sh.y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 1.7, 0, 6.2832);
        ctx.fill();

        if (tp >= 1) {
          shells.splice(i, 1);
          var m = sh.meta; var col = sh.color;
          explode(sh.x, sh.y, col, m);
        }
      }
      ctx.restore();

      // 爆裂粒子
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (var j = particles.length - 1; j >= 0; j--) {
        var p = particles[j];
        p.t += dt;
        var lifeP = p.t / p.dur;
        if (lifeP >= 1) { particles.splice(j, 1); continue; }
        p.px = p.x; p.py = p.y;
        var damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy = p.vy * damp + p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        var alpha = Math.pow(1 - lifeP, 1.5);
        if (p.glit) {
          var flick = 0.55 + 0.45 * Math.sin(ts * 0.024 + p.ph);
          alpha *= flick;
        }
        if (alpha <= 0.02) continue;
        ctx.strokeStyle = 'rgba(' + p.col + ',' + alpha.toFixed(3) + ')';
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x + (p.x - p.px) * 0.6, p.y + (p.y - p.py) * 0.6);
        ctx.stroke();
        if (p.glit && alpha > 0.4) {
          ctx.fillStyle = 'rgba(255,255,255,' + (alpha * 0.7).toFixed(3) + ')';
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        }
      }
      ctx.restore();

      // 无烟花且不自动氛围时停帧，省电
      if (!ambientOn && particles.length === 0 && shells.length === 0 && flashes.length === 0) {
        running = false;
        return;
      }
    }

    // 页面切到后台暂停，回来继续
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { pause(); }
      else if (ambientOn || particles.length || shells.length) { lastTs = 0; ensureRunning(); }
    });
    window.addEventListener('resize', resize);

    resize();
    nextAmbient = reduced ? Infinity : 300;
    ensureRunning();

    return {
      launch: launch,
      burstAt: burstAt,
      setAmbient: function (on) {
        ambientOn = !!on;
        if (on) { nextAmbient = 0; ensureRunning(); }
      },
      setIntensity: function (v) { intensity = Number(v) || 1; },
      resize: resize,
      stats: function () { return { particles: particles.length, shells: shells.length, running: running }; }
    };
  }

  window.NYFireworks = { create: create, PALETTE: PALETTE };
})();
