import { test, expect } from '@playwright/test';
import {
  VIEWPORTS,
  collectPageErrors,
  expectAccessible,
  expectNoHorizontalOverflow,
} from './helpers.js';

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} public pages`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('landing page keeps its hierarchy, accessibility and layout bounds', async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto('/');

      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Turn your degree into a direction.');
      await expect(page.getByRole('link', { name: 'Create your account' }).first()).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Branches in the catalogue' })).toBeVisible();

      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
      expect(errors).toEqual([]);
    });

    test('login page exposes labelled fields, focus styles and accessible layout', async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto('/login');

      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to your plan.');
      await expect(page.getByLabel('Email address')).toBeVisible();
      await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
      expect(errors).toEqual([]);
    });
  });
}

test('keyboard users can reach the skip link first', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
});

test('protected routes redirect unauthenticated visitors to login', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to your plan.');
});

test('invalid login shows an accessible inline validation error', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText('Enter your email address.')).toBeVisible();
  await expect(page.getByText('Enter your password.')).toBeVisible();
  await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
  await expectNoHorizontalOverflow(page);
});
