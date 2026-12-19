import { expect, test, type Page } from '@playwright/test';
import { downloadAs, loginAs, makePdf, openFile, textFile } from './helpers';
import { makeHwpForm, makeHwpLines, makeHwpRowForm, readHwpCells } from './hwp-fixtures';

// 양식 탭의 "AI 로 채우기"(docs/WORKFLOW.md W3 첫 묶음). 서버는 데모 AI(AI_PROVIDER=mock)다:
// 자료의 `열쇠: 값` 문단에서 칸 이름(label)의 마지막 조각과 같은 열쇠의 값을 제안하고 그 문단을 근거로 준다.
// 문서에 들어간 글은 내려받은 파일을 앱과 따로 코어로 읽어(readHwpCells) 확인한다.

const shot = (name: string): string => test.info().outputPath(name);
const HWP = /^HWP로 내려받기/;

const openFormTab = async (page: Page): Promise<void> => {
  await page.getByRole('tab', { name: '양식' }).click();
  await expect(page.getByTestId('form-pane')).toBeVisible();
};
const analyze = async (page: Page): Promise<void> => {
  await page.getByTestId('form-analyze').click();
  await expect(page.getByTestId('form-fields')).toBeVisible({ timeout: 30_000 });
};
const cardByLabel = (page: Page, label: string) => page.getByTestId('form-card').filter({ has: page.locator('b', { hasText: new RegExp(`^${label}$`) }) });
const addPasted = async (page: Page, text: string): Promise<void> => {
  await page.getByTestId('form-material-paste').fill(text);
  await page.getByTestId('form-material-add').click();
};
const runAi = async (page: Page): Promise<void> => {
  await page.getByTestId('form-ai-fill').click();
  // 처음 쓰면 문서 내용이 AI 서비스로 간다는 동의 창이 뜬다. 동의하면 요청이 이어서 나간다.
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: '동의하고 계속' }).click();
  await expect(page.getByTestId('form-ai-result')).toBeVisible({ timeout: 30_000 });
};
/** 사이드 패널이 길어 한 화면에 안 담기므로, 캡처할 때만 화면을 길게 늘렸다가 되돌린다 */
const tallShot = async (page: Page, name: string): Promise<void> => {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 1800 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot(name) });
  await page.setViewportSize(size);
};
const cells = async (page: Page): Promise<string[]> => readHwpCells((await downloadAs(page, HWP)).bytes);
const remaining = async (page: Page): Promise<number> => {
  const t = await page.getByText(/오늘 남은 AI 사용 횟수/).first().innerText();
  return Number(/(\d+)\/\d+/.exec(t)![1]);
};

/** 로그인하고 양식을 열어 분석까지 */
async function start(page: Page, file = makeHwpForm()): Promise<void> {
  await loginAs(page);
  await openFile(page, file);
  await openFormTab(page);
  await analyze(page);
}

const BASE_CELLS = ['성명', '소속', 'OO기술', '연락처'];
// 연락처는 일부러 뺀다.
const PASTE = '지원 신청서 작성 자료\n성명: 홍길동\n소속: 가나다 연구소\n주소: 서울시 어딘가';

test.describe('양식 탭: AI 로 채우기(한글)', () => {
  test('로그인 전에는 AI 로 채우기 단추가 없고 로그인 안내가 보인다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await expect(page.getByTestId('form-ai')).toBeVisible();
    await expect(page.getByTestId('form-ai-fill')).toHaveCount(0);
    await expect(page.getByTestId('form-ai-login')).toBeVisible();
    await page.screenshot({ path: shot('20-ai-login.png') });
  });

  test('붙여넣은 글로 채우면 칸에 제안과 근거가 보이고, 문서는 넣기 전까지 그대로이며, 넣은 글은 파일에 들어가고 되돌릴 수 있다', async ({ page }) => {
    await start(page);
    const before = await cells(page);
    expect(before).toEqual(BASE_CELLS);

    await expect(page.getByTestId('form-ai-fill')).toBeDisabled(); // 자료가 없으면 못 누른다
    await addPasted(page, PASTE);
    await expect(page.getByTestId('form-material')).toHaveCount(1);
    await expect(page.getByTestId('form-material')).toContainText('붙여넣은 글 1');
    await expect(page.getByTestId('form-material-paste')).toHaveValue('');
    await tallShot(page, '21-ai-material.png');

    await runAi(page);
    await expect(page.getByTestId('form-ai-result')).toContainText('2곳을 제안했고 2곳은 못 채웠어요');
    await expect(page.getByTestId('form-ai-demo')).toBeVisible();

    // 제안한 칸: 입력칸에 글, "AI 제안" 표시, 근거(자료 이름과 따온 글)
    const name = cardByLabel(page, '성명');
    await expect(name.getByTestId('form-input')).toHaveValue('홍길동');
    await expect(name.getByTestId('form-ai-badge')).toHaveText('AI 제안');
    await expect(name.getByTestId('form-ai-evidence')).toHaveCount(1);
    await expect(name.getByTestId('form-ai-evidence')).toContainText('붙여넣은 글 1');
    await expect(name.getByTestId('form-ai-evidence')).toContainText('성명: 홍길동');
    const org = cardByLabel(page, '소속');
    await expect(org.getByTestId('form-input')).toHaveValue('가나다 연구소');
    await expect(org.getByTestId('form-ai-evidence')).toContainText('소속: 가나다 연구소');
    // 못 채운 칸: 빈 입력칸과 "못 채움: …"
    const phone = cardByLabel(page, '연락처');
    await expect(phone.getByTestId('form-ai-blank')).toHaveText(/^못 채움: 자료에서 '연락처'에 해당하는 내용을 찾지 못했어요\./);
    await expect(phone.getByTestId('form-input')).toHaveValue('');
    await expect(phone.getByTestId('form-ai-badge')).toHaveCount(0);
    // 못 채운 칸은 연락처와 글머리 줄(자료에 '글머리 줄' 항목이 없음) 둘
    await expect(page.getByTestId('form-ai-blank')).toHaveCount(2);
    await tallShot(page, '22-ai-suggested.png');

    // AI 는 제안만: 이 시점에 내려받은 파일의 칸 글은 처음과 같다
    expect(await cells(page)).toEqual(before);
    await expect(page.getByTestId('form-filled')).toHaveCount(0);

    // 쓴 글 모두 넣기: 제안이 있는 두 칸만 들어가고, 못 채운 칸은 빈 칸 그대로
    await expect(page.getByTestId('form-fill-all')).toHaveText('쓴 글 2곳 모두 넣기');
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(2, { timeout: 30_000 });
    expect(await cells(page)).toEqual(['성명', '홍길동', '소속', '가나다 연구소', '연락처']);
    // 넣은 글 카드에도 근거가 남는다
    await expect(name.getByTestId('form-filled')).toContainText('홍길동');
    await expect(name.getByTestId('form-ai-evidence')).toContainText('성명: 홍길동');
    await expect(name.getByTestId('form-ai-badge')).toHaveText('AI 제안');
    await expect(phone.getByTestId('form-filled')).toHaveCount(0);
    await expect(phone.getByTestId('form-ai-blank')).toBeVisible();
    await tallShot(page, '23-ai-filled.png');

    // 하나 되돌리기: 그 칸만 원래대로
    await name.getByTestId('form-undo').click();
    await expect(name.getByTestId('form-filled')).toHaveCount(0, { timeout: 30_000 });
    expect(await cells(page)).toEqual(['성명', '소속', '가나다 연구소', '연락처']); // 성명 칸만 비고 소속 칸은 넣은 글 그대로
  });

  test('제안을 고친 칸은 "AI 제안을 고침"으로 바뀌고, 넣으면 고친 글이 들어간다', async ({ page }) => {
    await start(page);
    await addPasted(page, PASTE);
    await runAi(page);
    const name = cardByLabel(page, '성명');
    await expect(name.getByTestId('form-ai-badge')).toHaveText('AI 제안');
    await name.getByTestId('form-input').fill('홍길동 박사');
    await expect(name.getByTestId('form-ai-badge')).toHaveText('AI 제안을 고침');
    await expect(cardByLabel(page, '소속').getByTestId('form-ai-badge')).toHaveText('AI 제안');
    await name.getByTestId('form-fill').click();
    await expect(name.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    await expect(name.getByTestId('form-ai-badge')).toHaveText('AI 제안을 고침');
    expect(await cells(page)).toEqual(['성명', '홍길동 박사', '소속', 'OO기술', '연락처']);
  });

  test('사용자가 먼저 쓴 칸은 AI 가 덮지 않는다', async ({ page }) => {
    await start(page);
    await cardByLabel(page, '성명').getByTestId('form-input').fill('내가 쓴 이름');
    await addPasted(page, PASTE);
    await runAi(page);
    const name = cardByLabel(page, '성명');
    await expect(name.getByTestId('form-input')).toHaveValue('내가 쓴 이름');
    await expect(name.getByTestId('form-ai-badge')).toHaveCount(0);
    await expect(name.getByTestId('form-ai-evidence')).toHaveCount(0);
    await expect(cardByLabel(page, '소속').getByTestId('form-input')).toHaveValue('가나다 연구소');
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(2, { timeout: 30_000 });
    expect(await cells(page)).toEqual(['성명', '내가 쓴 이름', '소속', '가나다 연구소', '연락처']);
  });

  test('파일 자료: TXT 와 한글 파일을 올리면 자료가 둘이 되고 한글 파일의 글이 근거로 쓰이며, PDF 는 거절한다', async ({ page }) => {
    await start(page);
    const input = page.getByTestId('form-material-file');
    await input.setInputFiles(textFile('명단.txt', '성명: 김철수\n기타: 없음'));
    await expect(page.getByTestId('form-material')).toHaveCount(1, { timeout: 30_000 });
    await input.setInputFiles(makeHwpLines(['신청 자료', '연락처: 02-123-4567', '소속: 한글 문서 연구소'], '신청자료.hwp'));
    await expect(page.getByTestId('form-material')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.getByTestId('form-material').nth(0)).toContainText('명단.txt');
    await expect(page.getByTestId('form-material').nth(1)).toContainText('신청자료.hwp');

    // PDF 는 아직 자료로 못 읽는다: 안내가 뜨고 자료는 늘지 않는다
    await input.setInputFiles(makePdf(['hello']));
    await expect(page.locator('.toast').last()).toContainText('자료로 읽을 수 없는 형식', { timeout: 15_000 });
    await expect(page.getByTestId('form-material')).toHaveCount(2);

    await runAi(page);
    await expect(page.getByTestId('form-ai-result')).toContainText('3곳을 제안했고 1곳은 못 채웠어요');
    await expect(cardByLabel(page, '성명').getByTestId('form-input')).toHaveValue('김철수');
    await expect(cardByLabel(page, '성명').getByTestId('form-ai-evidence')).toContainText('명단.txt');
    const phone = cardByLabel(page, '연락처');
    await expect(phone.getByTestId('form-input')).toHaveValue('02-123-4567');
    await expect(phone.getByTestId('form-ai-evidence')).toContainText('신청자료.hwp');
    await expect(phone.getByTestId('form-ai-evidence')).toContainText('연락처: 02-123-4567');
    await tallShot(page, '24-ai-files.png');

    // 자료 지우기
    await page.getByTestId('form-material-remove').first().click();
    await expect(page.getByTestId('form-material')).toHaveCount(1);
  });

  test('되풀이 행: 같은 이름의 칸은 자료의 같은 열쇠 줄을 순서대로 받고, 제안이 생긴 행 묶음이 펼쳐진다', async ({ page }) => {
    await start(page, makeHwpRowForm());
    const groups = page.getByTestId('form-row-group');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).not.toHaveAttribute('open', '');
    await expect(groups.nth(1)).not.toHaveAttribute('open', '');
    await addPasted(page, '성명: 홍길동\n성명: 김철수');
    await runAi(page);
    for (const [i, who] of ['홍길동', '김철수'].entries()) {
      await expect(groups.nth(i)).toHaveAttribute('open', '');
      const card = groups.nth(i).getByTestId('form-card').filter({ has: page.locator('b', { hasText: /^성명$/ }) });
      await expect(card.getByTestId('form-input')).toHaveValue(who);
      await expect(card.getByTestId('form-ai-evidence')).toContainText(`성명: ${who}`);
    }
    await expect(page.getByTestId('form-section-ai')).toBeVisible();
    await tallShot(page, '25-ai-rows.png');
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(2, { timeout: 30_000 });
    expect(await cells(page)).toEqual(['순번', '성명', '담당 업무', '홍길동', '김철수', '합계']);
  });

  test('못 채운 칸에 자료를 더해 다시 누르면 그 칸이 채워지고, 먼저 받은 제안은 그대로다', async ({ page }) => {
    await start(page);
    await addPasted(page, PASTE);
    await runAi(page);
    const phone = cardByLabel(page, '연락처');
    await expect(phone.getByTestId('form-ai-blank')).toBeVisible();
    await addPasted(page, '연락처: 010-9999-8888');
    await runAi(page);
    await expect(phone.getByTestId('form-input')).toHaveValue('010-9999-8888');
    await expect(phone.getByTestId('form-ai-evidence')).toContainText('붙여넣은 글 2');
    await expect(phone.getByTestId('form-ai-blank')).toHaveCount(0);
    await expect(cardByLabel(page, '성명').getByTestId('form-input')).toHaveValue('홍길동');
    await expect(page.getByTestId('form-ai-blank')).toHaveCount(1); // 글머리 줄만 남는다
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(3, { timeout: 30_000 });
    expect(await cells(page)).toEqual(['성명', '홍길동', '소속', '가나다 연구소', '연락처', '010-9999-8888']);
  });

  test('AI 로 채우기 한 번에 남은 사용 횟수가 하나 줄어든다', async ({ page }) => {
    await start(page);
    await addPasted(page, PASTE);
    const before = await remaining(page);
    await runAi(page);
    await expect.poll(() => remaining(page)).toBe(before - 1);
  });
});
