"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const web = process.env.APK_WEB_ROOT || path.join(__dirname,"../web");
require(path.join(web,"js/logic.js"));
require(path.join(web,"js/storage.js"));
require(path.join(web,"js/swipe.js"));
require(path.join(web,"js/history.js"));

const logic = globalThis.TimeCalculatorLogic;
const {DEFAULT_SETTINGS, createStorage} = globalThis.TimeCalculatorStorage;
const {createHistory} = globalThis.TimeCalculatorHistory;

function state() {
  return {
    calculator: "time", mode: "diff", direction: "back",
    history: [], settings: {...DEFAULT_SETTINGS}
  };
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    data
  };
}

test("time and date calculations keep boundary behavior", () => {
  assert.equal(logic.minutesToTime(23 * 60 + 90), "00:30");
  assert.equal(logic.minutesToTime(-1), "23:59");
  assert.equal(logic.formatDuration(165), "2小时45分");
  assert.equal(logic.formatDuration(0), "0分");
  assert.equal(logic.formatShiftDuration({inputHours: "1", inputMinutes: "30", amountMinutes: 90}), "1小时30分钟");
  assert.equal(logic.dateDiffDays(new Date(Date.UTC(2024, 1, 28)), new Date(Date.UTC(2024, 2, 1))), 2);
  assert.equal(logic.dateToIso(logic.addDays(new Date(Date.UTC(2024, 1, 28)), 2)), "2024-03-01");
  assert.equal(logic.dateToIso(logic.addDays(new Date(Date.UTC(2025, 0, 1)), -1)), "2024-12-31");
});

test("saved settings and history still load and trim", () => {
  const savedHistory = Array.from({length: 35}, (_, id) => ({id,kind:"time",mode:"diff",start:"09:00",end:"10:00"}));
  const memory = memoryStorage({
    timeCalculator31History: JSON.stringify(savedHistory),
    timeCalculator31Settings: JSON.stringify({
      settings: {appearance: "light", autoSave: true},
      lastCalculator: "time", lastMode: "shift", lastDirection: "forward"
    })
  });
  const current = state();
  createStorage(current,() => memory).loadState();
  assert.equal(current.calculator, "time");
  assert.equal(current.mode, "shift");
  assert.equal(current.direction, "forward");
  assert.equal(current.history.length, 30);
  assert.equal(JSON.parse(memory.data.get("timeCalculator31History")).length, 35);
});

test("only current settings and history keys are accessed",()=>{
  const memory=memoryStorage();
  const {SETTINGS,HISTORY}=globalThis.TimeCalculatorStorage;
  const accessed=new Set();
  const store=createStorage(state(),()=>({
    getItem(key){accessed.add(key);return memory.getItem(key);},
    setItem(key,value){accessed.add(key);memory.setItem(key,value);}
  }));
  assert.ok(store.loadState());
  assert.ok(store.saveState());
  assert.deepEqual(accessed,new Set([SETTINGS,HISTORY]));
});

test("bad settings default safely and unknown fields are dropped on both read and write",()=>{
  const {SETTINGS}=globalThis.TimeCalculatorStorage;
  const memory=memoryStorage({[SETTINGS]:JSON.stringify({settings:{appearance:"unknown",autoSave:"true",extra:true}})});
  const current=state(),store=createStorage(current,()=>memory);
  assert.ok(store.loadState());
  assert.deepEqual(current.settings,{appearance:"dark",autoSave:false});
  current.settings={appearance:"system",autoSave:true,extra:1};
  assert.ok(store.saveState());
  assert.deepEqual(JSON.parse(memory.getItem(SETTINGS)).settings,{appearance:"system",autoSave:true});
});

test("keypad input is validated and solved", () => {
  const solve = (...args) => logic.solve(...args);
  assert.equal(solve("time", "diff", ["2230", "0715"]).record.totalMinutes, 525);
  assert.equal(solve("time", "shift", ["0900", "8", "30"], "forward").record.result, "17:30");
  assert.equal(solve("date", "diff", ["20270206", "20261224"]).record.totalDays, 44);
  assert.equal(solve("date", "shift", ["20261224", "100"], "forward").record.result, "2027-04-03");
  for (const bad of [
    ["time", "diff", ["2460", "0100"]],
    ["time", "shift", ["0900", "1.5", ""]],
    ["date", "diff", ["20260230", "20260301"]],
    ["date", "shift", ["20261224", "99999999999"], "forward"],
    ["date", "shift", ["20261224", "1.5"], "back"],
    ["date", "shift", ["99991231", "1"], "forward"]
  ]) assert.equal(solve(...bad).ok, false, bad.join(" "));
});

test("keypad digits are completed and filtered", () => {
  const type = (kind, keys) => [...keys].reduce((text, key) => logic.appendDigit(kind, text, key), "");
  assert.equal(type("time", "930"), "0930");
  assert.equal(type("time", "275"), "0275".slice(0, 2) + "07" );
  assert.equal(type("time", "2359"), "2359");
  assert.equal(type("date", "202635"), "20260305");
  assert.equal(type("date", "20261232"), "2026123");
  assert.equal(type("date", "20261224"), "20261224");
});

test("history respects the record limit", async () => {
  const current = state();
  const history = createHistory({state: current, limit: 10, toast: () => {}, changeHistory: change => change(current.history),
    formatDuration: logic.formatDuration, formatShiftDuration: logic.formatShiftDuration});
  for (let id = 1; id <= 12; id++) await history.addHistory({totalMinutes:id});
  assert.equal(current.history.length, 10);
  assert.equal(current.history[0].totalMinutes, 12);
});

test("Shared assets load all modules in order", () => {
  const root = web;
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  if (process.env.APK_WEB_ROOT) {
    assert.doesNotMatch(html,/webmanifest|serviceWorker|web-only/);
    assert.match(html,/Content-Security-Policy/);
    assert.doesNotMatch(fs.readFileSync(path.join(root,"js/app.js"),"utf8"),/serviceWorker/);
  } else {
    assert.match(html,/manifest.webmanifest/);
  }
  const scripts = [...html.matchAll(/<script src="\.\/([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(scripts, ["js/logic.js", "js/storage.js", "js/swipe.js", "js/history.js", "js/result.js", "js/calculator.js", "js/app.js"]);
  for (const script of scripts) {
    if (!process.env.APK_WEB_ROOT) assert.ok(fs.readFileSync(path.join(root,"sw.js"),"utf8").includes("./"+script));
    assert.ok(fs.existsSync(path.join(root, script)), `${script} exists`);
  }
});

test("first paint uses the saved theme before styles load", () => {
  const html = fs.readFileSync(path.join(web, "index.html"), "utf8");
  const head = html.slice(0, html.indexOf("</head>"));
  const bootstrap = head.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(bootstrap);
  assert.ok(head.indexOf("<script>") < head.indexOf('href="./css/style.css"'));

  function firstTheme(initial, systemDark = false) {
    const classes = new Set();
    const meta = {content: "#ffffff"};
    const document = {
      documentElement: {
        classList: {toggle(name, enabled) {enabled ? classes.add(name) : classes.delete(name);}},
        style: {}
      },
      querySelector: () => meta
    };
    vm.runInNewContext(bootstrap, {
      document,
      localStorage: memoryStorage(initial),
      window: {matchMedia: () => ({matches: systemDark})}
    });
    return {light: classes.has("theme-light"), colorScheme: document.documentElement.style.colorScheme, meta: meta.content};
  }

  assert.deepEqual(firstTheme({}), {light: false, colorScheme: "dark", meta: "#000000"});
  assert.deepEqual(firstTheme({timeCalculator31Settings: JSON.stringify({settings: {appearance: "dark"}})}), {light: false, colorScheme: "dark", meta: "#000000"});
  assert.equal(firstTheme({timeCalculator31Settings: JSON.stringify({settings: {appearance: "system"}})}, true).light, false);
  assert.equal(firstTheme({timeCalculator31Settings: JSON.stringify({settings: {appearance: "light"}})}).light, true);
});

test("all 2,073,600 pairs of clock minutes", () => {
  const times=Array.from({length:1440},(_,i)=>String(Math.floor(i/60)).padStart(2,"0")+String(i%60).padStart(2,"0"));
  for(let a=0;a<1440;a++)for(let b=0;b<1440;b++){
    const result=logic.solve("time","diff",[times[a],times[b]]).record;
    assert.equal(result.totalMinutes,b>=a?b-a:1440-a+b);
    assert.equal(result.crossedDay,b<a);
  }
});

test("empty, zero, negative and multi-day shifts",()=>{
  for(const [kind,base,expected] of [["time","0900","09:00"],["date","20240229","2024-02-29"]]){
    assert.equal(logic.solve(kind,"shift",[base,""],"back").ok,false);
    assert.equal(logic.solve(kind,"shift",[base,"0"],"back").record.result,expected);
  }
  assert.equal(logic.solve("time","shift",["0001","48","2"],"back").record.dayOffset,-3);
  assert.equal(logic.solve("time","shift",["2300","49"],"forward").record.dayOffset,3);
  assert.equal(logic.solve("date","shift",["10000101","1"],"back").ok,false);
  assert.equal(logic.parseDate("19000229"),null);
  assert.ok(logic.parseDate("20000229"));
});

test("civil dates are independent of time zone and skipped local days",()=>{
  const original=process.env.TZ;
  try{
    for(const zone of ["Pacific/Apia","Asia/Shanghai","America/New_York","UTC"]){
      process.env.TZ=zone;
      assert.equal(logic.solve("date","shift",["20111229","1"],"forward").record.result,"2011-12-30");
      assert.equal(logic.solve("date","diff",["20111229","20111231"]).record.totalDays,2);
      assert.equal(logic.solve("date","shift",["20240310","1"],"back").record.result,"2024-03-09");
    }
  }finally{if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});

test("preserve preferences, reject malformed history, recompute answers",async()=>{
  const {HISTORY,SETTINGS}=globalThis.TimeCalculatorStorage;
  const settings={appearance:"light",autoSave:true};
  const valid={id:100,kind:"time",mode:"shift",base:"09:00",inputHours:"8",inputMinutes:"30",direction:"forward",result:"00:00"};
  const rows=[null,{},valid,{...valid,inputHours:"<b>7</b>"},{...valid,base:"10:00"}];
  const memory=memoryStorage({[HISTORY]:JSON.stringify(rows),[SETTINGS]:JSON.stringify({settings})});
  const current=state(),store=createStorage(current,()=>memory);
  assert.ok(store.loadState());
  assert.deepEqual(current.history.map(row=>row.result),["17:30","18:30"]);
  assert.notEqual(current.history[0].id,current.history[1].id);
  assert.ok(store.saveState());
  assert.deepEqual(JSON.parse(memory.getItem(SETTINGS)).settings,settings);
  await store.changeHistory(rows=>{rows.length=0;});
  store.loadState();
  assert.equal(memory.getItem(HISTORY),"[]");
  assert.deepEqual(current.history,[]);
});

test("invalid JSON does not block startup or silently overwrite damaged records",async()=>{
  const {HISTORY}=globalThis.TimeCalculatorStorage;
  const memory=memoryStorage({[HISTORY]:"[invalid"});
  const current=state(),store=createStorage(current,()=>memory);
  const warn=console.warn;
  const warnings=[];
  console.warn=(...args)=>warnings.push(args);
  try{
    assert.equal(store.loadState(),true);
    assert.equal(memory.getItem(HISTORY+".invalid"),"[invalid");
    assert.ok(await store.changeHistory(rows=>rows.push({id:1,kind:"time",mode:"diff",start:"10:00",end:"12:00"})));
    assert.ok(store.refresh());
    assert.equal(current.history[0].totalMinutes,120);
    assert.ok(warnings.length>0);
  }finally{console.warn=warn;}
});
