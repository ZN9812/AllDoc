import { expect, test, type Page } from '@playwright/test';
import { askAi, downloadAs, loginAs, openFile, textFile } from './helpers';
import { FORM_SAMPLE, makeHwp, makeHwpBoxRowForm, makeHwpCheckForm, makeHwpForm, makeHwpLongForm, makeHwpNestedRowForm, makeHwpRowForm, readHwpBoxes, readHwpCells, readHwpInnerTableRows, readHwpTableRows } from './hwp-fixtures';

// 양식 탭(docs/WORKFLOW.md W1): 채울 곳·작성요령·규격 분석. 시험 문서는 코어로 직접 만든 것이며(e2e/hwp-fixtures.ts 의 makeHwpForm),
// 이용 조건을 모르는 실제 양식 파일(.cache/forms)은 쓰지 않는다.

const studio = (page: Page) => {
  const frame = page.frames().find((f) => f.url().includes('rhwp-studio'));
  if (!frame) throw new Error('한글 편집기 화면을 찾지 못했어요');
  return frame;
};
const editorState = (page: Page) =>
  studio(page).evaluate(() => {
    const c = (window as unknown as { rhwpStudio: { automation: { getContext(): { inTable: boolean; hasSelection: boolean } } } }).rhwpStudio.automation.getContext();
    return { inTable: c.inTable, hasSelection: c.hasSelection };
  });
const selectedText = (page: Page): Promise<string> =>
  studio(page).evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener('copy', (e) => resolve(e.clipboardData?.getData('text/plain') ?? ''), { once: true });
        document.execCommand('copy');
        setTimeout(() => resolve('(응답 없음)'), 3000);
      }),
  );

const openFormTab = async (page: Page): Promise<void> => {
  await page.getByRole('tab', { name: '양식' }).click();
  await expect(page.getByTestId('form-pane')).toBeVisible();
};
const analyze = async (page: Page): Promise<void> => {
  await page.getByTestId('form-analyze').click();
  await expect(page.getByTestId('form-fields')).toBeVisible({ timeout: 30_000 });
};
const fieldByLabel = (page: Page, label: string) => page.getByTestId('form-field').filter({ has: page.locator('b', { hasText: new RegExp(`^${label}$`) }) });

test.describe('양식 탭(한글)', () => {
  test('양식 분석을 누르기 전에는 결과가 없고, 누르면 채울 곳·작성요령·규격이 나온다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await expect(page.getByTestId('form-analyze')).toBeEnabled();
    await expect(page.getByTestId('form-summary')).toHaveCount(0);
    await expect(page.getByTestId('form-field')).toHaveCount(0);
    await expect(page.getByTestId('form-guide')).toHaveCount(0);
    await expect(page.getByTestId('form-rule')).toHaveCount(0);
    await page.screenshot({ path: shot('01-before-analyze.png') });

    await analyze(page);
    // 채울 곳 4: 빈 칸 둘(성명·연락처), 예시 하나(소속), 글머리 줄 하나
    await expect(page.getByTestId('form-count-fields')).toHaveText('4');
    await expect(page.getByTestId('form-count-guides')).toHaveText('1');
    await expect(page.getByTestId('form-count-rules')).toHaveText('1');
    await expect(page.getByTestId('form-count-pages')).toHaveText('1');

    await expect(page.getByTestId('form-field')).toHaveCount(4);
    await expect(fieldByLabel(page, '성명')).toHaveAttribute('data-kind', 'empty');
    await expect(fieldByLabel(page, '연락처')).toHaveAttribute('data-kind', 'empty');
    await expect(fieldByLabel(page, '소속')).toHaveAttribute('data-kind', 'example');
    await expect(fieldByLabel(page, '소속')).toContainText(FORM_SAMPLE.example);
    await expect(page.getByTestId('form-field').and(page.locator('[data-kind=bullet]'))).toHaveCount(1);

    // 큰 제목별로 묶인다
    await expect(page.getByTestId('form-section').filter({ hasText: '1. 일반 현황' })).toContainText('성명');
    await expect(page.getByTestId('form-section').filter({ hasText: '2. 사업 내용' })).toContainText('글머리 줄');

    await expect(page.getByTestId('form-guide')).toHaveText(new RegExp(FORM_SAMPLE.guide.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const rule = page.getByTestId('form-rule');
    await expect(rule).toHaveCount(1);
    await expect(rule).toHaveAttribute('data-kind', 'pages');
    await expect(rule).toContainText('최대 10쪽');
    await expect(rule).toContainText('지금 1쪽');
    await expect(page.getByTestId('form-caveat')).toBeVisible();
    await page.screenshot({ path: shot('02-after-analyze.png') });
  });

  test('채울 곳이 많으면 첫 큰 제목만 펼쳐져 있고, 접힌 제목은 눌러서 편다. 새 갈래와 같은 이름도 보인다', async ({ page }) => {
    await openFile(page, makeHwpLongForm());
    await openFormTab(page);
    await analyze(page);
    // 첫 제목: 35행 × 빈 칸 2 = 70곳, 둘째 제목: 서술형 1곳, 셋째 제목: 형식 줄 1곳 + 고르는 줄 1곳
    await expect(page.getByTestId('form-count-fields')).toHaveText('73');
    await expect(page.getByTestId('form-kinds')).toHaveText('빈 칸 70 · 형식 칸 1 · 고르는 칸 1 · 서술형 1');
    const toggles = page.getByTestId('form-section-toggle');
    await expect(toggles).toHaveCount(3);
    await expect(toggles.nth(0)).toHaveAttribute('aria-expanded', 'true');
    await expect(toggles.nth(1)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('form-field')).toHaveCount(70);
    await expect(page.getByTestId('form-field').filter({ hasText: '항목1' }).first()).toContainText('1번째 / 2곳');
    await toggles.nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(toggles.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('form-field')).toHaveCount(71);
    await toggles.nth(2).click();
    await expect(page.getByTestId('form-field')).toHaveCount(73);
    for (const kind of ['narrative', 'format', 'check']) await expect(page.locator(`[data-testid=form-field][data-kind=${kind}]`)).toHaveCount(1);
    await toggles.nth(0).click();
    await expect(page.getByTestId('form-field')).toHaveCount(3);
    await page.screenshot({ path: shot('07-long-form.png') });
  });

  test('분석만 했을 때는 "문서가 바뀌었어요" 안내가 뜨지 않는다(몇 초 기다려도)', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.waitForTimeout(6000); // 편집기 상태를 주기적으로 확인하는 간격보다 길게
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await expect(page.getByText('분석한 뒤 문서가 바뀌었어요')).toHaveCount(0);
    // 다시 분석해도 마찬가지
    await page.getByTestId('form-reanalyze').click();
    await expect(page.getByTestId('form-count-fields')).toHaveText('4');
    await page.waitForTimeout(3000);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
  });

  // 캐럿이 어느 칸에 있는지는 편집기가 공개하지 않으므로, 항목을 누른 뒤 글을 써서 어느 칸에 들어갔는지 내려받은 파일로 확인한다.
  // (글을 쓰면 문서가 바뀌어 항목이 막히므로 칸마다 새 문서로 한다.)
  const BASE = ['성명', '소속', 'OO기술', '연락처'];
  const CASES = [
    { label: '성명', kind: '빈 칸', after: ['성명', 'ZZ', '소속', 'OO기술', '연락처'] },
    { label: '연락처', kind: '빈 칸', after: [...BASE, 'ZZ'] },
    { label: '소속', kind: '예시 칸(캐럿은 글 맨 앞)', after: ['성명', '소속', 'ZZOO기술', '연락처'] },
  ];
  for (const c of CASES) {
    test(`항목을 누르면 편집기 캐럿이 그 칸으로 간다: ${c.label} ${c.kind}`, async ({ page }) => {
      await openFile(page, makeHwpForm());
      await openFormTab(page);
      await analyze(page);
      expect(await editorState(page)).toEqual({ inTable: false, hasSelection: false });
      await fieldByLabel(page, c.label).click();
      await expect.poll(() => editorState(page), { timeout: 15_000 }).toMatchObject({ inTable: true });
      await page.screenshot({ path: shot(`03-caret-${c.label}.png`) });
      await page.waitForTimeout(500);
      await page.keyboard.type('ZZ');
      const file = await downloadAs(page, /^HWP로 내려받기/);
      expect(readHwpCells(file.bytes)).toEqual(c.after);
    });
  }

  test('분석한 뒤 문서를 고치면 다시 분석하라는 안내가 뜨고 항목 누르기가 막히며, 다시 분석하면 풀린다', async ({ page }) => {
    await loginAs(page);
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await expect(page.getByTestId('form-field').first()).toBeEnabled();

    // AI 제안을 적용해 문서를 고친다(몇일 -> 며칠).
    await askAi(page, '맞춤법');
    await page.getByRole('button', { name: '변경 내역 보기' }).click();
    await page.getByRole('button', { name: '전체 적용' }).click();
    await expect(page.locator('.toast').last()).toContainText('적용했어요');

    await page.getByRole('tab', { name: '양식' }).click();
    await expect(page.getByTestId('form-stale')).toBeVisible();
    await expect(page.getByTestId('form-stale')).toContainText('분석한 뒤 문서가 바뀌었어요. 다시 분석해 주세요.');
    for (const item of await page.getByTestId('form-field').all()) await expect(item).toBeDisabled();
    await expect(page.getByTestId('form-guide')).toBeDisabled();
    await expect(page.getByTestId('form-rule')).toBeDisabled();
    await page.screenshot({ path: shot('04-stale.png') });

    await page.getByTestId('form-stale').getByTestId('form-reanalyze').click();
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await expect(page.getByTestId('form-count-fields')).toHaveText('4');
    for (const item of await page.getByTestId('form-field').all()) await expect(item).toBeEnabled();
    await expect(page.getByTestId('form-rule')).toBeEnabled();
  });

  test('편집기에서 직접 글을 고쳐도 안내가 뜬다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await fieldByLabel(page, '성명').click();
    await expect.poll(() => editorState(page), { timeout: 15_000 }).toMatchObject({ inTable: true });
    await page.keyboard.type('홍');
    await expect(page.getByTestId('form-stale')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('form-field').first()).toBeDisabled();
  });

  test('양식이 아닌 보통 한글 문서는 "채울 곳을 찾지 못했어요" 안내가 나온다', async ({ page }) => {
    await openFile(page, makeHwp());
    await openFormTab(page);
    await analyzeOnly(page);
    await expect(page.getByTestId('form-none')).toContainText('채울 곳을 찾지 못했어요');
    await expect(page.getByTestId('form-count-fields')).toHaveText('0');
    await expect(page.getByTestId('form-field')).toHaveCount(0);
    await page.screenshot({ path: shot('05-not-a-form.png') });
  });

  // ---- 글을 직접 써서 넣기(docs/WORKFLOW.md W2). 넣은 글은 내려받은 파일을 앱과 따로 읽어 확인한다(readHwpCells). ----
  const cardByLabel = (page: Page, label: string) => page.getByTestId('form-card').filter({ has: page.locator('b', { hasText: new RegExp(`^${label}$`) }) });
  const BASE_CELLS = ['성명', '소속', 'OO기술', '연락처'];

  test('빈 칸·예시 칸·여러 줄을 쓰고 모두 넣으면 문서에 들어가고, 안내가 낡아지지 않으며, 파일로 읽어도 그대로다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await expect(page.getByTestId('form-fill-all')).toBeDisabled();
    await expect(page.getByTestId('form-fill')).toHaveCount(4);
    await expect(page.getByTestId('form-fill').first()).toBeDisabled();

    await cardByLabel(page, '성명').getByTestId('form-input').fill('홍길동');
    await cardByLabel(page, '소속').getByTestId('form-input').fill('가나다 연구소');
    await cardByLabel(page, '연락처').getByTestId('form-input').fill('010-1234-5678\n02-000-0000');
    await expect(page.getByTestId('form-fill-all')).toHaveText('쓴 글 3곳 모두 넣기');
    await page.screenshot({ path: shot('08-fill-written.png') });

    await page.getByTestId('form-fill-all').click();
    await expect(page.locator('.toast').last()).toContainText('3곳에 넣었어요.', { timeout: 30_000 });
    await expect(page.getByTestId('form-filled')).toHaveCount(3);
    await expect(cardByLabel(page, '연락처').getByTestId('form-filled')).toContainText('02-000-0000');
    await expect(page.getByTestId('form-undo')).toHaveCount(3);
    await expect(page.getByTestId('form-fill-all')).toBeDisabled();
    await page.waitForTimeout(6000); // 편집기 상태를 주기적으로 확인하는 간격보다 길게
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.screenshot({ path: shot('09-fill-done.png') });

    const file = await downloadAs(page, /^HWP로 내려받기/);
    expect(readHwpCells(file.bytes)).toEqual(['성명', '홍길동', '소속', '가나다 연구소', '연락처', '010-1234-5678', '02-000-0000']);
  });

  test('한 곳만 넣고 되돌리면 파일이 원래대로 돌아오고, 입력칸에는 쓰던 글이 남는다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    const card = cardByLabel(page, '성명');
    await card.getByTestId('form-input').fill('홍길동');
    await card.getByTestId('form-fill').click();
    await expect(card.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    await expect(card.getByTestId('form-input')).toHaveCount(0);
    // 다른 칸은 그대로
    await expect(cardByLabel(page, '연락처').getByTestId('form-filled')).toHaveCount(0);
    expect(readHwpCells((await downloadAs(page, /^HWP로 내려받기/)).bytes)).toEqual(['성명', '홍길동', '소속', 'OO기술', '연락처']);

    await card.getByTestId('form-undo').click();
    await expect(card.getByTestId('form-filled')).toHaveCount(0, { timeout: 30_000 });
    await expect(card.getByTestId('form-input')).toHaveValue('홍길동');
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    expect(readHwpCells((await downloadAs(page, /^HWP로 내려받기/)).bytes)).toEqual(BASE_CELLS);
  });

  test('글머리 줄에 여러 줄을 넣으면 문단이 늘고, 그 뒤 칸도 이어서 넣을 수 있다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await expect(page.getByTestId('form-fill-hint')).toContainText('글머리');
    const bullet = page.getByTestId('form-card').filter({ has: page.locator('[data-kind=bullet]') });
    await bullet.getByTestId('form-input').fill('첫째 항목\n둘째 항목');
    await bullet.getByTestId('form-fill').click();
    await expect(bullet.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    // 문단이 늘어도 분석 목록이 낡았다고 하지 않고, 다른 칸을 이어서 넣을 수 있다.
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    const card = cardByLabel(page, '연락처');
    await card.getByTestId('form-input').fill('010-0000-0000');
    await card.getByTestId('form-fill').click();
    await expect(card.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    expect(readHwpCells((await downloadAs(page, /^HWP로 내려받기/)).bytes)).toEqual(['성명', '소속', 'OO기술', '연락처', '010-0000-0000']);
  });

  test('고르는 칸: 보기를 눌러 넣고, 괄호에는 직접 적고, 되돌리면 고른 것이 남는다', async ({ page }) => {
    await openFile(page, makeHwpCheckForm());
    await openFormTab(page);
    await analyze(page);
    const agree = cardByLabel(page, '동의 여부');
    await expect(agree.getByTestId('form-fill')).toBeDisabled();
    await agree.getByLabel('동의함', { exact: true }).check();
    const stage = cardByLabel(page, '연구 단계');
    await stage.getByLabel('응용', { exact: true }).check();
    const ready = cardByLabel(page, '기술성숙도');
    await ready.getByLabel('착수시점 기준', { exact: true }).fill('3');
    await ready.getByRole('button', { name: '종료시점 목표에 √ 넣기' }).click();
    await expect(ready.getByLabel('종료시점 목표', { exact: true })).toHaveValue('√');
    await page.screenshot({ path: shot('12-check-written.png') });
    await expect(page.getByTestId('form-fill-all')).toHaveText('쓴 글 3곳 모두 넣기');
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.screenshot({ path: shot('13-check-done.png') });
    expect(readHwpCells((await downloadAs(page, /^HWP로 내려받기/)).bytes)).toEqual(['동의 여부', '■ 동의함 □ 동의하지 않음', '연구 단계', '기초[  ] 응용[√] 개발[  ]', '기술성숙도', '착수시점 기준(3) 종료시점 목표(√)']);

    await agree.getByTestId('form-undo').click();
    await expect(agree.getByLabel('동의함', { exact: true })).toBeChecked({ timeout: 30_000 });
    await expect(agree.getByLabel('동의하지 않음', { exact: true })).not.toBeChecked();
    expect(readHwpCells((await downloadAs(page, /^HWP로 내려받기/)).bytes)[1]).toBe('□ 동의함 □ 동의하지 않음');
    // 고른 것을 풀면 넣을 것이 없다
    await agree.getByLabel('동의함', { exact: true }).uncheck();
    await expect(agree.getByTestId('form-fill')).toBeDisabled();
  });

  test('표의 되풀이 행 아래에 빈 행을 넣고, 글을 넣은 행은 먼저 되돌려야 지울 수 있다', async ({ page }) => {
    await openFile(page, makeHwpRowForm());
    await openFormTab(page);
    await analyze(page);
    const download = async () => (await downloadAs(page, /^HWP로 내려받기/)).bytes;
    const first = await download();
    expect(readHwpTableRows(first)).toEqual([4]);
    expect(readHwpCells(first)).toEqual(['순번', '성명', '담당 업무', '합계']);

    // 되풀이 행 둘이 "표 1 · N행" 묶음으로 보이고, 합계 행은 묶음이 아니다
    const groups = page.getByTestId('form-row-group');
    await expect(groups).toHaveCount(2);
    await groups.nth(1).locator('summary').click();
    await expect(groups.nth(1).getByTestId('form-row-add')).toBeEnabled();
    await groups.nth(1).getByTestId('form-row-add').click();

    // 새 행 묶음이 펼쳐진 채 나타난다
    await expect(groups).toHaveCount(3, { timeout: 30_000 });
    const added = groups.filter({ has: page.getByTestId('form-row-added') });
    await expect(added).toHaveCount(1);
    await expect(added).toContainText('표 1 · 4행');
    await expect(added.getByTestId('form-card')).toHaveCount(3);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.screenshot({ path: shot('14-row-added.png') });
    const grown = await download();
    expect(readHwpTableRows(grown)).toEqual([5]);
    expect(readHwpCells(grown)).toEqual(['순번', '성명', '담당 업무', '합계']); // 새 행의 칸은 모두 비어 있다

    // 새 행의 칸에 글을 넣으면 그 행은 지울 수 없다
    const name = added.getByTestId('form-card').filter({ has: page.locator('b', { hasText: /^성명$/ }) });
    await name.getByTestId('form-input').fill('홍길동');
    await name.getByTestId('form-fill').click();
    await expect(name.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    expect(readHwpCells(await download())).toEqual(['순번', '성명', '담당 업무', '홍길동', '합계']);
    await added.getByTestId('form-row-undo').click();
    await expect(added.getByTestId('form-row-error')).toHaveText('이 행에 넣은 글을 먼저 되돌려 주세요.');
    expect(readHwpTableRows(await download())).toEqual([5]);
    await page.screenshot({ path: shot('15-row-undo-blocked.png') });

    // 넣은 글을 되돌린 뒤에는 행을 지울 수 있고, 파일은 처음과 같다
    await name.getByTestId('form-undo').click();
    await expect(name.getByTestId('form-filled')).toHaveCount(0, { timeout: 30_000 });
    await added.getByTestId('form-row-undo').click();
    await expect(page.getByTestId('form-row-added')).toHaveCount(0, { timeout: 30_000 });
    await expect(groups).toHaveCount(2);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    const back = await download();
    expect(readHwpTableRows(back)).toEqual([4]);
    expect(readHwpCells(back)).toEqual(readHwpCells(first));
  });

  test('글상자 안의 표는 "아래에 행 추가"를 누르면 이유를 알리고 문서는 그대로다', async ({ page }) => {
    await openFile(page, makeHwpBoxRowForm());
    await openFormTab(page);
    await analyze(page);
    const download = async () => (await downloadAs(page, /^HWP로 내려받기/)).bytes;
    const first = await download();
    const cells0 = readHwpBoxes(first).map((b) => b.text);
    expect(cells0).toContain('합계');

    const groups = page.getByTestId('form-row-group');
    await expect(groups).toHaveCount(2);
    await groups.nth(1).locator('summary').click();
    await groups.nth(1).getByTestId('form-row-add').click();
    await expect(page.getByTestId('form-row-add-error')).toContainText('글상자 안의 표에는 행을 넣을 수 없어요', { timeout: 30_000 });
    await expect(groups).toHaveCount(2);
    await expect(page.getByTestId('form-row-added')).toHaveCount(0);
    await page.screenshot({ path: shot('18-box-row-refused.png') });

    // 문서는 그대로다: 내려받은 파일의 글상자 안 글이 처음과 같고, 그 뒤에도 칸에 글을 넣을 수 있다
    expect(readHwpBoxes(await download()).map((b) => b.text)).toEqual(cells0);
    await groups.nth(1).getByTestId('form-input').first().fill('홍길동');
    await groups.nth(1).getByTestId('form-fill').first().click();
    await expect(page.getByTestId('form-filled')).toHaveCount(1, { timeout: 30_000 });
    expect(readHwpBoxes(await download()).map((b) => b.text)).toContain('홍길동');
  });

  test('표 안의 표에도 행을 넣고, 글을 넣고, 되돌린 뒤 지울 수 있다', async ({ page }) => {
    await openFile(page, makeHwpNestedRowForm());
    await openFormTab(page);
    await analyze(page);
    const download = async () => (await downloadAs(page, /^HWP로 내려받기/)).bytes;
    const first = await download();
    expect(readHwpTableRows(first)).toEqual([3]);
    expect(readHwpInnerTableRows(first)).toEqual([4]);
    const cells0 = readHwpCells(first);
    expect(cells0).toContain('합계');

    // 안쪽 표의 되풀이 행 둘이 "표 2 · N행" 묶음으로 보이고, "표 안의 표에는 행을 넣을 수 없어요" 안내는 없다
    const groups = page.getByTestId('form-row-group');
    await expect(groups).toHaveCount(2);
    await expect(groups.first()).toContainText('표 2 · 2행');
    await expect(page.getByTestId('form-row-note')).toHaveCount(0);
    await groups.nth(1).locator('summary').click();
    await expect(groups.nth(1).getByTestId('form-row-add')).toBeEnabled();
    await groups.nth(1).getByTestId('form-row-add').click();

    // 새 행 묶음이 펼쳐진 채 나타난다
    await expect(groups).toHaveCount(3, { timeout: 30_000 });
    const added = groups.filter({ has: page.getByTestId('form-row-added') });
    await expect(added).toHaveCount(1);
    await expect(added).toContainText('표 2 · 4행');
    await expect(added.getByTestId('form-card')).toHaveCount(3);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.screenshot({ path: shot('16-nested-row-added.png') });
    const grown = await download();
    expect(readHwpTableRows(grown)).toEqual([3]); // 바깥 표는 그대로
    expect(readHwpInnerTableRows(grown)).toEqual([5]);
    expect(readHwpCells(grown)).toEqual(cells0); // 새 행의 칸은 모두 비어 있다

    // 새 행의 칸에 글을 넣으면 안쪽 표의 새 행에 들어가고, 그 행은 지울 수 없다
    const name = added.getByTestId('form-card').filter({ has: page.locator('b', { hasText: /^성명$/ }) });
    await name.getByTestId('form-input').fill('홍길동');
    await name.getByTestId('form-fill').click();
    await expect(name.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    const written = readHwpCells(await download());
    expect(written).toEqual([...cells0.slice(0, cells0.indexOf('합계')), '홍길동', ...cells0.slice(cells0.indexOf('합계'))]);
    expect(readHwpInnerTableRows(await download())).toEqual([5]);
    await added.getByTestId('form-row-undo').click();
    await expect(added.getByTestId('form-row-error')).toHaveText('이 행에 넣은 글을 먼저 되돌려 주세요.');

    // 글을 되돌린 뒤에는 행을 지울 수 있고, 파일은 처음과 같다
    await name.getByTestId('form-undo').click();
    await expect(name.getByTestId('form-filled')).toHaveCount(0, { timeout: 30_000 });
    await added.getByTestId('form-row-undo').click();
    await expect(page.getByTestId('form-row-added')).toHaveCount(0, { timeout: 30_000 });
    await expect(groups).toHaveCount(2);
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    const back = await download();
    expect(readHwpInnerTableRows(back)).toEqual([4]);
    expect(readHwpCells(back)).toEqual(cells0);
  });

  test('되풀이 행의 칸을 모두 채운 뒤 행을 넣어도 새 행의 칸이 목록에 나오고 글을 넣을 수 있다', async ({ page }) => {
    // 빈 되풀이 행이 넷이고 모두 채우면, 새 분석은 새 행의 빈 칸을 채울 곳으로 내지 않는다(이미 채운 자료 표로 본다). 기준 행을 본떠 나와야 한다.
    await openFile(page, makeHwpRowForm('row-form-4.hwp', 4));
    await openFormTab(page);
    await analyze(page);
    const download = async () => (await downloadAs(page, /^HWP로 내려받기/)).bytes;
    const groups = page.getByTestId('form-row-group');
    await expect(groups).toHaveCount(4);

    // 되풀이 행 넷의 칸을 모두 채운다
    const values = [['1', '김하나', '기획'], ['2', '이둘', '개발'], ['3', '박셋', '디자인'], ['4', '최넷', '시험']];
    for (let g = 0; g < 4; g++) {
      await groups.nth(g).locator('summary').click();
      const cards = groups.nth(g).getByTestId('form-card');
      await expect(cards).toHaveCount(3);
      for (let k = 0; k < 3; k++) await cards.nth(k).getByTestId('form-input').fill(values[g]![k]!);
    }
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(12, { timeout: 30_000 });
    const filledCells = ['순번', '성명', '담당 업무', ...values.flat(), '합계'];
    expect(readHwpCells(await download())).toEqual(filledCells);

    // 채운 표의 마지막 되풀이 행 아래에 행을 넣는다
    await groups.nth(3).getByTestId('form-row-add').click();
    await expect(groups).toHaveCount(5, { timeout: 30_000 });
    const added = groups.filter({ has: page.getByTestId('form-row-added') });
    await expect(added).toContainText('표 1 · 6행');
    await expect(added.getByTestId('form-card')).toHaveCount(3); // 새 행의 칸이 모두 채울 곳으로 나온다
    await expect(added.getByTestId('form-card').nth(1)).toContainText('성명'); // 이름은 기준 행의 것이다
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await page.screenshot({ path: shot('17-row-after-fill.png') });
    expect(readHwpTableRows(await download())).toEqual([7]);

    // 새 행의 칸에 글을 넣으면 문서의 새 칸에 들어간다
    const name = added.getByTestId('form-card').filter({ has: page.locator('b', { hasText: /^성명$/ }) });
    await name.getByTestId('form-input').fill('정다섯');
    await name.getByTestId('form-fill').click();
    await expect(name.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    expect(readHwpCells(await download())).toEqual(['순번', '성명', '담당 업무', ...values.flat(), '정다섯', '합계']);
  });

  test('다시 분석하면 쓰던 글이 같은 칸으로 이어지고, 넣은 글은 "넣은 글" 묶음에서 되돌릴 수 있다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    const done = cardByLabel(page, '성명');
    await done.getByTestId('form-input').fill('홍길동');
    await done.getByTestId('form-fill').click();
    await expect(done.getByTestId('form-filled')).toBeVisible({ timeout: 30_000 });
    await cardByLabel(page, '연락처').getByTestId('form-input').fill('010-1111-2222');
    // 편집기에서 직접 고쳐 낡게 만든 뒤 다시 분석한다(예시 칸 맨 앞에 글자를 더한다).
    await fieldByLabel(page, '소속').click();
    await expect.poll(() => editorState(page), { timeout: 15_000 }).toMatchObject({ inTable: true });
    await page.waitForTimeout(500);
    await page.keyboard.type('ZZ');
    await expect(page.getByTestId('form-stale')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('form-stale').getByTestId('form-reanalyze').click();
    await expect(page.getByTestId('form-stale')).toHaveCount(0);
    await expect(cardByLabel(page, '연락처').getByTestId('form-input')).toHaveValue('010-1111-2222');
    await expect(page.getByTestId('form-orphans')).toHaveCount(0);
    // 넣은 글은 목록의 카드가 아니라 따로 보이고 되돌릴 수 있다
    const detached = page.getByTestId('form-detached');
    await expect(detached).toContainText('홍길동');
    await detached.getByTestId('form-undo').click();
    await expect(detached).toHaveCount(0, { timeout: 30_000 });
    await page.screenshot({ path: shot('10-fill-reanalyzed.png') });
  });

  test('일부를 넣고 홈에 다녀와도, 다시 분석하면 쓰던 글이 같은 칸으로 이어지고 채운 칸은 다시 나오지 않는다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await cardByLabel(page, '성명').getByTestId('form-input').fill('홍길동');
    await cardByLabel(page, '소속').getByTestId('form-input').fill('가나다 연구소');
    await page.getByTestId('form-fill-all').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(2, { timeout: 30_000 });
    await cardByLabel(page, '연락처').getByTestId('form-input').fill('010-1111-2222');
    await page.getByRole('link', { name: 'AllDoc 홈' }).click();
    await page.getByRole('link', { name: /form-sample/ }).first().click();
    await openFormTab(page);
    await expect(page.getByTestId('form-left')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('form-analyze')).toBeEnabled({ timeout: 30_000 });
    await analyze(page);
    await expect(cardByLabel(page, '연락처').getByTestId('form-input')).toHaveValue('010-1111-2222');
    await expect(cardByLabel(page, '성명')).toHaveCount(0);
    await expect(cardByLabel(page, '소속')).toHaveCount(0);
    await expect(page.getByTestId('form-orphans')).toHaveCount(0);
  });

  test('여러 줄을 넣어 문단이 늘어도 펼쳐 둔 제목이 접히지 않는다', async ({ page }) => {
    await openFile(page, makeHwpLongForm());
    await openFormTab(page);
    await analyze(page);
    const closed = page.getByTestId('form-fields').locator('button[aria-expanded="false"]');
    while (await closed.count()) await closed.first().click();
    const cards = await page.getByTestId('form-card').count();
    const first = page.getByTestId('form-card').filter({ has: page.getByTestId('form-input') }).first();
    await first.getByTestId('form-input').fill('첫째 줄\n둘째 줄');
    await first.getByTestId('form-fill').click();
    await expect(page.getByTestId('form-filled')).toHaveCount(1, { timeout: 30_000 });
    await expect(closed).toHaveCount(0);
    await expect(page.getByTestId('form-card')).toHaveCount(cards);
  });

  test('넣지 않은 글이 있으면 창을 닫을 때 나가기 확인이 뜬다', async ({ page }) => {
    await openFile(page, makeHwpForm());
    await openFormTab(page);
    await analyze(page);
    await cardByLabel(page, '성명').getByTestId('form-input').fill('홍길동');
    const dialog = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    expect((await dialog).type()).toBe('beforeunload');
  });

  test('TXT 문서에는 양식 탭이 없다', async ({ page }) => {
    await openFile(page, textFile('메모.txt', '내용'));
    await expect(page.getByRole('tab', { name: 'AI 대화' })).toBeVisible();
    await expect(page.getByRole('tab', { name: '양식' })).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(3);
  });
});

async function analyzeOnly(page: Page): Promise<void> {
  await page.getByTestId('form-analyze').click();
  await expect(page.getByTestId('form-summary')).toBeVisible({ timeout: 30_000 });
}

/** 눈으로 볼 화면 캡처는 Playwright 결과 폴더(test-results)에 둔다 */
function shot(name: string): string {
  return test.info().outputPath(name);
}
