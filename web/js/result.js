// Result text, controls and 24-hour ruler.
(()=>{
  "use strict";

  function createResultView({$,pad,logic}){
    const captionNode=$("#resultCaption"),output=$("#resultValue"),copy=$("#copyButton");
    const save=$("#saveButton"),chain=$("#chainButton");
    const ruler=$("#ruler"),main=$("#rulerMain"),wrap=$("#rulerWrap");
    function renderResult(current,message,alternate,calculator){
      let caption="",big="--",hint="";
      const r=current;
      if(!r){caption=message;}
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
      if(captionNode.textContent!==caption)captionNode.textContent=caption;
      output.classList.toggle("placeholder",!r);
      if(output.innerHTML!==big){output.innerHTML=big;output.animate?.([{opacity:.35,transform:"translateY(6px)"},{opacity:1,transform:"none"}],{duration:matchMedia("(prefers-reduced-motion:reduce)").matches?0:180,easing:"ease-out"});}
      output.classList.toggle("long",r?.kind==="date"&&r.mode==="shift");
      const fixedUnits=!hint;
      if(output.disabled!==fixedUnits)output.disabled=fixedUnits;
      if(output.title!==hint)output.title=hint;
      output.classList.toggle("weeks",alternate&&r?.kind==="date");
      output.classList.toggle("wide-days",!alternate&&r?.totalDays>=1000000);
      const empty=!current;
      if(copy.disabled!==empty)copy.disabled=empty;
      save.classList.toggle("idle",!current);
      const hideChain=current?.mode!=="shift";
      if(chain.hidden!==hideChain)chain.hidden=hideChain;
      renderRuler(current,calculator);
    }

    function renderRuler(current,calculator){
      ruler.classList.toggle("off",calculator!=="time");
      if(calculator!=="time")return;
      let from=0,length=0;
      if(current&&current.kind==="time"){
        const minutes=text=>Number(text.slice(0,2))*60+Number(text.slice(3));
        if(current.mode==="diff"){from=minutes(current.start);length=current.totalMinutes;}
        else{from=minutes(current.direction==="back"?current.result:current.base);length=Math.min(current.amountMinutes,1440);}
      }
      const percent=value=>`${value/14.4}%`;
      main.style.left=percent(from);
      main.style.width=percent(Math.min(length,1440-from));
      wrap.style.width=percent(Math.max(0,from+length-1440));
    }

    return renderResult;
  }

  globalThis.TimeCalculatorResult={createResultView};
})();
