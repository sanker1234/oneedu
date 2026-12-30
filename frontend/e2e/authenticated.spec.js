import { test, expect } from '@playwright/test';
import {
  collectPageErrors,
  expectAccessible,
  expectNoHorizontalOverflow,
} from './helpers.js';

const token = process.env.E2E_TOKEN;

const expectCseSidebarState = async (sidebar) => {
  await expect(sidebar).toContainText(
    /(Viewing|Following) Computer Science & Engineering/
  );
  await expect(
    sidebar.getByRole('button', { name: /Computer Science & Engineering/ })
  ).toHaveAttribute('aria-expanded', 'true');

  const sidebarText = await sidebar.innerText();
  if (sidebarText.includes('Viewing Computer Science & Engineering')) {
    await expect(sidebar).toContainText('Your branch:');
  }
};

test.describe('authenticated learner workspace', () => {
  test.skip(!token, 'Set E2E_TOKEN to a valid session token to run authenticated checks.');

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((sessionToken) => {
      localStorage.setItem('token', sessionToken);
    }, token);
  });

  test('dashboard, CSE specialization, course and role pages stay scoped to the viewed branch', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const sidebar = page.getByRole('complementary').filter({ hasText: 'Your catalogue' });

    await page.goto('/dashboard');
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome back');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.goto('/streams/computer-science-engineering/substreams/cse-ai-machine-learning');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('CSE - AI & Machine Learning');
    await expectCseSidebarState(sidebar);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.getByRole('link', { name: /^(Start|Continue|Review) (learning|course)$/ }).first().click();
    await expect(page).toHaveURL(/\/learn\//);
    await expectCseSidebarState(sidebar);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.goto('/streams/computer-science-engineering/substreams/cse-ai-machine-learning');
    await page.getByRole('link', { name: 'View roadmap' }).first().click();
    await expect(page).toHaveURL(/\/role\//);
    await expectCseSidebarState(sidebar);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    expect(errors).toEqual([]);
  });

  test('mobile viewport keeps learner pages within bounds and accessible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = collectPageErrors(page);

    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome back');
    await expect(page.getByRole('button', { name: 'Open learning paths' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.goto('/streams/computer-science-engineering/substreams/cse-ai-machine-learning');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('CSE - AI & Machine Learning');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.getByRole('link', { name: /^(Start|Continue|Review) (learning|course)$/ }).first().click();
    await expect(page).toHaveURL(/\/learn\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await page.goto('/streams/computer-science-engineering/substreams/cse-ai-machine-learning');
    await page.getByRole('link', { name: 'View roadmap' }).first().click();
    await expect(page).toHaveURL(/\/role\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    expect(errors).toEqual([]);
  });
});
