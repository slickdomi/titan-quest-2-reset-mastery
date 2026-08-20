'use strict';
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

async function main() {
  const htmlPath = process.argv[2];
  const savePath = process.argv[3];
  const outPath = process.argv[4];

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

    // Drive the real <input type=file> with the actual save file, exactly
    // as a user clicking "choose file" would.
    const input = await page.$('#fileInput');
    await input.uploadFile(savePath);

    // Wait for parse to complete (status text changes away from empty).
    await page.waitForFunction(() => document.getElementById('status').textContent.length > 0);
    const afterParse = await page.evaluate(() => ({
      status: document.getElementById('status').textContent,
      statusClass: document.getElementById('status').className,
      masteries: Array.from(document.querySelectorAll('#masteries li')).map(li => li.textContent),
      resetDisabled: document.getElementById('resetBtn').disabled,
    }));
    console.log('AFTER PARSE:', JSON.stringify(afterParse, null, 2));

    if (afterParse.resetDisabled) {
      throw new Error('Reset button unexpectedly disabled after parse');
    }

    await page.click('#resetBtn');
    await page.waitForFunction(
      () => !document.getElementById('downloadBtn').disabled,
      { timeout: 5000 }
    );
    const afterReset = await page.evaluate(() => ({
      status: document.getElementById('status').textContent,
      statusClass: document.getElementById('status').className,
      masteries: Array.from(document.querySelectorAll('#masteries li')).map(li => li.textContent),
    }));
    console.log('AFTER RESET:', JSON.stringify(afterReset, null, 2));

    // Intercept the download by reading state.resultBytes directly from
    // the page instead of relying on the browser's download manager.
    const bytesArray = await page.evaluate(() => {
      return Array.from(window.__lastResultBytesForTest || []);
    });

    if (!bytesArray.length) {
      // app.js doesn't expose this by default; fetch via a manual click +
      // CDP download behavior instead.
      console.log('no test hook found, trying real download interception');
      const client = await page.createCDPSession();
      const downloadDir = path.dirname(outPath);
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
      await page.click('#downloadBtn');
      await new Promise((r) => setTimeout(r, 1500));
      console.log('files in download dir:', fs.readdirSync(downloadDir));
    } else {
      fs.writeFileSync(outPath, Buffer.from(bytesArray));
      console.log('wrote', outPath, bytesArray.length, 'bytes via test hook');
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
