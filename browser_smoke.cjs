"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");

async function main() {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
  try {
    const ctx = await browser.newContext({offline: true, viewport: {width: 1280, height: 840}});
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.stack || e.message));
    page.on("request", r => { if (/^https?:/.test(r.url())) errors.push("unexpected network: " + r.url()); });

    await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await page.evaluate(() => document.fonts.ready);

    assert.equal(await page.innerText("#mTotal"), "4");
    assert.equal(await page.innerText("#mPreserved"), "1");
    assert.ok((await page.locator("#swimlaneSvg circle, #swimlaneSvg rect, #swimlaneSvg polygon").count()) >= 8);

    // Filter FAULT
    await page.click('.filterBtn[data-filter="FAULT"]');
    assert.equal(await page.locator("#recordRows tr").count(), 1);
    await page.click('.filterBtn[data-filter="ALL"]');
    assert.equal(await page.locator("#recordRows tr").count(), 4);

    // Switch language & Web Audio toggle
    await page.click("#soundToggle");
    assert.equal(await page.getAttribute("#soundToggle", "aria-pressed"), "true");
    await page.click("#langToggle");
    assert.equal(await page.innerText("#soundToggle"), "Sound: On");

    // LocalSend Protocol v2 tab -> send to timeline
    await page.click("#tabProtocol");
    assert.match(await page.innerText("#protoResult"), /1\/2 files with valid metadata\.modified/);
    const sample = await page.inputValue("#protoInput");
    const epoch = {files:{a:{metadata:{modified:"1970-01-01T00:00:00.000Z"}}}};
    await page.fill("#protoInput", JSON.stringify(epoch));
    assert.equal(await page.innerText("#protoResult"), "");
    await page.click("#protoRun");
    assert.match(await page.innerText("#protoResult"), /^1\/1/);
    await page.click("#langToggle");
    assert.match(await page.innerText("#protoResult"), /有效的 metadata\.modified/);
    await page.click("#langToggle");
    await page.fill("#protoInput", "{");
    await page.click("#protoToTimeline");
    assert.equal(await page.isVisible("#protocolPanel"), true);
    assert.match(await page.innerText("#protoResult"), /Invalid request/);
    await page.fill("#protoInput", sample);
    await page.click("#protoToTimeline");
    assert.equal(await page.innerText("#mTotal"), "2");
    assert.match(await page.innerText("#recordRows"), /Request only/);
    assert.doesNotMatch(await page.innerText("#recordRows"), /0 drift|PRESERVED/);

    // Check responsive 390px zero horizontal overflow
    await page.setViewportSize({width: 390, height: 820});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `Horizontal overflow at 390px: ${overflow}`);

    assert.equal(await page.innerText("#sourceNote"), "");
    await page.click("#loadSample");
    await page.waitForFunction(() => document.querySelector("#sourceNote").textContent.includes("4"));
    const second = page.locator(".recordName").nth(1);
    await second.press("Enter");
    assert.equal(await second.getAttribute("aria-pressed"), "true");
    assert.equal(await second.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator("#recordRows tr").count(), 4);
    assert.ok(await page.locator("#swimlaneWrap").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.setViewportSize({width: 320, height: 844});
    const [add, html, json, clear] = await Promise.all(
      ["#pickFiles", "#exportHtml", "#exportJson", "#clearAll"].map(id => page.locator(id).boundingBox())
    );
    assert.ok([add, html, json, clear].every(r => r.height >= 44 && r.width >= 44));
    assert.ok(add.y < html.y && html.y === json.y && json.y === clear.y);
    assert.ok(clear.x > json.x + json.width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#clearAll");
    assert.equal(await page.innerText("#sourceNote"), "");
    assert.ok(await page.isDisabled("#exportHtml"));
    assert.deepEqual(errors, []);
    console.log("MtimeScope offline browser smoke checks OK (1280px & 390px, 0 network requests)");
  } finally {
    await browser.close();
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
