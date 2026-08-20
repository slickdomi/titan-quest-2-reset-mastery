'use strict';
// Drives the actual checkbox UI in a real browser: unchecks the first
// mastery (keep it), leaves the second checked (remove it), and verifies
// only the selected one is gone afterward.
const path = require('path');
const puppeteer = require('puppeteer-core');

async function main() {
  const htmlPath = process.argv[2];
  const savePath = process.argv[3];

  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    page.on('console', (msg) => console.log('[page]', msg.text()));
    page.on('pageerror', (err) => console.log('[pageerror]', err.message));

    await page.goto('file://' + path.resolve(htmlPath));

    const input = await page.$('#fileInput');
    await input.uploadFile(savePath);
    await page.waitForFunction(() => document.getElementById('status').textContent.length > 0);

    const beforeChecks = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#masteries input[type=checkbox]')).map(cb => cb.checked)
    );
    console.log('checkboxes present, all checked by default:', beforeChecks);
    if (beforeChecks.length !== 2 || !beforeChecks.every(Boolean)) {
      throw new Error('expected 2 checkboxes, both checked by default');
    }

    // Uncheck the first mastery (index 0) so it's kept; leave the second checked.
    await page.evaluate(() => {
      const cb = document.querySelector('#masteries input[data-index="0"]');
      cb.checked = false;
      cb.dispatchEvent(new Event('change'));
    });

    const resetDisabledAfterUncheck = await page.evaluate(() => document.getElementById('resetBtn').disabled);
    console.log('reset button still enabled with one still checked:', !resetDisabledAfterUncheck);
    if (resetDisabledAfterUncheck) throw new Error('reset button should stay enabled while one checkbox is still checked');

    await page.click('#resetBtn');
    await page.waitForFunction(() => !document.getElementById('downloadBtn').disabled, { timeout: 5000 });

    const after = await page.evaluate(() => ({
      status: document.getElementById('status').textContent,
      masteries: Array.from(document.querySelectorAll('#masteries li')).map(li => li.textContent),
    }));
    console.log('AFTER SELECTIVE REMOVAL:', JSON.stringify(after, null, 2));

    if (after.masteries.length !== 1) {
      throw new Error(`expected exactly 1 mastery remaining in the UI, got ${after.masteries.length}`);
    }
    if (!/rogue/i.test(after.masteries[0])) {
      throw new Error('expected the kept mastery to be the rogue one (the unchecked, first, entry)');
    }

    const bytesArray = await page.evaluate(() => Array.from(window.__lastResultBytesForTest || []));
    console.log('result bytes length:', bytesArray.length);
    console.log('SELECTIVE BROWSER TEST PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
