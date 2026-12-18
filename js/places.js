/* ============================================================
   할래말래 Christmas Edition — 장소 데이터 계층
   · Haversine 거리 · 영업시간 판정
   · 검증된 크리스마스 특별 장소만 담은 내장 큐레이션 DB(js/data.js) 전용
     (Overpass·위키백과·카카오 등 실시간 일반 POI 검색은 사용하지 않습니다)
   · GPS 현재 위치 기준 반경 1km → 2km → 3km → 5km → 가장 가까운 권역 확장
   ============================================================ */
(function () {
  'use strict';
  var CFG = window.HALLE_CONFIG;
  var D = window.HALLE_DATA;

  /* ---------------- 거리 ---------------- */
  function haversine(lat1, lng1, lat2, lng2) {
    var R = 6371000, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function walkMinutes(m) {
    return Math.max(1, Math.round(m / CFG.WALK_SPEED_M_PER_MIN));
  }
  function fmtDist(m) {
    if (m == null) return '';
    if (m < 1000) return Math.round(m) + 'm';
    return (Math.round(m / 100) / 10).toFixed(1) + 'km';
  }

  /* ---------------- 영업시간 ---------------- */
  function toMin(hhmm) {
    var p = hhmm.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1] || 0, 10);
  }
  function openState(place, now) {
    now = now || new Date();
    var h = place.hours;
    if (!h) return { open: true, known: false, label: '운영시간 확인 필요', tone: 'unknown' };

    if (/24\s*시간|24h|상시/i.test(h)) {
      return { open: true, known: true, label: '24시간', tone: 'always' };
    }
    if (/확인|휴무|연중|매일|일몰|입장 마감|주말|금·토|일~목|월 휴무|첫째 월/i.test(h) && !/\d{1,2}:\d{2}\s*[-~]\s*\d{1,2}:\d{2}/.test(h)) {
      return { open: true, known: false, label: h, tone: 'unknown' };
    }
    var m = h.match(/(\d{1,2}:\d{2})\s*[-~]\s*(\d{1,2}:\d{2})/);
    if (!m) return { open: true, known: false, label: h, tone: 'unknown' };

    var cur = now.getHours() * 60 + now.getMinutes();
    var start = toMin(m[1]), end = toMin(m[2]);
    var open, left;

    if (end === start) { open = true; left = 1440; }
    else if (end > start) {
      open = cur >= start && cur < end;
      left = end - cur;
    } else { // 자정을 넘기는 영업 (예: 17:00-24:30, 17:00-02:00)
      var endMin = end === 0 ? 1440 : end;
      open = cur >= start || cur < endMin;
      left = open ? (cur >= start ? (1440 - cur) + endMin : endMin - cur) : 0;
    }

    if (!open) {
      return { open: false, known: true, label: '영업 종료', tone: 'closed', opensAt: m[1] };
    }
    var closeText = m[2] === '24:30' || m[2] === '24:00' ? '자정' : m[2];
    if (left <= 60) {
      return { open: true, known: true, label: '곧 마감 · ' + closeText + '까지', tone: 'soon', closesAt: m[2], left: left };
    }
    return { open: true, known: true, label: '영업 중 · ' + closeText + '까지', tone: 'open', closesAt: m[2], left: left };
  }

  /* ---------------- 이름 정리 ---------------- */
  function normName(s) {
    return (s || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '')
      .replace(/[\s\-_.·]/g, '')
      .replace(/(본점|지점|점|호점)$/g, '')
      .toLowerCase();
  }

  function measure(list, center) {
    list.forEach(function (p) { p.dist = haversine(center.lat, center.lng, p.lat, p.lng); });
    return list;
  }
  function within(list, radius) {
    return list.filter(function (p) { return p.dist <= radius + 1; });
  }

  /* ---------------- 내장 크리스마스 큐레이션 데이터 ---------------- */
  function nearestRegion(center) {
    var best = null, bestD = Infinity;
    D.REGIONS.forEach(function (r) {
      var d = haversine(center.lat, center.lng, r.lat, r.lng);
      if (d < bestD) { bestD = d; best = r; }
    });
    return { region: best, dist: bestD };
  }

  function presetPlaces(region, center, radius) {
    return D.expand(region).map(function (p) {
      p.dist = haversine(center.lat, center.lng, p.lat, p.lng);
      return p;
    }).filter(function (p) { return p.dist <= radius; });
  }

  /* ---------------- 반경 단계 ---------------- */
  function spanSteps(asked) {
    var steps = [asked], extra = CFG.SPAN_STEPS || [1000, 2000, 3000, 5000];
    extra.forEach(function (s) { if (s > asked) steps.push(s); });
    return steps;
  }
  /* 단계 중 장소가 충분히(>=minCount) 모이는 가장 작은 반경을 고르고,
     그래도 모자라면 실제로 담을 수 있는 가장 먼 거리까지 반경으로 잡습니다. */
  function fitSpan(list, steps, minCount) {
    for (var i = 0; i < steps.length; i++) {
      if (within(list, steps[i]).length >= minCount) return steps[i];
    }
    var far = list.reduce(function (m, p) { return Math.max(m, p.dist || 0); }, steps[0]);
    for (var j = 0; j < steps.length; j++) {
      if (steps[j] >= far) return steps[j];
    }
    return Math.ceil(far / 100) * 100;
  }

  /* ---------------- 메인 ----------------
     실시간 일반 POI 검색 없이, 검증된 크리스마스 큐레이션 DB만 사용합니다.
     · 지역을 직접 고르면 그 권역의 큐레이션 장소를 사용
     · GPS 현재 위치면 가장 가까운 권역을 찾아 거리순으로 사용
     · 요청 반경(500m/1km)에 장소가 적으면 2km → 3km → 5km → 권역 범위로 확장 */
  var cache = {};

  function load(opts) {
    var center = opts.center;
    var asked = opts.radius || CFG.DEFAULT_RADIUS;
    var region = opts.region || null;
    var key = [Math.round(center.lat * 1000), Math.round(center.lng * 1000), asked, region ? region.id : 'gps'].join(':');

    if (cache[key] && Date.now() - cache[key].at < 5 * 60 * 1000) {
      return Promise.resolve(cache[key].value);
    }

    var notes = [];
    var steps = spanSteps(asked);
    var minCount = CFG.MIN_CURATED_PLACES || 3;
    var reach = CFG.PRESET_FALLBACK_M || 15000;
    var target = region;
    var nearestDist = 0;

    if (!target) {
      var near = nearestRegion(center);
      nearestDist = near.dist;
      if (near.region && near.dist <= reach) target = near.region;
    }

    if (!target) {
      var far = nearestRegion(center);
      if (far.region) {
        notes.push('이 근처에는 등록된 크리스마스 스팟이 없어요. 가장 가까운 권역은 ' + far.region.name +
          ' (' + fmtDist(far.dist) + ')이에요. 그 지역을 골라 보세요.');
      }
      var empty = {
        places: [], source: 'empty', sources: { preset: 0 }, span: asked, askedRadius: asked,
        steps: steps, notes: notes, liveCount: 0, regionName: '', fallbackRegion: null
      };
      cache[key] = { at: Date.now(), value: empty };
      return Promise.resolve(empty);
    }

    var list = measure(D.expand(target), center).filter(function (p) { return p.dist <= reach; });
    var span = fitSpan(list, steps, minCount);
    /* 기본(전체) 보기에서는 span 안의 장소만 쓰이고(engine 이 dist <= radius 로 거름),
       카테고리 필터를 고르면 app.js 가 권역 전체(최대 15km)에서 그 카테고리를 찾을 수 있도록
       places 에는 권역 내 전체 큐레이션 장소를 담아 돌려줍니다. */
    var places = list.slice().sort(function (a, b) { return a.dist - b.dist; });
    var sources = { preset: places.length };

    if (!places.length) {
      notes.push(target.name + ' 권역의 크리스마스 스팟이 너무 멀리 있어요. 다른 지역을 골라 보세요.');
    }

    var value = {
      places: places,
      source: places.length ? 'preset' : 'empty',
      sources: sources,
      span: span,
      askedRadius: asked,
      steps: steps,
      notes: notes,
      liveCount: 0,
      regionName: target.name,
      fallbackRegion: target,
      nearestDist: nearestDist
    };

    cache[key] = { at: Date.now(), value: value };
    return Promise.resolve(value);
  }

  window.HALLE_PLACES = {
    haversine: haversine,
    walkMinutes: walkMinutes,
    fmtDist: fmtDist,
    openState: openState,
    load: load,
    nearestRegion: nearestRegion,
    presetPlaces: presetPlaces,
    normName: normName
  };
})();
