// Pure time and date calculations and result formatting.
(()=>{
  "use strict";
  const pad=value=>String(value).padStart(2,"0");

  function normalizeMinutes(total){return ((total%1440)+1440)%1440;}
  function minutesToTime(total){const value=normalizeMinutes(total);return `${pad(Math.floor(value/60))}:${pad(value%60)}`;}
  function formatDuration(total){const hours=Math.floor(total/60),minutes=total%60;return `${hours?`${hours}小时`:""}${minutes?`${minutes}分`:""}`||"0分";}
  function formatShiftDuration(result){
    const hasOriginalInput=result.inputHours!==undefined||result.inputMinutes!==undefined;
    if(!hasOriginalInput)return formatDuration(result.amountMinutes);
    const hours=String(result.inputHours??"").trim(),minutes=String(result.inputMinutes??"").trim();
    return `${hours!==""?`${hours}小时`:""}${minutes!==""?`${minutes}分钟`:""}`||formatDuration(result.amountMinutes);
  }
  function dayLabel(offset){
    if(!offset)return "";
    if(Math.abs(offset)===1)return offset<0?"前一天":"次日";
    return Math.abs(offset)+(offset<0?"天前":"天后");
  }
  // Calendar dates stay at UTC midnight, independent of local clock transitions.
  function dateToIso(date){return `${date.getUTCFullYear()}-${pad(date.getUTCMonth()+1)}-${pad(date.getUTCDate())}`;}
  function formatDate(date){return `${date.getUTCFullYear()}年${pad(date.getUTCMonth()+1)}月${pad(date.getUTCDate())}日`;}
  function dateDiffDays(start,end){return Math.round((end-start)/86400000);}
  function addDays(date,amount){const result=new Date(date);result.setUTCDate(result.getUTCDate()+amount);return result;}

  // Keypad input: digit strings in, result records out.
  function parseTime(text){
    if(!/^\d{4}$/.test(text||""))return null;
    const hour=Number(text.slice(0,2)),minute=Number(text.slice(2));
    return hour<24&&minute<60?hour*60+minute:null;
  }
  function parseDate(text){
    if(!/^\d{8}$/.test(text||""))return null;
    const year=Number(text.slice(0,4)),month=Number(text.slice(4,6)),day=Number(text.slice(6));
    const date=new Date(Date.UTC(year,month-1,day));
    return year>=1000&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?date:null;
  }
  // Appends one keypad digit to a time/date string, inserting the implied zero
  // (typing 9 as an hour means 09) and ignoring digits that can never be valid.
  function appendDigit(type,text,digit){
    const at=text.length,d=Number(digit),previous=text[at-1];
    if(at>=(type==="time"?4:8))return text;
    if(type==="time"){
      if(at===0&&d>2)return "0"+digit;
      if(at===1&&text==="2"&&d>3)return appendDigit(type,"02",digit);
      if(at===2&&d>5)return text+"0"+digit;
      return text+digit;
    }
    if(at===4&&d>1)return text+"0"+digit;
    if(at===5){
      if(previous==="1"&&d>2)return appendDigit(type,text.slice(0,4)+"01",digit);
      if(previous==="0"&&d===0)return text;
    }
    if(at===6&&d>3)return text+"0"+digit;
    if(at===7&&((previous==="3"&&d>1)||(previous==="0"&&d===0)))return text;
    return text+digit;
  }
  function solve(calculator,mode,values,direction){
    const fail=message=>({ok:false,message});
    const waiting=(text,length,label)=>fail(text.length===length?`${label}无效`:"");
    const [first="",second="",third=""]=values;
    if(calculator==="time"){
      const start=parseTime(first);
      if(start===null)return waiting(first,4,"时间");
      if(mode==="diff"){
        const end=parseTime(second);
        if(end===null)return waiting(second,4,"时间");
        return {ok:true,record:{kind:"time",mode,start:minutesToTime(start),end:minutesToTime(end),totalMinutes:normalizeMinutes(end-start),crossedDay:end<start}};
      }
      if(!/^\d{0,4}$/.test(second)||!/^\d{0,4}$/.test(third))return fail("时长无效");
      const amount=Number(second)*60+Number(third);
      if(second===""&&third==="")return fail("");
      const raw=direction==="back"?start-amount:start+amount;
      return {ok:true,record:{kind:"time",mode,base:minutesToTime(start),direction,inputHours:second,inputMinutes:third,amountMinutes:amount,result:minutesToTime(raw),dayOffset:Math.floor(raw/1440),crossedDay:raw<0||raw>=1440}};
    }
    const start=parseDate(first);
    if(!start)return waiting(first,8,"日期");
    if(mode==="diff"){
      const end=parseDate(second);
      if(!end)return waiting(second,8,"日期");
      const difference=dateDiffDays(start,end),[from,to]=difference<0?[end,start]:[start,end];
      return {ok:true,record:{kind:"date",mode,start:dateToIso(from),end:dateToIso(to),startText:formatDate(from),endText:formatDate(to),totalDays:Math.abs(difference)}};
    }
    if(!/^\d{0,5}$/.test(second))return fail("天数无效");
    const days=Number(second);
    if(second==="")return fail("");
    const result=addDays(start,direction==="back"?-days:days);
    if(result.getUTCFullYear()<1000||result.getUTCFullYear()>9999)return fail("超出范围");
    return {ok:true,record:{kind:"date",mode,base:dateToIso(start),baseText:formatDate(start),direction,amountDays:days,result:dateToIso(result),resultText:formatDate(result)}};
  }

  globalThis.TimeCalculatorLogic={dayLabel,parseTime,parseDate,appendDigit,solve,normalizeMinutes,minutesToTime,formatDuration,formatShiftDuration,dateToIso,formatDate,dateDiffDays,addDays};
})();
