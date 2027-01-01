# 리치(lychee) 기여 안내

오류를 알리거나 리치 본체를 고치는 방법입니다. 설치와 사용 방법은 [README](README.md)에 있습니다.

| 하려는 일 | 방법 |
| --- | --- |
| 오류를 알리거나 기능을 제안 | [이슈](https://github.com/TROPICAL-OC/LYCHEE/issues)를 작성합니다 |
| 리치 본체를 고침 | 아래 절차에 따라 PR을 보냅니다 |
| 플러그인을 만들거나 고침 | [리치 플러그인 모음](https://github.com/TROPICAL-OC/LYCHEE-PLUGIN)의 설명서를 따릅니다 |

## 이슈 작성

오류를 알릴 때는 다음 내용을 적습니다.

- 오류가 나타나는 순서와 화면에 표시된 문구
- 리치 버전([설정] > [사이트]의 [버전])
- 사용한 기기와 브라우저

이슈와 PR은 누구나 볼 수 있습니다. 가입 코드, 비밀번호, 암호화 키, 사이트 주소, 글 내용이 화면 캡처에 들어가지 않았는지 확인합니다.

## PR 보내기

큰 기능을 더하거나 동작을 크게 바꿀 때는 먼저 이슈로 의견을 나눕니다. 병합 여부는 저장소 관리자가 정합니다.

### 1. 저장소 복사

Git과 Node.js 22(22.12 이상)가 필요합니다.

1. 원본 저장소에서 [Fork]를 눌러 자신의 계정에 복사합니다. 설치 버튼으로 만든 저장소는 개인 사이트용이므로 쓰지 않습니다.
2. 복사한 저장소를 컴퓨터에 받고, 새 브랜치를 만들고, 도구를 설치합니다.

```bash
git clone -c core.autocrlf=false https://github.com/<사용자 이름>/LYCHEE.git
cd LYCHEE
git switch -c <브랜치 이름>
npm ci
```

`-c core.autocrlf=false`는 Windows에서 줄바꿈 문자가 바뀌지 않게 합니다. 줄바꿈 문자가 바뀌면 버전 번호 검사가 실패합니다.

### 2. 수정

| 고칠 것 | 위치 |
| --- | --- |
| 화면 | `dev/src/`(코드는 `dev/src/screen/`) |
| 서버 | `src/` |
| 데이터베이스 표 | `migrations/` |
| 설명서 | `README.md`(표기 기준은 부록 B) |

`public/`의 화면 파일과 `src/version.js`는 명령으로 만드는 파일이므로 직접 고치지 않습니다. 코드 구조는 [개발용 설명서](dev/README.md)에 있습니다.

### 3. 내 컴퓨터에서 확인

1. `.dev.vars.example`을 복사하여 `.dev.vars`를 만들고, INVITE_CODE를 8자 이상의 다른 값으로 바꿉니다. 예시값을 그대로 두면 계정을 만들 수 없습니다.
2. 화면을 고쳤으면 `npm run site`를 실행합니다.
3. `npm run dev`를 실행하고 `http://localhost:8787`을 엽니다. Cloudflare 계정은 필요하지 않으며, 데이터는 컴퓨터에만 저장됩니다.

### 4. 올리기 전 실행

저장소 맨 위에서 다음 명령을 실행합니다.

```bash
npm run site
npm --prefix dev/lint ci
npm --prefix dev/lint run lint
npm --prefix dev/lint run types
```

| 명령 | 내용 |
| --- | --- |
| `npm run site` | 화면 파일을 다시 만들고, 본체 파일이 바뀌었으면 버전 번호를 올립니다 |
| `npm --prefix dev/lint ci` | 코드 검사 도구를 설치합니다. 처음 한 번만 실행합니다 |
| `npm --prefix dev/lint run lint` | 코드 검사(ESLint)를 합니다 |
| `npm --prefix dev/lint run types` | 타입 검사(TypeScript)를 합니다 |

`npm run site`로 바뀐 파일은 고친 파일과 함께 커밋합니다. 빠뜨리면 자동 검사가 실패합니다. `README.md` 같은 설명서만 고쳤으면 이 단계는 필요하지 않습니다.

`dev/test/ci.sh`는 GitHub의 자동 검사 전용이므로 컴퓨터에서 실행하지 않습니다.

### 5. PR 작성

복사한 저장소에 브랜치를 올리고, 원본 저장소의 `main`으로 PR을 보냅니다. 설명에는 다음 내용을 적습니다.

- 바꾼 내용과 이유
- 확인한 방법
- 화면이 바뀌었으면 화면 캡처
- `wrangler.toml`이나 `.github` 폴더를 바꿨으면 그 사실(이미 설치한 사이트에는 업데이트로 반영되지 않습니다)

## 자동 검사

PR을 보내면 [자동 검사](.github/workflows/check.yml)가 코드 검사, 타입 검사, `npm run site` 실행 여부, 시험을 확인합니다. 처음 기여하는 사람의 PR은 저장소 관리자가 승인한 뒤에 검사가 시작될 수 있습니다.

`자동 검사 결과`가 통과해야 병합할 수 있습니다. 실패하면 PR의 [Checks]에서 원인을 확인하고, 같은 브랜치에 고친 내용을 올립니다. 검사는 자동으로 다시 시작됩니다.

`src/version.js`에서 병합 충돌이 나면 충돌 표시 줄(`<<<<<<<`, `=======`, `>>>>>>>`)만 지우고 양쪽 번호를 모두 남긴 뒤 `npm run site`를 실행합니다.

## 라이선스

리치의 라이선스는 [GNU GPL 3.0](LICENSE)입니다. 기여한 코드도 같은 라이선스로 배포됩니다. 다른 곳에서 가져온 코드가 있으면 출처와 라이선스를 PR에 적습니다. 비영리 이용에 관한 부탁은 README 1.5에 있습니다.
