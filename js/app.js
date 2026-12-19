/* ============================================================
   할래말래 — 화면 로직
   지역 선택 → 날씨·장소 불러오기 → 할래/말래 카드 → 상세·길찾기·공유
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.HALLE_CONFIG;
  var D = window.HALLE_DATA;
  var P = window.HALLE_PLACES;
  var W = window.HALLE_WEATHER;
  var E = window.HALLE_ENGINE;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var won = function (n) { return Number(n).toLocaleString('ko-KR') + '원'; };

  /* 익명 이용 통계 — 값은 js/analytics.js 에서 한 번 더 걸러 보냅니다 */
  function track(name, params) {
    try {
      if (typeof window.HALLE_TRACK === 'function') window.HALLE_TRACK(name, params || {});
    } catch (e) { /* 통계 실패는 화면에 영향 없음 */ }
  }

  var state = {
    center: null,
    label: '',
    regionId: null,
    places: [],
    source: '',
    notes: [],
    weather: null,
    ctx: null,
    items: [],
    index: 0,
    passed: [],
    group: 'all',
    cat: 'all',
    radius: CFG.DEFAULT_RADIUS,
    span: null,
    sources: null,
    geoBusy: false,
    busy: false,
    shared: null
  };

  /* ---------------- 저장 ---------------- */
  function loadState() {
    try {
      var saved = JSON.parse(localStorage.getItem(CFG.STORAGE_KEY) || '{}');
      return saved || {};
    } catch (e) { return {}; }
  }
  function saveState(patch) {
    try {
      var saved = loadState();
      Object.keys(patch).forEach(function (k) { saved[k] = patch[k]; });
      localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(saved));
    } catch (e) { /* 저장 실패는 무시 */ }
  }

  /* ---------------- 토스트 ---------------- */
  var toastTimer;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2400);
  }

  /* ---------------- 화면 전환 ---------------- */
  function show(name) {
    $$('[data-view]').forEach(function (el) {
      el.hidden = el.getAttribute('data-view') !== name;
    });
    document.body.setAttribute('data-screen', name);
    var t = $('#toast');
    if (t) t.classList.remove('is-on');
  }

  /* ---------------- 히스토리 (뒤로가기 → 홈 복귀) -------------
     화면마다 히스토리 엔트리를 하나씩 쌓아, 뒤로가기로 페이지가 꺼지지 않고
     상세 → 카드 → 홈 순서로 돌아오게 합니다.
     history.state.hm 으로 우리가 쌓은 엔트리인지 구분합니다. */
  var HM = 1;
  function curHist() {
    var s = history.state;
    return (s && s.hm === HM) ? s : null;
  }
  function histState(view, modal, depth) {
    return { hm: HM, view: view, modal: modal || null, d: depth || 0 };
  }
  function histReplace(view, modal, depth, url) {
    try {
      if (url != null) history.replaceState(histState(view, modal, depth), '', url);
      else history.replaceState(histState(view, modal, depth), '');
    } catch (e) { /* 히스토리 API를 쓸 수 없으면 화면 전환만 */ }
  }
  function histPush(view, modal) {
    var cur = curHist();
    var depth = cur ? (cur.d || 0) + 1 : 1;
    try { history.pushState(histState(view, modal, depth), ''); } catch (e) { /* ignore */ }
  }

  /* 카드(덱) 화면으로 들어가기 — 이미 카드 화면이면 중복 엔트리를 쌓지 않습니다 */
  function enterDeck() {
    var cur = curHist();
    show('deck');
    if (!cur || cur.view !== 'deck' || cur.modal) histPush('deck');
  }

  /* 홈(지역 선택)으로 돌아가기 — 쌓인 엔트리만큼 되돌아가 홈 엔트리로 */
  function goHome() {
    var cur = curHist();
    if (cur && cur.d > 0) history.go(-cur.d);
    else { show('loc'); histReplace('loc', null, 0); }
  }

  /* 상세에서 카드로 돌아가기 */
  function leaveDetail() {
    var cur = curHist();
    if (cur && cur.view === 'detail' && cur.d > 0) history.back();
    else { show('deck'); histReplace('deck', null, 1); }
  }

  /* 말래 목록 시트 닫기 (히스토리에 쌓인 모달 엔트리도 함께 되돌림) */
  function closePassedSheet() {
    var sheet = $('#passedSheet');
    if (sheet) sheet.hidden = true;
    var cur = curHist();
    if (cur && cur.modal === 'passed' && cur.d > 0) history.back();
  }

  function onPop(e) {
    var s = (e && e.state) || history.state;
    if (!s || s.hm !== HM) {
      var sheet0 = $('#passedSheet');
      if (sheet0) sheet0.hidden = true;
      show('loc');
      return;
    }
    var sheet = $('#passedSheet');
    if (sheet) sheet.hidden = s.modal !== 'passed';
    if (s.view === 'deck') show('deck');
    else if (s.view === 'detail') show('detail');
    else if (s.view === 'shared' && state.shared) show('shared');
    else show('loc');
  }

  /* ---------------- 지역 선택 ---------------- */
  var presetGroup = null;

  function regionCount(groupId) {
    return D.REGIONS.filter(function (r) { return r.group === groupId; }).length;
  }

  function renderPresetTabs() {
    var tabs = $('#presetTabs');
    if (!tabs) return;
    var groups = D.REGION_GROUPS || [];
    tabs.innerHTML = groups.map(function (g) {
      var on = g.id === presetGroup;
      return '<button type="button" class="chip chip--group' + (on ? ' is-on' : '') +
        '" data-rgroup="' + g.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<b>' + g.emoji + ' ' + g.label + '</b><span>' + regionCount(g.id) + '곳</span></button>';
    }).join('');
  }

  function renderPresetGrid() {
    var grid = $('#presetGrid');
    if (!grid) return;
    var list = D.REGIONS.filter(function (r) { return !presetGroup || r.group === presetGroup; });
    if (!list.length) list = D.REGIONS;
    grid.innerHTML = list.map(function (r) {
      return '<button type="button" class="chip chip--region" data-region="' + r.id + '">' +
        '<b>' + r.name + '</b><span>' + r.sub + '</span></button>';
    }).join('');
  }

  function renderPresets() {
    if (!presetGroup) {
      var saved = loadState();
      var savedRegion = saved.regionId && D.REGIONS.filter(function (r) { return r.id === saved.regionId; })[0];
      presetGroup = (savedRegion && savedRegion.group) ||
        (D.REGION_GROUPS && D.REGION_GROUPS[0] ? D.REGION_GROUPS[0].id : '');
    }
    renderPresetTabs();
    renderPresetGrid();
  }

  function bindPresets() {
    var tabs = $('#presetTabs');
    if (tabs && !tabs.__bound) {
      tabs.__bound = true;
      tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-rgroup]');
        if (!btn) return;
        presetGroup = btn.getAttribute('data-rgroup');
        renderPresetTabs();
        renderPresetGrid();
        track('location_group', { group: presetGroup });
      });
    }
    var grid = $('#presetGrid');
    if (grid && !grid.__bound) {
      grid.__bound = true;
      grid.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-region]');
        if (!btn) return;
        var region = D.REGIONS.filter(function (r) { return r.id === btn.getAttribute('data-region'); })[0];
        if (region) selectRegion(region);
      });
    }
  }

  function selectRegion(region) {
    state.regionId = region.id;
    state.center = { lat: region.lat, lng: region.lng };
    state.label = region.name;
    presetGroup = region.group || presetGroup;
    saveState({ regionId: region.id, group: state.group, radius: state.radius });
    track('location_select', { method: 'preset', label: region.name, region: region.id });
    startLoad();
  }

  function setLocStatus(msg) {
    var el = $('#locStatus');
    if (el) el.textContent = msg || '';
  }

  function geoMessage(err) {
    var code = err && err.code;
    if (code === 1) {
      return '위치 권한이 거부됐어요. 주소창의 자물쇠(사이트 설정)에서 위치를 ‘허용’으로 바꾼 뒤 다시 눌러 주세요. 아래 지역을 골라도 바로 시작할 수 있어요.';
    }
    if (code === 2) {
      return '기기의 위치 서비스가 꺼져 있거나 위치를 잡지 못했어요. 설정에서 위치(GPS)를 켜고 다시 눌러 주세요.';
    }
    return '위치 확인이 시간 안에 끝나지 않았어요. 잠시 뒤 다시 눌러 보거나 아래 지역을 골라 주세요.';
  }

  function askGeo() {
    var btn = $('#geoBtn');
    if (!navigator.geolocation) {
      setLocStatus('이 브라우저는 위치 기능을 지원하지 않아요. 아래 지역을 골라 주세요.');
      return;
    }
    if (window.isSecureContext === false) {
      setLocStatus('보안 연결(https)에서만 위치를 쓸 수 있어요. 아래 지역을 골라 주세요.');
      return;
    }
    if (state.geoBusy) return;
    state.geoBusy = true;
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    setLocStatus('위치를 확인하는 중… 브라우저 권한 창이 뜨면 ‘허용’을 눌러 주세요.');

    var attempt = 'high';
    var done = false;

    function finish() {
      done = true;
      state.geoBusy = false;
      if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
    }

    function onOk(pos) {
      if (done) return;
      var c = pos && pos.coords;
      if (!c || !isFinite(c.latitude) || !isFinite(c.longitude)) { onErr({ code: 2 }); return; }
      finish();
      state.center = { lat: c.latitude, lng: c.longitude };
      state.label = '내 위치';
      state.regionId = null;
      state.geoAccuracy = c.accuracy || null;
      saveState({ lat: state.center.lat, lng: state.center.lng, regionId: null, geo: true });
      setLocStatus('');
      track('location_select', { method: 'gps', label: 'gps' });
      startLoad();
    }

    function onErr(err) {
      if (done) return;
      /* 정확도 우선 시도가 실패하면 네트워크 측위로 한 번 더 시도합니다.
         (권한 창을 읽는 시간이 길어 타임아웃이 나는 경우를 구제) */
      if (attempt === 'high' && err && (err.code === 3 || err.code === 2)) {
        attempt = 'low';
        setLocStatus('위치를 한 번 더 확인하는 중… (조금 더 걸릴 수 있어요)');
        navigator.geolocation.getCurrentPosition(onOk, onErr, {
          enableHighAccuracy: false, timeout: 15000, maximumAge: 300000
        });
        return;
      }
      finish();
      setLocStatus(geoMessage(err));
    }

    try {
      navigator.geolocation.getCurrentPosition(onOk, onErr, {
        enableHighAccuracy: true, timeout: 15000, maximumAge: 0
      });
    } catch (e) {
      onErr({ code: 2 });
    }
  }

  /* ---------------- 불러오기 ---------------- */
  function fakeWeather(kind, hour) {
    /* kind: clear · cloud · rain · snow · cold · hot · rainsoon · snowsoon */
    var isRainSoonOnly = kind === 'rainsoon';
    var isSnowSoonOnly = kind === 'snowsoon';
    var code = kind === 'rain' ? 63 : kind === 'snow' ? 73 : kind === 'clear' ? 0 : (isRainSoonOnly || isSnowSoonOnly) ? 1 : 3;
    var temp = kind === 'cold' ? -3 : kind === 'hot' ? 31 : kind === 'clear' ? 18 : kind === 'rain' ? 12 : kind === 'snow' ? -1 : kind === 'snowsoon' ? -1 : 16;
    var rainNow = kind === 'rain', snowNow = kind === 'snow';
    var rainForecast = rainNow || isRainSoonOnly;
    var snowForecast = snowNow || isSnowSoonOnly;
    return {
      ok: true, temp: temp, feels: temp, code: code,
      text: W.label(code)[0], emoji: W.label(code)[1],
      isDay: code === 0 && hour >= 7 && hour < 18,
      precipitation: rainNow ? 2.4 : 0,
      rainNow: rainNow, snowNow: snowNow,
      rainForecast: rainForecast, snowForecast: snowForecast,
      rainSoon: rainNow || rainForecast, snowSoon: snowNow || snowForecast,
      prob: (rainNow || isRainSoonOnly) ? 80 : 0, wind: 8,
      pm: null, pmText: '', pmTone: 'normal', source: 'test'
    };
  }

  function currentHourOverride() {
    var params = new URLSearchParams(location.search);
    var h = params.get('h');
    return h != null ? parseInt(h, 10) : null;
  }

  function startLoad() {
    enterDeck();
    state.busy = true;
    state.loadToken = (state.loadToken || 0) + 1;
    var token = state.loadToken;
    state.index = 0;
    state.weather = null;
    state.span = null;
    state.sources = null;
    renderShell();
    renderLoading();

    var hour = currentHourOverride();
    var params = new URLSearchParams(location.search);
    var wxParam = params.get('wx');
    var groupParam = params.get('group');
    if (groupParam && ['all', 'solo', 'date', 'group'].indexOf(groupParam) !== -1) state.group = groupParam;
    var rParam = params.get('radius');
    if (rParam && CFG.RADIUS_OPTIONS.indexOf(parseInt(rParam, 10)) !== -1) state.radius = parseInt(rParam, 10);
    var cParam = params.get('cat');
    if (cParam && (cParam === 'all' || D.CATS[cParam])) state.cat = cParam;

    var wxJob = wxParam
      ? Promise.resolve(fakeWeather(wxParam, hour == null ? new Date().getHours() : hour))
      : W.get(state.center.lat, state.center.lng);

    var placesJob = P.load({
      center: state.center,
      radius: state.radius,
      region: state.regionId ? D.REGIONS.filter(function (r) { return r.id === state.regionId; })[0] : null
    });

    Promise.all([wxJob, placesJob]).then(function (res) {
      if (token !== state.loadToken) return;   // 더 최근 선택이 있으면 이전 결과는 버립니다
      var weather = res[0], data = res[1];
      state.weather = weather;
      state.places = data.places || [];
      state.source = data.source;
      state.sources = data.sources || null;
      state.liveCount = data.liveCount || 0;
      state.notes = data.notes || [];
      state.regionName = data.regionName || '';
      state.span = data.span || state.radius;
      state.busy = false;
      buildAndRender(hour);
      saveState({ group: state.group, radius: state.radius });
    }).catch(function () {
      if (token !== state.loadToken) return;
      state.busy = false;
      renderEmpty('불러오기에 실패했어요', '네트워크를 확인하고 다시 시도해 주세요.');
    });
  }

  function buildAndRender(hour) {
    var now = new Date();
    if (hour != null) now = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0);
    state.ctx = E.buildContext({
      now: now,
      hour: hour,
      weather: state.weather,
      group: state.group,
      radius: state.span || state.radius,
      requested: state.radius
    });
    var pool = state.cat === 'all' ? state.places
      : state.places.filter(function (p) { return p.cat === state.cat; });
    if (state.cat !== 'all') {
      /* 카테고리 필터는 권역 전체(최대 15km)에서 찾아, 1km 안에 없는 카테고리도 보여줍니다 */
      var far = 0;
      pool.forEach(function (p) { if (p.dist != null && p.dist > far) far = p.dist; });
      state.ctx.radius = Math.max(state.ctx.radius, Math.ceil(far) + 1);
    }
    state.items = E.recommend(pool, state.ctx);
    state.index = 0;
    state.passed = [];
    renderShell();
    renderDeck();
  }

  /* ---------------- 상단 상태 ---------------- */
  function renderShell() {
    var locName = $('#locName');
    if (locName) locName.textContent = state.label || state.regionName || '내 위치';

    var wx = state.weather;
    var chip = $('#wxChip');
    if (chip) {
      if (wx && wx.ok) {
        var temp = wx.temp != null ? wx.temp + '°' : '';
        chip.innerHTML = '<span class="wx-emoji">' + wx.emoji + '</span>' + temp +
          '<span class="wx-text">' + wx.text + '</span>';
        chip.hidden = false;
      } else {
        chip.innerHTML = '<span class="wx-emoji">🕒</span><span class="wx-text">' +
          (state.ctx ? state.ctx.hour + '시' : '') + '</span>';
        chip.hidden = false;
      }
    }

    var line = $('#whyLine');
    if (line && state.ctx) line.textContent = state.ctx.headline;

    var meta = $('#srcNote');
    if (meta) meta.textContent = sourceLabel();

    var spanNote = $('#spanNote');
    if (spanNote) {
      var sn = spanNoteText();
      spanNote.textContent = sn;
      spanNote.hidden = !sn;
    }

    $$('[data-group]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-group') === state.group);
      b.setAttribute('aria-pressed', b.getAttribute('data-group') === state.group ? 'true' : 'false');
    });
    $$('[data-radius]').forEach(function (b) {
      b.classList.toggle('is-on', parseInt(b.getAttribute('data-radius'), 10) === state.radius);
      b.setAttribute('aria-pressed', parseInt(b.getAttribute('data-radius'), 10) === state.radius ? 'true' : 'false');
    });
    $$('[data-cat]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-cat') === state.cat);
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === state.cat ? 'true' : 'false');
    });

    var passedLabel = $('#passedCount');
    if (passedLabel) passedLabel.textContent = state.passed.length;
    var passedBtn = $('#passedBtn');
    if (passedBtn) passedBtn.hidden = state.passed.length === 0;
  }

  /* ---------------- 데이터 출처 · 반경 안내 ---------------- */
  function sourceLabel() {
    var s = state.sources;
    if (!s || !s.preset) {
      if (state.notes && state.notes.length) return state.notes[0];
      return '';
    }
    return '검증된 크리스마스 큐레이션' + (state.regionName ? ' · ' + state.regionName + ' 기준' : '') +
      ' · 영업시간·운영기간·가격은 참고용이에요';
  }

  function spanNoteText() {
    if (!state.ctx || !state.span) return '';
    if (state.cat && state.cat !== 'all') {
      var cat = D.CATS[state.cat];
      var far = 0;
      state.items.forEach(function (it) { if (it.place.dist > far) far = it.place.dist; });
      if (far > state.radius + 1) {
        return '‘' + (cat ? cat.label : '선택한 카테고리') + '’만 모아 ' +
          (state.regionName ? state.regionName + ' 권역' : '가까운 권역') + ' 전체에서 거리순으로 보여드려요.';
      }
      return '';
    }
    if (state.span <= state.radius + 1) return '';
    var from = P.fmtDist(state.radius), to = P.fmtDist(state.span);
    return '주변 ' + from + ' 안에 크리스마스 스팟이 적어' +
      (state.regionName ? ' ' + state.regionName + ' 권역' : '') + ' 기준으로 ' + to + '까지 넓혀 보여드려요.';
  }

  /* ---------------- 카드 ---------------- */
  function renderLoading() {
    var deck = $('#deck');
    if (!deck) return;
    deck.innerHTML =
      '<div class="card card--loading" aria-busy="true">' +
      '<div class="skel skel--sm"></div><div class="skel skel--emoji"></div>' +
      '<div class="skel skel--lg"></div><div class="skel skel--md"></div>' +
      '<p class="loading-note">주변 ' + P.fmtDist(state.radius) + '의 크리스마스 스팟을 찾고 있어요…</p>' +
      '</div>';
    var prog = $('#progress');
    if (prog) prog.textContent = '';
    toggleActions(false);
  }

  function toggleActions(on) {
    ['#passBtn', '#goBtn'].forEach(function (sel) {
      var b = $(sel);
      if (b) b.disabled = !on;
    });
  }

  /* 대표 사진 — 로드 실패 시 onerror로 is-broken을 붙여 카테고리 이모지로 대체 */
  function photoTag(src, alt, cls) {
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async"' +
      ' onerror="this.parentNode.classList.add(\'is-broken\')">';
  }

  function cardHTML(item, i) {
    var p = item.place;
    var cat = D.CATS[p.cat];
    var open = p.open || P.openState(p, new Date());
    var tone = open.tone;
    var price = p.price != null ? p.price : cat.price;
    var bar = '<div class="card__bar">' +
      '<span class="card__cat">' + cat.emoji + ' ' + cat.label + '</span>' +
      '<span class="card__open card__open--' + tone + '">' + open.label + '</span>' +
      '</div>';
    var head = p.photo
      ? '<div class="card__media">' + photoTag(p.photo, p.name + ' 대표 사진', 'card__photo') +
        '<span class="card__media-fallback" aria-hidden="true">' + cat.emoji + '</span>' +
        bar.replace('class="card__bar"', 'class="card__bar card__bar--photo"') +
        '</div>'
      : bar + '<div class="card__emoji" aria-hidden="true">' + cat.emoji + '</div>';
    return '<article class="card' + (i === 0 ? ' card--top' : ' card--behind') + (p.photo ? ' card--photo' : '') + '" data-i="' + i + '" data-id="' + p.id + '"' +
      ' aria-hidden="' + (i === 0 ? 'false' : 'true') + '">' +
      head +
      '<h2 class="card__name">' + esc(p.name) + '</h2>' +
      '<p class="card__meta"><span>🚶 도보 ' + item.walk + '분</span><span>·</span><span>' +
      (price === 0 ? '무료' : '1인 ' + won(price)) + '</span><span>·</span><span>' +
      Math.round(p.dist) + 'm</span></p>' +
      '<p class="card__point"><span class="card__point-tag">' + cat.emoji + ' 크리스마스 포인트</span>' + esc(p.point || cat.desc) + '</p>' +
      '<ul class="card__why">' + item.reasons.map(function (r) {
        return '<li>' + esc(r) + '</li>';
      }).join('') + '</ul>' +
      '<div class="stamp stamp--yes" aria-hidden="true">할래!</div>' +
      '<div class="stamp stamp--no" aria-hidden="true">말래</div>' +
      '<p class="card__hint">카드를 밀거나 아래 버튼을 눌러요</p>' +
      '</article>';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderDeck() {
    var deck = $('#deck');
    if (!deck) return;
    var prog = $('#progress');
    var passedBtn = $('#passedBtn');
    if (passedBtn) passedBtn.hidden = state.passed.length === 0;
    var cnt = $('#passedCount');
    if (cnt) cnt.textContent = state.passed.length;

    if (state.items.length === 0) {
      renderEmpty('조건에 맞는 크리스마스 스팟이 없어요',
        (state.notes && state.notes.length) ? state.notes[0]
          : (state.cat && state.cat !== 'all'
            ? '이 권역에는 ‘' + (D.CATS[state.cat] ? D.CATS[state.cat].label : state.cat) + '’ 스팟이 없어요. 다른 카테고리나 지역을 골라 보세요.'
            : (state.span && state.span > state.radius
              ? '주변 ' + P.fmtDist(state.span) + '까지 넓혔지만 등록된 장소가 없었어요. 지역을 골라 보세요.'
              : '반경을 넓히거나 동행 조건을 바꿔 보세요.')));
      return;
    }
    if (state.index >= state.items.length) {
      renderEmpty('크리스마스 스팟을 다 봤어요 🎄',
        state.passed.length
          ? '말래한 ' + state.passed.length + '곳을 다시 볼 수 있어요. 마음에 드는 곳이 없었다면 카테고리나 조건을 바꿔 보세요.'
          : '조건을 조금 바꾸면 새로운 곳이 나와요.');
      return;
    }

    var rest = state.items.slice(state.index, state.index + 3);
    deck.innerHTML = rest.map(function (item, i) { return cardHTML(item, i); }).join('');

    if (prog) prog.textContent = (state.index + 1) + ' / ' + state.items.length;

    var top = $('.card--top', deck);
    if (top) bindSwipe(top);
    toggleActions(true);
    $('#empty') && ($('#empty').hidden = true);
    var deckWrap = $('#deckWrap');
    if (deckWrap) deckWrap.hidden = false;
  }

  function renderEmpty(title, desc) {
    var deck = $('#deck');
    if (deck) deck.innerHTML = '';
    var empty = $('#empty');
    if (!empty) return;
    empty.hidden = false;
    $('#emptyTitle').textContent = title;
    $('#emptyDesc').textContent = desc;
    var again = $('#emptyAgain');
    if (again) again.textContent = state.passed.length ? '말래한 곳 보기' : '지역 다시 고르기';
    toggleActions(false);
    var prog = $('#progress');
    if (prog) prog.textContent = '';
  }

  /* ---------------- 스와이프 ---------------- */
  function bindSwipe(el) {
    var startX = 0, startY = 0, dx = 0, dy = 0, active = false, id = null;
    var yes = $('.stamp--yes', el), no = $('.stamp--no', el);

    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, a')) return;
      active = true; id = e.pointerId;
      startX = e.clientX; startY = e.clientY; dx = 0; dy = 0;
      el.classList.add('is-dragging');
      try { el.setPointerCapture(id); } catch (err) { }
    });

    el.addEventListener('pointermove', function (e) {
      if (!active) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      el.style.transform = 'translate(' + dx + 'px,' + dy * 0.35 + 'px) rotate(' + (dx / 16) + 'deg)';
      var ratio = Math.min(1, Math.abs(dx) / 110);
      if (yes) yes.style.opacity = dx > 0 ? ratio : 0;
      if (no) no.style.opacity = dx < 0 ? ratio : 0;
      el.classList.toggle('lean-yes', dx > 40);
      el.classList.toggle('lean-no', dx < -40);
    });

    function end() {
      if (!active) return;
      active = false;
      el.classList.remove('is-dragging');
      if (dx > 105) { choose(); return; }
      if (dx < -105) { pass(); return; }
      el.style.transform = '';
      if (yes) yes.style.opacity = 0;
      if (no) no.style.opacity = 0;
      el.classList.remove('lean-yes', 'lean-no');
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', function () { if (active) end(); });
  }

  /* ---------------- 결정 ---------------- */
  function currentItem() { return state.items[state.index] || null; }

  function pass() {
    var item = currentItem();
    if (!item) return;
    track('card_action', { action: 'malle', category: item.place.cat, place_name: item.place.name });
    state.passed.push(item);
    var top = $('.card--top');
    if (top) {
      top.style.transform = 'translate(-130%, 20px) rotate(-16deg)';
      top.style.opacity = '0';
    }
    setTimeout(function () {
      state.index++;
      renderDeck();
    }, 170);
    toast('말래! 다음 카드로 넘어갈게요');
  }

  function choose() {
    var item = currentItem();
    if (!item) return;
    track('card_action', { action: 'halle', category: item.place.cat, place_name: item.place.name });
    openDetail(item);
  }

  /* ---------------- 상세 ---------------- */
  /* ---------------- 지도 앱으로 열기 ----------------
     모바일에서는 카카오맵·네이버지도 앱을 열고(안드로이드는 intent URL로
     미설치 시 웹 fallback), 데스크톱에서는 웹 지도로 엽니다.
     길찾기는 출발지를 넘기지 않아 지도 앱이 현재 위치를 출발지로 씁니다. */

  function mapTargets(p) {
    var lat = Number(p.lat).toFixed(6);
    var lng = Number(p.lng).toFixed(6);
    var nm = encodeURIComponent(p.name || '');
    /* 네이버 지도 스킴의 appname: 모바일 웹에서는 페이지 주소를 넣습니다 */
    var app = encodeURIComponent(CFG.SITE_URL || 'halla-malle');
    var out = {
      kakaoMap: {
        web: 'https://map.kakao.com/link/map/' + nm + ',' + lat + ',' + lng,
        app: 'kakaomap://look?p=' + lat + ',' + lng,
        data: 'look?p=' + lat + ',' + lng,
        intentTail: '#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url='
      },
      kakaoRoute: {
        web: 'https://map.kakao.com/link/to/' + nm + ',' + lat + ',' + lng,
        app: 'kakaomap://route?ep=' + lat + ',' + lng + '&by=foot',
        data: 'route?ep=' + lat + ',' + lng + '&by=foot',
        intentTail: '#Intent;scheme=kakaomap;package=net.daum.android.map;S.browser_fallback_url='
      },
      naverRoute: {
        web: 'https://map.naver.com/p/directions/-/' + lng + ',' + lat + ',' + nm + '/-/walk',
        app: 'nmap://route/walk?dlat=' + lat + '&dlng=' + lng + '&dname=' + nm + '&appname=' + app,
        data: 'route/walk?dlat=' + lat + '&dlng=' + lng + '&dname=' + nm + '&appname=' + app,
        intentTail: '#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;S.browser_fallback_url='
      },
      naverPlace: {
        web: 'https://map.naver.com/p/search/' + nm,
        app: 'nmap://place?lat=' + lat + '&lng=' + lng + '&name=' + nm + '&appname=' + app,
        data: 'place?lat=' + lat + '&lng=' + lng + '&name=' + nm + '&appname=' + app,
        intentTail: '#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;S.browser_fallback_url='
      }
    };
    Object.keys(out).forEach(function (k) {
      out[k].intent = 'intent://' + out[k].data + out[k].intentTail + encodeURIComponent(out[k].web) + ';end';
    });
    return out;
  }

  function navAnchor(cls, target, p, label) {
    var t = mapTargets(p)[target];
    return '<a class="' + cls + '" href="' + t.web + '" data-nav="' + target +
      '" data-lat="' + Number(p.lat).toFixed(6) + '" data-lng="' + Number(p.lng).toFixed(6) +
      '" data-name="' + esc(p.name || '') + '" target="_blank" rel="noopener">' + label + '</a>';
  }

  function mobileOS() {
    var ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return 'ios';
    return '';
  }

  function handleNav(e, a) {
    var os = mobileOS();
    var t = a.__nav;
    if (!os || !t) return;            // 데스크톱: 웹 지도 링크 그대로
    e.preventDefault();
    if (os === 'android') {
      location.href = t.intent || t.app;
      return;
    }
    /* iOS: 앱 스킴을 먼저 시도하고, 앱이 없어 페이지가 남아 있으면 웹 지도로 */
    var timer = setTimeout(function () {
      if (document.visibilityState === 'visible') location.href = a.getAttribute('href');
    }, 1600);
    var stop = function () { if (document.hidden) clearTimeout(timer); };
    document.addEventListener('visibilitychange', stop, { once: true });
    window.addEventListener('pagehide', stop, { once: true });
    location.href = t.app;
  }

  var NAV_EVENT = {
    kakaoRoute: 'kakao_route', naverRoute: 'naver_route',
    kakaoMap: 'kakao_view', naverPlace: 'naver_view'
  };

  function bindNav(root) {
    $$('[data-nav]', root || document).forEach(function (a) {
      if (a.__navBound) return;
      a.__navBound = true;
      var target = a.getAttribute('data-nav');
      var p = {
        lat: parseFloat(a.getAttribute('data-lat')),
        lng: parseFloat(a.getAttribute('data-lng')),
        name: a.getAttribute('data-name') || ''
      };
      a.__nav = mapTargets(p)[target] || null;
      a.addEventListener('click', function (e) {
        /* 어떤 지도 동선으로 나갔는지만 익명으로 집계 (좌표는 보내지 않음) */
        track('outbound_map', { provider: NAV_EVENT[target] || target });
        handleNav(e, a);
      });
    });
  }

  function sharePayload(p) {
    var cat = D.CATS[p.cat];
    return {
      n: p.name, c: p.cat, lat: p.lat, lng: p.lng, a: p.addr || '',
      w: P.walkMinutes(p.dist || 0), p: (p.price != null ? p.price : cat.price), t: cat.label,
      x: p.point || '', ph: p.photo || ''
    };
  }
  function encodePayload(o) {
    var s = btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePayload(s) {
    try {
      var b = s.replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b))));
    } catch (e) { return null; }
  }

  function openDetail(item) {
    var p = item.place;
    var cat = D.CATS[p.cat];
    var open = p.open || P.openState(p, new Date());
    var share = sharePayload(p);
    var shareUrl = location.origin + location.pathname + '#p=' + encodePayload(share);
    var price = p.price != null ? p.price : cat.price;

    var box = $('#detailBody');
    if (!box) return;
    box.innerHTML =
      (p.photo
        ? '<div class="detail__photo">' + photoTag(p.photo, p.name + ' 대표 사진', 'detail__photo-img') +
          '<span class="detail__photo-fallback" aria-hidden="true">' + cat.emoji + '</span></div>'
        : '') +
      '<div class="detail__head' + (p.photo ? ' detail__head--photo' : '') + '">' +
      '<div class="detail__emoji" aria-hidden="true">' + cat.emoji + '</div>' +
      '<div><p class="detail__cat">' + cat.label + ' · ' + esc(p.addr || '') + '</p>' +
      '<h2 class="detail__name">' + esc(p.name) + '</h2>' +
      '<span class="card__open card__open--' + open.tone + '">' + open.label + '</span></div>' +
      '</div>' +
      '<p class="detail__point"><span class="card__point-tag">' + cat.emoji + ' 크리스마스 포인트</span>' + esc(p.point || cat.desc) + '</p>' +
      '<dl class="facts">' +
      '<div><dt>도보</dt><dd>' + item.walk + '분<small>' + Math.round(p.dist) + 'm</small></dd></div>' +
      '<div><dt>1인 예상</dt><dd>' + (price === 0 ? '무료' : won(price)) + '<small>' + cat.minutes + '분 기준</small></dd></div>' +
      '<div><dt>걸리는 시간</dt><dd>' + cat.minutes + '분<small>체류 기준</small></dd></div>' +
      '<div><dt>지금</dt><dd>' + (open.known ? (open.open ? '영업 중' : '영업 종료') : '확인 필요') + '<small>' + (p.hours || '방문 전 확인') + '</small></dd></div>' +
      '</dl>' +
      '<section class="detail__why"><h3>왜 이곳을 골랐나요?</h3><ul>' +
      item.allReasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') +
      '</ul><p class="tip">💡 ' + esc(cat.tip) + '</p><p class="tip tip--warn">🎄 크리스마스 장식과 운영기간은 매장·행사 사정에 따라 달라질 수 있으니 방문 전에 인스타그램·공식 안내를 한 번 더 확인해 주세요.</p></section>' +
      '<div class="route">' +
      navAnchor('btn btn--kakao', 'kakaoRoute', p, '카카오맵 길찾기') +
      navAnchor('btn btn--naver', 'naverRoute', p, '네이버지도 길찾기') +
      navAnchor('btn btn--ghost', 'kakaoMap', p, '지도에서 보기') +
      '</div>' +
      '<p class="route-hint">휴대폰에서는 카카오맵·네이버지도 앱으로 바로 열리고, 길찾기 출발지는 앱이 잡는 현재 위치예요.</p>' +
      '<button type="button" class="btn btn--primary full" id="sharePlaceBtn">💬 여기 갈래? 하고 보내기</button>' +
      '<div class="detail__actions">' +
      '<button type="button" class="btn btn--soft" id="backToDeck">다른 곳도 볼래</button>' +
      '<button type="button" class="btn btn--ghost" id="restartBtn">조건 바꾸기</button>' +
      '</div>';

    $('#sharePlaceBtn').addEventListener('click', function () {
      sharePlace(p, shareUrl);
    });
    bindNav($('#detailBody'));
    $('#backToDeck').addEventListener('click', function () {
      state.index++;
      renderDeck();
      leaveDetail();
    });
    $('#restartBtn').addEventListener('click', function () {
      goHome();
    });

    show('detail');
    histPush('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function sharePlace(p, url) {
    var cat = D.CATS[p.cat];
    var text = '여기 갈래? 🎄 ' + p.name + ' (' + cat.label + ') · 도보 ' + P.walkMinutes(p.dist || 0) + '분' + (p.point ? ' · ' + p.point : '');
    if (navigator.share) {
      track('share_click', { method: 'share' });
      navigator.share({ title: '할래말래 — ' + p.name, text: text, url: url })
        .catch(function () { });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      track('share_click', { method: 'copy' });
      navigator.clipboard.writeText(text + '\n' + url).then(function () {
        toast('공유 링크를 복사했어요');
      }).catch(function () { fallbackCopy(text + '\n' + url); });
    } else {
      track('share_click', { method: 'copy' });
      fallbackCopy(text + '\n' + url);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.className = 'copy-helper';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('공유 링크를 복사했어요'); }
    catch (e) { toast('길게 눌러 주소를 복사해 주세요'); }
    document.body.removeChild(ta);
  }

  /* ---------------- 말래 목록 ---------------- */
  function openPassed() {
    var sheet = $('#passedSheet');
    if (!sheet) return;
    var t = $('#toast');
    if (t) t.classList.remove('is-on');
    var list = state.passed;
    var body = $('#passedList');
    if (!list.length) {
      body.innerHTML = '<p class="muted">아직 말래한 곳이 없어요. 카드를 넘겨 보세요.</p>';
    } else {
      body.innerHTML = list.slice().reverse().map(function (item, i) {
        var p = item.place, cat = D.CATS[p.cat];
        return '<div class="passed-item">' +
          '<span class="passed-item__emoji">' + cat.emoji + '</span>' +
          '<div class="passed-item__body"><b>' + esc(p.name) + '</b>' +
          '<span>' + cat.label + ' · 도보 ' + item.walk + '분 · ' + Math.round(p.dist) + 'm</span></div>' +
          '<button type="button" class="btn btn--tiny" data-restore="' + (state.passed.length - 1 - i) + '">다시 보기</button>' +
          '</div>';
      }).join('');
    }
    sheet.hidden = false;
    histPush('deck', 'passed');
    body.onclick = function (e) {
      var b = e.target.closest('[data-restore]');
      if (!b) return;
      var idx = parseInt(b.getAttribute('data-restore'), 10);
      var item = state.passed.splice(idx, 1)[0];
      if (item) {
        state.items.splice(state.index, 0, item);
        renderShell();
        renderDeck();
        toast('다시 볼 카드로 올렸어요');
        closePassedSheet();
      }
    };
    var closeBtn = $('#passedClose');
    if (closeBtn) closeBtn.onclick = function () { closePassedSheet(); };
  }

  /* ---------------- 공유받은 카드 ---------------- */
  function checkShared(isInit) {
    var m = location.hash.match(/^#p=(.+)$/);
    if (!m) return false;
    var data = decodePayload(m[1]);
    if (!data || !data.n) return false;
    state.shared = data;
    var cat = D.CATS[data.c] || { emoji: '🃏', label: '놀거리', price: data.p, tip: '' };
    var box = $('#sharedBody');
    box.innerHTML =
      '<p class="shared__from">친구가 <b>“여기 갈래?”</b> 하고 보낸 곳이에요</p>' +
      '<div class="card card--shared' + (data.ph ? ' card--photo' : '') + '">' +
      (data.ph
        ? '<div class="card__media">' + photoTag(data.ph, data.n + ' 대표 사진', 'card__photo') +
          '<span class="card__media-fallback" aria-hidden="true">' + cat.emoji + '</span>' +
          '<div class="card__bar card__bar--photo">' +
          '<span class="card__cat">' + cat.emoji + ' ' + cat.label + '</span>' +
          '<span class="card__open card__open--unknown">공유 카드</span></div></div>'
        : '<div class="card__bar">' +
          '<span class="card__cat">' + cat.emoji + ' ' + cat.label + '</span>' +
          '<span class="card__open card__open--unknown">공유 카드</span></div>' +
          '<div class="card__emoji">' + cat.emoji + '</div>') +
      '<h2 class="card__name">' + esc(data.n) + '</h2>' +
      '<p class="card__meta"><span>🚶 도보 ' + (data.w || 1) + '분</span><span>·</span><span>' +
      (cat.price ? '1인 ' + won(cat.price) : '무료') + '</span></p>' +
      (data.x ? '<p class="card__point"><span class="card__point-tag">🎄 크리스마스 포인트</span>' + esc(data.x) + '</p>' : '') +
      '<p class="shared__addr">' + esc(data.a || '') + '</p>' +
      '</div>' +
      '<div class="route">' +
      navAnchor('btn btn--kakao', 'kakaoMap', { name: data.n, lat: data.lat, lng: data.lng }, '카카오맵에서 보기') +
      navAnchor('btn btn--naver', 'naverPlace', { name: data.n, lat: data.lat, lng: data.lng }, '네이버지도에서 보기') +
      '</div>' +
      '<button type="button" class="btn btn--primary full" id="sharedStart">내 주변에서 찾아보기</button>';

    $('#sharedStart').addEventListener('click', function () {
      state.shared = null;
      var cur = curHist();
      if (cur && cur.view === 'shared' && cur.d > 0) {
        history.back();
      } else {
        histReplace('loc', null, 0, location.pathname + location.search);
        show('loc');
      }
    });
    bindNav(box);
    show('shared');
    if (isInit) histReplace('shared', null, 0);
    else {
      var hc = curHist();
      histReplace('shared', null, hc ? (hc.d || 0) + 1 : 0);
    }
    return true;
  }

  /* ---------------- 이벤트 연결 ---------------- */
  function bind() {
    $$('[data-group]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.group = b.getAttribute('data-group');
        if (state.ctx) {
          buildAndRender(currentHourOverride());
        } else renderShell();
        saveState({ group: state.group });
        track('filter_change', { companion: state.group });
      });
    });
    $$('[data-radius]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.radius = parseInt(b.getAttribute('data-radius'), 10);
        state.span = null;
        if (state.ctx) buildAndRender(currentHourOverride());
        else renderShell();
        saveState({ radius: state.radius });
        track('filter_change', { companion: state.group, radius: state.radius });
      });
    });
    $$('[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cat = b.getAttribute('data-cat') || 'all';
        /* 카테고리 필터는 반경 확장 결과(state.span)를 유지한 채 권역 전체에서 찾습니다 */
        if (state.ctx) buildAndRender(currentHourOverride());
        else renderShell();
        saveState({ cat: state.cat });
        track('filter_change', { category: state.cat });
      });
    });

    $('#passBtn') && $('#passBtn').addEventListener('click', pass);
    $('#goBtn') && $('#goBtn').addEventListener('click', choose);
    $('#passedBtn') && $('#passedBtn').addEventListener('click', openPassed);
    $('#geoBtn') && $('#geoBtn').addEventListener('click', askGeo);
    $('#changeLoc') && $('#changeLoc').addEventListener('click', function () { goHome(); });
    $('#emptyAgain') && $('#emptyAgain').addEventListener('click', function () {
      if (state.passed.length) openPassed(); else goHome();
    });
    $('#emptyReset') && $('#emptyReset').addEventListener('click', function () {
      state.index = 0;
      state.passed = [];
      renderDeck();
    });
    $('#locBack') && $('#locBack').addEventListener('click', function () {
      if (state.ctx) enterDeck();
    });

    document.addEventListener('keydown', function (e) {
      if (document.body.getAttribute('data-screen') !== 'deck') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); pass(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); choose(); }
    });

    window.addEventListener('hashchange', function () { checkShared(false); });
    window.addEventListener('popstate', onPop);
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    renderPresets();
    bindPresets();
    bind();

    /* 이 페이지의 기준 엔트리(홈)를 표시해 둡니다 */
    if (!curHist()) histReplace('loc', null, 0);

    if (checkShared(true)) return;

    var saved = loadState();
    var params = new URLSearchParams(location.search);
    var regionParam = params.get('region');
    var groupParam = params.get('group');
    if (groupParam && ['all', 'solo', 'date', 'group'].indexOf(groupParam) !== -1) state.group = groupParam;
    else if (saved.group) state.group = saved.group;
    var rParam = params.get('radius');
    if (rParam && CFG.RADIUS_OPTIONS.indexOf(parseInt(rParam, 10)) !== -1) state.radius = parseInt(rParam, 10);
    else if (saved.radius) state.radius = saved.radius;
    var cParam = params.get('cat');
    if (cParam && (cParam === 'all' || D.CATS[cParam])) state.cat = cParam;
    else if (saved.cat && (saved.cat === 'all' || D.CATS[saved.cat])) state.cat = saved.cat;

    if (regionParam) {
      var region = D.REGIONS.filter(function (r) { return r.id === regionParam; })[0];
      if (region) { selectRegion(region); return; }
    }

    if (params.get('lat') && params.get('lng')) {
      state.center = { lat: parseFloat(params.get('lat')), lng: parseFloat(params.get('lng')) };
      state.label = '내 위치';
      state.regionId = null;
      startLoad();
      return;
    }

    if (saved.regionId) {
      var r2 = D.REGIONS.filter(function (r) { return r.id === saved.regionId; })[0];
      if (r2) { selectRegion(r2); return; }
    }
    if (saved.geo && saved.lat) {
      state.center = { lat: saved.lat, lng: saved.lng };
      state.label = '내 위치';
      state.regionId = null;
      startLoad();
      return;
    }

    renderShell();
    show('loc');
  }

  window.HALLE_APP = {
    state: state,
    pass: pass, choose: choose, openDetail: openDetail,
    selectRegion: selectRegion, askGeo: askGeo,
    setGroup: function (g) { state.group = g; buildAndRender(currentHourOverride()); },
    setCat: function (c) { state.cat = c; buildAndRender(currentHourOverride()); },
    setRadius: function (r) { state.radius = r; buildAndRender(currentHourOverride()); },
    renderDeck: renderDeck,
    shareUrl: function (p) { return location.origin + location.pathname + '#p=' + encodePayload(sharePayload(p)); },
    mapTargets: mapTargets,
    show: show
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
