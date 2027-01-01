// Entry point: pages, settings, events, and module wiring.
(()=>{
  "use strict";

  const {DEFAULT_SETTINGS,HISTORY_LIMIT,createStorage}=globalThis.TimeCalculatorStorage;
  const state={calculator:"time",mode:"diff",direction:"back",history:[],settings:{...DEFAULT_SETTINGS}};
  const $=selector=>document.querySelector(selector);
  const $$=selector=>Array.from(document.querySelectorAll(selector));
  const pad=value=>String(value).padStart(2,"0");
  const escapeHtml=value=>String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const storage=createStorage(state);
  const {changeHistory,refresh}=storage;
  function saveState(){
    const ok=storage.saveState();
    if(!ok)toast("设置保存失败，请检查浏览器存储");
    return ok;
  }
  const logic=globalThis.TimeCalculatorLogic;
  let toastTimer,undoAction=null,page="calculator";

  function toast(message,undo){
    $("#toast").classList.toggle("history-toast",page==="history");
    $("#toastMessage").textContent=message;
    undoAction=undo||null;
    $("#toastUndo").hidden=!undo;
    $("#toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{$("#toast").classList.remove("show");undoAction=null;},undo?5000:1750);
  }
  function haptic(){
    if(window.AndroidHaptics)window.AndroidHaptics.tap();
    else if(navigator.vibrate)navigator.vibrate(12);
  }

  async function copyText(text){
    if(window.AndroidCopy?.write(text))return true;
    const fallback=()=>{
      const area=document.createElement("textarea");
      area.value=text;area.style.position="fixed";area.style.opacity="0";
      document.body.appendChild(area);area.select();
      let ok=false;try{ok=document.execCommand("copy");}catch(error){console.warn("复制失败",error);}
      area.remove();
      return ok;
    };
    try{
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}
    }catch(error){console.warn("尝试兼容复制",error);}
    return fallback();
  }

  const nextTheme={dark:"light",light:"system",system:"dark"};
  const themeNames={dark:"深色",light:"浅色",system:"跟随系统"};
  function applyAppearance(){
    const systemDark=window.AndroidTheme?.isDark()??window.matchMedia("(prefers-color-scheme: dark)").matches;
    const light=state.settings.appearance==="light"||(state.settings.appearance==="system"&&!systemDark);
    document.documentElement.classList.toggle("theme-light",light);
    document.documentElement.style.colorScheme=light?"light":"dark";
    window.AndroidTheme?.setLight(light);
    const meta=$('meta[name="theme-color"]');
    if(meta)meta.content=light?"#ffffff":"#000000";
    const button=$("#themeToggle"),mode=state.settings.appearance;
    button.dataset.mode=mode;
    button.title=`当前外观：${themeNames[mode]}，点击切换为${themeNames[nextTheme[mode]]}`;
    button.setAttribute("aria-label",button.title);
  }

  function setPage(next){
    calculator.finishEntry();
    page=next;
    $("#pageTitle").textContent=next==="history"?"记录":"时间计算器";
    $$(".page").forEach(node=>node.hidden=node.id!==`${next}Page`);
    $("#backButton").hidden=next==="calculator";
    $("#homeActions").hidden=next!=="calculator";
    $("#clearAllHistory").hidden=next!=="history";
    if(next==="history"){if(!refresh())toast("记录读取失败");renderHistory();}
  }

  // Asks before anything that would permanently drop records.
  let pendingAction=null;
  function confirmAction(message,action,pointerOpened=false){
    if(typeof $("#confirmDialog").showModal!=="function"){
      if(window.confirm(message))action();
      return;
    }
    pendingAction=action;
    $("#confirmMessage").textContent=message;
    $("#confirmDialog").classList.toggle("pointer-opened",pointerOpened);
    $("#confirmDialog").showModal();
  }
  async function closeConfirm(accepted){
    const dialog=$("#confirmDialog");
    if(!dialog.open||!pendingAction)return;
    const action=pendingAction;pendingAction=null;
    if(dialog.animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      // Start at the visible frame even when dismissed during the opening spring.
      const {transform,opacity}=getComputedStyle(dialog);
      dialog.classList.add("closing");
      const exit=dialog.animate([
        {transform,opacity},
        {transform:"scale(.78)",opacity:0}
      ],{duration:190,easing:"cubic-bezier(.4,0,.65,1)",fill:"forwards"});
      try{await exit.finished;}catch(error){if(error.name!=="AbortError")console.warn(error);}
      exit.cancel();
      dialog.classList.remove("closing");
    }
    dialog.close();
    if(accepted&&action)action();
  }

  function bindEvents(){
    document.addEventListener("click",event=>{
      if(page!=="history"||event.target.closest(".record-delete"))return;
      history.closeOnTap();
    });
    $$("button[data-view]").forEach(button=>button.addEventListener("click",()=>{
      [state.calculator,state.mode]=button.dataset.view.split(":");calculator.renderCalculator();haptic();
    }));
    $$('[data-key]:not([data-key="delete"])').forEach(button=>button.addEventListener("click",()=>calculator.press(button.dataset.key)));
    $$("[data-direction]").forEach(button=>button.addEventListener("click",()=>calculator.setDirection(button.dataset.direction)));
    $("#confirmOk").addEventListener("click",()=>closeConfirm(true));
    $("#confirmCancel").addEventListener("click",()=>closeConfirm(false));
    $("#confirmDialog").addEventListener("cancel",event=>{event.preventDefault();closeConfirm(false);});
    $("#confirmDialog").addEventListener("click",event=>{if(event.target===$("#confirmDialog"))closeConfirm(false);});
    function bindHold(button,tap,hold){
      let timer,held=false;
      const cancel=()=>clearTimeout(timer);
      button.addEventListener("pointerdown",event=>{
        if(!event.isPrimary||event.button!==0)return;
        cancel();
        held=false;
        const view=state.calculator+":"+state.mode;
        timer=setTimeout(()=>{
          held=true;
          if(page==="calculator"&&view===state.calculator+":"+state.mode)hold();
        },300);
      });
      for(const type of ["pointerup","pointerleave","pointercancel"])button.addEventListener(type,cancel);
      window.addEventListener("blur",cancel);
      button.addEventListener("contextmenu",event=>event.preventDefault());
      button.addEventListener("click",event=>{
        if(!held||event.detail===0)tap();
        held=false;
      });
    }
    bindHold($('[data-key="delete"]'),()=>calculator.press("delete"),calculator.clearField);
    bindHold($("#clearButton"),calculator.clearCalculator,calculator.clearPage);
    // iOS only applies :active styles when a touch listener exists.
    document.addEventListener("touchstart",()=>{},{passive:true});
    $("#chainButton").addEventListener("click",calculator.chain);
    bindHold($("#saveButton"),calculator.save,calculator.toggleAutoSave);
    $("#copyButton").addEventListener("click",()=>{
      const result=calculator.getResult();if(!result)return;
      Promise.all([calculator.record(),copyText(history.copyTextFor(result))]).then(([saved,copied])=>{
        toast(saved?(copied?"已复制":"复制失败，记录已保存"):(copied?"已复制，记录保存失败":"复制和保存失败"));
      });
    });
    $("#openHistory").addEventListener("click",()=>setPage("history"));
    $("#backButton").addEventListener("click",()=>setPage("calculator"));
    $("#themeToggle").addEventListener("click",()=>{
      state.settings.appearance=nextTheme[state.settings.appearance];
      saveState();applyAppearance();
    });
    $("#clearAllHistory").addEventListener("click",event=>{
      if(!state.history.length)return toast("暂无记录");
      confirmAction("清空全部记录？",async ()=>{
        if(!await changeHistory(rows=>{rows.length=0;}))toast("清空失败");
        renderHistory();
      },event.detail>0);
    });
    $("#toastUndo").addEventListener("click",()=>{const undo=undoAction;if(!undo)return;undoAction=null;$("#toast").classList.remove("show");undo();});
    document.addEventListener("keydown",event=>{
      $("#confirmDialog").classList.remove("pointer-opened");
      if($("#confirmDialog").open)return;
      if(event.key==="Escape")return setPage("calculator");
      if(page!=="calculator"||event.ctrlKey||event.metaKey||event.altKey)return;
      if(/^\d$/.test(event.key))calculator.press(event.key);
      else if(event.key==="Backspace")calculator.press("delete");
    });
    window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change",()=>{if(state.settings.appearance==="system")applyAppearance();});
  }

  if(window.AndroidTheme)window.androidBack=()=>{
    if($("#confirmDialog").open){closeConfirm(false);return true;}
    const open=$("#historyContainer .record.open");
    if(page==="history"&&open){history.closeOnTap();return true;}
    if(page==="history"){setPage("calculator");return true;}
    return false;
  };
  if(window.AndroidTheme)window.addEventListener("shijian-system-theme-change",applyAppearance);

  let history;
  const calculator=globalThis.TimeCalculatorCalculator.createCalculator({
    state,$,$$,pad,saveState,toast,haptic,logic,
    addHistory:async (record,entry)=>{
      const ok=await history.addHistory(record,entry);
      if(page==="history")renderHistory();
      return ok;
    }
  });
  history=globalThis.TimeCalculatorHistory.createHistory({
    state,$,$$,pad,escapeHtml,toast,haptic,changeHistory,limit:HISTORY_LIMIT,
    formatDuration:logic.formatDuration,formatShiftDuration:logic.formatShiftDuration
  });
  const {renderHistory}=history;

  window.addEventListener("storage",event=>{
    const {HISTORY,SETTINGS}=globalThis.TimeCalculatorStorage;
    if(event.key===HISTORY||event.key===null){
      if(!refresh())toast("记录读取失败");
      if(page==="history")renderHistory();
    }
    if(event.key===SETTINGS&&event.newValue){
      try{
        const settings=JSON.parse(event.newValue).settings;
        const appearance=settings?.appearance;
        if((settings?.autoSave===true)!==(state.settings.autoSave===true)){
          state.settings.autoSave=settings?.autoSave===true;
          calculator.finishEntry();
          calculator.showSaveMode();
        }
        if(["dark","light","system"].includes(appearance)){
          state.settings.appearance=appearance;
          applyAppearance();
        }
      }catch(error){console.warn("设置同步失败",error);}
    }
  });
  if(!storage.loadState())toast("本地数据读取失败");
  applyAppearance();bindEvents();calculator.renderCalculator();setPage("calculator");
  if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(error=>console.warn("离线功能注册失败",error)); // web-only
})();
