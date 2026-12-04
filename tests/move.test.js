const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
let browser;
before(async () => {
  const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
});
after(async () => { if (browser) await browser.close(); });
async function open() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.clock.install({ time: new Date(2026, 11, 30, 12) });
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  return page;
}
const day = (p, n) => p.locator('.day').nth(n);
const task = (p, text) => p.locator('.task').filter({ has: p.getByText(text, { exact: true }) });
const names = (p, n = 0) => day(p, n).locator('.task-text').allTextContents();
async function add(p, n, text) {
  const input = day(p, n).locator('.add-form input');
  await input.fill(text); await input.press('Enter');
}
async function drag(p, from, to, targetFraction, hint) {
  const a = await from.boundingBox(), b = await to.boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 5, a.y + a.height / 2 + 5);
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * targetFraction, { steps: 8 });
  await p.mouse.move(b.x + b.width / 2 + 1, b.y + b.height * targetFraction);
  if (hint) {
    const deadline = Date.now() + 2000;
    while (!(await to.evaluate((el, cls) => el.classList.contains(cls), hint))) {
      if (Date.now() >= deadline) throw Error('Drop hint missing');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }
  await p.mouse.up();
}

test('кнопки меняют порядок, учитывают границы и сохраняют состояние', async () => {
  const p = await open();
  try {
    for (const text of ['одна', 'две', 'три']) await add(p, 0, text);
    await task(p, 'две').locator('input[type=checkbox]').check();
    assert.equal(await task(p, 'одна').getByRole('button', { name: /^Вверх:/ }).isDisabled(), true);
    assert.equal(await task(p, 'три').getByRole('button', { name: /^Вниз:/ }).isDisabled(), true);
    await task(p, 'две').getByRole('button', { name: /^Вверх:/ }).click();
    assert.deepEqual(await names(p), ['две', 'одна', 'три']);
    await task(p, 'две').getByRole('button', { name: /^Вниз:/ }).click();
    await task(p, 'две').getByRole('button', { name: /^Вниз:/ }).click();
    assert.deepEqual(await names(p), ['одна', 'три', 'две']);
    await p.reload();
    assert.deepEqual(await names(p), ['одна', 'три', 'две']);
    assert.equal(await task(p, 'две').locator('input[type=checkbox]').isChecked(), true);
  } finally { await p.close(); }
});

test('выбор даты: отмена, исходная дата и другая неделя', async () => {
  const p = await open();
  try {
    await add(p, 0, 'одна'); await add(p, 0, 'две'); await add(p, 0, 'три');
    await task(p, 'две').locator('input[type=checkbox]').check();
    await task(p, 'две').getByRole('button', { name: /^Перенести:/ }).click();
    await p.locator('#move-date').fill('2027-01-05');
    await p.locator('#cancel-move').click();
    assert.deepEqual(await names(p), ['одна', 'две', 'три']);
    await task(p, 'две').getByRole('button', { name: /^Перенести:/ }).click();
    await p.locator('#move-form button[type=submit]').click();
    assert.deepEqual(await names(p), ['одна', 'две', 'три']);
    await task(p, 'две').getByRole('button', { name: /^Перенести:/ }).click();
    await p.locator('#move-date').fill('2027-01-05');
    await p.locator('#move-form button[type=submit]').click();
    assert.deepEqual(await names(p), ['одна', 'три']);
    assert.match(await p.locator('#status').innerText(), /05\.01\.2027/);
    assert.match(await day(p, 0).getAttribute('aria-label'), /28\.12\.2026/);
    await p.reload();
    await p.locator('#next').click();
    assert.deepEqual(await names(p, 1), ['две']);
    assert.equal(await task(p, 'две').locator('input[type=checkbox]').isChecked(), true);
  } finally { await p.close(); }
});

test('перетаскивание: начало, середина, конец, исходное место и другой день', async () => {
  const p = await open();
  try {
    for (const text of ['одна', 'две', 'три', 'четыре']) await add(p, 0, text);
    await add(p, 1, 'другой день');
    await drag(p, task(p, 'три'), task(p, 'одна'), .2, 'drop-before');
    assert.deepEqual(await names(p), ['три', 'одна', 'две', 'четыре']);
    await drag(p, task(p, 'четыре'), task(p, 'одна'), .8, 'drop-after');
    assert.deepEqual(await names(p), ['три', 'одна', 'четыре', 'две']);
    await drag(p, task(p, 'три'), task(p, 'две'), .8, 'drop-after');
    assert.deepEqual(await names(p), ['одна', 'четыре', 'две', 'три']);
    await drag(p, task(p, 'четыре'), task(p, 'четыре'), .2, 'drop-before');
    assert.deepEqual(await names(p), ['одна', 'четыре', 'две', 'три']);
    await drag(p, task(p, 'четыре'), task(p, 'другой день'), .8, 'drop-before');
    assert.deepEqual(await names(p, 1), ['четыре', 'другой день']);
    await drag(p, task(p, 'две'), day(p, 1).locator('.tasks'), .95, 'drag-over');
    assert.deepEqual(await names(p, 1), ['четыре', 'другой день', 'две']);
    await p.reload();
    assert.deepEqual(await names(p), ['одна', 'три']);
    assert.deepEqual(await names(p, 1), ['четыре', 'другой день', 'две']);
  } finally { await p.close(); }
});
