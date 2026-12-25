(()=>{
  "use strict";
  const SETTINGS="timeCalculator31Settings", HISTORY="timeCalculator31History";
  const HISTORY_LIMIT=30, DEFAULT_SETTINGS={appearance:"dark",autoSave:false};
  const logic=globalThis.TimeCalculatorLogic;

  // Rebuild derived values from validated inputs. Never render saved markup.
  function normalize(item){
    if(!item || !Number.isSafeInteger(item.id) || item.id<0 || !Number.isFinite(new Date(item.id).getTime()))return null;
    const {kind,mode,direction,id}=item;
    if(!["time","date"].includes(kind)||!["diff","shift"].includes(mode))return null;
    const pattern=kind==="time"?/^\d{2}:\d{2}$/:/^\d{4}-\d{2}-\d{2}$/;
    const digits=value=>typeof value==="string"&&pattern.test(value)?value.replace(/\D/g,""):"";
    let values;
    if(mode==="diff")values=[digits(item.start),digits(item.end)];
    else{
      if(!["back","forward"].includes(direction))return null;
      values=[digits(item.base)];
      if(kind==="date"){
        if(!Number.isSafeInteger(item.amountDays))return null;
        values.push(String(item.amountDays));
      }else if(item.inputHours===undefined&&item.inputMinutes===undefined){
        if(!Number.isSafeInteger(item.amountMinutes)||item.amountMinutes<0)return null;
        values.push(String(Math.floor(item.amountMinutes/60)),String(item.amountMinutes%60));
      }else{
        values.push(item.inputHours??"",item.inputMinutes??"");
        if(values.some(value=>typeof value!=="string"))return null;
      }
    }
    const solved=logic.solve(kind,mode,values,direction);
    return solved.ok?{...solved.record,id}:null;
  }

  function cleanHistory(items){
    const records=[];
    for(const item of items){
      const record=normalize(item);
      if(!record)continue;
      while(records.some(row=>row.id===record.id))record.id--;
      records.push(record);
      if(records.length===HISTORY_LIMIT)break;
    }
    return records;
  }

  // Older browsers serialize writers through an exclusive IndexedDB transaction.
  // The store is empty. All user records remain in localStorage.
  function withTransaction(commit){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open("timeCalculator31Coordination",1);
      open.onupgradeneeded=()=>open.result.createObjectStore("writers");
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const transaction=db.transaction("writers","readwrite");
          const request=transaction.objectStore("writers").get("history");
          request.onsuccess=()=>{
            try{resolve(commit());}catch(error){reject(error);}
          };
          transaction.onabort=()=>reject(transaction.error);
        }catch(error){reject(error);}
        finally{db.close();}
      };
    });
  }

  function normalizeSettings(value){
    return {
      appearance:["dark","light","system"].includes(value?.appearance)?value.appearance:DEFAULT_SETTINGS.appearance,
      autoSave:value?.autoSave===true
    };
  }

  function createStorage(state,getStorage=()=>localStorage){
    function read(key){
      const raw=getStorage().getItem(key);
      if(raw===null)return null;
      try{
        const data=JSON.parse(raw);
        if(key===HISTORY&&!Array.isArray(data))throw Error("记录列表格式无效");
        return data;
      }
      catch(error){
        console.warn("本地数据格式错误",key,error);
        // Preserve a corrupted 3.1 value before recovery.
        getStorage().setItem(key+".invalid",raw);
        return key===HISTORY?[]:null;
      }
    }
    function readHistory(){
      const rows=read(HISTORY)??[];
      return Array.isArray(rows)?cleanHistory(rows):[];
    }
    function refresh(){
      try{state.history=readHistory();return true;}
      catch(error){console.warn("读取记录失败",error);return false;}
    }
    function loadState(){
      let ok=refresh();
      try{
        const saved=read(SETTINGS)??{};
        state.settings=normalizeSettings(saved.settings);
        if(["time","date"].includes(saved.lastCalculator))state.calculator=saved.lastCalculator;
        if(["diff","shift"].includes(saved.lastMode))state.mode=saved.lastMode;
        if(["back","forward"].includes(saved.lastDirection))state.direction=saved.lastDirection;
        // Initialize the history on first use.
        if(ok && getStorage().getItem(HISTORY)===null)getStorage().setItem(HISTORY,JSON.stringify(state.history));
      }catch(error){console.warn("读取设置失败",error);ok=false;}
      return ok;
    }
    function saveState(){
      try{
        const data={settings:normalizeSettings(state.settings),lastCalculator:state.calculator,lastMode:state.mode,lastDirection:state.direction};
        getStorage().setItem(SETTINGS,JSON.stringify(data));
        return true;
      }catch(error){console.warn("保存设置失败",error);return false;}
    }

    // Serialize read-modify-write across tabs. Only publish a successful write.
    async function changeHistory(change){
      function commit(){
        const rows=readHistory();
        const status=change(rows);
        if(status!=="unchanged")getStorage().setItem(HISTORY,JSON.stringify(rows));
        state.history=rows;
        return true;
      }
      try{
        const locks=globalThis.navigator?.locks;
        if(locks)return await locks.request(HISTORY,commit);
        if(globalThis.indexedDB)return await withTransaction(commit);
        return commit();
      }catch(error){console.warn("修改记录失败",error);return false;}
    }
    return {saveState,loadState,refresh,changeHistory};
  }
  globalThis.TimeCalculatorStorage={DEFAULT_SETTINGS,HISTORY_LIMIT,createStorage,HISTORY,SETTINGS};
})();
