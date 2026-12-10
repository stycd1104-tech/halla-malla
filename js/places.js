/* ============================================================
   할래말래 — 장소 데이터 계층
   · Haversine 거리 · 영업시간 판정
   · 카카오 로컬 API(키가 있을 때) → Overpass(OpenStreetMap) → 내장 지역 데이터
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

  /* ---------------- 영업시간 ---------------- */
  function toMin(hhmm) {
    var p = hhmm.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1] || 0, 10);
  }
  function openState(place, now) {
    now = now || new Date();
    var h = place.hours;
    if (!h) return { open: true, known: false, label: '영업시간 확인 필요', tone: 'unknown' };

    if (/24\s*시간|24h|상시/i.test(h)) {
      return { open: true, known: true, label: '24시간', tone: 'always' };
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
    } else { // 자정을 넘기는 영업 (예: 13:00-02:00)
      open = cur >= start || cur < end;
      left = open ? (cur >= start ? (1440 - cur) + end : end - cur) : 0;
    }

    if (!open) {
      return { open: false, known: true, label: '영업 종료', tone: 'closed', opensAt: m[1] };
    }
    if (left <= 60) {
      return { open: true, known: true, label: '곧 마감 · ' + m[2] + '까지', tone: 'soon', closesAt: m[2], left: left };
    }
    return { open: true, known: true, label: '영업 중 · ' + m[2] + '까지', tone: 'open', closesAt: m[2], left: left };
  }

  /* ---------------- 이름·카테고리 정리 ---------------- */
  function normName(s) {
    return (s || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '')
      .replace(/[\s\-_.·]/g, '')
      .replace(/(본점|지점|점|호점)$/g, '')
      .toLowerCase();
  }

  var NAME_RULES = [
    ['보드게임', 'boardgame'], ['방탈출', 'escape'], ['만화', 'comic'],
    ['코인노래', 'karaoke'], ['노래방', 'karaoke'], ['오락실', 'arcade'],
    ['게임장', 'arcade'], ['볼링', 'bowling'], ['당구', 'billiards'],
    ['영화', 'cinema'], ['시네마', 'cinema'], ['미술관', 'exhibition'],
    ['갤러리', 'exhibition'], ['전시', 'exhibition'], ['공방', 'craft'],
    ['클라이밍', 'climbing'], ['볼더링', 'climbing'], ['피시방', 'pcbang'],
    ['PC방', 'pcbang'], ['다트', 'darts'], ['스크린골프', 'darts'],
    ['아쿠아리움', 'aquarium'], ['찜질', 'spa'], ['사우나', 'spa'],
    ['수영장', 'pool'], ['공원', 'park'], ['산책', 'park'], ['둘레길', 'trail'],
    ['시장', 'market'], ['전망', 'observatory'], ['스케이트', 'rink'],
    ['눈썰매', 'rink'], ['놀이공원', 'theme'], ['테마파크', 'theme']
  ];

  var OSM_RULES = [
    ['leisure', 'bowling_alley', 'bowling'],
    ['leisure', 'amusement_arcade', 'arcade'],
    ['leisure', 'escape_game', 'escape'],
    ['leisure', 'park', 'park'],
    ['leisure', 'garden', 'park'],
    ['leisure', 'nature_reserve', 'trail'],
    ['leisure', 'ice_rink', 'rink'],
    ['leisure', 'water_park', 'theme'],
    ['leisure', 'sports_centre', 'sports'],
    ['leisure', 'fitness_centre', 'climbing'],
    ['amenity', 'cinema', 'cinema'],
    ['amenity', 'theatre', 'exhibition'],
    ['amenity', 'arts_centre', 'exhibition'],
    ['amenity', 'internet_cafe', 'pcbang'],
    ['amenity', 'karaoke_box', 'karaoke'],
    ['amenity', 'planetarium', 'exhibition'],
    ['amenity', 'public_bath', 'spa'],
    ['tourism', 'museum', 'exhibition'],
    ['tourism', 'gallery', 'exhibition'],
    ['tourism', 'aquarium', 'aquarium'],
    ['tourism', 'zoo', 'theme'],
    ['tourism', 'theme_park', 'theme'],
    ['tourism', 'viewpoint', 'observatory']
  ];

  function categoryOf(tags, name) {
    var n = (name || '') + ' ' + (tags['name:ko'] || '');
    for (var i = 0; i < NAME_RULES.length; i++) {
      if (n.indexOf(NAME_RULES[i][0]) !== -1) return NAME_RULES[i][1];
    }
    for (var j = 0; j < OSM_RULES.length; j++) {
      if (tags[OSM_RULES[j][0]] === OSM_RULES[j][1]) return OSM_RULES[j][2];
    }
    if (tags.tourism === 'attraction') return 'observatory';
    if (tags.shop === 'mall') return null;
    return null;
  }

  /* ---------------- 공통 정규화 ---------------- */
  function makePlace(o) {
    var cat = D.CATS[o.cat];
    return {
      id: o.id || ('live-' + Math.round(o.lat * 1e5) + '-' + Math.round(o.lng * 1e5)),
      name: o.name,
      cat: o.cat,
      indoor: o.indoor != null ? o.indoor : cat.indoor,
      lat: o.lat,
      lng: o.lng,
      hours: o.hours || null,
      price: o.price != null ? o.price : cat.price,
      addr: o.addr || '',
      link: o.link || '',
      phone: o.phone || '',
      source: o.source || 'live',
      dist: o.dist
    };
  }

  /* ---------------- Overpass ---------------- */
  function overpassQuery(lat, lng, radius) {
    var at = '(around:' + Math.round(radius) + ',' + lat + ',' + lng + ')';
    return '[out:json][timeout:12];(' +
      'nwr' + at + '["leisure"~"^(bowling_alley|amusement_arcade|escape_game|park|garden|nature_reserve|ice_rink|water_park|sports_centre|fitness_centre)$"];' +
      'nwr' + at + '["amenity"~"^(cinema|theatre|arts_centre|internet_cafe|karaoke_box|planetarium|public_bath)$"];' +
      'nwr' + at + '["tourism"~"^(museum|gallery|aquarium|zoo|theme_park|viewpoint|attraction)$"];' +
      ');out center tags 80;';
  }

  function fetchOverpass(center, radius) {
    var q = overpassQuery(center.lat, center.lng, radius);
    var urls = CFG.OVERPASS_ENDPOINTS.slice();

    return new Promise(function (resolve, reject) {
      var idx = 0;
      function attempt() {
        if (idx >= urls.length) { reject(new Error('overpass_unavailable')); return; }
        var url = urls[idx++];
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CFG.OVERPASS_TIMEOUT_MS);

        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(q),
          signal: ctrl ? ctrl.signal : undefined
        }).then(function (res) {
          clearTimeout(timer);
          if (!res.ok) throw new Error('http_' + res.status);
          return res.text();
        }).then(function (text) {
          var json;
          try { json = JSON.parse(text); } catch (e) { throw new Error('bad_json'); }
          if (!json.elements) throw new Error('no_elements');
          var out = [];
          json.elements.forEach(function (el) {
            var t = el.tags || {};
            var name = t['name:ko'] || t.name;
            if (!name) return;
            var cat = categoryOf(t, name);
            if (!cat) return;
            var lat = el.lat != null ? el.lat : (el.center && el.center.lat);
            var lng = el.lon != null ? el.lon : (el.center && el.center.lon);
            if (lat == null || lng == null) return;
            var indoor = D.CATS[cat].indoor;
            if (cat === 'sports') indoor = t.indoor === 'yes' || t.building != null;
            out.push(makePlace({
              name: name, cat: cat, lat: lat, lng: lng, indoor: indoor,
              hours: t.opening_hours || null,
              addr: [t['addr:road'], t['addr:district']].filter(Boolean).join(' ') || t['addr:full'] || '',
              source: 'osm'
            }));
          });
          resolve(out);
        }).catch(function () {
          clearTimeout(timer);
          attempt();
        });
      }
      attempt();
    });
  }

  /* ---------------- 카카오 로컬 API ---------------- */
  var KAKAO_TERMS = [
    ['보드게임', 'boardgame'], ['방탈출', 'escape'], ['만화카페', 'comic'],
    ['코인노래방', 'karaoke'], ['오락실', 'arcade'], ['볼링장', 'bowling'],
    ['당구장', 'billiards'], ['영화관', 'cinema'], ['미술관', 'exhibition'],
    ['공방', 'craft'], ['클라이밍', 'climbing'], ['PC방', 'pcbang'],
    ['다트', 'darts'], ['공원', 'park'], ['전시', 'exhibition']
  ];

  function kakaoUrl(center, radius, term) {
    var params = 'query=' + encodeURIComponent(term) + '&x=' + center.lng + '&y=' + center.lat +
      '&radius=' + Math.min(20000, Math.round(radius)) + '&sort=distance&size=15';
    if (CFG.KAKAO_PROXY_URL) {
      var sep = CFG.KAKAO_PROXY_URL.indexOf('?') === -1 ? '?' : '&';
      return CFG.KAKAO_PROXY_URL + sep + params;
    }
    return 'https://dapi.kakao.com/v2/local/search/keyword.json?' + params;
  }

  function fetchKakao(center, radius) {
    var headers = {};
    if (!CFG.KAKAO_PROXY_URL) headers.Authorization = 'KakaoAK ' + CFG.KAKAO_REST_API_KEY;

    var jobs = KAKAO_TERMS.map(function (pair) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 5000);
      return fetch(kakaoUrl(center, radius, pair[0]), { headers: headers, signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { clearTimeout(timer); return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.documents) return [];
          return j.documents.map(function (doc) {
            var lat = parseFloat(doc.y), lng = parseFloat(doc.x);
            if (!lat || !lng) return null;
            var nm = doc.place_name;
            var cat = categoryOf({}, nm) || pair[1];
            return makePlace({
              name: nm, cat: cat, lat: lat, lng: lng,
              hours: null,
              price: null,
              addr: doc.road_address_name || doc.address_name || '',
              link: doc.place_url || '',
              phone: doc.phone || '',
              source: 'kakao'
            });
          }).filter(Boolean);
        })
        .catch(function () { clearTimeout(timer); return []; });
    });

    return Promise.all(jobs).then(function (lists) {
      return [].concat.apply([], lists);
    });
  }

  /* ---------------- 중복 제거 ---------------- */
  function dedupe(list) {
    var out = [];
    list.forEach(function (p) {
      var dup = out.some(function (q) {
        if (normName(q.name) === normName(p.name)) return true;
        return haversine(q.lat, q.lng, p.lat, p.lng) < 120 &&
          (q.cat === p.cat || normName(q.name).indexOf(normName(p.name)) === 0 ||
            normName(p.name).indexOf(normName(q.name)) === 0);
      });
      if (!dup) out.push(p);
    });
    return out;
  }

  /* ---------------- 내장 지역 데이터 ---------------- */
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

  /* ---------------- 메인 ---------------- */
  var cache = {};

  function load(opts) {
    var center = opts.center, radius = opts.radius || CFG.DEFAULT_RADIUS;
    var region = opts.region || null;
    var key = [Math.round(center.lat * 1000), Math.round(center.lng * 1000), radius, region ? region.id : 'gps'].join(':');

    if (cache[key] && Date.now() - cache[key].at < 5 * 60 * 1000) {
      return Promise.resolve(cache[key].value);
    }

    var notes = [];
    var kakaoReady = !!(CFG.KAKAO_REST_API_KEY || CFG.KAKAO_PROXY_URL);

    var kakaoJob = kakaoReady
      ? fetchKakao(center, radius).catch(function () { notes.push('카카오 장소 검색에 실패했어요.'); return []; })
      : Promise.resolve(null);

    var osmJob = fetchOverpass(center, radius).catch(function () {
      notes.push('실시간 지도(OpenStreetMap) 데이터를 불러오지 못했어요.');
      return [];
    });

    return Promise.all([kakaoJob, osmJob]).then(function (res) {
      var kakao = res[0], osm = res[1] || [];
      var live = kakao ? dedupe(kakao.concat(osm)) : dedupe(osm);
      /* 실시간 결과도 현재 위치 기준 거리로 걸러 반경 밖은 버립니다 */
      live.forEach(function (p) { p.dist = haversine(center.lat, center.lng, p.lat, p.lng); });
      live = live.filter(function (p) { return p.dist <= radius + 1; });

      var presetRegion = region;
      if (!presetRegion) {
        var near = nearestRegion(center);
        if (near.dist <= 15000) presetRegion = near.region;
      }

      var builtin = presetRegion && !kakao
        ? presetPlaces(presetRegion, center, radius)
        : [];

      var value;
      if (kakao && kakao.length >= CFG.MIN_LIVE_PLACES) {
        value = { places: dedupe(live), source: 'kakao', notes: notes, regionName: presetRegion ? presetRegion.name : '내 위치' };
      } else if (builtin.length >= 4) {
        var merged = dedupe(builtin.concat(live));
        value = {
          places: merged,
          source: live.length ? 'mixed' : 'preset',
          notes: notes,
          regionName: presetRegion.name,
          liveCount: live.length
        };
      } else if (live.length >= 3) {
        value = { places: live, source: 'osm', notes: notes, regionName: presetRegion ? presetRegion.name : '내 위치' };
      } else {
        value = {
          places: live,
          source: 'empty',
          notes: notes,
          regionName: presetRegion ? presetRegion.name : '내 위치',
          fallbackRegion: presetRegion
        };
      }

      value.at = Date.now();
      cache[key] = { at: Date.now(), value: value };
      return value;
    });
  }

  window.HALLE_PLACES = {
    haversine: haversine,
    walkMinutes: walkMinutes,
    openState: openState,
    load: load,
    nearestRegion: nearestRegion,
    presetPlaces: presetPlaces,
    normName: normName
  };
})();
