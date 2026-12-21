/* ============================================================
   uoxiaohei 跨年小站 · 共享前端脚本
   提供：API 封装、登录/注册弹窗（邮箱验证码）、站长二次验证、Toast、时间工具
   ============================================================ */
(function () {
  'use strict';

  var TOKEN_KEY = 'ny_token';
  var USER_KEY = 'ny_user';
  var NEW_YEAR_MS = Date.UTC(2027, 0, 1) - 8 * 3600 * 1000; // 2027-01-01 00:00 北京时间

  // ---------- 工具 ----------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function readLS(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function writeLS(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function delLS(k) { try { localStorage.removeItem(k); } catch (e) { } }

  /** 按北京时间解析 'YYYY-MM-DDTHH:mm' / 'YYYY-MM-DD HH:mm:ss' 为毫秒时间戳 */
  function parseBj(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s == null ? '' : s).trim());
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - 8 * 3600 * 1000;
  }
  function bjParts(ms) {
    var d = new Date((ms == null ? Date.now() : ms) + 8 * 3600 * 1000);
    return {
      y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
      h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds()
    };
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtShort(s) {
    var m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(String(s || ''));
    return m ? (m[1] + ' ' + m[2]) : String(s || '');
  }
  function fmtDate(s) {
    var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(s || ''));
    return m ? m[1] : String(s || '');
  }
  function timeLeft(openAt) {
    var t = parseBj(openAt);
    if (isNaN(t)) return 0;
    return Math.max(0, t - Date.now());
  }
  function humanLeft(ms) {
    if (ms <= 0) return '即将开启';
    var day = Math.floor(ms / 86400000);
    var hr = Math.floor(ms % 86400000 / 3600000);
    var mi = Math.floor(ms % 3600000 / 60000);
    if (day > 0) return day + ' 天 ' + hr + ' 小时后';
    if (hr > 0) return hr + ' 小时 ' + mi + ' 分钟后';
    return Math.max(1, mi) + ' 分钟后';
  }
  function newYearLeft() { return NEW_YEAR_MS - Date.now(); }
  function newYearText() {
    var ms = newYearLeft();
    if (ms <= 0) return { arrived: true, d: 0, h: 0, m: 0, s: 0 };
    var total = Math.floor(ms / 1000);
    return {
      arrived: false,
      d: Math.floor(total / 86400), h: Math.floor(total % 86400 / 3600),
      m: Math.floor(total % 3600 / 60), s: total % 60
    };
  }

  // ---------- API ----------
  function makeError(data, res) {
    var err = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
    err.status = res.status;
    err.data = data;
    return err;
  }
  async function request(method, path, body) {
    var init = { method: method, cache: 'no-store', headers: {} };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    var res = await fetch(path, init);
    var txt = '';
    try { txt = await res.text(); } catch (e) { }
    var data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
    if (!res.ok || (data && data.ok === false)) throw makeError(data, res);
    return data || {};
  }
  var api = {
    get: function (path) { return request('GET', path); },
    post: function (path, body) { return request('POST', path, body || {}); }
  };

  // ---------- Toast ----------
  function toast(msg, type, ms) {
    var wrap = $('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'err' ? ' err' : (type === 'ok' ? ' ok' : ''));
    el.textContent = String(msg == null ? '' : msg);
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }, ms || 2600);
  }

  // ---------- 登录态 ----------
  var state = { token: readLS(TOKEN_KEY), user: null };
  (function () {
    var cached = readLS(USER_KEY);
    if (cached && state.token) { try { state.user = JSON.parse(cached); } catch (e) { state.user = null; } }
  })();
  var authListeners = [];

  function setAuth(token, user) {
    state.token = token || '';
    state.user = user || null;
    if (token) writeLS(TOKEN_KEY, token); else delLS(TOKEN_KEY);
    if (user) writeLS(USER_KEY, JSON.stringify(user)); else delLS(USER_KEY);
    renderNavUser();
    authListeners.forEach(function (fn) { try { fn(state.user); } catch (e) { } });
  }
  function clearAuth() { setAuth('', null); }

  async function initAuth() {
    if (!state.token) {
      if (state.user) { state.user = null; delLS(USER_KEY); }
      renderNavUser();
      return;
    }
    try {
      var d = await api.get('/api/auth/me?token=' + encodeURIComponent(state.token));
      state.user = d.user;
      writeLS(USER_KEY, JSON.stringify(d.user));
      renderNavUser();
      authListeners.forEach(function (fn) { try { fn(state.user); } catch (e) { } });
    } catch (e) {
      if (e.status === 401) clearAuth();
    }
  }

  async function logout() {
    var t = state.token;
    clearAuth();
    toast('已退出登录', 'ok');
    if (t) { try { await api.post('/api/auth/logout', { token: t }); } catch (e) { } }
  }

  function renderNavUser() {
    var box = $('#navUser');
    if (!box) return;
    // 跨年烟花：不需要登录/口令，导航栏不显示任何账号/登录入口
    if (document.body && document.body.getAttribute('data-page') === 'fireworks') {
      box.innerHTML = '';
      return;
    }
    if (state.user) {
      var name = String(state.user.nickname || state.user.email || '我');
      var initial = name.slice(0, 1).toUpperCase();
      box.innerHTML = '<span class="user-chip" title="' + esc(state.user.email || '') + '"><i>' + esc(initial) + '</i><b>' + esc(name) + '</b></span>' +
        '<button class="btn ghost sm" type="button" id="navLogout">退出</button>';
    } else {
      box.innerHTML = '<button class="btn primary sm" type="button" data-open-auth="login">登录 / 注册</button>';
    }
  }

  // ---------- 注入弹层 DOM ----------
  function injectDom() {
    if (!$('#authModal')) {
      var box = document.createElement('div');
      box.id = 'nyInjected';
      box.innerHTML =
        '<div class="ny-modal" id="authModal" hidden>' +
          '<div class="ny-card" role="dialog" aria-modal="true" aria-labelledby="authTitle">' +
            '<button class="ny-close" id="authClose" type="button" aria-label="关闭">✕</button>' +
            '<div class="auth-tabs" id="authTabs">' +
              '<button type="button" data-mode="login" class="active">登录</button>' +
              '<button type="button" data-mode="register">注册</button>' +
            '</div>' +
            '<h2 class="auth-title" id="authTitle">欢迎回来</h2>' +
            '<p class="auth-sub" id="authSub">用邮箱验证码登录，继续写你的时光信件。</p>' +
            '<div class="auth-form">' +
              '<label class="field"><span>邮箱</span>' +
                '<input class="input" id="authEmail" type="email" autocomplete="email" placeholder="you@example.com" maxlength="80"></label>' +
              '<div class="field"><span>邮箱验证码</span>' +
                '<div class="code-row">' +
                  '<input class="input code-input" id="authCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 位数字">' +
                  '<button class="btn ghost" id="authSend" type="button">获取验证码</button>' +
                '</div>' +
              '</div>' +
              '<label class="field" id="authNickRow" hidden><span>昵称（写信时的署名）</span>' +
                '<input class="input" id="authNick" maxlength="16" placeholder="最多 16 个字，可不填"></label>' +
              '<div class="dev-code" id="authDev" hidden></div>' +
              '<div class="form-err" id="authErr"></div>' +
              '<button class="btn primary block" id="authSubmit" type="button">登录</button>' +
            '</div>' +
            '<p class="auth-foot">验证码 10 分钟内有效 · 同一邮箱 60 秒内只能获取一次</p>' +
          '</div>' +
        '</div>' +
        '<div class="adm-gate-mask" id="admGate" hidden>' +
          '<div class="adm-gate" id="admGateBox" role="dialog" aria-modal="true" aria-label="安全验证">' +
            '<h3>安全验证</h3>' +
            '<p>请输入二次验证口令以继续</p>' +
            '<input id="admCode" type="password" autocomplete="off" maxlength="24" placeholder="验证口令">' +
            '<div class="err" id="admErr"></div>' +
            '<div class="row">' +
              '<button type="button" id="admCancel">取消</button>' +
              '<button type="button" class="ok" id="admOk">确认</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      while (box.firstChild) document.body.appendChild(box.firstChild);
    }
  }

  // ---------- 登录/注册弹窗 ----------
  var authMode = 'login';
  var sendTimer = 0;

  function setMode(mode) {
    authMode = mode === 'register' ? 'register' : 'login';
    var m = authMode;
    $all('#authTabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === m); });
    $('#authTitle').textContent = m === 'register' ? '第一次来？' : '欢迎回来';
    $('#authSub').textContent = m === 'register'
      ? '注册只需要一个邮箱，验证码会发到你的邮箱。'
      : '用邮箱验证码登录，继续写你的时光信件。';
    $('#authNickRow').hidden = m !== 'register';
    $('#authSubmit').textContent = m === 'register' ? '注册并登录' : '登录';
    $('#authErr').textContent = '';
    $('#authDev').hidden = true;
  }

  function openAuth(mode) {
    injectDom();
    var modal = $('#authModal');
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    $('#authEmail').value = '';
    $('#authCode').value = '';
    $('#authNick').value = '';
    $('#authErr').textContent = '';
    $('#authDev').hidden = true;
    clearInterval(sendTimer); sendTimer = 0;
    var sendBtn = $('#authSend');
    sendBtn.disabled = false; sendBtn.textContent = '获取验证码';
    setMode(mode || 'login');
    setTimeout(function () { try { $('#authEmail').focus(); } catch (e) { } }, 60);
  }
  function closeAuth() {
    var modal = $('#authModal');
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function startCountdown(sec) {
    var sendBtn = $('#authSend');
    var left = Math.max(1, sec || 60);
    clearInterval(sendTimer);
    function tick() {
      if (left <= 0) {
        clearInterval(sendTimer); sendTimer = 0;
        sendBtn.disabled = false; sendBtn.textContent = '重新获取';
        return;
      }
      sendBtn.disabled = true; sendBtn.textContent = left + ' 秒后重发';
      left--;
    }
    tick();
    sendTimer = setInterval(tick, 1000);
  }

  function emailLooksOk(v) {
    return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(v);
  }

  async function onSendCode() {
    var email = $('#authEmail').value.trim();
    if (email.toLowerCase() === 'uoxiaohei') {
      closeAuth();
      window.__openAdmGate();
      return;
    }
    $('#authErr').textContent = '';
    if (!emailLooksOk(email)) { $('#authErr').textContent = '邮箱格式不对，请检查一下'; $('#authEmail').focus(); return; }
    var btn = $('#authSend');
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = '发送中…';
    try {
      var d = await api.post('/api/auth/send-code', { email: email, purpose: authMode });
      if (d.dev && d.devCode) {
        $('#authDev').hidden = false;
        $('#authDev').innerHTML = '开发模式：发信邮箱还没有配置，验证码已自动填入 → <b>' + esc(d.devCode) + '</b>';
        $('#authCode').value = d.devCode;
        toast('开发模式验证码：' + d.devCode, 'ok', 3200);
      } else {
        $('#authDev').hidden = true;
        toast('验证码已发送，请查收邮箱', 'ok');
        try { $('#authCode').focus(); } catch (e) { }
      }
      startCountdown(d.resendIn || 60);
    } catch (e) {
      btn.disabled = false; btn.textContent = '获取验证码';
      $('#authErr').textContent = e.message || '发送失败，请稍后再试';
    }
  }

  async function onSubmitAuth() {
    var email = $('#authEmail').value.trim();
    if (email.toLowerCase() === 'uoxiaohei') {
      closeAuth();
      window.__openAdmGate();
      return;
    }
    var code = $('#authCode').value.trim();
    var nick = $('#authNick').value.trim();
    var errEl = $('#authErr');
    errEl.textContent = '';
    if (!emailLooksOk(email)) { errEl.textContent = '邮箱格式不对，请检查一下'; $('#authEmail').focus(); return; }
    if (!/^\d{6}$/.test(code)) { errEl.textContent = '请输入 6 位数字验证码'; $('#authCode').focus(); return; }
    var btn = $('#authSubmit');
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = authMode === 'register' ? '注册中…' : '登录中…';
    try {
      var path = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      var body = authMode === 'register' ? { email: email, code: code, nickname: nick } : { email: email, code: code };
      var d = await api.post(path, body);
      setAuth(d.token, d.user);
      closeAuth();
      toast((authMode === 'register' ? '注册成功，欢迎你，' : '欢迎回来，') + (d.user.nickname || ''), 'ok');
    } catch (e) {
      errEl.textContent = e.message || '操作失败，请稍后再试';
    } finally {
      btn.disabled = false; btn.textContent = authMode === 'register' ? '注册并登录' : '登录';
    }
  }

  // ---------- 站长二次验证（沿用原有机制：uoxiaohei + 二次口令 + 60,000 轮派生） ----------
  function initAdminGate() {
    var SALT = 'xmas.admin.v2|snow|2026';
    var ROUNDS = 60000;
    var VERIFIER = 'c396fcc82f32d63afae8db41f1c0de44f94ac63989b9e353b3e366eb16c0db16';
    function sha256(msg) {
      var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
      var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
      function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
      var b = [];
      for (var i = 0; i < msg.length; i++) b.push(msg.charCodeAt(i) & 255);
      var bitLen = msg.length * 8;
      b.push(0x80);
      while (b.length % 64 !== 56) b.push(0);
      var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
      b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
      for (var off = 0; off < b.length; off += 64) {
        var w = new Array(64);
        for (i = 0; i < 16; i++) w[i] = (b[off + i * 4] << 24) | (b[off + i * 4 + 1] << 16) | (b[off + i * 4 + 2] << 8) | b[off + i * 4 + 3];
        for (i = 16; i < 64; i++) {
          var s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
          var s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (i = 0; i < 64; i++) {
          var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
          var ch = (e & f) ^ (~e & g);
          var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
          var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
          var maj = (a & bb) ^ (a & c) ^ (bb & c);
          var t2 = (S0 + maj) | 0;
          h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
      }
      return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
    }
    var GKEY = 'xmas_adm_guard';
    function getGuard() { try { var g = JSON.parse(localStorage.getItem(GKEY) || '{}'); return g && typeof g === 'object' ? g : {}; } catch (e) { return {}; } }
    function saveGuard(g) { try { localStorage.setItem(GKEY, JSON.stringify(g)); } catch (e) { } }
    function lockLeft() { var g = getGuard(); return Math.max(0, (g.u || 0) - Date.now()); }
    function fmt(ms) { var s = Math.ceil(ms / 1000); return s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒'; }
    var mask = $('#admGate'), box = $('#admGateBox');
    var inp = $('#admCode'), err = $('#admErr');
    var okBtn = $('#admOk'), cancel = $('#admCancel');
    var busy = false, timer = 0;
    if (!mask) return;
    function refreshLock() {
      var left = lockLeft();
      if (left > 0) {
        okBtn.disabled = true; inp.disabled = true;
        err.textContent = '尝试次数过多，请 ' + fmt(left) + ' 后再试';
        clearTimeout(timer); timer = setTimeout(refreshLock, 500);
      } else {
        okBtn.disabled = busy; inp.disabled = busy;
        if (err.textContent.indexOf('尝试次数过多') === 0) err.textContent = '';
      }
    }
    function openGate() {
      mask.hidden = false; inp.value = ''; busy = false;
      err.textContent = ''; okBtn.textContent = '确认';
      refreshLock();
      if (!inp.disabled) setTimeout(function () { inp.focus(); }, 60);
    }
    function closeGate() { if (busy) return; mask.hidden = true; clearTimeout(timer); }
    function fail() {
      var g = getGuard();
      g.f = (g.f || 0) + 1;
      if (g.f >= 5) g.u = Date.now() + Math.min(30, Math.pow(2, g.f - 5)) * 60000;
      saveGuard(g);
      busy = false; okBtn.textContent = '确认'; inp.value = ''; inp.disabled = false;
      if (lockLeft() > 0) { refreshLock(); }
      else {
        okBtn.disabled = false;
        err.textContent = '口令不对，还可尝试 ' + Math.max(0, 5 - g.f) + ' 次';
        inp.focus();
      }
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    }
    function submit() {
      if (busy) return;
      if (lockLeft() > 0) { refreshLock(); return; }
      var v = inp.value.trim();
      if (!v) { err.textContent = '请输入验证口令'; inp.focus(); return; }
      busy = true; okBtn.disabled = true; inp.disabled = true; okBtn.textContent = '验证中…'; err.textContent = '';
      setTimeout(function () {
        var h = sha256(SALT + '|' + v + '|uoxiaohei');
        for (var i = 0; i < ROUNDS; i++) h = sha256(h + '|' + SALT + '|' + i);
        if (sha256('verify|v2|' + h) === VERIFIER) {
          try { localStorage.removeItem(GKEY); } catch (e) { }
          try { sessionStorage.setItem('xmas_adm', JSON.stringify({ k: h, t: Date.now() })); } catch (e) { }
          okBtn.textContent = '已通过';
          setTimeout(function () { location.href = 'admin'; }, 90);
          return;
        }
        fail();
      }, 30);
    }
    okBtn.addEventListener('click', submit);
    cancel.addEventListener('click', closeGate);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    mask.addEventListener('click', function (e) { if (e.target === mask) closeGate(); });
    window.__openAdmGate = openGate;
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var openBtn = t.closest('[data-open-auth]');
      if (openBtn) { e.preventDefault(); openAuth(openBtn.getAttribute('data-open-auth') || 'login'); return; }
      var gateBtn = t.closest('[data-admin-gate]');
      if (gateBtn) { e.preventDefault(); window.__openAdmGate && window.__openAdmGate(); return; }
      if (t.closest('#navLogout')) { logout(); return; }
      if (t.closest('#authClose')) { closeAuth(); return; }
      if (t.closest('#authSend')) { onSendCode(); return; }
      if (t.closest('#authSubmit')) { onSubmitAuth(); return; }
      var tab = t.closest('#authTabs button');
      if (tab) { $('#authErr').textContent = ''; $('#authDev').hidden = true; setMode(tab.getAttribute('data-mode')); return; }
      if (t.id === 'authModal') { closeAuth(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var modal = $('#authModal');
        if (modal && !modal.hidden) closeAuth();
      }
      if (e.key === 'Enter') {
        var modal = $('#authModal');
        if (modal && !modal.hidden && document.activeElement && document.activeElement.id === 'authEmail') {
          e.preventDefault(); onSendCode();
        }
      }
    });
  }

  function pingVisit() {
    try {
      var page = (document.body && document.body.getAttribute('data-page')) || 'home';
      fetch('/api/visit?page=' + encodeURIComponent(page), { cache: 'no-store' }).catch(function () { });
    } catch (e) { }
  }

  var readyResolve;
  var ready = new Promise(function (res) { readyResolve = res; });

  async function start() {
    injectDom();
    initAdminGate();
    bindEvents();
    renderNavUser();
    pingVisit();
    try { await initAuth(); } catch (e) { }
    readyResolve();
  }

  window.NY = {
    api: api,
    toast: toast,
    esc: esc,
    $: $,
    $all: $all,
    parseBj: parseBj,
    bjParts: bjParts,
    pad2: pad2,
    fmtShort: fmtShort,
    fmtDate: fmtDate,
    timeLeft: timeLeft,
    humanLeft: humanLeft,
    newYearText: newYearText,
    newYearLeft: newYearLeft,
    auth: {
      get user() { return state.user; },
      get token() { return state.token; },
      open: openAuth,
      logout: logout,
      refresh: initAuth,
      onChange: function (fn) { authListeners.push(fn); try { fn(state.user); } catch (e) { } }
    },
    ready: ready
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else { start(); }
})();
