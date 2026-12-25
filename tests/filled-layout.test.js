const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
 try{
  const p=await browser.newPage({isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const root=process.env.APK_WEB_ROOT||path.join(__dirname,"../web");
  await p.goto(pathToFileURL(path.join(root,"index.html")).href);
  for(const [mode,keys] of [["time:diff","23000100"],["time:shift","09009999"],["date:diff","1000010199991231"],["date:shift","202402290"]]){
   await p.locator('button[data-view="'+mode+'"]').evaluate(el=>el.click());
   await p.keyboard.type(keys);
   for(const [width,height] of [[320,568],[360,627],[360,640],[375,667],[412,684],[412,720],[412,721],[393,740],[412,795],[412,796],[412,835],[412,836],[390,844],[432,876],[440,956]]){
    await p.setViewportSize({width,height});
    const state=await p.evaluate(()=>{
     const page=document.querySelector("#calculatorPage"),output=document.querySelector("#resultValue");
     const result=output.getBoundingClientRect(),caption=document.querySelector("#resultCaption").getBoundingClientRect();
     return {text:output.textContent,extra:page.scrollHeight-page.clientHeight,
      horizontal:page.scrollWidth-page.clientWidth,
      overlap:caption.width>0 && caption.right>result.left+1 && caption.bottom>result.top+1};
    });
    assert.ok(state.text!=="--"&&state.extra<=1&&state.horizontal<=1&&!state.overlap,JSON.stringify({width,height,mode,state}));
   }
   console.log(mode,"15 populated layouts passed");
  }
 }finally{await browser.close()}
})();
