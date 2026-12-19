# AllDoc 작업 안내

한글(HWP·HWPX)·Word(DOCX)·TXT/MD 를 브라우저에서 편집하고 PDF 는 보기만 하는 웹 편집기다. AI 는 서식·문장 변경을 **제안만** 하고, 사용자가 적용한 것만 문서에 반영된다.
"AllDoc"은 임시 이름이다. 라이선스는 AGPL-3.0. 제품 명세 `docs/SPEC.md`, 화면 규칙 `docs/DESIGN.md`, AI 연결 `docs/AI.md`, 배포와 **알려진 한계(확인한 수치 포함)** `docs/DEPLOY.md`, 한글 캡션 조사 `docs/CAPTION.md`, 제품화(계정·요금제·베타·결제) 계획 `docs/PRODUCT.md`(M1 구현, M4 는 코드 부분만 구현: 비공개 베타·하단 사업자 정보·정책 화면·가격 근거 보고. 사업자등록·약관·PG·가격은 사용자가 할 일, 결제 M5 는 아직), LaTeX 편집 설계와 구현 상태 `docs/LATEX.md`(M2 편집·컴파일, M3 AI 제안 구현. M3 는 데모 AI 로만 시험), 운영 기반(호스팅·서버 밖 백업·감시·배포·비밀값) 설계 `docs/INFRA.md`(아직 구현 전). `docs/TRUST.md` 는 검토 후 **진행하지 않기로 한** 존재 증명·종단간 암호화 저장 설계 기록이다(다시 제안하기 전에 읽는다).

**다음 목표와 개발 지침은 `docs/WORKFLOW.md`**(2026-12-16 사용자 결정): 웹에서 양식을 파악해 AI 가 계획하고 채우는 문서 워크플로우. HWP·HWPX 양식 채우기부터 만들며, W1 양식 분석("양식" 탭, `web/src/forms`), W3 첫 묶음(자료로 칸 채우기 제안과 검토: 요청·응답 `shared/src/formfill.ts`, 근거 검사 `server/src/ai/fillcheck.ts`, 요청 만들기 `web/src/forms/aifill.ts`·자료 읽기 `web/src/forms/materials.ts`, 화면 `web/src/editor/AiFillBox.tsx`. 계획·승인·질문·PDF 자료는 아직)과 W2 의 세 묶음(칸마다 직접 써서 넣기·되돌리기 `web/src/engines/hwp/fill.ts`, 고르는 칸 표시 `web/src/forms/choices.ts`, 본문 표·표 안의 표의 행 추가·지우기 `web/src/engines/hwp/rows.ts`)을 구현했다. 새 기능을 만들기 전에 읽고, "미정" 항목은 추측하지 말고 사용자에게 묻는다.

## 작업 규칙
- 사용자에게 보이는 글은 모두 한국어로 쓴다: 답변, 화면 문구, 문서, 오류 메시지, 시험 이름, 커밋 메시지.
- 아첨과 이모지를 쓰지 않는다. 말하기 전에 사실부터 확인한다. 보고는 핵심 위주로 짧게 하고, 끝나면 이어서 할 만한 일을 제안한다.
- **확인한 것과 하지 못한 것을 구분해서 쓴다.** 해 보지 않은 것을 했다고 쓰지 않고, 수치는 실제로 센 값만 쓴다. 이 환경에서만 한 번 해 본 확인은 "CI 에서는 돌지 않는다"고 적는다.
- PR 은 사용자가 요청할 때만 만든다. 푸시는 사용자가 정한 브랜치에만 한다(기본 브랜치 `claude/web-document-editor-design-4kd6km`, M4 는 `claude/m4-beta`).
- 가격·베타 인원·사업자 정보·약관 문구 같은 값은 지어내지 않고 비워 둔다(사용자가 정한다). 저장소 공개 범위(Private 전환)는 사용자가 직접 한다.
- **개발 작업은 강도와 난이도에 따라 모델을 나눠 진행한다**: 어려운 설계·엔진·보안은 Opus, 분명한 구현·시험은 Sonnet, 단순 조회·정리는 Haiku(`docs/WORKFLOW.md` "모델 나누기"). 맡긴 일은 시험이나 diff 로 확인한 뒤 받아들인다.
- 커밋 메시지: 첫 줄에 한 일, 본문에 이유·확인한 것·한계를 적는다.

## 구조
```
shared/  웹·서버 공용 타입과 zod 스키마 (문단 위치 CellPlace·AreaPlace, 변경 Op, textGuard)
web/     React 19 + Vite + vitest. 문서 엔진 web/src/engines/{hwp,docx,...}, 화면 web/src/editor
server/  Hono. 로그인·계정·비공개 베타 초대(server/src/auth/invites.ts)·요금제 한도·AI 중계·원장·LaTeX 컴파일 중계(server/src/tex: 해시 대조·대기열·가짜 컴파일러).
         양식 채우기 POST /api/ai/fill(작업 form_fill, 관문은 /api/ai/propose 와 같은 openAiSession): AI 답의 근거가 자료 문단에 글자 그대로 있는지 server/src/ai/fillcheck.ts 가 확인하고 없는 값은 버린다.
         운영 정보 GET /api/site(하단 사업자 정보·문의 창구·정책 파일). SQLite 는 server/src/db(번호 붙은 마이그레이션), 관리자 도구 server/src/admin.ts, 가격 근거 보고 server/src/ledger-report.ts.
         AI 프롬프트와 데모 AI 는 server/src/ai/{prompt,mock}.ts. LaTeX 블록 나누기·검증 규칙은 shared/src/tex/{chunk,check}.ts(웹·서버 공용)
compiler/ LaTeX 컴파일 일꾼(별도 이미지 compiler/Dockerfile). bubblewrap 격리, 탈출 시험 compiler/test/escape/run.ts
templates/latex/  LaTeX 템플릿. 빌드 때 web/public/templates/*.zip 으로 묶는다(web/scripts/pack-templates.mjs)
e2e/     Playwright. 빌드한 서버(포트 8799, AUTH_MODE=dev, AI_PROVIDER=mock, COMPILER=mock)에 붙는다
```
- 한글은 rhwp 0.9.2(`@rhwp/core` 코어 + 자체 호스팅한 편집기 rhwp-studio. 둘은 같은 버전으로 함께 올린다: `web/package.json` 과 `web/scripts/build-rhwp-studio.mjs` 의 TAG·COMMIT·CORE_VERSION, 올린 기록은 `docs/WORKFLOW.md` "코어 0.9.2 로 올림"), Word 는 SuperDoc 이다. SuperDoc 의 독점 DOCX 엔진 라이선스는 README·`THIRD_PARTY_NOTICES.md` 를 보고, `VITE_DISABLE_DOCX=1` 로 Word 지원을 끌 수 있다.

## 명령어
```bash
npm ci
npm run typecheck && npm test            # 단위 시험(shared·web·server)
npm run check                            # 타입 검사 + 단위 시험 + 라이선스
RHWP_STUDIO_STRICT=1 npm run build       # 처음 한 번 GitHub 에서 rhwp-studio 와 예제 한글 문서 12개를 .cache 에 받는다
REQUIRE_HWP_SAMPLES=1 npm test -w web -- src/engines/hwp/corpus.test.ts   # 예제 문서 대조(빌드 뒤)
npx playwright test e2e/<파일> --project=desktop                          # 종단 시험(빌드 뒤)
npm run test:escape -w compiler                                            # 탈출 시험(TeX Live·bubblewrap 필요, 없으면 건너뜀)
```
- LaTeX 진짜 컴파일 시험: 일꾼을 띄우고(`npm run build -w compiler && COMPILER_SECRET=e2e-compiler-secret-e2e-compiler-secret-0123 WORK_DIR=/tmp/alldoc-work node compiler/dist/main.js`) `REQUIRE_TEXLIVE=1 npx playwright test e2e/tex-real.spec.ts --project=tex-real`. `REQUIRE_TEXLIVE=1` 이면 탈출 시험·tex-real 이 건너뛰지 않고 실패한다. CI 에서는 `.github/workflows/latex.yml` 이 일꾼 이미지를 만들어 돌린다(관련 파일이 바뀔 때와 매일 밤).
- 종단 시험은 서버 세 개를 띄운다(`REQUIRE_TEXLIVE=1` 이면 8797 에 진짜 컴파일 일꾼을 쓰는 네 번째 서버): 8799(기본), 8798(약관 동의를 켠 서버, `e2e/terms.spec.ts` 만), 8796(비공개 베타·사업자 정보·정책 문서를 켠 서버, `e2e/launch.spec.ts` 만, 설정은 `e2e/launch-env.ts`). 남은 옛 서버를 재사용하므로, 다시 빌드한 뒤에는 `pkill -f "[s]erver/dist/main.js"` 로 끄고 돌린다. `PW_CHROMIUM_PATH` 로 크로미움을 지정할 수 있다. Windows 에는 `pkill` 이 없으니 8796·8798·8799 를 쥔 node 프로세스를 끈다. `REQUIRE_SOFFICE=1`(LibreOffice 필수)·`REQUIRE_HWP_SAMPLES=1` 이면 건너뛰지 않고 실패한다.
- **큰 변경을 푸시하기 전 전체 검증**(CI 와 같다. 약 10분): typecheck → `npm test` → `RHWP_STUDIO_STRICT=1 npm run build` → corpus 시험 → `npm run check:licenses` → `REQUIRE_SOFFICE=1 REQUIRE_HWP_SAMPLES=1 npx playwright test` →
  `VITE_DISABLE_DOCX=1 npm run build` 후 `VITE_DISABLE_DOCX=1 npx playwright test e2e/docx-disabled.spec.ts e2e/home.spec.ts --project=desktop` → 일반 빌드로 되돌리기. 검증하는 동안에는 소스와 시험을 고치지 않는다(빌드가 섞인다).
- 푸시 뒤에는 CI(`.github/workflows/ci.yml`: test, no-docx, docker, 그리고 LaTeX 관련 파일이 바뀌면 `latex.yml`)가 통과하는지 확인한다.

## 한글(HWP) 엔진 메모 — `web/src/engines/hwp/`
- `model.ts` 의 `HwpModel` 은 문서를 "문단 칸"으로 문서 순서대로 늘어놓고, 그 칸 번호가 AI 가 보는 문단 번호다. 칸 종류는 본문·표 칸·글상자·캡션·머리말·꼬리말·각주·미주다(파일 맨 위 주석에 순서 규칙이 있다).
  변경(`replaceText`·`setCharStyle`·`setParaStyle`)은 문단 글의 지문(`guard`)이 맞을 때만 적용하고, 한 묶음에서 하나라도 실패하면 모두 되돌린다(`applyAtomic`).
- 코어는 글자를 코드 포인트로 센다(자바스크립트 문자열 위치와 다름). 표 칸·글상자·그림 캡션은 경로 함수(`*InCellByPath`), 표 캡션은 칸 번호 65534 를 쓰는 평평한 함수로 읽고 고친다. 문단 서식은 본문에 바로 놓인 개체만 된다.
- 코어 함정: `getControls()` 는 구역이 둘 이상인 문서에서 표 칸·글상자 안 컨트롤을 빠뜨린다(믿지 않는다). `getFootnoteInfo` 는 글 속 탭 때문에 깨진 JSON 을 줄 수 있다. 캡션의 자동 번호는 글 속 공백 한 글자로만 보인다. 캐럿·선택 위치가 번호 글자만큼 어긋나는 것은 0.8.6 편집기에서 확인했고, 0.9.2 는 Node 에서는 어긋나지 않았지만 편집기 화면으로는 확인하지 않았다(`docs/CAPTION.md`).
  빈 누름틀의 자리에 글을 넣으면 코어가 그 글을 누름틀 값으로 넣는다(글 바꾸기는 `planReplace` 가 넣는 자리를 고르고, 안전한 자리가 없으면 바꾸지 않는다). 0.9.2 는 문서를 열 때 채우지 않은 누름틀의 글을 빈 값으로 바꿔 안내문으로만 보여 준다(저장하면 파일에는 남는다).
  `issue2063_huge_cellbreak_table.hwp` 는 코어가 열지 못하고, HWP 3.0 은 지원하지 않는다.
- 편집기(rhwp-studio)는 별도 화면(iframe)이다. `web/scripts/build-rhwp-studio.mjs` 가 빌드 때 패치를 끼워 `window.__alldocFocusCell` 을 노출하고, "문서에서 보기"가 그것을 쓴다.
- 시험은 진짜 코어를 Node 에서 불러(`testing.ts`: `loadNodeCore`, `openSample`·`openTableSample`·`openAreaSample`·`openBoxSample`·`openCaptionSample`) 문서를 만들어 내보냈다 다시 열어 쓴다.
- **새 기능을 넣는 순서**: ① 코어를 직접 불러 실험하고(소스만 읽고 믿지 않는다) ② 모델을 만들고 ③ 만든 문서로 단위 시험, ④ `corpus.test.ts` 에서 예제 문서를 코어를 직접 걸으며 센 것과 맞추고, ⑤ 앱 종단 시험을 하고(편집기와 얽힌 동작은 화면 캡처로 눈으로 본다), ⑥ 문서·안내문·프롬프트를 고치고, ⑦ 전체 검증 후 푸시한다.
  새 시험은 고친 코드를 일부러 끄면 실패하는지 확인한다. 예제 900개 전체 확인은 rhwp 저장소를 받아 `RHWP_SAMPLES_DIR` 로 가리켜 돌린다(일회성).

## 지원 범위를 바꿀 때 함께 고칠 곳
- 문서: `docs/DEPLOY.md`("알려진 한계"), `README.md`, `docs/AI.md`, `docs/DESIGN.md`. 화면 안내문 `web/src/editor/coverage.ts` — 그 문구를 확인하는 종단 시험(`grep -l coverage-note e2e/*.ts`)도 함께 고친다.
- AI 에게 알리는 규칙: `server/src/ai/prompt.ts` 와 데모 AI `mock.ts`(각각의 시험 포함). 서식 규칙은 사용자가 그곳(표·머리말·꼬리말·각주·미주·글상자·캡션)을 언급했을 때만 적용하고, 맞춤법·말투 교정은 모두 적용한다.
- 카드 위치 문구: `shared/src/style.ts`(`areaLabel`)와 `web/src/ai/guards.ts`.

## 아직 확인하지 못한 것
진짜 Claude 호출(API 키 없이 가짜 클라이언트로만 시험. 양식 채우기 `form_fill` 은 진짜 호출로 해 본 적이 없고 `live-check` 도 아직 돌리지 않는다), 구글 로그인, Microsoft Word 에서 고친 파일 열기, 실제 휴대폰. 한컴오피스는 한글 2022 로 양식 채우기·행 추가로 만든 파일 열 개(표 안의 표에 행을 넣은 세 개 포함)만 열어 봤고(`docs/WORKFLOW.md` "W2 구현 상태"), AI 제안을 적용한 파일은 열어 보지 않았다.
