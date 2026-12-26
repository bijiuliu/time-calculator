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

    // Closed-form critically damped spring. Units are CSS pixels and milliseconds.
    function spring(x,v,target,rate,dt){
      const gap=x-target, impulse=v+rate*gap, decay=Math.exp(-rate*dt);
      return {
        x:target+(gap+impulse*dt)*decay,
        v:(v-rate*impulse*dt)*decay
      };
    }

    const dismissals=new WeakMap();
    function closeOnTap(){
      const row=$("#historyContainer .record.open");
      if(row)dismissals.get(row)?.();
    }

    function bindSwipe(row){
      const track=row.querySelector(".record-track"),button=row.querySelector(".record-delete");
      const width=84,deleteRatio=.70,maxSpeed=.85;
      const reduced=matchMedia("(prefers-reduced-motion: reduce)");
      const translate=x=>"translate3d("+(-x)+"px,0,0)";
      const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
      let start=null,offset=0,velocity=0,dragged=false,motion=null;

      function paint(x){
        offset=x;
        row.classList.toggle("revealing",x>0);
        track.style.transform=x?translate(x):"";
      }

      // A new drag takes over the displayed frame. A retarget also inherits its velocity.
      function grab(){
        if(!motion)return;
        const {animation,frames}=motion;
        const time=Math.min(animation.currentTime||0,frames[frames.length-1].time);
        const index=Math.max(1,frames.findIndex(frame=>frame.time>=time));
        const a=frames[index-1],b=frames[index];
        velocity=(b.x-a.x)/(b.time-a.time);
        paint(Math.max(0,row.getBoundingClientRect().left-track.getBoundingClientRect().left));
        motion=null;
        animation.cancel();
      }

      // Track small movements directly. Dampen the initial impulse of a swipe;
      // the resistance fades continuously as the user holds the row.
      function follow(){
        const now=performance.now(),dt=Math.max(0,now-start.lastFrame);
        start.lastFrame=now;
        const gap=start.target-offset;
        const response=18*Math.exp(-(now-start.down)/65);
        if(start.direct||response<1||Math.abs(gap)<.25){
          paint(start.target);
          velocity=start.speed;
        }else{
          const next=spring(offset,velocity,start.target,1/response,dt);
          const limit=maxSpeed+Math.pow((now-start.down)/95,3);
          const step=clamp(next.x-offset,limit*dt);
          velocity=clamp(next.v,limit);
          if(step*gap<0){
            velocity=0;
          }else if(Math.abs(step)>=Math.abs(gap)){
            paint(start.target);
            velocity=0;
          }else paint(offset+step);
        }
        start.frame=offset===start.target?0:requestAnimationFrame(follow);
      }

      function settle(open,speed,tap=false){
        grab();
        speed??=velocity;
        const target=open?width:0;
        row.classList.toggle("open",open);
        const finish=()=>{
          motion=null;
          velocity=0;
          paint(target);
        };
        if(reduced.matches||(!open&&offset===0)||(Math.abs(target-offset)<.1&&Math.abs(speed)<.01)){
          finish();
          return;
        }
        // Sample one trajectory for the compositor. Stretch only segments which
        // exceed the speed limit, keeping the spring's travel and natural stop.
        const rate=.013, duration=tap?500:750;
        const frames=[{x:offset,time:0}];
        // Taper launch momentum near the stop so the exposed button stays reachable.
        const initial=clamp(speed,maxSpeed+Math.max(0,target-offset)*.027);
        // Begin at the visible velocity, then transfer any remaining finger momentum.
        const correction=clamp(velocity,maxSpeed)-initial;
        for(let t=5;t<=duration;t+=5){
          const point=spring(offset,initial,target,rate,t);
          const last=frames[frames.length-1];
          const x=t===duration?target:Math.max(0,point.x+correction*t*Math.exp(-t/18));
          const time=last.time+Math.max(5,Math.abs(x-last.x)/maxSpeed);
          frames.push({x,time});
          if(!open&&x===0&&point.v<=0)break;
        }
        const total=frames[frames.length-1].time;
        row.classList.add("revealing");
        track.style.transform=translate(target);
        const animation=track.animate(frames.map(frame=>({
          transform:translate(frame.x),offset:frame.time/total
        })),{duration:total,easing:"linear"});
        motion={animation,frames};
        animation.finished.then(()=>{if(motion?.animation===animation)finish();},()=>{});
      }
      dismissals.set(row,()=>{
        if(start||row.classList.contains("deleting"))return;
        settle(false,undefined,true);
      });

      row.addEventListener("pointerdown",event=>{
        if(start||!event.isPrimary||event.button!==0||row.classList.contains("deleting"))return;
        const moving=!!motion;
        event.target.setPointerCapture?.(event.pointerId);
        grab();
        const now=performance.now();
        start={x:event.clientX,y:event.clientY,id:event.pointerId,size:row.clientWidth,
          down:now,lastFrame:now,frame:0,target:offset,direct:moving||reduced.matches,
          origin:offset,moving,onButton:button.contains(event.target),open:row.classList.contains("open"),armed:false,
          time:event.timeStamp,lastX:event.clientX,speed:0};
        dragged=false;
      });

      row.addEventListener("pointermove",event=>{
        if(!start||event.pointerId!==start.id)return;
        const dx=event.clientX-start.x,dy=event.clientY-start.y;
        if(!dragged){
          const deadZone=start.onButton?8:start.moving?3:start.open?8:16;
          if(Math.abs(dy)>deadZone&&Math.abs(dy)>=Math.abs(dx)){
            dragged=true;
            end(event);
            return;
          }
          if(Math.abs(dx)<=deadZone||dx>0&&start.origin===0)return;
          start.x+=Math.sign(dx)*deadZone;
          dragged=true;
          row.setPointerCapture?.(event.pointerId);
          $$("#historyContainer .record.open").forEach(other=>{if(other!==row)dismissals.get(other)?.();});
        }
        const dt=event.timeStamp-start.time;
        if(dt>0){
          const speed=(start.lastX-event.clientX)/dt;
          const mix=1-Math.exp(-dt/24);
          start.speed+=mix*(speed-start.speed);
          start.time=event.timeStamp;
          start.lastX=event.clientX;
        }
        const distance=Math.max(0,start.origin+start.x-event.clientX);
        const threshold=start.size*deleteRatio;
        // Increase resistance smoothly after crossing the delete threshold.
        const extra=Math.max(0,distance-threshold);
        const target=Math.min(distance,threshold)+extra/(1+extra/(start.size-threshold));
        if((target-start.target)*velocity<0)velocity=0;
        start.target=target;
        cancelAnimationFrame(start.frame);
        follow();
        // A small return margin prevents repeated buzzes from finger jitter.
        const armed=distance>=threshold-(start.armed?6:0);
        if(armed!==start.armed){
          start.armed=armed;
          button.setAttribute("aria-label",armed?"松手删除":"删除");
          haptic();
        }
      });
      function end(event){
        if(!start||event.pointerId!==start.id)return;
        const gesture=start;
        cancelAnimationFrame(gesture.frame);
        start=null;
        const released=event.type==="pointerup"&&dragged;
        if(released&&gesture.armed){
          discard();
          return;
        }
        button.setAttribute("aria-label","删除");
        if(!released){
          // A tap on the moving button still owns its click. Only suppress real drags.
          if(event.type==="pointerup"&&gesture.onButton)return;
          velocity*=Math.exp(-(performance.now()-gesture.down)/36);
          settle(gesture.open);
          return;
        }
        const decay=Math.exp(-Math.max(0,event.timeStamp-gesture.time)/36);
        velocity*=decay;
        const speed=gesture.speed*decay;
        // Only real displacement can delete. Velocity can only choose the snap point.
        const projected=gesture.target+clamp(speed*45,20);
        settle(projected>width/2,speed);
      }
      row.addEventListener("pointerup",end);
      row.addEventListener("pointercancel",end);
      row.addEventListener("lostpointercapture",event=>{if(event.target===row)end(event);});
      row.addEventListener("click",event=>{
        if(dragged&&event.detail!==0){
          event.stopPropagation();
          event.preventDefault();
          dragged=false;
        }
      },true);
      button.addEventListener("click",discard);

      async function discard(){
        const item=state.history.find(entry=>String(entry.id)===row.dataset.record);
        if(!item||row.classList.contains("deleting"))return;
        grab();
        row.classList.add("deleting");
        row.classList.remove("open","revealing");
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
          const slide=track.animate([{transform:translate(offset)},{transform:"translateX(-100%)"}],
            {duration:220,easing:"cubic-bezier(.2,.65,.3,1)",fill:"forwards"});
          // Remove the action before the collapsing row can crop its label into a red strip.
          const fade=button.animate([{opacity:1},{opacity:0}],
            {duration:140,easing:"ease-out",fill:"forwards"});
          const fold=row.animate([{height:row.offsetHeight+"px",opacity:1},{height:"0px",opacity:0}],
            {delay:140,duration:230,easing:"cubic-bezier(.32,0,.22,1)",fill:"forwards"});
          await Promise.allSettled([slide.finished,fade.finished,fold.finished]);
        }
        await remove(item,row);
      }
    }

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
