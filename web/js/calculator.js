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
  const AUTO_SAVE_DELAY=2000,CONTINUE_INPUT_MS=5000;

  function createCalculator({state,$,$$,pad,saveState,toast,haptic,addHistory,logic}){
    const {solve,appendDigit}=logic;
    const drafts={};
    let fieldViews=[];
    let active=0,fresh=true,current=null,alternate=false;
    $("#resultValue").addEventListener("click",()=>{
      if(current?.mode!=="diff")return;
      alternate=!alternate;
      renderResult(current,"",alternate,state.calculator);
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
      $("#fields").dataset.view=key();
      $("#fields").innerHTML=list.map(([label],index)=>`<button type="button" class="field" data-field="${index}"><small>${label}</small><output></output></button>`).join("");
      fieldViews=$$("[data-field]").map((node,index)=>{
        node.addEventListener("click",()=>{active=index;fresh=true;updateFields();haptic();});
        return {node,output:node.querySelector("output")};
      });
      $("#nowKey").textContent=state.calculator==="time"?"现在":"今天";
    }

    function selectSegment(group,attribute,value){
      const buttons=Array.from(group.children);
      const index=buttons.findIndex(button=>button.dataset[attribute]===value);
      if(index<0||group.dataset.index===String(index))return;
      buttons.forEach((button,i)=>{
        const pressed=String(i===index);
        if(button.getAttribute("aria-pressed")!==pressed)button.setAttribute("aria-pressed",pressed);
      });
      group.dataset.index=index;
    }

    function renderCalculator(){
      finishEntry();
      showSaveMode();
      alternate=false;
      const view=key();
      selectSegment($("[data-modes]"),"view",view);
      renderDirection();
      $(".accessory").hidden=state.mode!=="shift";
      $(".result").classList.toggle("time-shift",view==="time:shift");
      active=0;fresh=true;
      renderForm();
      update();
      saveState();
    }

    function renderDirection(){
      selectSegment($("#directionSwitch"),"direction",state.direction);
    }

    function updateFields(){
      const list=fields(),text=values();
      fieldViews.forEach((view,index)=>{
        const editing=index===active,value=text[index];
        if(view.value===value&&view.editing===editing)return;
        view.value=value;
        view.editing=editing;
        const {node,output}=view,type=list[index][1];
        node.classList.toggle("active",editing);
        if(type!=="number"){
          output.innerHTML=shown(type,value.replace(/\D/g,""),editing);
          return;
        }
        const span=document.createElement("span");
        span.className=value?"":"ghost";
        span.textContent=value||"0";
        output.textContent="";
        output.append(span);
        if(editing){
          const caret=document.createElement("i");
          caret.className="caret";
          output.append(caret);
        }
      });
      const nowKey=$("#nowKey");
      const disabled=list[active][1]==="number";
      if(nowKey.disabled!==disabled)nowKey.disabled=disabled;
    }

    function update(){
      updateFields();
      const solved=solve(state.calculator,state.mode,values(),state.direction);
      current=solved.ok?solved.record:null;
      if(!current)alternate=false;
      renderResult(current,solved.message,alternate,state.calculator);
    }

    const renderResult=globalThis.TimeCalculatorResult.createResultView({$,pad,logic});

    function press(input){
      const [,type,max]=fields()[active];
      const continuing=type==="number"&&!fresh;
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

    let entry=null,saveTimer=null;
    function cancelEntry(){
      clearTimeout(saveTimer);
      saveTimer=null;
      entry=null;
    }
    function finishEntry(){
      if(saveTimer!==null)saveLive();
      cancelEntry();
    }
    function scheduleSave(continuing=false){
      clearTimeout(saveTimer);
      const now=performance.now();
      if(!continuing||!entry||now-entry.last>CONTINUE_INPUT_MS)entry={};
      entry.last=now;
      saveTimer=setTimeout(saveLive,AUTO_SAVE_DELAY);
    }
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)finishEntry();
    });
    window.addEventListener("pagehide",finishEntry);
    function showSaveMode(){
      const auto=state.settings.autoSave===true;
      const button=$("#saveButton");
      button.classList.toggle("auto-save",auto);
      button.textContent=auto?"自动\n保存":"保存";
      button.title=auto?"实时保存中，长按切换到手动保存":"长按开启实时保存";
      button.setAttribute("aria-label","保存，"+button.title);
    }
    function saveLive(){
      clearTimeout(saveTimer);
      saveTimer=null;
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
      cancelEntry();
      showSaveMode();
      haptic();
      toast(auto?"实时保存":"手动保存");
      if(auto&&current)scheduleSave();
    }
    function updateEntry(continuing=false){
      const previous=current;
      update();
      if(!current||state.settings.autoSave!==true){cancelEntry();return;}
      if(JSON.stringify(previous)===JSON.stringify(current))return;
      scheduleSave(continuing);
    }
    function setDirection(direction){state.direction=direction;renderDirection();saveState();haptic();updateEntry();}
    function clearField(){values()[active]="";fresh=true;haptic();updateEntry();}
    // Records the visible result once; repeating save or copy does not duplicate it.
    function record(){cancelEntry();return current?addHistory(current):Promise.resolve(false);}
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
      cancelEntry();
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
