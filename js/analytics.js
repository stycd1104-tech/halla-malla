/* ============================================================
   할래말래 — 익명 이용 통계 (Analytics)
   · Vercel Web Analytics: /_vercel/insights/script.js
       - Vercel 대시보드에서 Web Analytics 를 켜면 자동으로 동작합니다.
       - 꺼져 있으면 스크립트가 404 이므로, 먼저 존재를 확인한 뒤에만
         불러와 콘솔에 빨간 에러가 남지 않게 합니다.
   · Google Analytics 4: js/config.js 의 GA_MEASUREMENT_ID 를 채우면
       자동으로 gtag.js 를 불러오고 이벤트를 보냅니다.
   · 보내는 값은 익명 통계뿐입니다. GPS 좌표·장소 좌표·개인정보는
       절대 싣지 않습니다(좌표처럼 보이는 키는 전송 직전에 제거).
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.HALLE_CONFIG || {};
  var ENABLED = CFG.ANALYTICS_ENABLED !== false;

  var state = {
    ready: false,
    ga: false,
    gaId: '',
    vaRequested: false,
    queue: [],
    sent: 0
  };

  /* ---------- 값 정리 ----------
     숫자·문자열·불리언만, 길이 100자까지. 좌표/위치로 보이는 키는 버립니다. */
  var BLOCK_KEY = /(^|_)(lat|lng|lon|long|latitude|longitude|coord|coords|geohash|accuracy|address|addr|phone|email)(_|$)/i;

  function cleanValue(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : null;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      var s = v.replace(/\s+/g, ' ').trim();
      return s.length > 100 ? s.slice(0, 100) : s;
    }
    return null;
  }

  function cleanParams(params) {
    var out = {};
    if (!params) return out;
    Object.keys(params).forEach(function (k) {
      if (BLOCK_KEY.test(k)) return;
      var v = cleanValue(params[k]);
      if (v === null) return;
      out[k] = v;
    });
    return out;
  }

  function gaName(name) {
    var n = String(name || '').replace(/[^A-Za-z0-9_]/g, '_');
    if (!/^[A-Za-z]/.test(n)) n = 'e_' + n;
    return n.slice(0, 40);
  }

  /* ---------- Vercel Web Analytics ---------- */
  function shouldTryVercel() {
    var mode = CFG.VERCEL_ANALYTICS;
    if (mode === false) return false;
    if (mode === true) return true;
    /* 'auto': 실제 배포 주소에서만 확인합니다 (로컬 파일/개발 서버 제외) */
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return false;
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(location.hostname)) return false;
    return true;
  }

  function loadVercel() {
    if (!shouldTryVercel() || state.vaRequested) return;
    state.vaRequested = true;
    var src = '/_vercel/insights/script.js';
    var KEY = 'halle-malle:va-off';

    /* 한 번 404를 확인했으면 1시간 동안은 다시 찌르지 않습니다
       (Analytics 미활성 배포에서 매 페이지 404 요청이 쌓이지 않도록) */
    try {
      var off = +localStorage.getItem(KEY);
      if (off && Date.now() - off < 3600000) return;
    } catch (e) { }

    /* 스크립트가 없는 환경(로컬·Analytics 미활성)에서는 404 콘솔 에러가 남습니다.
       그래서 한 번 받아 보고, 정상적인 자바스크립트일 때만 <script> 로 넣습니다. */
    fetch(src, { method: 'GET', cache: 'force-cache', credentials: 'omit' })
      .then(function (res) {
        if (!res || !res.ok) return false;
        var ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct && ct.indexOf('javascript') === -1 && ct.indexOf('ecmascript') === -1) return false;
        return res.text().then(function (t) { return !!t && t.length > 32; });
      })
      .catch(function () { return false; })
      .then(function (ok) {
        if (!ok) {
          try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { }
          return;
        }
        try { localStorage.removeItem(KEY); } catch (e) { }
        var s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.defer = true;
        s.setAttribute('data-halle-analytics', 'vercel');
        document.head.appendChild(s);
      });
  }

  function sendVercel(name, params) {
    try {
      if (typeof window.va === 'function') {
        window.va('event', { name: name, data: params });
        return true;
      }
      /* 스크립트가 늦게 오면 Vercel 규약대로 큐에 쌓아 둡니다 */
      window.vaq = window.vaq || [];
      window.vaq.push(['event', { name: name, data: params }]);
    } catch (e) { /* 통계 실패는 서비스에 영향 없음 */ }
    return true;
  }

  /* ---------- GA4 ---------- */
  function loadGA(id) {
    if (!id || state.ga) return;
    state.ga = true;
    state.gaId = id;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    s.setAttribute('data-halle-analytics', 'ga4');
    document.head.appendChild(s);

    window.gtag('js', new Date());
    window.gtag('config', id, {
      anonymize_ip: true,
      send_page_view: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      /* ?lat=&lng= 같은 좌표가 주소에 있어도 GA 로는 경로만 보냅니다 */
      page_location: location.origin + location.pathname,
      page_title: document.title
    });
  }

  function sendGA(name, params) {
    if (!state.ga || typeof window.gtag !== 'function') return;
    try { window.gtag('event', name, params || {}); } catch (e) { }
  }

  /* ---------- 공개 API ---------- */
  function track(name, params) {
    if (!ENABLED || !name) return;
    var p = cleanParams(params);
    state.sent++;
    sendVercel(String(name), p);
    if (state.ga) sendGA(gaName(name), p);
  }

  function flush() {
    if (!state.queue.length) return;
    var q = state.queue.splice(0, state.queue.length);
    q.forEach(function (item) { track(item[0], item[1]); });
  }

  function init() {
    if (!ENABLED) { state.ready = true; return; }
    state.ready = true;
    /* GA4: 측정 ID 가 설정된 경우에만 스크립트를 부릅니다 */
    if (CFG.GA_MEASUREMENT_ID && /^G-[A-Z0-9]{4,}$/i.test(CFG.GA_MEASUREMENT_ID)) {
      loadGA(CFG.GA_MEASUREMENT_ID);
    }
    loadVercel();
    flush();
  }

  /* 앱 스크립트보다 먼저 실행되어도 이벤트를 잃지 않게 큐를 둡니다 */
  window.HALLE_TRACK = function (name, params) {
    if (!ENABLED) return;
    if (!state.ready) { state.queue.push([name, params]); return; }
    track(name, params);
  };

  window.HALLE_ANALYTICS = {
    track: track,
    enabled: ENABLED,
    state: state,
    sanitize: cleanParams
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
