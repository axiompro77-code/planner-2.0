const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');

const chromePaths = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);
let browser;
before(async () => {
  const executablePath = chromePaths.find(p => fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
});
after(async () => { if (browser) await browser.close(); });

async function openPlanner(width = 1400) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.clock.install({ time: new Date(2026, 11, 30, 12) });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  return { page, errors };
}
async function dates(page) {
  return page.locator('.day').evaluateAll(days => days.map(day => day.getAttribute('aria-label')));
}

test('локальная неделя, навигация, границы года и возврат после обновления', async () => {
  const { page, errors } = await openPlanner();
  try {
    assert.deepEqual(await dates(page), [
      'понедельник, 28.12.2026', 'вторник, 29.12.2026', 'среда, 30.12.2026',
      'четверг, 31.12.2026', 'пятница, 01.01.2027', 'суббота, 02.01.2027', 'воскресенье, 03.01.2027'
    ]);
    assert.match(await page.locator('#week-title').innerText(), /2026.*2027/);
    assert.equal(await page.locator('.day.current').getAttribute('aria-label'), 'среда, 30.12.2026');
    await page.locator('#next').click();
    assert.equal((await dates(page))[0], 'понедельник, 04.01.2027');
    assert.equal(await page.locator('.day.current').count(), 0);
    await page.locator('#prev').click();
    await page.locator('#prev').click();
    assert.equal((await dates(page))[0], 'понедельник, 21.12.2026');
    await page.locator('#today').click();
    assert.equal((await dates(page))[0], 'понедельник, 28.12.2026');
    await page.locator('#next').click();
    await page.reload();
    assert.equal((await dates(page))[0], 'понедельник, 28.12.2026');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('после возвращения во вкладку дата обновляется без переключения недели', async () => {
  const { page } = await openPlanner();
  try {
    await page.clock.setFixedTime(new Date(2026, 11, 31, 12));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await page.locator('.day.current').getAttribute('aria-label'), 'четверг, 31.12.2026');
    await page.locator('#next').click();
    await page.clock.setFixedTime(new Date(2027, 0, 4, 12));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal((await dates(page))[0], 'понедельник, 04.01.2027');
    assert.equal(await page.locator('.day.current').getAttribute('aria-label'), 'понедельник, 04.01.2027');
    await page.clock.setFixedTime(new Date(2027, 0, 11, 12));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal((await dates(page))[0], 'понедельник, 04.01.2027');
    assert.equal(await page.locator('.day.current').count(), 0);
    await page.locator('#today').click();
    assert.equal((await dates(page))[0], 'понедельник, 11.01.2027');
  } finally { await page.close(); }
});

test('семь дней остаются в одном ряду и прокручиваются в узком окне', async () => {
  for (const width of [1600, 375]) {
    const { page } = await openPlanner(width);
    try {
      const layout = await page.evaluate(() => {
        const scroll = document.querySelector('.scroll');
        const days = [...document.querySelectorAll('.day')].map(day => {
          const box = day.getBoundingClientRect();
          return { top: box.top, left: box.left, width: box.width };
        });
        const before = scroll.scrollLeft;
        scroll.scrollLeft = scroll.scrollWidth;
        return { days, before, after: scroll.scrollLeft, scrollWidth: scroll.scrollWidth, clientWidth: scroll.clientWidth,
          background: getComputedStyle(document.querySelector('.day')).backgroundColor };
      });
      assert.equal(layout.days.length, 7);
      assert.ok(layout.days.every(d => d.top === layout.days[0].top && Math.abs(d.width - layout.days[0].width) < 1));
      assert.ok(layout.days.every((d, i) => i === 0 || d.left > layout.days[i - 1].left));
      assert.notEqual(layout.background, 'rgba(0, 0, 0, 0)');
      if (width === 375) {
        assert.ok(layout.scrollWidth > layout.clientWidth);
        assert.ok(layout.after > layout.before);
      }
    } finally { await page.close(); }
  }
});
