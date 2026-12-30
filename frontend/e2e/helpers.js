import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';

export const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

export const collectPageErrors = (page) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
};

export const expectNoHorizontalOverflow = async (page) => {
  const metrics = await page.evaluate(() => {
    const main = document.getElementById('main-scroll');
    const doc = document.documentElement;
    const body = document.body;
    return {
      documentWidth: Math.max(doc.scrollWidth, body.scrollWidth),
      viewportWidth: doc.clientWidth,
      mainScrollWidth: main ? main.scrollWidth : 0,
      mainClientWidth: main ? main.clientWidth : 0,
    };
  });

  expect(metrics.documentWidth, 'document should not scroll horizontally').toBeLessThanOrEqual(
    metrics.viewportWidth + 1
  );
  if (metrics.mainClientWidth > 0) {
    expect(metrics.mainScrollWidth, 'main content should not overflow horizontally').toBeLessThanOrEqual(
      metrics.mainClientWidth + 1
    );
  }
};

export const accessibilityViolations = async (page) => {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.slice(0, 4).map((node) => ({
      target: node.target.join(' '),
      summary: node.failureSummary,
    })),
  }));
};

export const expectAccessible = async (page) => {
  expect(await accessibilityViolations(page)).toEqual([]);
};
