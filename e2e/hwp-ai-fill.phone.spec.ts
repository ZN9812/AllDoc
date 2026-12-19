import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, loginAs, openFile } from './helpers';
import { makeHwpForm } from './hwp-fixtures';

// 양식 탭 "AI 로 채우기"의 휴대폰 폭 확인(데모 AI). 시험 내용은 e2e/hwp-ai-fill.spec.ts 와 같은 규칙을 쓴다.
const shot = (name: string): string => test.info().outputPath(name);
const PASTE = '지원 신청서 작성 자료\n성명: 홍길동\n소속: 가나다 연구소\n주소: 서울시 어딘가';
const cardByLabel = (page: Page, label: string) => page.getByTestId('form-card').filter({ has: page.locator('b', { hasText: new RegExp(`^${label}$`) }) });
const addPasted = async (page: Page, text: string): Promise<void> => {
  await page.getByTestId('form-material-paste').fill(text);
  await page.getByTestId('form-material-add').tap();
};

test.describe('양식 탭: AI 로 채우기(휴대폰 폭)', () => {
  test('360px: 자료·제안·근거가 화면 폭을 넘치지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await loginAs(page);
    await openFile(page, makeHwpForm());
    await page.getByRole('button', { name: 'AI 대화' }).first().tap();
    await expect(page.getByTestId('side-panel')).toHaveCSS('visibility', 'visible');
    await page.getByRole('tab', { name: '양식' }).tap();
    await page.getByTestId('form-analyze').tap();
    await expect(page.getByTestId('form-fields')).toBeVisible({ timeout: 30_000 });
    await addPasted(page, PASTE);
    await page.getByTestId('form-ai-fill').tap();
    const dialog = page.getByRole('dialog');
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: '동의하고 계속' }).tap();
    await expect(page.getByTestId('form-ai-result')).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalOverflow(page);
    await expect(cardByLabel(page, '성명').getByTestId('form-ai-evidence')).toBeVisible();
    await page.screenshot({ path: shot('26-ai-phone-360.png') });
    await cardByLabel(page, '성명').scrollIntoViewIfNeeded(); // 제안·근거가 든 칸 카드가 보이게
    await page.screenshot({ path: shot('27-ai-phone-360-card.png') });
    const box = await page.getByTestId('form-ai').boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  });
});
