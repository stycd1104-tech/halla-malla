/* ============================================================
   할래말래 Christmas Edition — 추천 엔진
   거리 · 날씨 · 시간 · 동행 · 영업 상태를 점수로 합산합니다.
   ============================================================ */
(function () {
  'use strict';
  var D = window.HALLE_DATA;
  var P = window.HALLE_PLACES;

  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return h;
  }

  function buildContext(opts) {
    var now = opts.now || new Date();
    var hour = opts.hour != null ? opts.hour : now.getHours();
    var wx = opts.weather || null;

    /* 실제 낮/밤 판정: 일출·일몰 정보가 있으면 그걸 우선합니다 */
    var sunDown = !!(wx && wx.ok && wx.isDay === false);
    var isNight = hour >= 20 || hour < 6 || sunDown;
    var period = hour < 6 ? 'late' : hour < 11 ? 'morning' : hour < 17 ? 'day' : hour < 22 ? 'evening' : 'late';

    var rainNow = !!(wx && wx.ok && wx.rainNow);
    var snowNow = !!(wx && wx.ok && wx.snowNow);
    var rainForecast = !!(wx && wx.ok && (wx.rainForecast != null ? wx.rainForecast : (wx.rainSoon && !wx.rainNow)));
    var snowForecast = !!(wx && wx.ok && (wx.snowForecast != null ? wx.snowForecast : (wx.snowSoon && !wx.snowNow)));
    var rain = rainNow || rainForecast;
    var snow = snowNow || snowForecast;
    var temp = wx && wx.ok && wx.temp != null ? wx.temp : null;
    var cold = temp != null && temp <= 4;
    var veryCold = temp != null && temp <= -4;
    var hot = temp != null && temp >= 28;
    var pmBad = !!(wx && wx.ok && (wx.pmTone === 'bad' || wx.pmTone === 'verybad'));
    var clear = !!(wx && wx.ok && !rain && !snow && wx.code <= 2);
    var clearDay = clear && !isNight && hour >= 7 && hour < 18;

    var bits = [];
    if (snowNow) bits.push('눈');
    else if (rainNow) bits.push('비');
    else if (snowForecast) bits.push('곧 눈');
    else if (rainForecast) bits.push('곧 비');
    else if (veryCold) bits.push('한파');
    else if (cold) bits.push('추운 날');
    else if (hot) bits.push('더운 날');
    else if (clearDay) bits.push('맑은 날');
    else if (wx && wx.ok) bits.push(wx.text);
    bits.push(period === 'morning' ? '아침' : period === 'day' ? '낮' : period === 'evening' ? '저녁' : '밤');

    var headline;
    if (snowNow) headline = '지금 눈 와요 · 실내 크리스마스 카페·트리가 좋아요';
    else if (rainNow) headline = '지금 비 와요 · 실내 장식 카페·트리 위주로 골랐어요';
    else if (snowForecast) headline = '곧 눈 소식 · 실내 크리스마스 카페·트리 위주로 골랐어요';
    else if (rainForecast) headline = '곧 비 소식 · 실내 장식 카페·트리 위주로 골랐어요';
    else if (pmBad) headline = '미세먼지가 나빠요 · 실내 크리스마스 스팟 위주로 골랐어요';
    else if (cold) headline = '지금 ' + temp + '°C · 따뜻한 실내 크리스마스 카페·트리가 좋아요';
    else if (hot) headline = '지금 ' + temp + '°C · 시원한 실내가 좋아요';
    else if (clearDay) headline = '맑은 ' + (period === 'morning' ? '아침' : '낮') + ' · 야외 크리스마스 스팟도 좋아요';
    else if (isNight) headline = '밤 ' + hour + '시 · 지금 켜진 크리스마스 조명 위주로 골랐어요';
    else headline = '지금 나가기 좋은 크리스마스 스팟을 골랐어요';

    return {
      hour: hour, isNight: isNight, period: period,
      rain: rain, snow: snow, temp: temp, cold: cold, veryCold: veryCold, hot: hot,
      rainNow: rainNow, snowNow: snowNow, rainForecast: rainForecast, snowForecast: snowForecast,
      pmBad: pmBad, clear: clear, clearDay: clearDay,
      group: opts.group || 'all',
      radius: opts.radius || 1000,
      requested: opts.requested || opts.radius || 1000,
      weather: wx,
      headline: headline,
      label: bits.join(' · ')
    };
  }

  function groupScore(cat, group) {
    if (group === 'all') return (cat.solo + cat.date + cat.group) / 3;
    return cat[group];
  }

  function scorePlace(place, ctx) {
    var cat = D.CATS[place.cat];
    if (!cat) return null;

    var s = 50;
    var reasons = [];
    var d = place.dist != null ? place.dist : 0;
    var walk = P.walkMinutes(d);
    var price = place.price != null ? place.price : cat.price;
    var isIndoor = place.indoor != null ? place.indoor : cat.indoor;
    var isOutdoor = !isIndoor;

    /* 거리 */
    s += 30 * Math.max(0, 1 - d / (ctx.radius * 1.15));
    /* 자동 확장으로 들어온, 요청 반경(1km/500m)을 넘는 먼 곳은 순위를 뒤로 밀어 둡니다 */
    var near = ctx.requested || ctx.radius;
    if (d > near) s -= Math.min(70, (d - near) / 40);
    if (d <= 350) reasons.push('도보 ' + walk + '분, ' + Math.round(d / 10) * 10 + 'm');
    else if (d <= 700) reasons.push('걸어서 ' + walk + '분이면 도착해요');

    /* 동행 적합도 */
    var g = groupScore(cat, ctx.group);
    s += (g - 0.5) * 60;
    if (ctx.group === 'solo' && cat.solo >= 0.75) reasons.push('혼자 가도 어색하지 않아요');
    if (ctx.group === 'date' && cat.date >= 0.85) reasons.push('둘이 걷기 좋은 크리스마스 코스예요');
    if (ctx.group === 'group' && cat.group >= 0.9) reasons.push('여럿이 몰려가기 좋아요');

    /* 날씨 — 지금 내리는 비와 곧 올 비를 다른 문구로 */
    if (ctx.rainNow) {
      if (isIndoor) { s += 48; reasons.push('비가 와도 젖을 일 없는 실내예요'); }
      else s -= 62;
    } else if (ctx.rainForecast) {
      if (isIndoor) { s += 40; reasons.push('비 예보가 있어 실내로 골랐어요'); }
      else s -= 52;
    } else if (ctx.snowNow) {
      if (isIndoor) { s += 44; reasons.push('눈이 와도 발이 편한 실내예요'); }
      else s -= 40;
    } else if (ctx.snowForecast) {
      if (isIndoor) { s += 38; reasons.push('눈 예보가 있어 실내로 골랐어요'); }
      else s -= 34;
    }

    if (ctx.cold) {
      if (isIndoor) { s += ctx.veryCold ? 34 : 24; }
      else if (place.cat === 'xmas_rink') { s -= ctx.veryCold ? 20 : 10; }
      else s -= ctx.veryCold ? 45 : 30;
    }
    if (ctx.hot) {
      if (isIndoor) s += 20; else s -= 8;
    }
    if (ctx.pmBad) {
      if (isIndoor) { s += 20; reasons.push('미세먼지 걱정 없는 실내예요'); }
      else s -= 24;
    }
    if (ctx.clearDay) {
      if (isOutdoor) { s += 26; reasons.push('날이 맑아서 야외 크리스마스 스팟이 잘 맞아요'); }
      else s -= 4;
    }

    /* 시간 */
    var open = P.openState(place, new Date());
    place.open = open;
    if (open.known && !open.open) s -= 130;
    else if (open.tone === 'soon') { s -= 26; reasons.push('1시간 안에 문을 닫아요'); }
    else if (open.tone === 'always') { s += 8; }

    if (ctx.isNight) {
      if (isIndoor) { s += 12; }
      else { s -= 6; }
      if (place.cat === 'xmas_light') {
        s += 26;
        if (open.open !== false) reasons.push('밤에 점등되는 빛축제·미디어파사드예요');
      } else if (place.cat === 'xmas_tree' || place.cat === 'xmas_market') {
        s += 16;
        if (open.open !== false) reasons.push('밤 조명이 켜지면 더 예뻐지는 곳이에요');
      }
    } else if (ctx.period === 'day' && place.cat === 'xmas_cafe') {
      s += 8;
    }
    if (ctx.period === 'morning') {
      if (place.cat === 'xmas_cafe') s += 8;
    }
    if (ctx.period === 'late') {
      if (place.cat === 'xmas_cafe') s -= 4;
      else s -= 10;
    }

    /* 비용 */
    if (price === 0) { reasons.push('무료로 즐길 수 있어요'); }
    else if (price <= 10000) { reasons.push('1인 약 ' + Math.round(price / 1000) + '천 원이면 돼요'); }
    else if (price >= 50000) { reasons.push('1인 약 ' + Math.round(price / 10000) + '만 원대예요'); }

    /* 취향 흔들기(같은 조건에서도 순서가 고정되지 않게) */
    s += (Math.abs(hash(place.id)) % 11) - 5;

    /* 이유는 3개까지만, 중복 제거 */
    var uniq = [];
    reasons.forEach(function (r) { if (uniq.indexOf(r) === -1) uniq.push(r); });

    return {
      place: place,
      score: s,
      reasons: uniq.slice(0, 3),
      allReasons: uniq,
      walk: walk
    };
  }

  function diversify(list) {
    var out = [], count = {};
    var pool = list.slice();
    while (pool.length) {
      var pickIdx = 0;
      for (var i = 0; i < pool.length; i++) {
        var c = pool[i].place.cat;
        if ((count[c] || 0) < 2) { pickIdx = i; break; }
        if (i === pool.length - 1) pickIdx = 0;
      }
      var item = pool.splice(pickIdx, 1)[0];
      count[item.place.cat] = (count[item.place.cat] || 0) + 1;
      out.push(item);
    }
    return out;
  }

  function recommend(places, ctx) {
    var scored = [];
    places.forEach(function (p) {
      if (p.dist != null && p.dist > ctx.radius) return;
      var cat = D.CATS[p.cat];
      if (!cat) return;
      if (ctx.group !== 'all' && cat[ctx.group] < 0.4) return;   // 상황에 안 맞는 곳은 아예 제외
      var r = scorePlace(p, ctx);
      if (r) scored.push(r);
    });

    scored.sort(function (a, b) { return b.score - a.score; });

    /* 지금 문을 연 곳이 충분하면 닫은 곳은 빼고 보여줍니다 */
    var openOnes = scored.filter(function (x) { return !x.place.open || !x.place.open.known || x.place.open.open; });
    var list = openOnes.length >= 5 ? openOnes : scored;

    return diversify(list);
  }

  window.HALLE_ENGINE = {
    buildContext: buildContext,
    recommend: recommend,
    scorePlace: scorePlace
  };
})();
