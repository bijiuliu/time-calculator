// History rendering, copy, delete and undo.
(()=>{
  "use strict";

  function createHistory({state,$,$$,pad,escapeHtml,toast,changeHistory,limit,formatDuration,formatShiftDuration}){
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

    function renderHistory(){
      const items=state.history;
      let label="";
      $("#historyContainer").innerHTML=items.length?items.map(item=>{
        const view=present(item),day=dayLabel(item.id),date=new Date(item.id);
        const minutes=item.kind==="time"&&item.mode==="diff"
          ? `<span class="record-minutes">${Number(item.totalMinutes)} 分钟</span>`:"";
        const heading=day===label?"":`<h2>${day}</h2>`;label=day;
        return `${heading}<article class="record" data-record="${Number(item.id)}">
          <div class="record-track">
            <div class="record-face">
              <div class="record-main"><small>${pad(date.getHours())}:${pad(date.getMinutes())} · ${escapeHtml(view.title)}</small><strong>${escapeHtml(view.answer)}${minutes}</strong></div>
            </div>
            <button type="button" class="record-delete">删除</button>
          </div>
        </article>`;
      }).join(""):'<p class="empty-state">暂无记录</p>';
      $$("#historyContainer .record").forEach(bindSwipe);
      $$("#historyContainer .record-delete").forEach(button=>button.addEventListener("click",()=>{
        const id=button.closest(".record").dataset.record;
        const item=state.history.find(entry=>String(entry.id)===id);if(!item)return;
        remove(item);
      }));
    }

    // Drag a row left to uncover its delete button; only one row stays open.
    function bindSwipe(row){
      const face=row.querySelector(".record-face"),track=row.querySelector(".record-track");
      const width=84,stretch=32,deadZone=16;
      let start=null,offset=0,dragged=false;
      face.addEventListener("pointerdown",event=>{
        if(!event.isPrimary||event.button!==0)return;
        start={x:event.clientX,y:event.clientY,id:event.pointerId};
        dragged=false;
      });
      face.addEventListener("pointermove",event=>{
        if(!start||event.pointerId!==start.id)return;
        if(!dragged){
          const dx=event.clientX-start.x,dy=event.clientY-start.y;
          if(Math.abs(dy)>deadZone&&Math.abs(dy)>=Math.abs(dx)){start=null;return;}
          if(Math.abs(dx)<=deadZone)return;
          start.offset=face.getBoundingClientRect().left-row.getBoundingClientRect().left;
          if(dx>0&&start.offset===0)return;
          // Consume the dead zone once, including when closing an open row.
          start.x+=Math.sign(dx)*deadZone;
          dragged=true;face.setPointerCapture?.(event.pointerId);track.style.transition="none";
          row.classList.remove("rebound");
          $$("#historyContainer .record.open").forEach(other=>{if(other!==row)other.classList.remove("open");});
        }
        const distance=Math.max(0,-start.offset-(event.clientX-start.x));
        // Gradually increase resistance beyond the exposed delete action.
        const extra=Math.max(0,distance-width);
        offset=-Math.min(distance,width)-stretch*extra/(extra+2*stretch);
        track.style.transform=`translateX(${offset}px)`;
      });
      const end=event=>{
        if(!start||event.pointerId!==start.id)return;
        if(dragged){
          row.classList.toggle("rebound",offset<-width);
          row.classList.toggle("open",offset<-width/2);
          track.style.transition="";
          track.style.transform="";
        }
        start=null;
      };
      face.addEventListener("pointerup",end);face.addEventListener("pointercancel",end);
      // A drag must not also count as a tap on the row.
      face.addEventListener("click",event=>{if(dragged){event.stopPropagation();event.preventDefault();dragged=false;}},true);
    }

    async function remove(item){
      let index;
      const ok=await changeHistory(rows=>{
        index=rows.findIndex(row=>row.id===item.id);
        if(index<0)return "unchanged";
        rows.splice(index,1);
      });
      renderHistory();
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
        if(conflict||!restored)toast("无法撤销删除");
        renderHistory();
      });
    }

    return {addHistory,renderHistory,copyTextFor};
  }

  globalThis.TimeCalculatorHistory={createHistory};
})();
