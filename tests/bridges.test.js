"use strict";
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright");

(async()=>{
  const root=process.env.APK_WEB_ROOT||path.join(__dirname,"../web");
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try{
    const page=await browser.newPage({viewport:{width:412,height:684},isMobile:true,hasTouch:true});
    await page.context().setOffline(true);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.taps=0;
      window.AndroidHaptics={tap(){window.taps++}};
      window.AndroidTheme={isDark:()=>!!window.dark,setLight:light=>{window.light=light}};
      window.AndroidCopy={write(text){window.copied=text;return true}};
    });
    page.setDefaultTimeout(4500);
    await page.goto(pathToFileURL(path.join(root,"index.html")).href);
    const back=()=>page.evaluate(()=>window.androidBack());
    assert.equal(await back(),false);
    await page.tap("#themeToggle");
    assert.equal(await page.evaluate(()=>window.light),true);
    await page.tap("#themeToggle");
    await page.evaluate(()=>{window.dark=true;window.dispatchEvent(new Event("shijian-system-theme-change"))});
    assert.equal(await page.evaluate(()=>window.light),false);
    for(const d of "22300715")await page.tap('[data-key="'+d+'"]');
    assert.ok(await page.evaluate(()=>window.taps>=8));
    await page.tap("#copyButton");
    assert.match(await page.evaluate(()=>window.copied),/8小时45分/);
    await page.waitForFunction(()=>JSON.parse(localStorage.timeCalculator31History).length===1);
    await page.tap("#openHistory");
    const row=await page.locator(".record").boundingBox();
    const taps=()=>page.evaluate(()=>window.taps);
    const before=await taps();
    const drag=fraction=>page.mouse.move(row.x+row.width*(.96-fraction),row.y+30,{steps:4});
    await drag(0);
    await page.mouse.down();
    const threshold=.75+16/row.width;
    for(const [fraction,expected] of [[threshold-.01,0],[threshold+.01,1],[.9,1],[.68,2],[.5,2],[.85,3],[0,4]]){
      await drag(fraction);
      assert.equal(await taps(),before+expected,"one tap per threshold crossing");
    }
    await page.mouse.up();
    assert.equal(await taps(),before+4);
    await page.tap("#clearAllHistory");
    assert.equal(await back(),true);
    await page.waitForSelector("dialog",{state:"hidden"});
    assert.equal(await page.locator(".record").count(),1);
    assert.equal(await back(),true);
    assert.equal(await back(),false);
    for(const [width,height] of [[360,640],[393,740],[412,684],[390,844],[432,876]]){
      await page.setViewportSize({width,height});
      for(const mode of ["time:diff","time:shift","date:diff","date:shift"]){
        await page.locator('button[data-view="'+mode+'"]').evaluate(el=>el.click());
        const extra=await page.locator("#calculatorPage").evaluate(el=>el.scrollHeight-el.clientHeight);
        assert.ok(extra<2,mode+" "+width+"x"+height+" overflow "+extra);
      }
    }
    assert.deepEqual(errors,[]);
    console.log("PASS simulated Android bridges, offline local assets, back navigation and 20 phone layouts");
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
