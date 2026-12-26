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

  await type("2230");
  const firstDigit=await page.locator('[data-field="0"] .digit').first().elementHandle();
  await type("0715");
  assert.ok(await firstDigit.evaluate(node=>node.isConnected),"typing in the second field preserves the first field");
  assert.equal(await value(), "8小时45分");
  assert.equal(await page.locator("#resultDetail").count(),0);
  await page.click("#resultValue");
  assert.equal(await value(),"525分钟");
  assert.ok(await firstDigit.evaluate(node=>node.isConnected),"switching units preserves the input views");
  await firstDigit.dispose();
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
  async function undoFirst(){
    const neighbor=await firstFace.elementHandle();
    await page.click("#toastUndo");
    await waitCount(3);
    await page.waitForSelector(".record:nth-of-type(3)");
    assert.ok(await neighbor.evaluate(el=>el.isConnected),"undo preserves neighboring cards");
    await firstFace.evaluate(async face=>{
      const row=face.closest(".record");
      await Promise.all(row.getAnimations({subtree:true}).map(a=>a.finished));
    });
    assert.deepEqual(await firstFace.boundingBox(),origin);
  }
  const dragTo=dx=>page.mouse.move(origin.x+200+dx,origin.y+30);
  // Replay the same short gesture at different speeds, independent of test host FPS.
  const peaks=[];
  for(const elapsed of [72,36,18,9]){
    await dragTo(0);
    await firstFace.evaluate((face,elapsed)=>{
      const row=face.closest(".record");
      for(const [type,time] of [["pointerdown",0],["pointermove",elapsed],["pointerup",elapsed+1]]){
        row.addEventListener(type,event=>Object.defineProperty(event,"timeStamp",{value:time}),{capture:true,once:true});
      }
    },elapsed);
    await page.mouse.down();
    await dragTo(-120);
    await page.mouse.up();
    const flick=await firstFace.evaluate(face=>{
      const track=face.parentElement;
      const [anim]=track.getAnimations();
      anim.pause();
      const duration=anim.effect.getTiming().duration;
      const positions=Array.from({length:101},(_,i)=>{
        const ms=duration*i/100;
        anim.currentTime=ms;
        return track.parentElement.getBoundingClientRect().left-track.getBoundingClientRect().left;
      });
      anim.finish();
      return {positions,duration};
    });
    assert.ok(flick.positions[0]<55);
    for(let i=1;i<flick.positions.length;i++){
      assert.ok(Math.abs(flick.positions[i]-flick.positions[i-1])<=.85*flick.duration/100+.02);
    }
    assert.equal(flick.positions.at(-1),84);
    peaks.push(Math.max(...flick.positions));
    await page.mouse.click(195,650);
    await firstFace.evaluate(face=>Promise.all(face.parentElement.getAnimations().map(a=>a.finished)));
  }
  assert.ok(peaks[0]<98&&peaks[1]>peaks[0]&&peaks[2]>=peaks[1]&&peaks[3]<130,JSON.stringify(peaks));
  await dragTo(0);
  await page.mouse.down();
  await page.waitForTimeout(230);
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
    if(dx===-160)assert.equal(edge[0],-144,"fast drag follows the finger immediately");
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
  // Use coordinates: locator.click() would wait for the button to stop moving.
  for(const clicks of [1,3]){
    await dragTo(0);
    await page.mouse.down();
    await dragTo(-128);
    await page.mouse.up();
    const button=page.locator(".record.open .record-delete");
    await page.waitForFunction(()=>document.querySelector(".record.open .record-delete").getBoundingClientRect().left
      <document.querySelector(".record.open").getBoundingClientRect().right-45);
    await button.evaluate(el=>el.addEventListener("pointerdown",()=>{
      window.pressedWhileMoving=el.parentElement.getAnimations().some(a=>a.playState==="running");
    },{once:true}));
    await page.mouse.click(origin.x+origin.width-42,origin.y+30,{clickCount:clicks});
    assert.ok(await page.evaluate(()=>window.pressedWhileMoving));
    assert.equal(await page.locator(".record.deleting").count(),1);
    await waitCount(2);
    await undoFirst();
  }
  // Releasing at different distances should follow the same normalized return path.
  for(const distance of [145,180,245]){
    await dragTo(95);
    await page.mouse.down();
    await dragTo(95-distance);
    await page.waitForFunction(x=>document.querySelector(".record-face").getBoundingClientRect().x<x+1,origin.x-distance+16);
    await page.waitForTimeout(240); // release at rest, with negligible residual velocity
    await page.mouse.up();
    const samples=await firstFace.evaluate(face=>{
      const [anim]=face.parentElement.getAnimations();
      anim.pause();
      function remaining(ms){
        anim.currentTime=ms;
        return face.closest(".record").getBoundingClientRect().left-face.getBoundingClientRect().left-84;
      }
      const initial=remaining(0);
      const progress=[50,100,200,300,500,750].map(ms=>1-remaining(ms)/initial);
      let previous=initial;
      for(let ms=10;ms<=750;ms+=10){
        const current=remaining(ms);
        if(Math.abs(current-previous)>8.51)throw Error("release speed exceeded 850 px/s");
        previous=current;
      }
      anim.finish();
      return progress;
    });
    [.143,.372,.722,.891,.986,1].forEach((value,i)=>assert.ok(Math.abs(samples[i]-value)<.015,JSON.stringify(samples)));
    await page.mouse.click(195,650);
    await firstFace.evaluate(face=>Promise.all(face.parentElement.getAnimations().map(a=>a.finished)));
  }
  // Sample tap dismissal during opening, after settling and during a long rebound.
  for(const distance of [78,140,220]){
    await dragTo(80);
    await page.mouse.down();
    await dragTo(80-distance);
    if(distance===220)await page.waitForFunction(x=>document.querySelector(".record-face").getBoundingClientRect().x<x-160,origin.x);
    await page.mouse.up();
    const track=page.locator(".record-track").first();
    if(distance===140)await track.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    await page.mouse.click(195,650);
    const sample=await track.evaluate(el=>{
      const [anim]=el.getAnimations();
      anim.pause();
      const position=ms=>{
        anim.currentTime=ms;
        return el.parentElement.getBoundingClientRect().left-el.getBoundingClientRect().left;
      };
      const start=position(0);
      const result=[anim.effect.getTiming().duration,1-position(130)/start,1-position(280)/start];
      anim.finish();
      return result;
    });
    if(distance===140){
      assert.equal(sample[0],500);
      assert.ok(Math.abs(sample[1]-.50)<.04&&Math.abs(sample[2]-.875)<.04,JSON.stringify(sample));
    }else assert.ok(sample[2]>sample[1],"interrupted motion returns toward closed");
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
  await dragTo(110);
  await page.mouse.down();
  await dragTo(-180);
  assert.equal(await page.locator(".record-delete").first().getAttribute("aria-label"),"松手删除");
  await dragTo(90);
  await page.mouse.up();
  await firstFace.evaluate(el=>Promise.all(el.parentElement.getAnimations().map(a=>a.finished)));
  assert.equal(await count(),3,"pulling back before release cancels deletion");
  assert.equal(await page.locator(".record.open").count(),0);
  for(const alreadyOpen of [false,true]){
    if(alreadyOpen){
      await swipeFirst();
      await firstFace.evaluate(el=>Promise.all(el.parentElement.getAnimations().map(a=>a.finished)));
    }
    const startX=origin.x+(alreadyOpen?245:310);
    const move=x=>page.mouse.move(x,origin.y+30);
    await move(startX);
    await page.mouse.down();
    const button=page.locator(".record-delete").first();
    await move(startX-(alreadyOpen?140:230));
    assert.equal(await button.getAttribute("aria-label"),"删除","a moderate swipe should only reveal the button");
    const appearance=()=>button.evaluate(el=>{
      const box=el.getBoundingClientRect();
      const label=Array.from(el.children).find(span=>span.textContent===el.getAttribute("aria-label"));
      const rect=label.getBoundingClientRect();
      return [getComputedStyle(el).backgroundColor,rect.x-box.x,rect.y-box.y,rect.width,rect.height];
    });
    const normal=await appearance();
    await move(origin.x+20);
    assert.equal(await button.getAttribute("aria-label"),"松手删除");
    assert.deepEqual(await appearance(),normal,"threshold keeps the same background and label position");
    await move(startX-42);
    assert.equal(await button.getAttribute("aria-label"),"删除");
    assert.equal(await count(),3);
    await move(origin.x+20);
    await page.mouse.up();
    await waitCount(2);
    await undoFirst();
  }
  await swipeFirst();
  const settleRow=()=>firstFace.evaluate(el=>Promise.all(el.parentElement.getAnimations().map(a=>a.finished)));
  // Catch a rebound, hold it still, then reverse without jumping to a snap point.
  await settleRow();
  await dragTo(18);
  await page.mouse.down();
  await page.waitForTimeout(230);
  await firstFace.evaluate(face=>{
    face.closest(".record").addEventListener("pointermove",()=>{
      window.firstRevealStep=face.closest(".record").getBoundingClientRect().x-face.getBoundingClientRect().x;
    },{once:true});
  });
  await dragTo(-122);
  const step=await page.evaluate(()=>window.firstRevealStep);
  assert.equal(step,84+140-8,"an open row tracks a sudden movement without lag");
  await page.mouse.up();
  await dragTo(-130);
  await page.mouse.down();
  const caught=(await firstFace.boundingBox()).x;
  assert.ok(caught<origin.x-86);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  assert.ok(Math.abs((await firstFace.boundingBox()).x-caught)<1);
  await dragTo(-95);
  assert.ok(Math.abs((await firstFace.boundingBox()).x-caught-32)<1);
  await dragTo(115);
  await page.mouse.up();
  await settleRow();
  assert.equal(await count(),3);
  await swipeFirst();
  const dragButton=async dx=>{
    await settleRow();
    const box=await page.locator(".record.open .record-delete").boundingBox();
    await page.mouse.move(box.x+12,box.y+30);
    await page.mouse.down();
    await page.mouse.move(box.x+12+dx,box.y+30,{steps:8});
    await page.mouse.up();
  };
  await dragButton(-100);
  await settleRow();
  assert.equal(await count(),3,"dragging the delete button must not click it");
  await dragButton(70);
  await settleRow();
  assert.equal(await page.locator(".record.open").count(),0);
  assert.equal(await count(),3);
  await swipeFirst();
  await settleRow();
  const touch=await page.context().newCDPSession(page);
  const red=await page.locator(".record.open .record-delete").boundingBox();
  assert.equal(red.width,84,"only the visible action should receive focus");
  const scrollOffset=await page.locator(".record.open .record-delete").evaluate(button=>{
    button.focus();
    button.scrollIntoView({inline:"center",block:"nearest"});
    button.blur();
    return button.closest(".record").scrollLeft;
  });
  assert.equal(scrollOffset,0,"focusing delete must not scroll the card horizontally");
  const touchAt=(type,dx)=>touch.send("Input.dispatchTouchEvent",{
    type,touchPoints:type==="touchEnd"?[]:[{x:red.x+42+dx,y:red.y+30}]
  });
  await touchAt("touchStart",0);
  for(const dx of [-30,-70,-120,-170,-230])await touchAt("touchMove",dx);
  await page.waitForSelector('.record.open .record-delete[aria-label="松手删除"]');
  await touch.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
  await settleRow();
  assert.equal(await count(),3,"system cancellation must not delete an armed record");
  assert.equal(await page.locator(".record.open .record-delete").getAttribute("aria-label"),"删除");
  await touchAt("touchStart",0);
  for(const dx of [-30,-70,-120,-170,-230])await touchAt("touchMove",dx);
  await touchAt("touchEnd");
  await touch.detach();
  const second=await page.locator(".record-face").nth(1).boundingBox();
  await page.mouse.move(second.x+210,second.y+30);
  await page.mouse.down();
  await page.mouse.move(second.x+110,second.y+30);
  await waitCount(2);
  await page.mouse.move(second.x+80,second.y+30);
  await page.mouse.up();
  assert.equal(await page.locator(".record.open").count(),1,"next drag survives the preceding deletion");
  await undoFirst();
  await swipeFirst();
  await page.locator(".record.open .record-delete").click();
  const fading=await page.locator(".record.deleting").evaluate(row=>{
    const animations=row.getAnimations({subtree:true});
    const fold=animations.find(a=>a.effect.target===row);
    const fade=animations.find(a=>a.effect.target.matches(".record-delete")&&
      a.effect.getKeyframes().some(frame=>frame.opacity!==undefined));
    return fade?.effect.getComputedTiming().endTime<=fold?.effect.getTiming().delay;
  });
  assert.ok(fading,"red background must disappear before the row folds");
  await waitCount(2);
  assert.equal(await count(), 2);
  await undoFirst();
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
  await page.waitForTimeout(500);
  assert.equal(await count(),3,"no immediate auto-save");
  await waitCount(4);
  await page.click("#resultValue");
  await page.click("#saveButton");
  await page.click('[data-view="time:shift"]');
  await page.keyboard.type("09001");
  await page.waitForTimeout(1400);
  await page.keyboard.type("2");
  await page.waitForTimeout(800);
  assert.equal(await count(),4,"editing restarts the auto-save delay");
  await page.waitForFunction(()=>JSON.parse(localStorage.timeCalculator31History)[0]?.amountMinutes===720);
  assert.equal(await count(),5);
  await page.click("#chainButton");
  await waitCount(6);
  await page.click('[data-view="date:diff"]');
  await page.keyboard.type("2024022820240229");
  await page.click("#openHistory");
  await page.waitForFunction(()=>document.querySelectorAll(".record").length===7,null,{timeout:1500});
  await page.click("#backButton");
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
