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
    radius: CFG.DEFAULT_RADIUS,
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

  /* ---------------- 지역 선택 ---------------- */
  function renderPresets() {
    var grid = $('#presetGrid');
    if (!grid) return;
    grid.innerHTML = D.REGIONS.map(function (r) {
      return '<button type="button" class="chip chip--region" data-region="' + r.id + '">' +
        '<b>' + r.name + '</b><span>' + r.sub + '</span></button>';
    }).join('');
    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-region]');
      if (!btn) return;
      var region = D.REGIONS.filter(function (r) { return r.id === btn.getAttribute('data-region'); })[0];
      if (region) selectRegion(region);
    });
  }

  function selectRegion(region) {
    state.regionId = region.id;
    state.center = { lat: region.lat, lng: region.lng };
    state.label = region.name;
    saveState({ regionId: region.id, group: state.group, radius: state.radius });
    startLoad();
  }

  function askGeo() {
    var status = $('#locStatus');
    if (!navigator.geolocation) {
      if (status) status.textContent = '이 브라우저는 위치 기능을 지원하지 않아요. 아래 지역을 골라 주세요.';
      return;
    }
    if (status) status.textContent = '위치를 확인하는 중… (브라우저 권한 창에서 허용해 주세요)';
    $('#geoBtn').disabled = true;
    navigator.geolocation.getCurrentPosition(function (pos) {
      $('#geoBtn').disabled = false;
      state.center = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      state.label = '내 위치';
      state.regionId = null;
      saveState({ lat: state.center.lat, lng: state.center.lng, regionId: null, geo: true });
      if (status) status.textContent = '';
      startLoad();
    }, function (err) {
      $('#geoBtn').disabled = false;
      var msg = err.code === 1
        ? '위치 권한이 거부됐어요. 아래 지역을 고르면 바로 시작할 수 있어요.'
        : '위치를 가져오지 못했어요. 아래 지역을 골라 주세요.';
      if (status) status.textContent = msg;
    }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 60000 });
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
    show('deck');
    state.busy = true;
    state.loadToken = (state.loadToken || 0) + 1;
    var token = state.loadToken;
    state.index = 0;
    state.weather = null;
    renderShell();
    renderLoading();

    var hour = currentHourOverride();
    var params = new URLSearchParams(location.search);
    var wxParam = params.get('wx');
    var groupParam = params.get('group');
    if (groupParam && ['all', 'solo', 'date', 'group'].indexOf(groupParam) !== -1) state.group = groupParam;
    var rParam = params.get('radius');
    if (rParam && CFG.RADIUS_OPTIONS.indexOf(parseInt(rParam, 10)) !== -1) state.radius = parseInt(rParam, 10);

    var wxJob = wxParam
      ? Promise.resolve(fakeWeather(wxParam, hour == null ? new Date().getHours() : hour))
      : W.get(state.center.lat, state.center.lng);

    var placesJob = P.load({
      center: state.center,
      radius: Math.max.apply(null, CFG.RADIUS_OPTIONS),
      region: state.regionId ? D.REGIONS.filter(function (r) { return r.id === state.regionId; })[0] : null
    });

    Promise.all([wxJob, placesJob]).then(function (res) {
      if (token !== state.loadToken) return;   // 더 최근 선택이 있으면 이전 결과는 버립니다
      var weather = res[0], data = res[1];
      state.weather = weather;
      state.places = data.places || [];
      state.source = data.source;
      state.liveCount = data.liveCount || 0;
      state.notes = data.notes || [];
      state.regionName = data.regionName || state.label;
      if (data.source === 'empty' && data.fallbackRegion) {
        state.label = data.regionName;
      }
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
      radius: state.radius
    });
    state.items = E.recommend(state.places, state.ctx);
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
    if (meta) {
      var t = '';
      if (state.source === 'kakao') t = '카카오 로컬 실시간 장소';
      else if (state.source === 'osm') t = 'OpenStreetMap 실시간 장소 © OpenStreetMap contributors';
      else if (state.source === 'mixed') t = '지역 큐레이션 + 실시간 지도 ' + (state.liveCount || 0) + '곳';
      else if (state.source === 'preset') {
        t = (state.label === '내 위치' && state.regionName ? state.regionName + ' 인근 · ' : '') +
          '지역 큐레이션 데이터 · 영업시간·가격은 참고용이에요';
      }
      else t = '장소 데이터 없음';
      if (state.notes && state.notes.length && state.source === 'empty') t = state.notes[0];
      meta.textContent = t;
    }

    $$('[data-group]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-group') === state.group);
      b.setAttribute('aria-pressed', b.getAttribute('data-group') === state.group ? 'true' : 'false');
    });
    $$('[data-radius]').forEach(function (b) {
      b.classList.toggle('is-on', parseInt(b.getAttribute('data-radius'), 10) === state.radius);
      b.setAttribute('aria-pressed', parseInt(b.getAttribute('data-radius'), 10) === state.radius ? 'true' : 'false');
    });

    var passedLabel = $('#passedCount');
    if (passedLabel) passedLabel.textContent = state.passed.length;
    var passedBtn = $('#passedBtn');
    if (passedBtn) passedBtn.hidden = state.passed.length === 0;
  }

  /* ---------------- 카드 ---------------- */
  function renderLoading() {
    var deck = $('#deck');
    if (!deck) return;
    deck.innerHTML =
      '<div class="card card--loading" aria-busy="true">' +
      '<div class="skel skel--sm"></div><div class="skel skel--emoji"></div>' +
      '<div class="skel skel--lg"></div><div class="skel skel--md"></div>' +
      '<p class="loading-note">주변 1km의 놀거리를 찾고 있어요…</p>' +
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

  function cardHTML(item, i) {
    var p = item.place;
    var cat = D.CATS[p.cat];
    var open = p.open || P.openState(p, new Date());
    var tone = open.tone;
    return '<article class="card' + (i === 0 ? ' card--top' : ' card--behind') + '" data-i="' + i + '" data-id="' + p.id + '"' +
      ' aria-hidden="' + (i === 0 ? 'false' : 'true') + '">' +
      '<div class="card__bar">' +
      '<span class="card__cat">' + cat.emoji + ' ' + cat.label + '</span>' +
      '<span class="card__open card__open--' + tone + '">' + open.label + '</span>' +
      '</div>' +
      '<div class="card__emoji" aria-hidden="true">' + cat.emoji + '</div>' +
      '<h2 class="card__name">' + esc(p.name) + '</h2>' +
      '<p class="card__meta"><span>🚶 도보 ' + item.walk + '분</span><span>·</span><span>' +
      (cat.price === 0 ? '무료' : '1인 ' + won(cat.price)) + '</span><span>·</span><span>' +
      Math.round(p.dist) + 'm</span></p>' +
      '<p class="card__desc">' + esc(cat.desc) + '</p>' +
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
      renderEmpty('조건에 맞는 곳을 찾지 못했어요',
        state.notes.length ? state.notes[0] : '반경을 1km로 넓히거나 동행 조건을 바꿔 보세요.');
      return;
    }
    if (state.index >= state.items.length) {
      renderEmpty('후보를 다 봤어요 🃏',
        state.passed.length
          ? '말래한 ' + state.passed.length + '곳을 다시 볼 수 있어요. 마음에 드는 곳이 없었다면 조건을 바꿔 보세요.'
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
    if (again) again.textContent = state.passed.length ? '말래한 곳 보기' : '조건 바꾸기';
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
    openDetail(item);
  }

  /* ---------------- 상세 ---------------- */
  function mapsLinks(p) {
    var o = state.center || { lat: p.lat, lng: p.lng };
    var name = encodeURIComponent(p.name);
    var origin = encodeURIComponent(state.label === '내 위치' ? '내 위치' : state.label);
    return {
      kakao: 'https://map.kakao.com/link/from/' + origin + ',' + o.lat + ',' + o.lng + '/to/' + name + ',' + p.lat + ',' + p.lng,
      kakaoMap: 'https://map.kakao.com/link/map/' + name + ',' + p.lat + ',' + p.lng,
      naver: 'https://map.naver.com/p/directions/' + o.lng + ',' + o.lat + ',' + origin +
        '/' + p.lng + ',' + p.lat + ',' + name + '/-/walk',
      naverMap: 'https://map.naver.com/p/search/' + name
    };
  }

  function sharePayload(p) {
    var cat = D.CATS[p.cat];
    return {
      n: p.name, c: p.cat, lat: p.lat, lng: p.lng, a: p.addr || '',
      w: P.walkMinutes(p.dist || 0), p: cat.price, t: cat.label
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
    var links = mapsLinks(p);
    var share = sharePayload(p);
    var shareUrl = location.origin + location.pathname + '#p=' + encodePayload(share);

    var box = $('#detailBody');
    if (!box) return;
    box.innerHTML =
      '<div class="detail__head">' +
      '<div class="detail__emoji" aria-hidden="true">' + cat.emoji + '</div>' +
      '<div><p class="detail__cat">' + cat.label + ' · ' + esc(p.addr || '') + '</p>' +
      '<h2 class="detail__name">' + esc(p.name) + '</h2>' +
      '<span class="card__open card__open--' + open.tone + '">' + open.label + '</span></div>' +
      '</div>' +
      '<dl class="facts">' +
      '<div><dt>도보</dt><dd>' + item.walk + '분<small>' + Math.round(p.dist) + 'm</small></dd></div>' +
      '<div><dt>1인 예상</dt><dd>' + (cat.price === 0 ? '무료' : won(cat.price)) + '<small>' + cat.minutes + '분 기준</small></dd></div>' +
      '<div><dt>걸리는 시간</dt><dd>' + cat.minutes + '분<small>체류 기준</small></dd></div>' +
      '<div><dt>지금</dt><dd>' + (open.known ? (open.open ? '영업 중' : '영업 종료') : '확인 필요') + '<small>' + (p.hours || '방문 전 확인') + '</small></dd></div>' +
      '</dl>' +
      '<section class="detail__why"><h3>왜 이곳을 골랐나요?</h3><ul>' +
      item.allReasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') +
      '</ul><p class="tip">💡 ' + esc(cat.tip) + '</p></section>' +
      '<div class="route">' +
      '<a class="btn btn--kakao" href="' + links.kakao + '" target="_blank" rel="noopener">카카오맵 길찾기</a>' +
      '<a class="btn btn--naver" href="' + links.naver + '" target="_blank" rel="noopener">네이버지도 길찾기</a>' +
      '<a class="btn btn--ghost" href="' + links.kakaoMap + '" target="_blank" rel="noopener">지도에서 보기</a>' +
      '</div>' +
      '<button type="button" class="btn btn--primary full" id="sharePlaceBtn">💬 여기 갈래? 하고 보내기</button>' +
      '<div class="detail__actions">' +
      '<button type="button" class="btn btn--soft" id="backToDeck">다른 곳도 볼래</button>' +
      '<button type="button" class="btn btn--ghost" id="restartBtn">조건 바꾸기</button>' +
      '</div>';

    $('#sharePlaceBtn').addEventListener('click', function () {
      sharePlace(p, shareUrl);
    });
    $('#backToDeck').addEventListener('click', function () {
      state.index++;
      show('deck');
      renderDeck();
    });
    $('#restartBtn').addEventListener('click', function () {
      show('loc');
    });

    show('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function sharePlace(p, url) {
    var cat = D.CATS[p.cat];
    var text = '여기 갈래? ' + p.name + ' (' + cat.label + ') · 도보 ' + P.walkMinutes(p.dist || 0) + '분';
    if (navigator.share) {
      navigator.share({ title: '할래말래 — ' + p.name, text: text, url: url })
        .catch(function () { });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text + '\n' + url).then(function () {
        toast('공유 링크를 복사했어요');
      }).catch(function () { fallbackCopy(text + '\n' + url); });
    } else {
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
    body.onclick = function (e) {
      var b = e.target.closest('[data-restore]');
      if (!b) return;
      var idx = parseInt(b.getAttribute('data-restore'), 10);
      var item = state.passed.splice(idx, 1)[0];
      if (item) {
        state.items.splice(state.index, 0, item);
        sheet.hidden = true;
        renderShell();
        renderDeck();
        toast('다시 볼 카드로 올렸어요');
      }
    };
    $('#passedClose') && $('#passedClose').addEventListener('click', function () { sheet.hidden = true; });
  }

  /* ---------------- 공유받은 카드 ---------------- */
  function checkShared() {
    var m = location.hash.match(/^#p=(.+)$/);
    if (!m) return false;
    var data = decodePayload(m[1]);
    if (!data || !data.n) return false;
    state.shared = data;
    var cat = D.CATS[data.c] || { emoji: '🃏', label: '놀거리', price: data.p, tip: '' };
    var box = $('#sharedBody');
    box.innerHTML =
      '<p class="shared__from">친구가 <b>“여기 갈래?”</b> 하고 보낸 곳이에요</p>' +
      '<div class="card card--shared"><div class="card__bar">' +
      '<span class="card__cat">' + cat.emoji + ' ' + cat.label + '</span>' +
      '<span class="card__open card__open--unknown">공유 카드</span></div>' +
      '<div class="card__emoji">' + cat.emoji + '</div>' +
      '<h2 class="card__name">' + esc(data.n) + '</h2>' +
      '<p class="card__meta"><span>🚶 도보 ' + (data.w || 1) + '분</span><span>·</span><span>' +
      (cat.price ? '1인 ' + won(cat.price) : '무료') + '</span></p>' +
      '<p class="shared__addr">' + esc(data.a || '') + '</p>' +
      '</div>' +
      '<div class="route">' +
      '<a class="btn btn--kakao" target="_blank" rel="noopener" href="https://map.kakao.com/link/map/' +
      encodeURIComponent(data.n) + ',' + data.lat + ',' + data.lng + '">카카오맵에서 보기</a>' +
      '<a class="btn btn--naver" target="_blank" rel="noopener" href="https://map.naver.com/p/search/' +
      encodeURIComponent(data.n) + '">네이버지도에서 보기</a>' +
      '</div>' +
      '<button type="button" class="btn btn--primary full" id="sharedStart">내 주변에서 찾아보기</button>';

    $('#sharedStart').addEventListener('click', function () {
      history.replaceState(null, '', location.pathname + location.search);
      state.shared = null;
      show('loc');
    });
    show('shared');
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
      });
    });
    $$('[data-radius]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.radius = parseInt(b.getAttribute('data-radius'), 10);
        if (state.ctx) buildAndRender(currentHourOverride());
        else renderShell();
        saveState({ radius: state.radius });
      });
    });

    $('#passBtn') && $('#passBtn').addEventListener('click', pass);
    $('#goBtn') && $('#goBtn').addEventListener('click', choose);
    $('#passedBtn') && $('#passedBtn').addEventListener('click', openPassed);
    $('#geoBtn') && $('#geoBtn').addEventListener('click', askGeo);
    $('#changeLoc') && $('#changeLoc').addEventListener('click', function () { show('loc'); });
    $('#emptyAgain') && $('#emptyAgain').addEventListener('click', function () {
      if (state.passed.length) openPassed(); else show('loc');
    });
    $('#emptyReset') && $('#emptyReset').addEventListener('click', function () {
      state.index = 0;
      state.passed = [];
      renderDeck();
    });
    $('#locBack') && $('#locBack').addEventListener('click', function () {
      if (state.ctx) show('deck');
    });

    document.addEventListener('keydown', function (e) {
      if (document.body.getAttribute('data-screen') !== 'deck') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); pass(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); choose(); }
    });

    window.addEventListener('hashchange', checkShared);
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    renderPresets();
    bind();

    if (checkShared()) return;

    var saved = loadState();
    var params = new URLSearchParams(location.search);
    var regionParam = params.get('region');
    var groupParam = params.get('group');
    if (groupParam && ['all', 'solo', 'date', 'group'].indexOf(groupParam) !== -1) state.group = groupParam;
    else if (saved.group) state.group = saved.group;
    var rParam = params.get('radius');
    if (rParam && CFG.RADIUS_OPTIONS.indexOf(parseInt(rParam, 10)) !== -1) state.radius = parseInt(rParam, 10);
    else if (saved.radius) state.radius = saved.radius;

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
    setRadius: function (r) { state.radius = r; buildAndRender(currentHourOverride()); },
    renderDeck: renderDeck,
    shareUrl: function (p) { return location.origin + location.pathname + '#p=' + encodePayload(sharePayload(p)); },
    show: show
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
