"use strict";
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const fs=require("node:fs"),http=require("node:http"),path=require("node:path");
const root=process.env.APK_WEB_ROOT || path.join(__dirname,"../web");
const mime={html:"text/html",js:"text/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png",svg:"image/svg+xml"};
const server=http.createServer((req,res)=>{
  const name=req.url==="/"?"index.html":req.url.slice(1);
  if(!/^(index\.html|sw\.js|manifest\.webmanifest|(?:js|css|assets\/icons)\/[\w.-]+)$/.test(name)){
    return res.writeHead(404).end();
  }
  fs.readFile(path.join(root,name),(error,content)=>{
    if(error)return res.writeHead(404).end();
    res.setHeader("Content-Type",mime[name.split(".").pop()]);
    res.end(content);
  });
});

async function exercise(browser,url){
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},timezoneId:"Pacific/Apia"});
  const errors=[];
  const a=await context.newPage(),b=await context.newPage();
  for(const page of [a,b]){
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text;}}}));
    await page.goto(url);
  }
  const count=n=>a.waitForFunction(expected=>JSON.parse(localStorage.timeCalculator31History).length===expected,n);
  const resetFields=async page=>{
    const count=await page.locator("[data-field]").count();
    for(let i=0;i<count;i++)await page.tap("#clearButton");
  };
  const mode=async name=>{await a.tap('[data-view="'+name+'"]');await resetFields(a);};
  const message=text=>a.waitForFunction(expected=>document.querySelector("#toastMessage").textContent===expected,text);
  await a.bringToFront();
  await a.keyboard.type("22300715");
  await a.tap("#saveButton");await count(1);
  await b.tap("#themeToggle");
  await a.reload();await count(1);
  await a.keyboard.type("01000200");await b.keyboard.type("02000400");
  await Promise.all([a.tap("#saveButton"),b.tap("#saveButton")]);
  await count(3);
  await b.tap("#openHistory");
  await b.waitForFunction(()=>document.querySelectorAll(".record").length===3);
  await a.tap("#openHistory");await a.tap("#clearAllHistory");await a.tap("#confirmOk");
  await count(0);await b.waitForFunction(()=>!document.querySelector(".record"));
  await a.tap("#backButton");
  console.log("PASS two tabs, concurrent writes, live clear");
  await a.bringToFront();

  await a.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException("full","QuotaExceededError");};});
  await a.tap("#saveButton");await message("保存失败，请检查浏览器存储");
  await a.tap("#copyButton");await message("已复制，记录保存失败");await count(0);
  await a.reload();
  await a.evaluate(()=>{
    navigator.clipboard.writeText=async()=>{throw Error("denied");};
    document.execCommand=()=>false;
  });
  await a.keyboard.type("08000900");await a.tap("#copyButton");
  await message("复制失败，记录已保存");await count(1);
  await a.evaluate(()=>{
    const base={kind:"time",mode:"shift",base:"10:00",direction:"forward",inputHours:"<b>7</b>",inputMinutes:"",id:100,result:"17:00"};
    localStorage.timeCalculator31History=JSON.stringify([null,base,{...base,inputHours:"7"}]);
  });
  await a.reload();await a.tap("#openHistory");
  assert.equal(await a.locator(".record").count(),1);
  await a.tap(".record-main");
  assert.equal(await a.locator("output b").count(),0);
  assert.ok(await a.isVisible("#historyPage"));
  assert.equal(await a.textContent(".record-main strong"),"17:00");
  assert.equal(await a.textContent("#resultValue"),"--");
  await a.evaluate(()=>{HTMLDialogElement.prototype.showModal=undefined;});
  a.once("dialog",dialog=>dialog.accept());
  await a.tap("#clearAllHistory");await count(0);await a.tap("#backButton");
  console.log("PASS quota, copy failure status, invalid records, confirmation fallback");

  await mode("date:shift");await a.tap('[data-direction="forward"]');await a.keyboard.type("201112291");
  assert.equal(await a.textContent("#resultValue"),"2011年12月30日");
  assert.equal(await a.textContent("#resultCaption"),"星期五");
  await mode("time:shift");await a.keyboard.type("230049");
  assert.equal(await a.textContent("#resultCaption"),"3天后");
  await a.tap("#copyButton");await count(1);
  assert.match(await a.evaluate(()=>window.copied),/3天后 00:00/);
  for(const [view,keys] of [["date:diff","1000010199991231"],["date:shift","202402290"],["time:diff","00002359"],["time:shift","09009999"]]){
    await mode(view);await a.keyboard.type(keys);
    for(const [width,height] of [[320,812],[320,568],[360,740],[375,812],[390,844],[430,932],[844,390],[1280,800]]){
      await a.setViewportSize({width,height});
      const clipped=await a.evaluate(()=>{
        const page=document.querySelector("#calculatorPage"),box=page.getBoundingClientRect();
        return [...document.querySelectorAll("#resultValue,.keypad button,.field output,#chainButton")].filter(el=>{
          const r=el.getBoundingClientRect();
          return r.width&&(r.left<box.left-1||r.right>box.right+1||el.scrollWidth>el.clientWidth+1);
        }).map(el=>el.outerHTML.slice(0,120));
      });
      assert.deepEqual(clipped,[],view+" "+width+"x"+height+" "+JSON.stringify(clipped));
      if(view.endsWith(":diff")){
        const result=a.locator("#resultValue");
        const original=await result.textContent();
        await result.evaluate(el=>el.click());
        assert.equal(await result.textContent(),view==="time:diff"?"1439分钟":"469597周2天");
        assert.ok(await result.evaluate(el=>el.getBoundingClientRect().left>=el.parentElement.getBoundingClientRect().left-1));
        await result.evaluate(el=>el.click());
        assert.equal(await result.textContent(),original);
      }
    }
  }
  console.log("PASS skipped date, weekday, multi-day copy, 32 viewport/mode checks");
  await mode("time:diff");await a.keyboard.type("11111212");
  await b.click("#backButton");await resetFields(b);await b.keyboard.type("12341345");
  for(const page of [a,b])await page.evaluate(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  await Promise.all([a.evaluate(()=>document.querySelector("#saveButton").click()),b.evaluate(()=>document.querySelector("#saveButton").click())]);
  await count(3);
  console.log("PASS concurrent saves without Web Locks");
  if(process.env.APK_WEB_ROOT) await a.goto(require("node:url").pathToFileURL(path.join(root,"index.html")).href);
  else await a.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);await a.reload();
  await mode("time:diff");await a.keyboard.type("22300715");
  assert.equal(await a.textContent("#resultValue"),"8小时45分");
  assert.deepEqual(errors,[]);
  console.log("PASS offline reload and calculation, no page errors");
}
server.listen(0,"127.0.0.1",async()=>{
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
    await exercise(browser,"http://127.0.0.1:"+server.address().port+"/");
  }catch(error){console.error(error);process.exitCode=1;}
  finally{if(browser)await browser.close();server.close();}
});
