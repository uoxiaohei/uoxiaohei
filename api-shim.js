/**
 * GitHub Pages / 本地静态版 API 接管脚本（经典脚本，必须在页面脚本之前加载）。
 * 只接管同源 /api/* 的 fetch / sendBeacon 到 api-bundle.js 里的浏览器端 API 核心；
 * 第三方地址（例如发信服务 api.emailjs.com/api/...）不拦截，避免递归。
 */
(function () {
  var nativeFetch = window.fetch.bind(window);

  function isApiUrl(input) {
    if (typeof input !== 'string') return false;
    try {
      var u = new URL(String(input), location.href);
      return u.origin === location.origin && u.pathname.indexOf('/api/') === 0;
    } catch (e) { return false; }
  }

  function callApi(input, init) {
    var u = new URL(String(input), location.href);
    var request = new Request(u.href, init || undefined);
    return window.__handleApi(request, {}, u);
  }

  window.fetch = function (input, init) {
    if (isApiUrl(input)) return callApi(input, init);
    return nativeFetch(input, init);
  };

  if (navigator.sendBeacon) {
    var nativeBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (isApiUrl(url)) {
        try { callApi(url, { method: 'POST', body: data, mode: 'cors' }).catch(function () { }); } catch (e) { }
        return true;
      }
      return nativeBeacon(url, data);
    };
  }

  window.__NY_CLOUD_SHIM__ = true;
})();
