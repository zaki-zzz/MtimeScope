"use strict";
// Exercise the real CSS cascade as well as the Python declaration checks.
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");

async function main() {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || process.env.BYLINE_BROWSER || (process.platform === "win32" ? "msedge" : undefined)});
  try {
    const page = await browser.newPage({offline:true});
    await page.goto(pathToFileURL(path.join(__dirname,"index.html")).href);
    await page.keyboard.press("Tab");
    assert.ok(await page.evaluate(() => {
      const el = document.activeElement, css = getComputedStyle(el);
      return el.matches(":focus-visible") && css.outlineStyle !== "none" && parseFloat(css.outlineWidth) >= 2;
    }), "Keyboard focus needs a visible outline");
    for (const width of [1280,390]) {
      await page.setViewportSize({width,height: 800});
      const violations = await page.evaluate(() => {
        const bad = [], lime = "rgb(214, 235, 131)";
        for (const el of document.querySelectorAll("body,body *")) {
          if (!el.getClientRects().length) continue;
          const s = getComputedStyle(el), id = el.id || el.tagName + "." + el.className;
          if (el.matches(":lang(zh)") && parseFloat(s.letterSpacing) < 0) bad.push([id, "tracking"]);
          let ancestor = el;
          while (ancestor && getComputedStyle(ancestor).backgroundColor === "rgba(0, 0, 0, 0)") ancestor = ancestor.parentElement;
          const bg = ancestor ? getComputedStyle(ancestor).backgroundColor : "rgb(255, 255, 255)";
          const light = bg.match(/\d+/g)?.slice(0,3).every(x=>Number(x)>190);
          if (light && [s.color,s.stroke,s.fill].includes(lime)) bad.push([id, "lime on light"]);
          for (const edge of ["Top","Left","Right","Bottom"]) {
            if (light && parseFloat(s["border"+edge+"Width"]) && s["border"+edge+"Color"] === lime) bad.push([id, "lime border"]);
          }
        }
        return bad;
      });
      assert.deepEqual(violations, []);
    }
    console.log("Rendered contrast, CJK tracking and keyboard focus OK");
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e); process.exitCode=1;});
