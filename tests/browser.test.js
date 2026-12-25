// End-to-end check in a real browser: node tests/browser.test.js (needs Playwright).
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  page.setDefaultTimeout(6000);
  await page.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text;}}}));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(pathToFileURL(path.join(process.env.APK_WEB_ROOT || path.join(__dirname,"../web"),"index.html")).href);
  const type = async digits => { for (const d of digits) await page.click(`[data-key="${d}"]`); };
  const value = async () => (await page.textContent("#resultValue")).replace(/\s/g, "");
  const waitCount = n => page.waitForFunction(expected=>JSON.parse(localStorage.timeCalculator31History).length===expected,n);
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem("timeCalculator31History")).length);

  await type("22300715");
  assert.equal(await value(), "8小时45分");
  assert.equal(await page.locator("#resultDetail").count(),0);
  await page.click("#resultValue");
  assert.equal(await value(),"525分钟");
  await page.click("#resultValue");
  assert.equal(await value(),"8小时45分");
  await page.click("#saveButton");
  await page.click("#saveButton");
  await waitCount(1);
  assert.equal(await count(), 1, "saving twice keeps one record");

  await page.click('[data-view="time:shift"]');
  await page.click('[data-direction="forward"]');
  await type("0900");
  await type("8");
  await page.click('[data-field="2"]');
  await type("30");
  assert.equal(await value(), "17:30");
  await page.click("#chainButton");
  assert.equal(await value(), "02:00");
  await waitCount(2);
  await page.click("#clearButton",{delay:650});
  assert.equal(await value(),"--");
  assert.equal(await page.locator(".field.active").getAttribute("data-field"),"0");
  assert.deepEqual(await page.locator(".field output").allTextContents(),["––:––","0","0"]);
  assert.equal(await count(),2);
  await page.click('[data-view="time:diff"]');
  assert.equal(await value(),"8小时45分");

  await page.click('[data-view="date:diff"]');
  await type("2026022820260230");
  assert.match(await page.textContent("#resultCaption"), /无效/);
  assert.equal(await page.isDisabled("#copyButton"), true);
  await page.click('[data-view="date:shift"]');
  await type("20261224100");
  assert.equal(await value(), "2027年04月03日");
  await page.click("#copyButton");
  await waitCount(3);
  await page.waitForFunction(()=>window.copied?.includes("2027年04月03日"));

  await page.click("#openHistory");
  assert.equal(await page.locator(".record").count(), 3);
  const firstFace=page.locator(".record-face").first();
  const origin=await firstFace.boundingBox();
  const dragTo=dx=>page.mouse.move(origin.x+200+dx,origin.y+30);
  await dragTo(0);
  await page.mouse.down();
  for(const dx of [24,-8,-16,-17,-40,-160,-17,-16,-10,-1,0,18]){
    await dragTo(dx);
    const edge=await firstFace.evaluate(face=>{
      const right=face.closest(".record").getBoundingClientRect().right;
      return [face.getBoundingClientRect().right-right,face.nextElementSibling.getBoundingClientRect().left-right];
    });
    assert.ok(Math.abs(edge[0]-edge[1])<0.001,"delete action stays flush with the moving edge");
    if(dx>=-16)assert.equal(edge[1],0,"no delete strip while holding at rest");
    if(dx===-17)assert.equal(edge[0],-1);
    if(dx===-40)assert.equal(edge[0],-24);
  }
  await page.mouse.up();
  async function swipeFirst(){
    const box = await page.locator(".record-face").first().boundingBox();
    await page.mouse.move(box.x + 200, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 32, {steps: 6});
    await page.mouse.up();
    await page.waitForSelector(".record.open");
  }
  for(const dismiss of [
    ()=>page.mouse.click(195,650),
    ()=>page.locator(".record-main").first().click(),
    ()=>page.locator(".record-main").last().click()
  ]){
    await swipeFirst();
    await dismiss();
    assert.equal(await page.locator(".record.open").count(),0);
    assert.equal(await count(),3);
    await page.locator(".record-track").first().evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    assert.equal((await firstFace.boundingBox()).x,origin.x);
  }
  await swipeFirst();
  await page.locator(".record.open .record-delete").click();
  await waitCount(2);
  assert.equal(await count(), 2);
  await page.click("#toastUndo");
  await waitCount(3);
  assert.equal(await count(), 3);
  await page.locator(".record-main").last().click();
  assert.ok(await page.isVisible("#historyPage"));
  assert.equal(await value(),"2027年04月03日");
  await page.click("#clearAllHistory");
  await page.click("#confirmCancel");
  assert.equal(await count(), 3, "cancel keeps records");
  await page.click("#backButton");
  assert.equal(await value(),"2027年04月03日");
  await page.click('[data-view="time:diff"]');
  await page.click('[data-field="0"]');
  await page.click("#clearButton");
  assert.doesNotMatch(await page.textContent('[data-field="0"] output'), /\d/);
  assert.match(await page.textContent('[data-field="1"] output'), /07:15/);
  await page.click("#clearButton");
  assert.doesNotMatch(await page.textContent("#fields"), /\d/);
  await type("22300715");
  await page.click('[data-field="1"]');
  await page.click("#clearButton");
  assert.match(await page.textContent('[data-field="0"] output'), /22:30/);
  assert.doesNotMatch(await page.textContent('[data-field="1"] output'), /\d/);
  assert.equal(await value(), "--");
  await type("0715");
  assert.equal(await value(), "8小时45分");
  await page.click("#clearButton");
  await page.click("#clearButton");
  assert.doesNotMatch(await page.textContent("#fields"), /\d/);
  await type("930");
  assert.match(await page.textContent('[data-field="0"] output'), /09:30/);
  await page.click('[data-field="1"]');
  await page.click('[data-key="1"]');
  await page.click('[data-key="delete"]', {delay: 700});
  assert.doesNotMatch(await page.textContent('[data-field="1"] output'), /\d/);
  await page.click("#themeToggle");
  await page.reload();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("theme-light")), true);
  await page.emulateMedia({colorScheme:"dark"});
  await page.click("#themeToggle");
  await page.waitForSelector("html:not(.theme-light) #themeToggle .system");
  await page.reload();
  await page.waitForSelector("#themeToggle .system");
  await page.emulateMedia({colorScheme:"light"});
  await page.waitForSelector("html.theme-light #themeToggle .system");
  await page.emulateMedia({colorScheme:"dark"});
  await page.waitForSelector("html:not(.theme-light) #themeToggle .system");
  await page.click("#themeToggle");
  await page.emulateMedia({colorScheme:"light"});
  await page.waitForSelector("html:not(.theme-light) #themeToggle .moon");
  assert.equal(await count(), 3);
  const toggleSave=()=>page.click("#saveButton",{delay:450});
  await toggleSave();
  await page.reload();
  await page.waitForSelector("#saveButton.auto-save");
  await page.keyboard.type("12001230");
  await waitCount(4);
  await page.click("#resultValue");
  await page.click("#saveButton");
  await page.click('[data-view="time:shift"]');
  await page.keyboard.type("090012");
  await page.waitForFunction(()=>JSON.parse(localStorage.timeCalculator31History)[0]?.amountMinutes===720);
  assert.equal(await count(),5);
  await page.click("#chainButton");
  await waitCount(6);
  await page.click('[data-view="date:diff"]');
  await page.keyboard.type("2024022820240229");
  await waitCount(7);
  await page.click('[data-view="date:shift"]');
  await page.keyboard.type("20261224100");
  await page.waitForFunction(()=>JSON.parse(localStorage.timeCalculator31History)[0]?.amountDays===100);
  assert.equal(await count(),8);
  await toggleSave();
  await page.reload();
  await page.waitForSelector("#saveButton:not(.auto-save)");
  await page.keyboard.type("202601011");
  await page.click("#openHistory");
  assert.equal(await count(),8);
  await page.click("#backButton");
  await toggleSave();
  await waitCount(9);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("browser checks passed");
})().catch(error => { console.error(error); process.exit(1); });
