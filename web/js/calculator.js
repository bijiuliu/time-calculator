// Keypad entry, live results, and the calculator view.
(()=>{
  "use strict";

  const VIEWS={
    "time:diff":[["开始","time"],["结束","time"]],
    "time:shift":[["基准时间","time"],["小时","number",4],["分钟","number",4]],
    "date:diff":[["开始日期","date"],["结束日期","date"]],
    "date:shift":[["基准日期","date"],["天数","number",5]]
  };
  const LENGTH={time:4,date:8};

  function createCalculator({state,$,$$,pad,saveState,toast,haptic,addHistory,logic}){
    const {solve,appendDigit}=logic;
    const drafts={};
    let active=0,fresh=true,current=null,alternate=false;
    $("#resultValue").addEventListener("click",()=>{
      if(current?.mode!=="diff")return;
      alternate=!alternate;
      update();
    });

    const key=()=>`${state.calculator}:${state.mode}`;
    const fields=()=>VIEWS[key()];
    const values=()=>drafts[key()]||(drafts[key()]=fields().map(()=>""));
    // Digits typed so far, dimmed placeholders for the rest, and a caret.
    function shown(type,text,editing){
      const caret=editing?'<i class="caret"></i>':"";
      const pattern=type==="time"?"--:--":"----.--.--";
      let index=0,html="";
      for(const mark of pattern){
        if(mark!=="-"){html+=`<span class="${index<text.length?"":"ghost"}">${mark}</span>`;continue;}
        if(index===text.length)html+=caret;
        html+=index<text.length?`<span class="digit">${text[index]}</span>`:'<span class="digit ghost">–</span>';
        index+=1;
      }
      return html;
    }
    function renderForm(){
      const list=fields();
      if(active>=list.length)active=0;
      $("#fields").dataset.view=key();
      $("#fields").innerHTML=list.map(([label],index)=>`<button type="button" class="field" data-field="${index}"><small>${label}</small><output></output></button>`).join("");
      $$("[data-field]").forEach(node=>node.addEventListener("click",()=>{active=Number(node.dataset.field);fresh=true;update();haptic();}));
      $("#nowKey").textContent=state.calculator==="time"?"现在":"今天";
    }

    function renderCalculator(){
      finishEntry();
      showSaveMode();
      alternate=false;
      $$("[data-view]").forEach(node=>{if(node.tagName==="BUTTON")node.setAttribute("aria-pressed",String(node.dataset.view===key()));});
      $(".accessory").hidden=state.mode!=="shift";
      $(".result").classList.toggle("time-shift",key()==="time:shift");
      $(".segmented[data-modes]").dataset.index=Object.keys(VIEWS).indexOf(key());
      active=0;fresh=true;
      renderForm();
      update();
      saveState();
    }

    function update(){
      const list=fields(),text=values();
      list.forEach(([,type],index)=>{
        const node=$(`[data-field="${index}"]`);
        if(node){
          node.classList.toggle("active",index===active);
          const output=node.querySelector("output");
          if(type==="number"){
            const span=document.createElement("span");
            span.className=text[index]?"":"ghost";
            span.textContent=text[index]||"0";
            output.textContent="";
            output.append(span);
            if(index===active){
              const caret=document.createElement("i");
              caret.className="caret";
              output.append(caret);
            }
          }else output.innerHTML=shown(type,text[index].replace(/\D/g,""),index===active);
        }
      });
      const nowKey=$("#nowKey");
      nowKey.disabled=list[active][1]==="number";
      $$("[data-direction]").forEach(node=>node.setAttribute("aria-pressed",String(node.dataset.direction===state.direction)));
      $("#directionSwitch").dataset.index=state.direction==="back"?0:1;
      const solved=solve(state.calculator,state.mode,text,state.direction);
      current=solved.ok?solved.record:null;
      renderResult(solved);
    }

    function renderResult(solved){
      let caption="",big="--",hint="";
      const r=current;
      if(!r)alternate=false;
      if(!r)caption=solved.message;
      else if(r.kind==="time"&&r.mode==="diff"){
        caption=r.crossedDay?"跨天":"";
        big=alternate ? `${r.totalMinutes}<small>分钟</small>`
          : `${Math.floor(r.totalMinutes/60)}<small>小时</small>${pad(r.totalMinutes%60)}<small>分</small>`;
        hint=alternate?"切换为小时和分钟":"切换为总分钟数";
      }else if(r.kind==="time"){
        caption=logic.dayLabel(r.dayOffset);
        big=r.result;
      }else if(r.mode==="diff"){
        big=alternate ? `${Math.floor(r.totalDays/7)}<small>周</small>${r.totalDays%7}<small>天</small>`
          : `${r.totalDays}<small>天</small>`;
        hint=alternate?"切换为总天数":"切换为周和天";
      }else{
        const [year,month,day]=r.result.split("-").map(Number);
        caption=`星期${"日一二三四五六"[new Date(Date.UTC(year,month-1,day)).getUTCDay()]}`;
        big=r.resultText;
      }
      $("#resultCaption").textContent=caption;
      const output=$("#resultValue");
      output.classList.toggle("placeholder",!r);
      if(output.innerHTML!==big){output.innerHTML=big;output.animate?.([{opacity:.35,transform:"translateY(6px)"},{opacity:1,transform:"none"}],{duration:matchMedia("(prefers-reduced-motion:reduce)").matches?0:180,easing:"ease-out"});}
      output.classList.toggle("long",r?.kind==="date"&&r.mode==="shift");
      output.disabled=!hint;
      output.title=hint;
      output.classList.toggle("weeks",alternate&&r?.kind==="date");
      output.classList.toggle("wide-days",!alternate&&r?.totalDays>=1000000);
      $("#copyButton").disabled=!current;
      $("#saveButton").classList.toggle("idle",!current);
      $("#chainButton").hidden=!(current&&current.mode==="shift");
      renderRuler();
    }

    function renderRuler(){
      $("#ruler").classList.toggle("off",state.calculator!=="time");
      let from=0,length=0;
      if(current&&current.kind==="time"){
        const minutes=text=>Number(text.slice(0,2))*60+Number(text.slice(3));
        if(current.mode==="diff"){from=minutes(current.start);length=current.totalMinutes;}
        else{from=minutes(current.direction==="back"?current.result:current.base);length=Math.min(current.amountMinutes,1440);}
      }
      const percent=value=>`${value/14.4}%`;
      $("#rulerMain").style.left=percent(from);
      $("#rulerMain").style.width=percent(Math.min(length,1440-from));
      $("#rulerWrap").style.width=percent(Math.max(0,from+length-1440));
    }

    function press(input){
      const [,type,max]=fields()[active];
      const continuing=type==="number"&&!fresh&&input!=="delete";
      const text=values(),limit=LENGTH[type]||max;
      if(input==="delete"){text[active]=text[active].slice(0,-1);fresh=false;}
      else if(input==="now"){
        const now=new Date();
        if(type==="time")text[active]=pad(now.getHours())+pad(now.getMinutes());
        else if(type==="date")text[active]=String(now.getFullYear())+pad(now.getMonth()+1)+pad(now.getDate());
        else return;
        fresh=true;
      }else if(type==="number"){
        const base=fresh?"":text[active];
        const next=(base+input).slice(0,max);
        text[active]=next;fresh=false;
      }else{
        // A full field starts over when another digit arrives.
        const full=text[active].length===limit;
        let next=fresh||full?"":text[active];
        for(const digit of input)next=appendDigit(type,next,digit);
        text[active]=next;fresh=false;
        if(next.length===limit&&fields()[active+1]){active+=1;fresh=true;}
      }
      haptic();
      updateEntry(continuing);
    }

    let entry=null;
    function finishEntry(){entry=null;}
    function showSaveMode(){
      const auto=state.settings.autoSave===true;
      const button=$("#saveButton");
      button.classList.toggle("auto-save",auto);
      button.textContent=auto?"自动\n保存":"保存";
      button.title=auto?"实时保存中，长按切换到手动保存":"长按开启实时保存";
      button.setAttribute("aria-label","保存，"+button.title);
    }
    function saveLive(){
      if(!current||state.settings.autoSave!==true)return;
      addHistory(current,entry).then(ok=>{if(!ok)toast("实时保存失败，请检查浏览器存储");});
    }
    function toggleAutoSave(){
      const auto=state.settings.autoSave!==true;
      state.settings.autoSave=auto;
      if(!saveState()){
        state.settings.autoSave=!auto;
        return;
      }
      finishEntry();
      showSaveMode();
      haptic();
      toast(auto?"模式二 · 实时保存":"模式一 · 手动保存");
      if(auto)saveLive();
    }
    function updateEntry(continuing=false){
      const previous=current;
      update();
      if(!current||state.settings.autoSave!==true){finishEntry();return;}
      if(JSON.stringify(previous)===JSON.stringify(current))return;
      const now=performance.now();
      if(!continuing||!entry||now-entry.last>1200)entry={};
      entry.last=now;
      saveLive();
    }
    function setDirection(direction){state.direction=direction;saveState();haptic();updateEntry();}
    function clearField(){values()[active]="";fresh=true;haptic();updateEntry();}
    // Records the visible result once; repeating save or copy does not duplicate it.
    function record(){finishEntry();return current?addHistory(current):Promise.resolve(false);}
    async function save(){
      if(!current)return;
      haptic();
      toast(await record()?"已保存":"保存失败，请检查浏览器存储");
    }

    // Use the result as the next base.
    function chain(){
      if(!current||current.mode!=="shift")return;
      record().then(ok=>{if(!ok)toast("已接着算，记录保存失败");});
      values()[0]=current.result.replace(/\D/g,"");
      fresh=true;haptic();updateEntry();
    }

    function clearPage(){
      finishEntry();
      values().fill("");
      active=0;
      fresh=true;
      haptic();
      update();
    }

    function clearCalculator(){
      const inputs=values();
      for(let i=0;i<inputs.length&&inputs[active]==="";i++){
        active=(active+inputs.length-1)%inputs.length;
      }
      inputs[active]="";
      if(inputs.every(value=>value===""))active=0;
      fresh=true;
      haptic();
      updateEntry();
    }

    return {renderCalculator,clearCalculator,clearPage,press,setDirection,clearField,record,save,chain,finishEntry,showSaveMode,toggleAutoSave,getResult:()=>current};
  }

  globalThis.TimeCalculatorCalculator={createCalculator};
})();
