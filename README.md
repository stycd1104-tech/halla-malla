# 할래말래 Christmas Edition (halle-malle)

내 주변에서 **크리스마스 특별 장식 카페·대형 트리·마켓·빛축제·겨울 스케이트장만** 골라, 지금 날씨·시간·동행에 맞춰 **한 장씩** 보여 주는 정적 웹 서비스입니다.
“할래!”를 누르면 도보 시간·1인 예상 비용·크리스마스 포인트·추천 이유와 카카오맵/네이버지도 길찾기가, “말래!”를 누르면 다음 카드가 나옵니다.

- 빌드 과정 없음 · 서버·DB 없음 → 폴더를 그대로 Vercel / Cloudflare Pages / GitHub Pages에 올리면 동작
- **크리스마스 큐레이션 DB 전용** — 일반 POI(Overpass·위키백과·카카오 로컬) 검색을 섞지 않아 장식 없는 일반 카페·장소가 나오지 않음
- 전국 5개 권역 그룹 · 38개 권역 · 199곳 (장식 카페 81 · 트리·포토존 48 · 빛축제 35 · 마켓·팝업 33 · 스케이트·빌리지 2)
- 날씨·대기질은 Open-Meteo(키 불필요), 눈 내리는 Canvas 효과(prefers-reduced-motion 대응)
- **광고 없음** — 광고 슬롯·AdSense 스크립트 없이 동작하는 무광고 배포판 (콘텐츠 페이지: 가이드·소개·약관·개인정보·문의)

---

## 1. 폴더 구조

```
halle-malle/
├── index.html          메인 (지역 선택 → 할래/말래 카드 → 상세·길찾기·공유)
├── guides.html         크리스마스 가이드 — 장식 카페·트리·마켓·빛축제·스케이트·방문 체크리스트·FAQ
├── about.html          서비스 소개 · 추천 기준 · 데이터 출처 · 한계
├── privacy.html        개인정보처리방침 (위치 미저장 · 무광고 · 쿠키 없음)
├── terms.html          이용약관
├── contact.html        문의 (mailto 폼)
├── 404.html            없는 페이지 안내
├── robots.txt / sitemap.xml
├── assets/
│   ├── favicon.svg
│   ├── og-image.png    SNS 공유 기본 이미지 (1200×630)
│   └── photos/         장소별 대표 사진 197장 ({권역}-{순번}.jpg · 가로 800px JPEG · 없으면 카테고리 이모지 폴백)
├── css/style.css       전체 스타일 (모바일 퍼스트, 360px 대응)
└── js/
    ├── config.js       사이트 주소·카카오 키·API 엔드포인트·GA4 측정 ID·통계 설정
    ├── analytics.js    익명 이용 통계 (Vercel Web Analytics + GA4, 좌표 미전송)
    ├── snow.js         Canvas 눈 내리는 효과 (pointer-events: none, reduced-motion 대응)
    ├── data.js         크리스마스 카테고리 5종 + 전국 38개 권역 + 크리스마스 특별 장소 199곳(실측 좌표·크리스마스 포인트, 대표 사진 assets/photos)
    ├── places.js       Haversine 거리, 영업시간 판정, 크리스마스 큐레이션 DB 로드·반경 확장
    ├── weather.js      Open-Meteo 날씨·대기질, WMO 코드 해석
    ├── engine.js       추천 점수(거리·날씨·시간·동행·영업)와 정렬
    └── app.js          화면 로직 (카드 스와이프, 필터, 상세, 공유, 말래 목록)
```

---

## 2. 배포

빌드 명령이 없습니다. 폴더를 그대로 올리면 됩니다.

**Vercel** (현재 배포 방식)
1. <https://vercel.com/new> → GitHub 저장소 `stycd1104-tech/halla-malla` Import(또는 폴더 드래그).
2. Framework Preset: **Other**, Build Command: 비움, Output Directory: `.`
3. 배포 후 나온 도메인을 3장의 값에 반영.
4. GitHub 연동 상태에서는 `main` 브랜치에 푸시할 때마다 자동으로 재배포됩니다.

**Cloudflare Pages**
1. *Workers & Pages → Create → Pages → Upload assets* 로 폴더 업로드.
2. Git 연동 시 Build output directory를 `.` 로 지정.

**GitHub Pages**: 저장소에 올리고 *Settings → Pages* 에서 브랜치 루트 지정.

> 경로는 모두 **상대 경로**(`assets/…`, `css/…`, `js/…`, `guides.html`)라서 루트 배포(Vercel·Cloudflare Pages)와 `아이디.github.io/저장소명/` 서브패스 배포(GitHub Pages) 모두에서 그대로 동작합니다.
> 단 canonical·OG 이미지·`sitemap.xml`·`robots.txt`의 `Sitemap:` 줄은 실제 도메인으로 바꿔야 합니다(3장). GitHub Pages는 저장소 루트에 `.nojekyll` 빈 파일을 두면 `_`로 시작하는 파일도 그대로 배포됩니다.

로컬 미리보기:
```bash
cd halle-malle
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080
```
(위치 권한·클립보드·공유 기능은 `https` 또는 `localhost`에서만 동작합니다.)

---

## 3. 배포 전에 바꿀 값

현재 배포 도메인은 `https://halla-malla.vercel.app` (Vercel, 저장소 `stycd1104-tech/halla-malla`의 `main` 브랜치 연동 · 루트 도메인 배포), 메일은 `contact@example.com`입니다.

| 대상 | 파일 | 찾을 문자열 |
|---|---|---|
| 사이트 주소 | `js/config.js` | `SITE_URL` |
| canonical·OG·twitter·JSON-LD | `index.html`, `guides.html`, `about.html`, `privacy.html`, `terms.html`, `contact.html` | `https://halla-malla.vercel.app` |
| robots 경로 | `robots.txt` | `Allow:` / `Disallow:` 줄 (`/`, `/404.html`) |
| 사이트맵 | `sitemap.xml` | 위와 동일 |
| robots | `robots.txt` | `Sitemap:` 줄 |
| 문의 메일 | `contact.html`, `privacy.html`, `terms.html`, `js/config.js` | `contact@example.com` |

빠른 일괄 치환:
```bash
grep -rl "halla-malla.vercel.app" . | xargs sed -i 's|halla-malla.vercel.app|내도메인.com|g'
grep -rl "contact@example.com" . | xargs sed -i 's|contact@example.com|내이메일@내도메인.com|g'
```

---

## 4. 카카오 로컬 API 연결 (선택)

키가 없으면 OpenStreetMap Overpass → 내장 데이터 순으로 동작합니다. 키를 넣으면 **카카오 실시간 장소 검색**이 1순위가 됩니다.

### 4-1. 브라우저에서 직접 호출
1. <https://developers.kakao.com> → 애플리케이션 추가 → **REST API 키** 복사.
2. 카카오 개발자 콘솔의 *플랫폼 → Web* 에 배포 도메인을 등록.
3. `js/config.js`:
   ```js
   KAKAO_REST_API_KEY: '발급받은_REST_API_키',
   ```
> REST 키를 브라우저에 두는 방식은 키가 노출됩니다. 카카오는 도메인 제한과 쿼터가 있으니, 공개 서비스에서는 아래 프록시 방식을 권장합니다.

### 4-2. 서버리스 프록시 (권장)
키를 서버 환경변수에 두고, 브라우저는 같은 도메인의 `/api/kakao`만 호출합니다.

`api/kakao.js` (Vercel 함수 예시):
```js
export default async function handler(req, res) {
  const { query, x, y, radius = 1000, sort = 'distance', size = 15 } = req.query;
  const url = new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
  Object.entries({ query, x, y, radius, sort, size }).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_API_KEY}` } });
  res.status(r.status).json(await r.json());
}
```
`js/config.js`:
```js
KAKAO_PROXY_URL: '/api/kakao',
```
(Cloudflare Pages Functions라면 `functions/api/kakao.js`에 같은 로직을 두고 `context.env.KAKAO_REST_API_KEY`를 씁니다.)

### 4-3. 동작 순서
1. 카카오 키/프록시가 있으면 키워드 15종(보드게임·방탈출·만화카페·코인노래방·오락실·볼링·당구·영화관·미술관·공방·클라이밍·PC방·다트·공원·전시)을 반경 내에서 검색 → 6곳 이상이면 그대로 사용.
2. 없거나 부족하면 OpenStreetMap Overpass API(미러 4곳 순차 시도, 미러당 7초·전체 12초 예산). `leisure`·`amenity`·`tourism` 태그를 조회하고, 결과가 적으면 이름 기반(노래방·볼링·당구·PC방 등) 질의와 넓은 반경 질의를 차례로 보강합니다. 한 번 성공한 미러를 다음 요청에서 먼저 씁니다.
3. 그래도 적으면 **위키백과 지오서치**(키 불필요)에서 문서 제목에 놀거리 낱말이 들어간 주변 장소(공원·시장·미술관·운동장 등)를 보강합니다.
4. 처음 반경(500m/1km)에 장소가 모자라면 **2km → 3km → 5km로 단계적으로 넓혀** 다시 찾고, 넓힌 사실을 화면에 표시합니다.
5. 그래도 3곳이 안 되면 **내장 지역 데이터**(전국 36개 권역, 529곳)로 폴백. 위치가 프리셋 15km 이내면 가장 가까운 권역 데이터를 15km 안에서만 사용하고, 어느 권역을 기준으로 보여주는지 화면에 함께 안내합니다.
6. 모든 결과는 이름·좌표 기준으로 중복을 제거하고, 화면 아래에 출처(카카오/OpenStreetMap/위키백과/지역 큐레이션)를 표시합니다.

### 4-4. 지도·길찾기 링크
- 상세 화면의 `카카오맵 길찾기`·`네이버지도 길찾기`·`지도에서 보기`는 **출발지를 넘기지 않습니다.** 지도 앱이 기기의 현재 위치를 출발지로 잡습니다.
- 휴대폰(Android)은 `intent://` URL로 앱을 열고, 앱이 없으면 `S.browser_fallback_url`로 웹 지도로 이어집니다. iOS는 앱 스킴(`kakaomap://`, `nmap://`)을 먼저 시도하고 1.6초 안에 앱이 열리지 않으면 웹 지도로 넘어갑니다.
- 데스크톱은 웹 지도(`map.kakao.com/link/...`, `map.naver.com/p/directions/-/...`)로 열립니다.
- `내 위치로 찾기`는 정확도 우선(15초)으로 잡고, 시간 초과·측위 실패 시 네트워크 측위로 한 번 더 시도합니다. 권한 거부·위치 서비스 꺼짐·시간 초과를 각각 다른 안내로 보여 줍니다.

---

### 4-5. 익명 이용 통계 (`js/analytics.js`)

모든 HTML 페이지가 `js/analytics.js`를 불러옵니다. **좌표·개인정보는 보내지 않고**, 페이지뷰와 버튼 이벤트 이름만 집계합니다.

- **Vercel Web Analytics**: `/_vercel/insights/script.js`를 **존재 확인(fetch) 후에만** 넣습니다. Vercel 대시보드에서 Web Analytics를 켜면 자동 동작하고, 꺼져 있으면(404) 스크립트를 넣지 않아 콘솔이 지저분해지지 않습니다.
- **GA4**: `js/config.js`의 `GA_MEASUREMENT_ID`(예: `G-XXXXXXXXXX`)를 채우면 자동으로 `gtag.js`를 불러옵니다. 비워 두면 GA4 스크립트를 아예 요청하지 않습니다(IP 익명화·광고 신호 끔·`page_location`은 경로만).
- 스위치: `VERCEL_ANALYTICS`(`'auto'`/`true`/`false`), `ANALYTICS_ENABLED`.
- 이벤트: `location_select`(`method`: gps/preset, `label`), `location_group`, `card_action`(`action`: halle/malle, `category`, `place_name`), `filter_change`(`companion`, `radius`), `outbound_map`(`provider`: kakao_route/naver_route/kakao_view/naver_view), `share_click`(`method`: share/copy).
- `window.HALLE_TRACK(name, params)`로 어디서든 보낼 수 있고, `analytics.js`의 `sanitize`가 좌표로 보이는 키(lat·lng·coord 등)를 전송 직전에 제거합니다.

---

## 5. 광고 (현재 미게재)

이 배포판은 **광고 없이** 만든 버전입니다. `AD` 자리표시자, 광고 슬롯(`.ad-slot`), AdSense 스크립트·주석을 모두 제거했고, `privacy.html` 5항은 “현재 광고를 게재하지 않는다”는 내용으로 정리했습니다. 따라서 넣어야 할 `ads.txt`나 광고 단위 코드는 없습니다.

나중에 광고를 붙이려면:
1. `privacy.html` 5항·`terms.html` 제6조를 광고 게재 내용으로 되돌리고, `privacy.html` 4항 표에 광고 사업자 행을 추가합니다.
2. 각 HTML `<head>`에 AdSense 스크립트를 넣고, 콘텐츠 사이에 광고 단위(`<ins class="adsbygoogle">`)를 배치합니다.
3. AdSense에서 받은 `ads.txt`를 루트에 추가합니다.

> 위치 기반 서비스는 개인정보처리방침에 위치 처리 방식을 명시해야 합니다. `privacy.html`에 “브라우저에서만 거리 계산, 서버 미저장, 외부 API에 좌표 전달”을 적어 두었으니 실제 운영 방식이 달라지면 함께 수정하세요.

---

## 6. 추천 로직 요약

| 요소 | 처리 |
|---|---|
| 거리 | Haversine 직선거리, 도보 시간 = 거리 ÷ 67m/분 (시속 4km). 반경 500m/1km 필터, 결과가 적으면 2km·3km로 자동 확장 |
| 날씨 | Open-Meteo 현재 기온·강수·코드 + 3시간 강수확률. 비/눈 → 실내 강한 가점, 야외 감점 |
| 기온 | 4°C 이하 실내 가점, -4°C 이하 강한 가점, 28°C 이상 실내 가점 |
| 대기질 | PM2.5 “나쁨” 이상이면 실내 가점 (Open-Meteo Air Quality) |
| 시간 | 현재 시각, 영업 중/곧 마감/종료. 밤에는 늦게까지 여는 업종 가점, 야외 감점 |
| 동행 | 카테고리별 혼자/둘/여럿이 적합도. ‘혼자’ 등 필터에서 적합도 0.4 미만은 제외 |
| 다양성 | 같은 카테고리가 연속 3장 나오지 않도록 재정렬, 약한 무작위 요소로 순서 고정 방지 |
| 영업시간 | 내장 데이터의 `HH:MM-HH:MM`(자정 넘김 포함), `24시간` 지원. 실시간 데이터에 정보가 없으면 “확인 필요” 표시 |

### 내장 데이터 수정 (`js/data.js`)

```js
['역삼 보드게임 라운지', 'boardgame', -1.6, 1.4, '12:00-24:00', 9000]
//  이름, 카테고리, 위도오프셋(0.001°≈111m), 경도오프셋(≈88m), 영업시간, 1인 예상 비용
```
카테고리는 같은 파일의 `CATS`에 정의되어 있습니다. `price`(1인 비용), `minutes`(권장 소요), `solo/date/group`(0~1 적합도), `tip`(상세 화면 팁)을 바꾸면 추천과 문구가 함께 바뀝니다.

### 디자인 토큰

`css/style.css` 상단 `:root`의 `--coral`, `--lime`, `--mint`, `--bg`, `--radius`를 바꾸면 전체 색과 모서리가 함께 바뀝니다. 제목 글꼴은 **Black Han Sans**, 본문은 **Noto Sans KR**입니다.

---

## 7. 동작 확인 체크리스트

- [x] 모든 페이지 HTTP 200, 콘솔 에러 0 (정적 페이지·카드 화면)
- [x] 360px 모바일 가로 오버플로 0 (홈·카드·가이드)
- [x] 전국 36개 권역 프리셋(권역 탭 전환), GPS 위치 사용
- [x] 할래/말래 버튼·스와이프로 카드 넘기기, 진행 표시
- [x] 혼자/둘이/여럿이 필터, 500m/1km 반경 필터
- [x] 비·눈·한파·야간 조건에서 실내 우선 정렬
- [x] 맑은 낮 조건에서 야외(공원·전망대) 상위 노출
- [x] 상세 화면: 도보 시간, 1인 비용, 추천 이유, 영업 상태
- [x] 카카오맵/네이버지도 길찾기 링크
- [x] “여기 갈래?” 공유 링크 → 받은 사람 화면
- [x] 말래한 곳 다시 보기
- [x] 광고 슬롯·`AD` 박스·AdSense 스크립트 없음 (데스크톱·360px)
- [x] GitHub Pages 서브패스(`/저장소명/`)에서 CSS·JS·링크·공유 링크 정상
- [x] 카카오 API 경로(모킹) · Overpass 실패 시 폴백 동작

---

## 8. 알려진 한계

- **영업시간·가격은 참고용**입니다. 내장 데이터는 지역별 큐레이션, 실시간 지도 데이터는 영업시간 정보가 비어 있을 수 있습니다.
- **도보 시간은 직선거리 기준**입니다. 실제 경로·횡단보도·지형에 따라 더 걸릴 수 있습니다.
- **Overpass API는 공용 서버**라 응답이 느리거나 일시적으로 막힐 수 있습니다(미러 3곳 순차 시도). 운영 트래픽이 많아지면 카카오 프록시 사용을 권장합니다.
- 공용 Overpass를 브라우저에서 직접 호출하므로, 서버 정책에 따라 일시 차단될 수 있습니다. 이때는 자동으로 내장 데이터로 폴백합니다.
- 카카오 REST 키를 프론트에 넣으면 노출됩니다. 공개 운영 시 4-2 프록시 방식을 쓰세요.

---

## 9. 데이터 출처·라이선스

- 실시간 장소 데이터: © OpenStreetMap contributors, **ODbL** — 화면 하단과 `about.html`에 출처를 표시합니다.
- 날씨·대기질: [Open-Meteo](https://open-meteo.com) (CC BY 4.0, 비상업 무료)
- 글꼴: Black Han Sans, Noto Sans KR (SIL Open Font License)
- 카카오 로컬 API: 카카오 developers 이용약관
- 서비스 코드·글·디자인: 프로젝트 소유자에게 귀속

> OpenStreetMap 데이터를 사용할 때는 ODbL에 따라 출처 표시가 필요합니다. `index.html`·`about.html` 푸터의 문구를 지우지 마세요.

---

## 10. 검증 결과

Playwright + headless Chromium으로 **89개 항목 전부 통과**했습니다(무광고 버전 기준).

```
cd handoffs/🧹-할래말래-광고-제거-및-배포-준비
LD_LIBRARY_PATH=/workspace/.local/chromedeps/root/usr/lib/x86_64-linux-gnu python3 verify.py
```

- 페이지 11개 HTTP 200, 정적 페이지 콘솔 에러 0, 360px·데스크톱 가로 오버플로 0
- **광고 제거 확인** — 7개 HTML·CSS에 `ad-slot`·`adsbygoogle`·`AdSense`·`AD` 박스 0, 화면에 `AD` 문구 없음(데스크톱·모바일)
- **서브패스 배포 시뮬레이션** — `/halle-malle/` 아래에서 11개 자원 모두 200, 4xx/5xx 0, CSS·JS 적용, 카드 27곳 로드, 공유 링크·내부 상대 링크 유지
- 광고 슬롯이 빠진 자리 여백: 홈 34px, 가이드 목차↔본문 24px, 본문↔CTA 26px, 문서↔푸터 40px
- 전국 36개 권역 프리셋(권역 탭)·GPS 위치·GPS 거부 안내
- 할래/말래 버튼·스와이프, 진행 표시, 말래 목록·다시 보기, 카드 소진 후 빈 상태
- 혼자/둘이/여럿이 필터, 500m/1km 반경 필터
- 비 오는 밤 → 상위 5곳 전부 실내 / 맑은 낮 → 야외 상위 / 한파 → 실내 4곳 이상 / 23시 → 영업 종료 카드 제외
- 상세 화면(도보·1인 비용·추천 이유·영업 상태), 카카오맵·네이버지도 길찾기 링크(네이버는 실제 도보 경로 246m·3분으로 열림 확인)
- 공유 링크 → 받은 사람 화면
- OSM 실시간 응답(모킹) 병합, OSM 실패 시 내장 데이터 폴백 + 안내 문구
- 카카오 프록시 연동 시 실시간 카카오 장소로 전환(모킹 응답으로 확인)

> 이 제작 환경에서는 Overpass 공용 미러가 차단/장애 상태여서 실시간 응답은 모킹으로 검증했습니다. 실제 네트워크에서 Overpass가 응답하면 그대로 실시간 경로가 동작하고, 실패하면 자동으로 내장 데이터로 폴백합니다(콘솔에 네트워크 오류 한 줄이 남을 수 있으나 화면 동작에는 영향이 없습니다).

대표 화면: `handoffs/🧹-할래말래-광고-제거-및-배포-준비/screenshots/` (무광고 홈·카드·상세·가이드·개인정보·서브패스 등).
