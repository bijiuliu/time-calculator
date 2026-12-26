// History rendering, copy, delete and undo.
(()=>{
  "use strict";

  function createHistory({state,$,$$,pad,escapeHtml,toast,haptic,changeHistory,limit,formatDuration,formatShiftDuration}){
    function addHistory(record,entry){
      return changeHistory(rows=>{
        if(rows.length){
          const {id,...latest}=rows[0];
          if(JSON.stringify(latest)===JSON.stringify(record))return "unchanged";
        }
        // Only replace a row created by this continuous numeric entry.
        if(entry?.id!==undefined&&rows[0]?.id===entry.id){
          rows[0]={...record,id:entry.id};
          return;
        }
        let id=Date.now();
        while(rows.some(row=>row.id===id))id++;
        if(entry)entry.id=id;
        rows.unshift({...record,id});
        if(rows.length>limit)rows.length=limit;
      });
    }

    function present(item){
      if(item.kind==="time"&&item.mode==="diff")return {title:`${item.start} → ${item.end}`,answer:`${formatDuration(item.totalMinutes)}${item.crossedDay?" 跨天":""}`};
      const word=item.direction==="back"?"往前推算":"往后推算";
      if(item.kind==="time")return {title:`${item.base} ${word} ${formatShiftDuration(item)}`,answer:[globalThis.TimeCalculatorLogic.dayLabel(item.dayOffset),item.result].filter(Boolean).join(" ")};
      if(item.mode==="diff")return {title:`${item.startText} → ${item.endText}`,answer:`${item.totalDays}天`};
      return {title:`${item.baseText} ${word} ${item.amountDays}天`,answer:item.resultText};
    }
    function copyTextFor(item){const view=present(item);return `${view.title} = ${view.answer}`;}

    function dayLabel(timestamp){
      const midnight=value=>{const d=new Date(value);return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();};
      const difference=Math.round((midnight(Date.now())-midnight(timestamp))/86400000);
      if(difference===0)return "今天";
      if(difference===1)return "昨天";
      const date=new Date(timestamp);return `${pad(date.getMonth()+1)}月${pad(date.getDate())}日`;
    }

    function recordMarkup(item,showDay){
        const view=present(item),date=new Date(item.id);
        const minutes=item.kind==="time"&&item.mode==="diff"
          ? `<span class="record-minutes">${Number(item.totalMinutes)} 分钟</span>`:"";
        const heading=showDay?`<h2>${dayLabel(item.id)}</h2>`:"";
        return `${heading}<article class="record" data-record="${Number(item.id)}">
          <div class="record-track">
            <div class="record-face">
              <div class="record-main"><small>${pad(date.getHours())}:${pad(date.getMinutes())} · ${escapeHtml(view.title)}</small><strong>${escapeHtml(view.answer)}${minutes}</strong></div>
            </div>
            <button type="button" class="record-delete" aria-label="删除">
              <span aria-hidden="true">删除</span><span aria-hidden="true">松手删除</span>
            </button>
          </div>
        </article>`;
    }

    function renderHistory(){
      const items=state.history;
      $("#historyContainer").innerHTML=items.length?items.map((item,i)=>
        recordMarkup(item,!i||dayLabel(items[i-1].id)!==dayLabel(item.id))
      ).join(""):'<p class="empty-state">暂无记录</p>';
      $$("#historyContainer .record").forEach(bindSwipe);
    }

    function restoreRecord(item){
      const container=$("#historyContainer"),items=state.history;
      const index=items.findIndex(entry=>entry.id===item.id);
      const rows=$$("#historyContainer .record");
      // A different tab may have changed the list while the undo was pending.
      if(index<0||rows.length!==items.length-1||
        rows.some((row,i)=>row.dataset.record!==String(items[i<index?i:i+1].id))){
        renderHistory();
        return;
      }
      const sameDay=entry=>entry&&dayLabel(entry.id)===dayLabel(item.id);
      const newDay=!sameDay(items[index-1])&&!sameDay(items[index+1]);
      const next=rows[index];
      const anchor=next&&!sameDay(items[index+1])?next.previousElementSibling:next;
      container.querySelector(".empty-state")?.remove();
      (anchor||container).insertAdjacentHTML(anchor?"beforebegin":"beforeend",recordMarkup(item,newDay));
      const row=anchor?anchor.previousElementSibling:container.lastElementChild;
      bindSwipe(row);
      if(!row.offsetHeight||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
      const timing={duration:360,easing:"cubic-bezier(.22,.8,.28,1)"};
      if(newDay){
        const heading=row.previousElementSibling;
        heading.animate([{height:"0px",marginBlock:"0px",opacity:0,overflow:"hidden"},
          {height:getComputedStyle(heading).height,opacity:1,overflow:"hidden"}],timing);
      }
      row.animate([{height:"0px",opacity:0},{height:getComputedStyle(row).height,opacity:1}],timing);
      row.querySelector(".record-main").animate([{opacity:0,transform:"translateY(-5px)"},
        {opacity:1,transform:"none"}],{...timing,delay:60,duration:300,fill:"backwards"});
    }

    const {bindSwipe,closeOnTap}=globalThis.TimeCalculatorSwipe.createSwipe({
      $,$$,haptic,remove,findRecord:id=>state.history.find(entry=>String(entry.id)===id)
    });

    async function remove(item,row){
      let index;
      const ok=await changeHistory(rows=>{
        index=rows.findIndex(row=>row.id===item.id);
        if(index<0)return "unchanged";
        rows.splice(index,1);
      });
      // Keep active gestures on neighboring rows alive during rapid deletions.
      if(ok&&index>=0&&row.isConnected&&state.history.length){
        const heading=row.previousElementSibling;
        if(heading?.matches("h2")&&!row.nextElementSibling?.matches(".record"))heading.remove();
        row.remove();
      }else renderHistory();
      if(!ok)return toast("删除失败");
      if(index<0)return toast("记录已变更");
      toast("已删除",async ()=>{
        let conflict=false;
        const restored=await changeHistory(rows=>{
          if(rows.length>=limit||rows.some(row=>row.id===item.id)){
            conflict=true;
            return "unchanged";
          }
          rows.splice(Math.min(index,rows.length),0,item);
        });
        if(conflict||!restored){
          toast("无法撤销删除");
          renderHistory();
        }else restoreRecord(item);
      });
    }

    return {addHistory,renderHistory,copyTextFor,closeOnTap};
  }

  globalThis.TimeCalculatorHistory={createHistory};
})();
