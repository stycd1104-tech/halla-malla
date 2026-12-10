/* ============================================================
   할래말래 — 날씨·대기질 (Open-Meteo, API 키 불필요)
   실패하면 시간대 기반 추천으로만 동작합니다.
   ============================================================ */
(function () {
  'use strict';
  var CFG = window.HALLE_CONFIG;

  var WMO = {
    0: ['맑음', '☀️'], 1: ['대체로 맑음', '🌤️'], 2: ['구름 조금', '⛅'], 3: ['흐림', '☁️'],
    45: ['안개', '🌫️'], 48: ['짙은 안개', '🌫️'],
    51: ['약한 이슬비', '🌦️'], 53: ['이슬비', '🌦️'], 55: ['진한 이슬비', '🌧️'],
    56: ['어는 이슬비', '🌧️'], 57: ['어는 이슬비', '🌧️'],
    61: ['약한 비', '🌦️'], 63: ['비', '🌧️'], 65: ['강한 비', '🌧️'],
    66: ['어는 비', '🌧️'], 67: ['어는 비', '🌧️'],
    71: ['약한 눈', '🌨️'], 73: ['눈', '🌨️'], 75: ['많은 눈', '❄️'], 77: ['싸락눈', '🌨️'],
    80: ['소나기', '🌦️'], 81: ['소나기', '🌧️'], 82: ['강한 소나기', '⛈️'],
    85: ['눈 소나기', '🌨️'], 86: ['눈 소나기', '❄️'],
    95: ['천둥번개', '⛈️'], 96: ['천둥번개·우박', '⛈️'], 99: ['천둥번개·우박', '⛈️']
  };

  function isRainCode(c) {
    return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (c >= 95 && c <= 99);
  }
  function isSnowCode(c) {
    return (c >= 71 && c <= 77) || c === 85 || c === 86;
  }
  function label(code) {
    return WMO[code] || ['흐림', '🌥️'];
  }

  function withTimeout(url, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('http'); return r.json(); })
      .catch(function (e) { clearTimeout(timer); throw e; });
  }

  function get(lat, lng) {
    var wxUrl = CFG.WEATHER_URL + '?latitude=' + lat.toFixed(4) + '&longitude=' + lng.toFixed(4) +
      '&current=temperature_2m,apparent_temperature,precipitation,rain,snowfall,weather_code,is_day,wind_speed_10m' +
      '&hourly=precipitation_probability,weather_code,temperature_2m' +
      '&timezone=auto&forecast_days=2';
    var airUrl = CFG.AIR_URL + '?latitude=' + lat.toFixed(4) + '&longitude=' + lng.toFixed(4) +
      '&current=pm10,pm2_5&timezone=auto';

    var air = withTimeout(airUrl, CFG.WEATHER_TIMEOUT_MS).catch(function () { return null; });

    return withTimeout(wxUrl, CFG.WEATHER_TIMEOUT_MS).then(function (j) {
      return air.then(function (a) { return build(j, a); });
    }).catch(function () {
      return { ok: false, reason: 'weather_unavailable' };
    });
  }

  function build(j, air) {
    var cur = j.current || {};
    var code = cur.weather_code != null ? cur.weather_code : 3;
    var lab = label(code);
    var now = new Date();
    var hour = now.getHours();

    /* 다음 3시간 강수 확률 */
    var probs = [], codes = [];
    var times = (j.hourly && j.hourly.time) || [];
    var idx = 0;
    for (var i = 0; i < times.length; i++) {
      if (times[i].slice(0, 13) === localIsoHour(now)) { idx = i; break; }
      if (times[i] > localIsoHour(now)) { idx = Math.max(0, i - 1); break; }
    }
    for (var k = 0; k < 3; k++) {
      var at = idx + k;
      if (at < times.length) {
        probs.push(j.hourly.precipitation_probability ? j.hourly.precipitation_probability[at] : 0);
        codes.push(j.hourly.weather_code ? j.hourly.weather_code[at] : code);
      }
    }
    var maxProb = probs.length ? Math.max.apply(null, probs) : 0;

    /* 지금 내리는 비·눈과, 앞으로 3시간 안에 올 비·눈을 따로 둡니다.
       화면 문구가 실제 날씨(예: ☀️ 대체로 맑음)와 어긋나지 않게 하기 위해서입니다. */
    var rainNow = (cur.precipitation || 0) > 0.05 || (cur.rain || 0) > 0 || isRainCode(code);
    var snowNow = (cur.snowfall || 0) > 0 || isSnowCode(code);
    var rainForecast = !rainNow && (codes.some(isRainCode) || maxProb >= 60);
    var snowForecast = !snowNow && codes.some(isSnowCode);
    var rainSoon = rainNow || rainForecast;
    var snowSoon = snowNow || snowForecast;

    var pm = null, pmText = '', pmTone = '';
    if (air && air.current) {
      var p25 = air.current.pm2_5, p10 = air.current.pm10;
      pm = { pm25: p25, pm10: p10 };
      var grade = p25 != null ? p25 : (p10 != null ? p10 * 0.6 : null);
      if (grade != null) {
        if (grade <= 15) { pmText = '미세먼지 좋음'; pmTone = 'good'; }
        else if (grade <= 35) { pmText = '미세먼지 보통'; pmTone = 'normal'; }
        else if (grade <= 75) { pmText = '미세먼지 나쁨'; pmTone = 'bad'; }
        else { pmText = '미세먼지 매우 나쁨'; pmTone = 'verybad'; }
      }
    }

    return {
      ok: true,
      temp: cur.temperature_2m != null ? Math.round(cur.temperature_2m) : null,
      feels: cur.apparent_temperature != null ? Math.round(cur.apparent_temperature) : null,
      code: code,
      text: lab[0],
      emoji: lab[1],
      isDay: cur.is_day === 1 || (cur.is_day == null && hour >= 7 && hour < 18),
      precipitation: cur.precipitation || 0,
      rainNow: rainNow,
      snowNow: snowNow,
      rainForecast: rainForecast,
      snowForecast: snowForecast,
      rainSoon: rainSoon,
      snowSoon: snowSoon,
      prob: maxProb,
      wind: cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null,
      pm: pm, pmText: pmText, pmTone: pmTone,
      updatedAt: cur.time || '',
      source: 'open-meteo'
    };
  }

  function localIsoHour(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours());
  }

  window.HALLE_WEATHER = { get: get, isRainCode: isRainCode, isSnowCode: isSnowCode, label: label };
})();
