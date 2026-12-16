import { expect, test, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, openFile } from './helpers';
import { makeHwpForm } from './hwp-fixtures';

async function checkTabs(page: Page, width: number): Promise<void> {
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for (const t of await tabs.all()) {
    const box = await t.boundingBox();
    expect(box, '탭이 보이지 않아요').not.toBeNull();
    expect(box!.x, `탭 왼쪽 ${await t.innerText()}`).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, `탭 오른쪽 ${await t.innerText()} (화면 폭 ${width})`).toBeLessThanOrEqual(width);
  }
  const list = await page.getByRole('tablist').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(list.scroll, `탭 줄이 가로로 밀려야 보여요: ${JSON.stringify(list)}`).toBeLessThanOrEqual(list.client);
  await page.getByRole('tab', { name: '양식' }).tap();
  await expect(page.getByRole('tab', { name: '양식' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('form-pane')).toBeVisible();
  await expectNoHorizontalOverflow(page);
}

test.describe('휴대폰: 양식 탭', () => {
  for (const width of [412, 360, 320]) {
    test(`${width}px: 올라온 창의 탭 4개가 화면 폭을 넘지 않고 양식 탭을 누를 수 있다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openFile(page, makeHwpForm());
      await page.getByRole('button', { name: 'AI 대화' }).first().tap();
      await expect(page.getByTestId('side-panel')).toHaveCSS('visibility', 'visible');
      await expect.poll(async () => (await page.getByTestId('side-panel').boundingBox())!.y).toBeLessThan(600);
      await checkTabs(page, width);
      await page.getByTestId('form-analyze').tap();
      await expect(page.getByTestId('form-fields')).toBeVisible({ timeout: 30_000 });
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: test.info().outputPath(`06-phone-${width}.png`) });
    });
  }
});
