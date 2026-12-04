const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && fs.existsSync(p));
const row = (p, name) => p.locator('.task').filter({ has: p.getByText(name, { exact: true }) });
async function open(context) {
  const page = await context.newPage();
  await page.clock.install({ time: new Date(2026, 11, 30, 12) });
  await page.goto(file);
  return page;
}
async function add(page, title) {
  const input = page.locator('.day').first().locator('.add-form input');
  await input.fill(title); await input.press('Enter');
}

test('полный сценарий работы с задачами сохраняется после закрытия и повторного открытия', async () => {
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    let page = await open(context);
    await add(page, 'первая'); await add(page, 'вторая'); await add(page, 'третья');
    await row(page, 'первая').locator('[data-action=edit]').click();
    await page.getByLabel('Название задачи').fill('обновлённая');
    await page.getByLabel('Название задачи').press('Enter');
    await row(page, 'обновлённая').locator('[data-action=check]').check();
    await row(page, 'третья').locator('[data-action=up]').click();
    assert.deepEqual(await page.locator('.day').first().locator('.task-text').allTextContents(), ['обновлённая', 'третья', 'вторая']);
    await row(page, 'обновлённая').locator('[data-action=move]').click();
    await page.locator('#move-date').fill('2027-01-05');
    await page.locator('#move-form button[type=submit]').click();
    page.once('dialog', d => d.accept());
    await row(page, 'вторая').locator('[data-action=delete]').click();
    await page.locator('#next').click();
    assert.equal(await row(page, 'обновлённая').locator('[data-action=check]').isChecked(), true);
    await page.reload();
    assert.match(await page.locator('.day').first().getAttribute('aria-label'), /28\.12\.2026/);
    assert.deepEqual(await page.locator('.day').first().locator('.task-text').allTextContents(), ['третья']);
    await page.close();
    page = await open(context);
    assert.deepEqual(await page.locator('.day').first().locator('.task-text').allTextContents(), ['третья']);
    await page.locator('#next').click();
    assert.equal(await row(page, 'обновлённая').count(), 1);
    assert.equal(await row(page, 'обновлённая').locator('[data-action=check]').isChecked(), true);
    assert.equal(await row(page, 'вторая').count(), 0);
  } finally { await context.close(); await browser.close(); }
});
