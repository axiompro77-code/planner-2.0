const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const URL = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const KEY = 'moya-nedelya-tasks-v1';
let browser;
before(async () => {
  const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
});
after(async () => { if (browser) await browser.close(); });
async function open(init, arg) {
  const page = await browser.newPage();
  await page.clock.install({ time: new Date(2026, 11, 30, 12) });
  if (init) await page.addInitScript(init, arg);
  await page.goto(URL);
  return page;
}
async function add(page, text, byButton = false) {
  const form = page.locator('.day').first().locator('.add-form');
  await form.locator('input').fill(text);
  if (byButton) await form.locator('button').click(); else await form.locator('input').press('Enter');
}
const rows = page => page.locator('.day').first().locator('.task');
const names = page => rows(page).locator('.task-text').allTextContents();
async function edit(page, index = 0) { await rows(page).nth(index).getByRole('button', { name: /^Изменить:/ }).click(); }

test('создание, безопасный текст, отметка, удаление и сохранение порядка', async () => {
  const page = await open();
  try {
    await page.evaluate(() => localStorage.setItem('other-data', 'untouched'));
    await add(page, '   ');
    assert.equal(await rows(page).count(), 0);
    assert.equal(await page.locator('.day').first().locator('.add-form input').inputValue(), '   ');
    await add(page, '  <b>первая</b>  ');
    await add(page, 'вторая', true);
    assert.deepEqual(await names(page), ['<b>первая</b>', 'вторая']);
    assert.equal(await rows(page).first().locator('b').count(), 0);
    const input = page.locator('.day').first().locator('.add-form input');
    await input.fill('я'.repeat(310));
    assert.equal((await input.inputValue()).length, 300);
    await input.press('Enter');
    await rows(page).first().locator('input[type=checkbox]').check();
    await rows(page).first().locator('input[type=checkbox]').uncheck();
    await rows(page).first().locator('input[type=checkbox]').check();
    page.once('dialog', dialog => dialog.dismiss());
    await rows(page).nth(1).getByRole('button', { name: /^Удалить:/ }).click();
    assert.equal(await rows(page).count(), 3);
    page.once('dialog', dialog => dialog.accept());
    await rows(page).nth(2).getByRole('button', { name: /^Удалить:/ }).click();
    await page.locator('#next').click();
    await page.reload();
    assert.deepEqual(await names(page), ['<b>первая</b>', 'вторая']);
    assert.equal(await rows(page).first().locator('input[type=checkbox]').isChecked(), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('other-data')), 'untouched');
    await page.locator('#prev').click();
    await add(page, 'прошлая задача');
    await page.locator('#today').click();
    assert.deepEqual(await names(page), ['<b>первая</b>', 'вторая']);
    await page.reload();
    await page.locator('#prev').click();
    assert.deepEqual(await names(page), ['прошлая задача']);
  } finally { await page.close(); }
});

test('правка, проверка пустого названия и отмена при других действиях', async () => {
  const page = await open();
  try {
    await add(page, 'одна'); await add(page, 'две');
    await edit(page);
    await page.getByLabel('Название задачи').fill('   ');
    await page.getByLabel('Название задачи').press('Enter');
    assert.equal(await page.getByLabel('Название задачи').count(), 1);
    assert.equal(await page.locator('.edit-error').isVisible(), true);
    await page.getByLabel('Название задачи').fill('  изменена  ');
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    assert.deepEqual(await names(page), ['изменена', 'две']);
    await edit(page);
    await page.getByLabel('Название задачи').fill('отмена');
    await page.getByLabel('Название задачи').press('Escape');
    assert.deepEqual(await names(page), ['изменена', 'две']);
    await edit(page);
    await page.getByLabel('Название задачи').fill('отмена кнопкой');
    await page.getByRole('button', { name: 'Отменить редактирование' }).click();
    assert.deepEqual(await names(page), ['изменена', 'две']);
    await edit(page);
    await page.getByLabel('Название задачи').fill('не сохранять');
    await rows(page).nth(1).locator('input[type=checkbox]').check();
    assert.deepEqual(await names(page), ['изменена', 'две']);
    assert.equal(await rows(page).nth(1).locator('input[type=checkbox]').isChecked(), true);
    await edit(page);
    await page.getByLabel('Название задачи').fill('не сохранять');
    await page.locator('#next').click(); await page.locator('#today').click();
    assert.deepEqual(await names(page), ['изменена', 'две']);
    await edit(page);
    await page.getByLabel('Название задачи').fill('я'.repeat(310));
    assert.equal((await page.getByLabel('Название задачи').inputValue()).length, 300);
    await page.getByLabel('Название задачи').fill('через Enter');
    await page.getByLabel('Название задачи').press('Enter');
    await page.reload();
    assert.deepEqual(await names(page), ['через Enter', 'две']);
    assert.equal(await rows(page).nth(1).locator('input[type=checkbox]').isChecked(), true);
  } finally { await page.close(); }
});

test('повреждённые или недоступные данные не перезаписываются', async () => {
  for (const mode of ['invalid', 'read-error', 'wrong-shape']) {
    const page = await open(({ mode, key }) => {
      localStorage.setItem(key, mode === 'wrong-shape' ? '{}' : '{bad');
      localStorage.setItem('other-data', 'untouched');
      if (mode === 'read-error') {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function(k) { if (k === key) throw Error('read denied'); return get.call(this, k); };
      }
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) { if (k === key) window.writes = (window.writes || 0) + 1; return set.call(this, k, v); };
    }, { mode, key: KEY });
    try {
      assert.equal(await page.locator('#storage-warning').isVisible(), true);
      await add(page, 'новая');
      assert.equal(await rows(page).count(), 1);
      assert.equal(await page.evaluate(() => window.writes || 0), 0);
      assert.equal(await page.evaluate(() => localStorage.getItem('other-data')), 'untouched');
    } finally { await page.close(); }
  }
});

test('ошибка записи видна и не удаляет ранее сохранённые данные', async () => {
  const page = await open(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) { if (k === 'moya-nedelya-tasks-v1' && window.failWrites) throw Error('quota'); return set.call(this, k, v); };
  });
  try {
    await add(page, 'сохранена');
    await page.evaluate(() => { localStorage.setItem('other-data', 'untouched'); window.failWrites = true; });
    await add(page, 'не сохранена');
    assert.equal(await page.locator('#storage-warning').isVisible(), true);
    assert.deepEqual(await names(page), ['сохранена', 'не сохранена']);
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.deepEqual(saved.map(t => t.text), ['сохранена']);
    assert.equal(await page.evaluate(() => localStorage.getItem('other-data')), 'untouched');
    await page.evaluate(() => { window.failWrites = false; });
    await add(page, 'после восстановления');
    assert.equal(await page.locator('#storage-warning').isHidden(), true);
    await page.reload();
    assert.deepEqual(await names(page), ['сохранена', 'не сохранена', 'после восстановления']);
  } finally { await page.close(); }
});
