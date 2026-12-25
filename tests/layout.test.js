"use strict";
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {pathToFileURL} = require("node:url");
const path = require("node:path");
(async()=>{
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try {
    const page = await browser.newPage({isMobile:true,hasTouch:true});
    const root = process.env.APK_WEB_ROOT || path.join(__dirname,"../web");
    await page.goto(pathToFileURL(path.join(root,"index.html")).href);
    for(const [width,height] of [[320,568],[360,627],[360,640],[375,667],[412,684],[412,720],[412,721],[393,740],[412,795],[412,796],[412,835],[412,836],[390,844],[432,876],[440,956]]){
      await page.setViewportSize({width,height});
      const sizes = await page.evaluate(()=>{
        const panel = document.querySelector("#calculatorPage");
        return [...panel.querySelectorAll("button[data-view]")].map(tab=>{
          tab.click();
          const keys = [...document.querySelectorAll("#keypad button")].map(k=>k.getBoundingClientRect());
          const first = keys[0];
          const fields = panel.querySelector(".fields").getBoundingClientRect();
          const pitch = (fields.width-first.width)/3;
          const edgeError = Math.max(...keys.map((key,i)=>Math.abs(key.left-fields.left-(i%4)*pitch)));
          const visible = [".result",".ruler",".accessory",".fields"]
            .map(selector=>panel.querySelector(selector).getBoundingClientRect())
            .filter(rect=>rect.height>0);
          const gaps = visible.slice(1).map((rect,i)=>rect.top-visible[i].bottom);
          return {mode:tab.dataset.view, gaps, edgeError, count:keys.length, size:first.width,
            extra:Math.max(panel.scrollHeight-panel.clientHeight,panel.scrollWidth-panel.clientWidth),
            gapX:keys[1].left-first.right, gapY:keys[4].top-first.bottom,
            centerError:Math.abs(first.left+keys[3].right-innerWidth),
            bottom:innerHeight-keys[15].bottom};
        });
      });
      assert.equal(sizes.length,4);
      for(const s of sizes){
        const expected = 1 + Number(s.mode.startsWith("time")) + Number(s.mode.endsWith("shift"));
        assert.equal(s.gaps.length,expected);
        assert.ok(s.gaps.every(gap=>gap>=1 && gap<=18),JSON.stringify(s));
        assert.ok(Math.abs(s.bottom-sizes[0].bottom)<1);
        if(width===360 && height===627) assert.ok(s.size>=72 && s.gapX<=15 && s.gapY>=9);
        assert.ok(s.count===16 && s.size>=48 && s.extra<=1 && s.bottom>=10 &&
          s.edgeError<0.1 && s.gapX>=s.gapY-0.1 && s.gapY>=5.9 && s.centerError<1 && s.gapX>=5.9,JSON.stringify({width,height,...s}));
      }
      console.log(width,height,"4 modes OK",sizes[0]);
    }
  } finally {await browser.close()}
})();
