import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { makePdf } from '../tests/pdf-fixture.js';

let errors: string[];
let outside: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  outside = [];
  page.on('request', (r) => /^https?:/.test(r.url()) && new URL(r.url()).hostname !== 'localhost' && new URL(r.url()).hostname !== '127.0.0.1' && outside.push(r.url()));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
});
test.afterEach(() => {
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('example: results, source passage, review and export', async ({ page }) => {
  await page.getByRole('button', { name: 'Load fictional example' }).click();
  await expect(page.locator('#summary')).toContainText('3 found');
  await expect(page.locator('#summary')).toContainText('1 not found');
  await expect(page.locator('#coverage')).toContainText('not examined');
  await page.locator('mark', { hasText: 'single supplier' }).click();
  await expect(page.locator('#passage')).toContainText('should not depend');
  await page.locator('#findings li', { hasText: 'single supplier' }).getByRole('button', { name: 'Needs fix' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /\.md/ }).click()]);
  expect(readFileSync(await file.path(), 'utf8')).toContain('Needs fix');
  if (process.env.SCREENSHOTS) await page.screenshot({ path: 'docs/screenshot-results.png', fullPage: true });
});

test('uploads a PDF, uses the worker and rejects a bad file', async ({ page }) => {
  await page.locator('#files').setInputFiles({ name: 'r.pdf', mimeType: 'application/pdf', buffer: Buffer.from(makePdf(['Exports reached 42 percent of output'])) });
  await expect(page.locator('#sources')).toContainText('r.pdf');
  await page.locator('#draft').fill('Exports reached 42% of output. <img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Check draft' }).click();
  await expect(page.locator('#summary')).toContainText('1 found');
  await expect(page.locator('#marked img')).toHaveCount(0);
  await page.locator('#files').setInputFiles({ name: 'bad.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.locator('#message')).toContainText('unsupported type');
});

test('validates empty input and works on a phone', async ({ page }) => {
  await page.getByRole('button', { name: 'Check draft' }).click();
  await expect(page.locator('#message')).toContainText('Paste a draft first');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole('button', { name: 'Load fictional example' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
