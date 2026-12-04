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
async function open(width = 1400) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.clock.install({ time: new Date(2026, 11, 30, 12) });
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  return page;
}
const row = (p, name) => p.locator('.task').filter({ has: p.getByText(name, { exact: true }) });
async function add(p, text) {
  const field = p.locator('.add-form input').first();
  await field.focus(); await p.keyboard.type(text); await p.keyboard.press('Enter');
}

test('основные операции доступны с клавиатуры и не теряют фокус', async () => {
  const p = await open();
  try {
    await add(p, 'первая'); await add(p, 'вторая');
    const check = row(p, 'первая').locator('[data-action=check]');
    await check.focus(); await p.keyboard.press('Space');
    assert.equal(await row(p, 'первая').locator('[data-action=check]').isChecked(), true);
    assert.equal(await row(p, 'первая').locator('[data-action=check]').evaluate(el => el === document.activeElement), true);
    await row(p, 'первая').locator('[data-action=edit]').focus(); await p.keyboard.press('Enter');
    assert.equal(await p.getByLabel('Название задачи').evaluate(el => el === document.activeElement), true);
    await p.getByLabel('Название задачи').fill('изменена');
    await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
    assert.equal(await row(p, 'изменена').locator('[data-action=edit]').evaluate(el => el === document.activeElement), true);
    await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
    assert.equal(await row(p, 'изменена').locator('[data-action=edit]').evaluate(el => el === document.activeElement), true);
    await row(p, 'изменена').locator('[data-action=down]').focus(); await p.keyboard.press('Enter');
    assert.deepEqual(await p.locator('.day').first().locator('.task-text').allTextContents(), ['вторая', 'изменена']);
    assert.equal(await row(p, 'изменена').locator('[data-action=up]').evaluate(el => el === document.activeElement), true);
    await row(p, 'изменена').locator('[data-action=move]').focus(); await p.keyboard.press('Enter');
    assert.equal(await p.locator('#move-date').evaluate(el => el === document.activeElement), true);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('#move-dialog').open);
    assert.equal(await row(p, 'изменена').locator('[data-action=move]').evaluate(el => el === document.activeElement), true);
    await p.keyboard.press('Enter'); await p.locator('#move-date').fill('2026-12-29');
    await p.locator('#move-form button[type=submit]').focus(); await p.keyboard.press('Enter');
    assert.equal(await row(p, 'изменена').locator('[data-action=move]').evaluate(el => el === document.activeElement), true);
    await row(p, 'изменена').locator('[data-action=delete]').focus();
    p.once('dialog', d => d.accept()); await p.keyboard.press('Enter');
    assert.equal(await row(p, 'изменена').count(), 0);
    assert.equal(await p.locator('.day').nth(1).locator('.add-form input').evaluate(el => el === document.activeElement), true);
  } finally { await p.close(); }
});

test('узкий экран: все дни в одном ряду, длинные задачи и рост по содержимому', async () => {
  const p = await open(375);
  try {
    for (let n = 0; n < 8; n++) await add(p, `Длинная задача ${n} ${'длинноеслово'.repeat(4)}`);
    const metrics = await p.evaluate(() => {
      const container = document.querySelector('.scroll');
      const days = [...document.querySelectorAll('.day')];
      const list = days[0].querySelector('.tasks');
      const taskText = [...days[0].querySelectorAll('.task-text')];
      const buttons = [...days[0].querySelectorAll('.task-actions button')];
      return { positions: days.map(d => d.getBoundingClientRect().top),
        pageHeight: document.documentElement.scrollHeight, viewportHeight: innerHeight,
        containerWidth: container.clientWidth, contentWidth: container.scrollWidth,
        listOverflow: getComputedStyle(list).overflowY, listHeight: list.clientHeight, listContent: list.scrollHeight,
        textFits: taskText.every(el => el.scrollWidth <= el.clientWidth),
        buttonsFit: buttons.every(el => el.getBoundingClientRect().width >= 44 && el.getBoundingClientRect().height >= 44),
        dayHeight: days[0].getBoundingClientRect().height };
    });
    assert.ok(metrics.positions.every(top => top === metrics.positions[0]));
    assert.ok(metrics.contentWidth > metrics.containerWidth);
    assert.ok(metrics.pageHeight > metrics.viewportHeight && metrics.dayHeight > 900);
    assert.ok(metrics.listHeight >= metrics.listContent && !['auto', 'scroll', 'hidden'].includes(metrics.listOverflow));
    assert.equal(metrics.textFits, true);
    assert.equal(metrics.buttonsFit, true);
  } finally { await p.close(); }
});

test('на телефоне виден один день, можно пролистать неделю и добавить задачу', async () => {
  for (const width of [320, 375, 430]) {
    const p = await open(width);
    try {
      const state = await p.evaluate(() => {
        const scroll = document.querySelector('.scroll');
        const days = [...document.querySelectorAll('.day')];
        return { width: scroll.clientWidth, dayWidth: days[0].getBoundingClientRect().width,
          snap: getComputedStyle(scroll).scrollSnapType, start: days.map(d => d.offsetLeft) };
      });
      assert.ok(Math.abs(state.width - state.dayWidth) < 1);
      assert.match(state.snap, /x mandatory/);
      for (let i = 0; i < 7; i++) {
        const current = await p.evaluate(i => {
          const scroll = document.querySelector('.scroll');
          const day = document.querySelectorAll('.day')[i];
          scroll.scrollLeft = day.offsetLeft - document.querySelector('.week').offsetLeft;
          const container = scroll.getBoundingClientRect(), box = day.getBoundingClientRect();
          return { left: box.left - container.left, right: box.right - container.right };
        }, i);
        assert.ok(Math.abs(current.left) < 2 && Math.abs(current.right) < 2);
      }
      await p.evaluate(() => {
        const scroll = document.querySelector('.scroll'), day = document.querySelectorAll('.day')[2];
        scroll.scrollLeft = day.offsetLeft - document.querySelector('.week').offsetLeft;
      });
      const input = p.locator('.day').nth(2).locator('.add-form input');
      await input.fill('Пример задачи'); await input.press('Enter');
      assert.equal(await p.locator('.day').nth(2).locator('.task-text').innerText(), 'Пример задачи');
      const offset = await p.evaluate(() => {
        const scroll = document.querySelector('.scroll').getBoundingClientRect();
        const day = document.querySelectorAll('.day')[2].getBoundingClientRect();
        return day.left - scroll.left;
      });
      assert.ok(Math.abs(offset) < 2);
    } finally { await p.close(); }
  }
});
