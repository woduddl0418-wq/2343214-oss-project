// E2E 시나리오: 사용자가 과제를 등록 -> 완료 처리 -> 완료율 확인 -> 삭제
const { test, expect } = require('@playwright/test');

test('과제 등록부터 완료, 삭제까지', async ({ page }) => {
  const due = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  await page.goto('/?user=beta-tester-1'); // deadline_reminder 대상 사용자
  await expect(page.getByRole('heading', { name: 'StudyFlow' })).toBeVisible();

  await page.getByTestId('input-title').fill('E2E 과제');
  await page.getByTestId('input-subject').fill('오픈소스');
  await page.getByTestId('input-due').fill(due);
  await page.getByTestId('add-task').click();

  const item = page.getByTestId('task-item').filter({ hasText: 'E2E 과제' });
  await expect(item).toBeVisible();
  await expect(item).toContainText('D-2');
  await expect(page.getByTestId('deadline-reminder')).toBeVisible();

  await item.getByTestId('task-toggle').check();
  await expect(page.getByTestId('completion-rate')).not.toHaveText('0%');

  await page.getByTestId('task-item').filter({ hasText: 'E2E 과제' }).getByTestId('task-delete').click();
  await expect(page.getByTestId('task-item').filter({ hasText: 'E2E 과제' })).toHaveCount(0);
});

test('잘못된 입력은 오류 메시지를 보여준다', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.getElementById('task-form').setAttribute('novalidate', ''));
  await page.getByTestId('add-task').click();
  await expect(page.getByRole('alert')).toContainText('title');
});

// 실패 시 스크린샷 아티팩트 저장을 시연하기 위한 테스트.
// E2E_FORCE_FAIL=1 로 실행하면 의도적으로 실패하여 test-results/ 에 screenshot 이 남는다.
test('아티팩트 시연용 의도적 실패', async ({ page }) => {
  test.skip(!process.env.E2E_FORCE_FAIL, 'E2E_FORCE_FAIL 이 설정된 경우에만 실행');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '존재하지 않는 제목' })).toBeVisible({ timeout: 2000 });
});
