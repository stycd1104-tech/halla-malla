/* ============================================================
   할래말래 — 장소 데이터 계층
   · Haversine 거리 · 영업시간 판정
   · 카카오 로컬 API(키가 있을 때) → Overpass(OpenStreetMap) → 위키백과 공개 장소 → 내장 지역 데이터
   · 처음 반경에 장소가 적으면 2km → 3km로 단계적으로 넓혀 찾습니다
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
    ['박물관', 'exhibition'], ['갤러리', 'exhibition'], ['전시', 'exhibition'],
    ['도서관', 'library'], ['공연장', 'theatre'], ['예술의전당', 'theatre'],
    ['예술회관', 'theatre'], ['문화회관', 'theatre'], ['아트센터', 'theatre'],
    ['공방', 'craft'],
    ['클라이밍', 'climbing'], ['볼더링', 'climbing'], ['피시방', 'pcbang'],
    ['PC방', 'pcbang'], ['다트', 'darts'], ['스크린골프', 'darts'],
    ['아쿠아리움', 'aquarium'], ['찜질', 'spa'], ['사우나', 'spa'],
    ['수영장', 'pool'], ['해수욕장', 'beach'], ['해변', 'beach'],
    ['고궁', 'heritage'], ['한옥마을', 'heritage'], ['유적', 'heritage'],
    ['동물원', 'zoo'],
    ['공원', 'park'], ['산책', 'park'], ['둘레길', 'trail'],
    ['시장', 'market'], ['전망', 'observatory'], ['스카이워크', 'observatory'],
    ['스케이트', 'rink'], ['눈썰매', 'rink'], ['놀이공원', 'theme'],
    ['테마파크', 'theme'], ['VR', 'vr']
  ];

  var OSM_RULES = [
    ['leisure', 'bowling_alley', 'bowling'],
    ['leisure', 'amusement_arcade', 'arcade'],
    ['leisure', 'escape_game', 'escape'],
    ['leisure', 'trampoline_park', 'arcade'],
    ['leisure', 'park', 'park'],
    ['leisure', 'garden', 'park'],
    ['leisure', 'nature_reserve', 'trail'],
    ['leisure', 'ice_rink', 'rink'],
    ['leisure', 'water_park', 'theme'],
    ['leisure', 'beach_resort', 'beach'],
    ['leisure', 'climbing', 'climbing'],
    ['leisure', 'sports_centre', 'sports'],
    ['leisure', 'pitch', 'sports'],
    ['leisure', 'track', 'sports'],
    ['leisure', 'fitness_centre', 'climbing'],
    ['leisure', 'sauna', 'spa'],
    ['leisure', 'swimming_pool', 'pool'],
    ['amenity', 'cinema', 'cinema'],
    ['amenity', 'theatre', 'theatre'],
    ['amenity', 'concert_hall', 'theatre'],
    ['amenity', 'arts_centre', 'exhibition'],
    ['amenity', 'internet_cafe', 'pcbang'],
    ['amenity', 'karaoke_box', 'karaoke'],
    ['amenity', 'library', 'library'],
    ['amenity', 'planetarium', 'exhibition'],
    ['amenity', 'public_bath', 'spa'],
    ['amenity', 'marketplace', 'market'],
    ['tourism', 'museum', 'exhibition'],
    ['tourism', 'gallery', 'exhibition'],
    ['tourism', 'aquarium', 'aquarium'],
    ['tourism', 'zoo', 'zoo'],
    ['tourism', 'theme_park', 'theme'],
    ['tourism', 'viewpoint', 'observatory'],
    ['natural', 'beach', 'beach'],
    ['historic', 'palace', 'heritage'],
    ['historic', 'fort', 'heritage'],
    ['historic', 'city_gate', 'heritage']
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

  function measure(list, center) {
    list.forEach(function (p) { p.dist = haversine(center.lat, center.lng, p.lat, p.lng); });
    return list;
  }
  function within(list, radius) {
    return list.filter(function (p) { return p.dist <= radius + 1; });
  }

  /* ---------------- Overpass (OpenStreetMap) ----------------
     여러 미러를 차례로 시도하고, 전체 시간 예산을 넘기면 포기합니다.
     실패(null)와 "성공했지만 결과 없음([])"을 구분합니다. */
  var osmBest = null;

  /* '주변에 아무것도 안 잡히는' 중소도시·외곽을 줄이려고 태그 범위를 넓게 잡습니다.
     (도서관·공연장·해변·고궁·동물원·관측탑까지 포함) */
  function overpassTagsQuery(lat, lng, radius) {
    var at = '(around:' + Math.round(radius) + ',' + lat + ',' + lng + ')';
    return '[out:json][timeout:25];(' +
      'nwr' + at + '["leisure"~"^(bowling_alley|amusement_arcade|escape_game|park|garden|nature_reserve|ice_rink|water_park|beach_resort|sports_centre|track|pitch|fitness_centre|climbing|sauna|swimming_pool|trampoline_park)$"];' +
      'nwr' + at + '["amenity"~"^(cinema|theatre|concert_hall|arts_centre|internet_cafe|karaoke_box|library|planetarium|public_bath|marketplace)$"];' +
      'nwr' + at + '["tourism"~"^(museum|gallery|aquarium|zoo|theme_park|viewpoint|attraction)$"];' +
      'nwr' + at + '["sport"~"^(billiards|bowling|climbing|swimming|ice_skating)$"];' +
      'nwr' + at + '["natural"="beach"];' +
      'nwr' + at + '["historic"~"^(palace|fort|city_gate|monument)$"];' +
      'nwr' + at + '["man_made"="tower"]["tower:type"="observation"];' +
      ');out center tags 320;';
  }

  function overpassNameQuery(lat, lng, radius) {
    var at = '(around:' + Math.round(radius) + ',' + lat + ',' + lng + ')';
    return '[out:json][timeout:25];' +
      'nwr' + at + '["name"~"노래방|볼링|당구|PC방|피시방|만화카페|방탈출|보드게임|오락실|게임장|클라이밍|볼더링|스크린골프|다트|사우나|찜질|수영장|미술관|박물관|전시관|도서관|공연장|예술회관|문화회관|아트센터|전망대|스카이|스케이트|눈썰매|놀이공원|테마파크|아쿠아리움|해수욕장|해변|한옥마을|고궁|동물원|수목원|시장|공원|산책로|둘레길|등산로|체육관|국민체육"];' +
      'out center tags 300;';
  }

  function parseOverpass(json) {
    var out = [];
    (json.elements || []).forEach(function (el) {
      var t = el.tags || {};
      var name = t['name:ko'] || t.name;
      if (!name) return;
      var cat = categoryOf(t, name);
      if (!cat) return;
      var lat = el.lat != null ? el.lat : (el.center && el.center.lat);
      var lng = el.lon != null ? el.lon : (el.center && el.center.lon);
      if (lat == null || lng == null) return;
      var indoor = D.CATS[cat].indoor;
      if (cat === 'sports' || cat === 'pool') indoor = t.indoor === 'yes' || t.building != null;
      out.push(makePlace({
        name: name, cat: cat, lat: lat, lng: lng, indoor: indoor,
        hours: t.opening_hours || null,
        addr: [t['addr:road'], t['addr:district']].filter(Boolean).join(' ') || t['addr:full'] || '',
        source: 'osm'
      }));
    });
    return out;
  }

  function fetchOverpass(query) {
    var urls = (CFG.OVERPASS_ENDPOINTS || []).slice();
    if (osmBest) {
      var bi = urls.indexOf(osmBest);
      if (bi > 0) { urls.splice(bi, 1); urls.unshift(osmBest); }
    }
    var deadline = Date.now() + (CFG.OVERPASS_BUDGET_MS || 12000);

    return new Promise(function (resolve) {
      var idx = 0;
      function next() {
        var left = deadline - Date.now();
        if (idx >= urls.length || left < 900) { resolve(null); return; }
        var url = urls[idx++];
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, Math.min(CFG.OVERPASS_TIMEOUT_MS || 7000, left));

        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl ? ctrl.signal : undefined
        }).then(function (res) {
          clearTimeout(timer);
          if (!res.ok) throw new Error('http_' + res.status);
          return res.text();
        }).then(function (text) {
          var json;
          try { json = JSON.parse(text); } catch (e) { throw new Error('bad_json'); }
          if (!json || !json.elements) throw new Error('no_elements');
          osmBest = url;
          resolve(parseOverpass(json));
        }).catch(function () {
          clearTimeout(timer);
          next();
        });
      }
      next();
    });
  }

  /* ---------------- 위키백과 지오서치 ----------------
     Overpass가 막히거나 결과가 적을 때 쓰는 공개 장소 보조 소스.
     문서 제목에 놀거리 낱말이 들어간 항목만 골라 씁니다. */
  var WIKI_RULES = [
    [/노래방/, 'karaoke'], [/볼링/, 'bowling'], [/당구장/, 'billiards'],
    [/방탈출|이스케이프/, 'escape'], [/보드게임/, 'boardgame'],
    [/만화카페|만화방/, 'comic'], [/오락실|게임장/, 'arcade'],
    [/클라이밍|암벽|볼더링/, 'climbing'], [/스크린골프|다트/, 'darts'],
    [/영화관|시네마|극장/, 'cinema'],
    [/미술관|박물관|기념관|전시관|갤러리|아트센터|예술의전당|문학관/, 'exhibition'],
    [/아쿠아리움|수족관/, 'aquarium'],
    [/놀이공원|테마파크/, 'theme'],
    [/전망대/, 'observatory'],
    [/수영장/, 'pool'],
    [/스케이트|눈썰매/, 'rink'],
    [/운동장|경기장|체육관|스타디움|야구장|축구장/, 'sports'],
    [/시장/, 'market'],
    [/공원|수목원|정원|유원지/, 'park'],
    [/등산로|둘레길|산책로/, 'trail']
  ];
  var WIKI_SKIP = /초등학교|중학교|고등학교|대학교|유치원|어린이집|성당|교회|사찰|암자|병원|의원|구청|시청|군청|법원|경찰|우체국|아파트|빌딩|타워|그룹|은행|공사|공단|지원청|교육청|세무서|소방서|나들목|비석|사업소|관리소|출장소|주차장|정류장|지하철|터미널|역$|역\s|묘$|학교/;

  function fetchWiki(center, radius) {
    var url = CFG.WIKI_GEO_API +
      '?action=query&list=geosearch&gscoord=' + encodeURIComponent(center.lat + '|' + center.lng) +
      '&gsradius=' + Math.min(10000, Math.round(radius)) +
      '&gslimit=50&gsnamespace=0&format=json&origin=*';
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CFG.WIKI_TIMEOUT_MS || 5000);

    return fetch(url, { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (j) {
        var g = (j && j.query && j.query.geosearch) || [];
        var out = [];
        g.forEach(function (it) {
          var title = it.title || '';
          if (!title || WIKI_SKIP.test(title)) return;
          var cat = null;
          for (var i = 0; i < WIKI_RULES.length; i++) {
            if (WIKI_RULES[i][0].test(title)) { cat = WIKI_RULES[i][1]; break; }
          }
          if (!cat) return;
          out.push(makePlace({
            id: 'wiki-' + (it.pageid || title),
            name: title.replace(/\s*\([^)]*\)\s*$/, ''),
            cat: cat, lat: it.lat, lng: it.lon,
            hours: null, price: null, addr: '', source: 'wiki'
          }));
        });
        return out;
      })
      .catch(function () { clearTimeout(timer); return []; });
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

  /* ---------------- 반경 단계 ---------------- */
  function spanSteps(asked) {
    var steps = [asked], extra = CFG.SPAN_STEPS || [1000, 2000, 3000];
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
  function countSources(list) {
    var s = { kakao: 0, osm: 0, wiki: 0, preset: 0 };
    list.forEach(function (p) {
      if (s[p.source] != null) s[p.source]++;
      else if (p.source === 'live') s.osm++;
    });
    return s;
  }

  /* ---------------- 메인 ---------------- */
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
    var maxSpan = steps[steps.length - 1];
    var MIN = CFG.MIN_LIVE_PLACES || 4;
    var kakaoReady = !!(CFG.KAKAO_REST_API_KEY || CFG.KAKAO_PROXY_URL);
    var osmDead = false;

    var kakaoJob = kakaoReady
      ? fetchKakao(center, maxSpan).catch(function () { notes.push('카카오 장소 검색에 실패했어요.'); return []; })
      : Promise.resolve([]);

    /* markDead: 실패했을 때 이번 불러오기에서 OSM을 포기할지.
       이름 기반 질의는 실패해도 태그 질의 기회를 남깁니다. */
    function osmQuery(query, markDead) {
      if (osmDead) return Promise.resolve([]);
      return fetchOverpass(query).then(function (list) {
        if (list === null) {
          if (markDead !== false) osmDead = true;
          return [];
        }
        return list;
      });
    }

    /* 1) 현재 반경에서 태그 기반 검색 → 부족하면 이름 기반·넓은 반경 순으로 보강 */
    var osmJob = osmQuery(overpassTagsQuery(center.lat, center.lng, Math.max(asked, 1000)))
      .then(function (first) {
        var list = measure(dedupe(first), center);
        if (within(list, maxSpan).length >= MIN) return list;
        return osmQuery(overpassNameQuery(center.lat, center.lng, Math.min(2000, maxSpan)), false)
          .then(function (named) {
            list = measure(dedupe(list.concat(named)), center);
            if (within(list, maxSpan).length >= MIN) return list;
            return osmQuery(overpassTagsQuery(center.lat, center.lng, maxSpan)).then(function (wide) {
              return measure(dedupe(list.concat(wide)), center);
            });
          });
      })
      .catch(function () { return []; });

    return Promise.all([kakaoJob, osmJob]).then(function (res) {
      var live = measure(dedupe(res[0].concat(res[1] || [])), center);
      live = within(live, maxSpan);

      if (live.length >= MIN) return { live: live };
      /* 2) 실시간 결과가 적으면 위키백과 공개 장소를 보강 */
      return fetchWiki(center, maxSpan).then(function (wiki) {
        if (wiki.length) notes.push('실시간 지도 결과가 적어 위키백과 공개 장소를 함께 찾았어요.');
        return { live: measure(dedupe(live.concat(wiki)), center) };
      });
    }).then(function (r) {
      var live = within(r.live, maxSpan);
      var span = fitSpan(live, steps, MIN);
      var places = within(live, span);
      var sources = countSources(places);
      var presetRegion = null;

      /* 내장 지역 데이터를 합칩니다. */
      function mergePreset(target) {
        if (!target) return;
        var preset = presetPlaces(target, center, CFG.PRESET_FALLBACK_M || 15000);
        if (!preset.length) return;
        preset.forEach(function (p) { p.source = 'preset'; });
        places = dedupe(places.concat(preset));
        measure(places, center);
        /* 실제로 담긴 장소 기준으로 반경을 다시 계산합니다
           (프리셋 지역을 직접 고른 경우엔 1km 그대로) */
        span = fitSpan(places, steps, MIN);
        places = within(places, span);
        sources = countSources(places);
        presetRegion = target;
      }

      /* 3-1) 지역을 직접 고른 경우에는 그 권역 큐레이션을 항상 함께 보여줍니다.
             (실시간 지도 결과가 몇 개만 잡혀도 노래방·PC방 같은
              실내 놀거리가 빠지지 않도록) */
      if (region) {
        mergePreset(region);
      } else if (places.length < 3) {
        /* 3-2) GPS 기준이고 실시간 결과가 거의 없을 때는 가장 가까운 권역으로 보충.
               중소도시·외곽은 8km로는 비는 경우가 많아 최대 15km까지 넓힙니다. */
        var near = nearestRegion(center);
        if (near.dist <= (CFG.PRESET_FALLBACK_M || 15000)) mergePreset(near.region);
      }

      var liveCount = sources.kakao + sources.osm + sources.wiki;
      var source;
      if (!places.length) source = 'empty';
      else if (sources.kakao >= MIN && !sources.osm && !sources.preset && !sources.wiki) source = 'kakao';
      else if (sources.preset && !liveCount) source = 'preset';
      else if (sources.preset) source = 'mixed';
      else if (sources.kakao) source = 'kakao';
      else if (sources.osm && sources.wiki) source = 'mixed';
      else if (sources.wiki) source = 'wiki';
      else source = 'osm';

      if (osmDead && !liveCount) notes.push('실시간 지도(OpenStreetMap) 데이터를 불러오지 못했어요.');

      /* 아무것도 못 찾았을 때는 가장 가까운 권역을 짚어 줍니다 */
      if (!places.length) {
        var far = nearestRegion(center);
        if (far.region) {
          notes.push('이 근처에는 등록된 놀거리가 없어요. 가장 가까운 권역은 ' + far.region.name +
            ' (' + fmtDist(far.dist) + ')이에요. 그 지역을 골라 보세요.');
        }
      }

      var value = {
        places: places,
        source: source,
        sources: sources,
        span: span,
        askedRadius: asked,
        steps: steps,
        notes: notes,
        liveCount: liveCount,
        regionName: presetRegion ? presetRegion.name : '',
        fallbackRegion: presetRegion
      };

      cache[key] = { at: Date.now(), value: value };
      return value;
    });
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
