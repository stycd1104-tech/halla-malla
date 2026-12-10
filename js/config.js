/* ============================================================
   할래말래 — 설정 파일
   여기 값만 바꾸면 배포 후 동작이 달라집니다.
   ============================================================ */
window.HALLE_CONFIG = {
  SITE_NAME: '할래말래',
  SITE_URL: 'https://halla-malla.vercel.app',   // 배포 후 실제 도메인으로 바꾸세요
  CONTACT_EMAIL: 'contact@example.com',         // 운영자 문의 이메일

  /* ---------- 카카오 로컬 API (선택) ----------
     REST API 키를 넣으면 실시간 카카오 장소 검색으로 자동 전환됩니다.
     브라우저에서 직접 호출이 막히는 경우(CORS)에는 KAKAO_PROXY_URL 에
     키를 숨긴 서버리스 프록시 주소를 넣으세요. README 3장 참고.
     예) KAKAO_PROXY_URL: '/api/kakao?path=search/keyword' */
  KAKAO_REST_API_KEY: '',
  KAKAO_PROXY_URL: '',

  /* ---------- 장소 데이터 소스 ----------
     Overpass(OpenStreetMap) 미러. 앞에서부터 차례로 시도하며,
     한 번 성공한 미러를 다음 요청에서 먼저 사용합니다. */
  OVERPASS_ENDPOINTS: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.osm.jp/api/interpreter'
  ],
  OVERPASS_TIMEOUT_MS: 7000,    // 미러 한 곳당 기다리는 시간
  OVERPASS_BUDGET_MS: 12000,    // 미러 전체에 쓰는 총 시간(넘으면 다음 소스로)
  /* 실시간 결과가 이 개수보다 적으면 위키백과 공개 장소를 보강하고,
     그래도 부족하면 반경을 넓혀 다시 찾습니다. */
  MIN_LIVE_PLACES: 4,
  /* 처음 반경에 장소가 적을 때 순서대로 넓혀 볼 반경(m)
     (전국 중소도시·외곽에서 빈 화면이 나오지 않도록 5km까지 본다) */
  SPAN_STEPS: [1000, 2000, 3000, 5000],
  /* 그래도 없으면 가장 가까운 권역 큐레이션 데이터를 이 거리 안에서만 사용
     (8km → 15km: 지방·외곽에서도 빈 화면 대신 "가장 가까운 권역"을 안내) */
  PRESET_FALLBACK_M: 15000,

  /* 위키백과 지오서치 (키 불필요, 공개 문서 좌표) */
  WIKI_GEO_API: 'https://ko.wikipedia.org/w/api.php',
  WIKI_TIMEOUT_MS: 5000,

  /* ---------- 날씨 · 대기질 (Open-Meteo, 키 불필요) ---------- */
  WEATHER_URL: 'https://api.open-meteo.com/v1/forecast',
  AIR_URL: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  WEATHER_TIMEOUT_MS: 6000,

  /* ---------- 기본값 ---------- */
  DEFAULT_RADIUS: 1000,       // m
  RADIUS_OPTIONS: [500, 1000],
  WALK_SPEED_M_PER_MIN: 67,   // 도보 4km/h
  STORAGE_KEY: 'halle-malle:v1',

  /* ---------- 익명 이용 통계 (js/analytics.js) ----------
     VERCEL_ANALYTICS: 'auto' | true | false
       'auto' — Vercel 배포에서 /_vercel/insights/script.js 가 실제로 있을 때만 로드합니다
                (Analytics 미활성 상태에서 404 콘솔 에러가 생기지 않음)
       true   — 스크립트를 무조건 시도, false — 사용 안 함 */
  VERCEL_ANALYTICS: 'auto',
  /* GA4 측정 ID(예: 'G-XXXXXXXXXX'). 비워 두면 GA4 스크립트를 아예 불러오지 않습니다. */
  GA_MEASUREMENT_ID: '',
  /* 익명 통계 자체를 끄고 싶을 때 false (privacy.html 안내와 함께 바꿔 주세요) */
  ANALYTICS_ENABLED: true
};
