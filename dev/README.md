# 개발용 원본

이 폴더는 리치를 고치고 다시 만들 때 쓰는 원본입니다. 사이트를 설치하거나 운영하는 데는 필요하지 않습니다.

| 폴더 | 내용 |
| --- | --- |
| `src/` | 화면 원본(코드 모듈 `screen/`, `Index.html`, `Stylesheet.html`, 오프라인·알림을 맡는 서비스 워커 `sw.js`)과 리치 lite 서버(`Code.gs`, `appsscript.json`), 리치 lite 설명서(`README.md`). 화면 원본은 GitHub판과 리치 lite가 함께 씁니다 |
| `tools/` | 화면 원본으로 사이트 파일을 만드는 도구(`build-site.js`, 모듈 묶기 `bundle.js`, 크기 줄이기 `minify.js`), 버전 번호를 올리는 `version.mjs`, 데이터베이스 표가 바뀌면 표 번호(`src/schema-version.js`)를 올리는 `schema-version.mjs`, 아이콘 원본 |
| `test/` | GitHub판 시험(API, 화면) |
| `lint/` | 코드 검사(ESLint) 규칙 |
| `lite-harness/` | 리치 lite 시험 환경(앱스 스크립트 흉내)과 시험 |

플러그인 모음(카탈로그 `index.json`과 플러그인)은 [별도 저장소](https://github.com/TROPICAL-OC/LYCHEE-PLUGIN)에 있습니다.

## 화면 다시 만들기

화면 원본을 고친 뒤 저장소 맨 위에서 실행합니다.

```
npm run site                               # GitHub판 화면(public/)을 만들고 버전 번호(src/version.js)를 올림
node dev/tools/build-site.js               # 리치 lite 화면(dev/site/)
```

`public/`의 화면 파일은 직접 고치지 말고 `dev/src/`를 고친 뒤 다시 만드세요. 다시 만들지 않으면 다음에 만들 때 직접 고친 내용이 사라집니다.

`src/`, `migrations/`, `tools/`만 고쳤을 때도 `npm run site`를 실행합니다. 설치한 사이트는 버전 번호로 새 버전을 확인하므로, 번호를 올리지 않으면 새 버전 알림이 나타나지 않습니다. 본체 파일이 그대로면 번호도 그대로입니다. 알림을 띄우지 않을 작은 변경은 `npm run site -- --keep`으로 번호를 그대로 둡니다. 이 변경은 [업데이트 받기]를 실행하거나 다음 버전을 받을 때 함께 들어갑니다. 병합 충돌로 `src/version.js`에 번호가 둘 남았으면 그대로 두고 `npm run site`를 실행하면 됩니다. 번호를 올렸는지는 `node dev/tools/version.mjs --check`로 확인합니다.

만들 때 `app.js`와 `style.css`는 공백·주석을 빼고 크기를 줄입니다. 모듈을 묶고 크기를 줄이는 데 쓰는 esbuild는 저장소 맨 위에서 `npm install`을 하면 wrangler와 함께 설치됩니다. esbuild가 없으면 만들 수 없습니다.

## 화면 코드의 모듈

화면 코드는 `src/screen/`에 기능별 파일로 나뉘어 있고, 만들 때 `app.js` 하나로 묶입니다. 시작 파일은 `main.js`입니다.

- `core/`: 여러 기능이 함께 쓰는 코드(설정값, 서버 호출, 상태 `S`, 글자·시각, 안내 문구)
- `post/`: 글 하나의 표시(본문, 프로필 이미지, 붙은 이미지)와 글에 하는 일(마음, 북마크, 고정, 삭제)
- `nav/`: 화면 이동과 주소(#/…), 보던 자리, 뒤로 가기
- `view/`: 화면마다 한 파일(홈, 타래, 프로필, 알림, 북마크, 검색, 세계관). 화면 목록은 `nav/router.js`의 `VIEWS`
- `reader/`: 타래 읽기와 고른 글을 이미지로 만들기
- `settings/`: 설정 화면과 그 안의 폼(프로필, 자동봇, NPC, 비밀번호, 이미지를 둘 곳)
- `plugins/`: 플러그인에 주는 기능(`api.js`), 시작과 켜고 끄기, 플러그인 화면과 스킨, 관리 화면
- `theme/`: 꾸미기(색 계산, 글꼴, 로고, 적용)와 꾸미기 화면
- `feed/`: 글 목록의 순서, 이어진 글 묶기와 접기, 이어 받기
- `compose/`: 글쓰기 상자, 이미지 올리기, 보내기, 예약 글
- `ui/`: 창(모달), 저장하지 않은 내용 확인, 휴대폰 키보드 높이, 이미지 고르는 칸
- `app/`: 사이트를 여는 일(처음 자료 받기, 로그인, 저장해 둔 화면 먼저 보이기, 설치, 오프라인 저장, 새 버전 알림)과 화면 전체의 단추 받기(`events.js`)
- `live/`: 바뀐 글 받기(실시간 연결, 주기적 확인)
- `notify/`: 이 기기로 받는 알림과 알림 설정
- `archive/`: 보관함
- `backup/`: 백업 화면과 내보내기
- `import/`: 마스토돈·트위터 기록 가져오기
- `share/`: 글 링크 공유, 이미지로 공유, 공개 링크로 연 글
- `admin/`: 관리 화면
- `main.js`: 시작 파일. 시작할 때 걸어 둘 것과 처음 할 일의 순서만 둡니다

시작할 때 한 번 걸어 두는 일(`watch…`, `trackViewport` 함수)은 모듈에서 바로 실행하지 않고 `main.js`가 부릅니다.

다른 파일의 함수나 값을 쓰려면 그 파일에서 `export`하고 쓰는 쪽에서 `import`합니다. 가져온 값은 그 자리에서 바꿀 수 없으므로, 값을 바꾸는 함수는 값과 같은 파일에 둡니다. 파일을 읽는 즉시 실행되는 코드(함수 밖의 코드)에서는 `core/`의 것과 `function`으로 선언한 함수만 가져다 씁니다. 파일끼리 서로 가져오면 아직 준비되지 않은 값을 읽을 수 있기 때문입니다.

## 리치 lite 묶음

리치 lite는 zip으로 나눠 줍니다. 묶음에는 다음 파일이 들어갑니다.

- `apps-script/`: `dev/src`의 `Code.gs`, `Index.html`, `Stylesheet.html`, `appsscript.json`과 화면 코드를 묶은 `JavaScript.html`. `JavaScript.html`은 `node dev/tools/bundle.js <출력 파일>`로 만들고, `Stylesheet.html`은 `node dev/tools/minify.js <파일>`로 줄인 것을 넣습니다
- `site/`: 위 명령으로 만든 `dev/site/`
- `README.md`: `dev/src/README.md`

## 시험

원본 저장소에 PR을 올리면 [자동 검사](../.github/workflows/check.yml)가 돕니다. 설치해서 쓰는 저장소에서는 돌지 않습니다.

- 코드 검사: 규칙은 `lint/eslint.config.mjs`에 있습니다. 직접 돌리려면 `npm --prefix dev/lint ci && npm --prefix dev/lint run lint`. 오류가 있으면 실패하고, 120줄이 넘는 함수는 경고로만 표시합니다.
- 타입 검사: `npm --prefix dev/lint run types`. 코드는 JavaScript 그대로 두고, 맨 위에 `// @ts-check`를 적은 파일만 주석(JSDoc)의 타입으로 검사합니다. 타입은 저장소 맨 위의 `types/`에 있습니다.
  - `types/post.d.ts` 글 데이터, `types/server.d.ts` 화면이 부르는 서버 함수(글 쓰기·고치기·지우기·읽기), `types/plugin.d.ts` 플러그인의 ctx·api·훅
  - 글의 칸이나 위 함수의 인자를 바꾸면 `types/`도 함께 고칩니다. 화면의 `call('함수 이름', …)`은 `types/server.d.ts`에 있는 함수만 인자를 검사하고, 나머지는 검사하지 않습니다.
  - `npm --prefix dev/lint run types:proof`는 코드를 일부러 틀리게 바꾼 사본을 검사해서, 타입 검사가 실제로 알아채는지 확인합니다.
- `npm run site`를 했는지(화면 파일과 버전 번호가 원본과 맞는지)
- 시험: `test/ci-list.txt`에 적힌 것을 여덟 묶음으로 나눠 돌립니다. 새 시험을 만들면 이 파일에 한 줄 넣습니다. 묶음은 `test/ci-times.txt`의 걸린 시간을 보고 고르게 나누며, 오래 걸리는 시험을 새로 넣었을 때만 이 파일에도 적습니다. 아직 넣지 않은 시험과 이유도 이 파일에 있습니다.

시험 파일은 처음 만든 환경의 경로(`/home/claude/…`)를 그대로 씁니다. 다른 곳에서 실행하려면 각 파일 위쪽의 경로를 바꿔야 합니다.

용량이 큰 시험 자료(글꼴, 마스토돈 아카이브 예시, 화면 캡처)는 넣지 않았습니다. 아카이브 예시는 `lite-harness/make_fixtures.py`로 다시 만들 수 있습니다.
