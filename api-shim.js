/**
 * GitHub Pages 版 API 接管脚本（经典脚本，必须在页面脚本之前加载）。
 * 把 /api/* 的 fetch / sendBeacon 转到 api-bundle.js 里的浏览器端 API 核心。
 */
(function () {
  var nativeFetch = window.fetch.bind(window);

  function isApiUrl(input) {
    if (typeof input !== 'string') return false;
    if (input.indexOf('/api/') === 0) return true;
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

  window.__XMAS_CLOUD_SHIM__ = true;
})();
