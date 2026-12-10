/* ============================================================
   할래말래 — 설정 파일
   여기 값만 바꾸면 배포 후 동작이 달라집니다.
   ============================================================ */
window.HALLE_CONFIG = {
  SITE_NAME: '할래말래',
  SITE_URL: 'https://stycd1104-tech.github.io/halla-malla',   // 배포 후 실제 도메인으로 바꾸세요
  CONTACT_EMAIL: 'contact@example.com',         // 운영자 문의 이메일

  /* ---------- 카카오 로컬 API (선택) ----------
     REST API 키를 넣으면 실시간 카카오 장소 검색으로 자동 전환됩니다.
     브라우저에서 직접 호출이 막히는 경우(CORS)에는 KAKAO_PROXY_URL 에
     키를 숨긴 서버리스 프록시 주소를 넣으세요. README 3장 참고.
     예) KAKAO_PROXY_URL: '/api/kakao?path=search/keyword' */
  KAKAO_REST_API_KEY: '',
  KAKAO_PROXY_URL: '',

  /* ---------- 장소 데이터 소스 ----------
     Overpass(OpenStreetMap) 미러. 앞에서부터 차례로 시도합니다. */
  OVERPASS_ENDPOINTS: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
  ],
  OVERPASS_TIMEOUT_MS: 8000,
  /* 실시간 결과가 이 개수보다 적으면 내장 지역 데이터로 폴백합니다. */
  MIN_LIVE_PLACES: 6,

  /* ---------- 날씨 · 대기질 (Open-Meteo, 키 불필요) ---------- */
  WEATHER_URL: 'https://api.open-meteo.com/v1/forecast',
  AIR_URL: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  WEATHER_TIMEOUT_MS: 6000,

  /* ---------- 기본값 ---------- */
  DEFAULT_RADIUS: 1000,       // m
  RADIUS_OPTIONS: [500, 1000],
  WALK_SPEED_M_PER_MIN: 67,   // 도보 4km/h
  STORAGE_KEY: 'halle-malle:v1'
};
