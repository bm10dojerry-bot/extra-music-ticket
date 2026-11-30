"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
const source=fs.readFileSync("lib/ai-sales-watchdog.ts","utf8");
const worker=fs.readFileSync("lib/ai-sales.ts","utf8");
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const page="1223940670813189",chat="00000000-0000-4000-8000-000000000001",order="EX0123456789ABCDEF";
const issue={issue_key:"watchdog:paid:"+order,chat_id:chat,customer_name:"Fixture",order_code:order,kind:"paid",since_at:"2026-11-30T12:00:00Z",paused:false,reason:"Chưa giao vé",priority:1,source_message_id:10,private_value:"fixture"};
function harness({settings={page_id:page,enabled:true,provider_checked_at:"2026-11-30",provider_error:null},ready=true,rows=[issue],metrics={alerts:1,recovered:1,skipped:0,errors:0},fail=false}={}){
 const calls=[],mod={exports:{}};
 const mocks={"server-only":{},"./staff-auth":{staffDb:async(path,init)=>{calls.push({path,body:JSON.parse(init.body)});if(fail)throw Error("fixture");return path.endsWith("candidates")?rows:metrics;}},"./ai-sales":{getAiSalesSettings:async()=>settings,aiSalesConfigurationReady:()=>ready}};
 new Function("require","module","exports",code)(id=>{assert.ok(id in mocks,id);return mocks[id];},mod,mod.exports);return {...mod.exports,calls};
}
const orig=process.env.VERCEL_ENV,flag=process.env.EXTRA_AI_WATCHDOG;
test("preview never writes; opt-out never writes",async()=>{
 process.env.VERCEL_ENV="preview";delete process.env.EXTRA_AI_WATCHDOG;let h=harness();assert.equal((await h.runAiSalesWatchdog()).status,"disabled");assert.equal(h.calls.length,0);
 process.env.VERCEL_ENV="production";process.env.EXTRA_AI_WATCHDOG="0";h=harness();assert.equal((await h.runAiSalesWatchdog()).status,"disabled");assert.equal(h.calls.length,0);delete process.env.EXTRA_AI_WATCHDOG;
});
test("production watchdog scopes page and permits safe recovery only with ready AI",async()=>{
 process.env.VERCEL_ENV="production";const h=harness();assert.deepEqual(await h.runAiSalesWatchdog(),{status:"ok",alerts:1,recovered:1,skipped:0,errors:0});
 assert.deepEqual(h.calls,[{path:"rpc/extra_messenger_ai_watchdog_run",body:{p_page_id:page,p_allow_recovery:true,p_limit:10}}]);
 for(const opts of [{ready:false},{settings:{page_id:page,enabled:false,provider_checked_at:"today",provider_error:null}},{settings:{page_id:page,enabled:true,provider_checked_at:null,provider_error:null}},{settings:{page_id:page,enabled:true,provider_checked_at:"today",provider_error:"down"}}]){
 const a=harness(opts);await a.runAiSalesWatchdog();assert.equal(a.calls[0].body.p_allow_recovery,false);
 }
});
test("no connected page is unavailable; partial and unavailable are not success",async()=>{
 const h=harness({settings:null});assert.equal((await h.runAiSalesWatchdog()).status,"unavailable");assert.equal(h.calls.length,0);
 assert.equal((await harness({fail:true}).runAiSalesWatchdog()).status,"unavailable");
 assert.equal((await harness({metrics:{alerts:0,recovered:0,skipped:0,errors:1}}).runAiSalesWatchdog()).status,"partial");
 assert.equal((await harness({metrics:{alerts:"0",recovered:0,skipped:0,errors:0}}).runAiSalesWatchdog()).status,"unavailable");
});
test("Admin live report excludes arbitrary DB fields, distinguishes failure from zero",async()=>{
 let h=harness();let r=await h.listAiSalesWatchdog(page);assert.equal(r.status,"ok");assert.equal(r.issues[0].order_code,order);assert.equal("private_value" in r.issues[0],false);assert.equal("source_message_id" in r.issues[0],false);assert.equal(h.calls[0].body.p_new_only,false);
 r=await harness({rows:[]}).listAiSalesWatchdog(page);assert.equal(r.status,"ok");assert.equal(r.issues.length,0);
 for(const opts of [{fail:true},{rows:[{...issue,chat_id:"invalid"}]}])assert.equal((await harness(opts).listAiSalesWatchdog(page)).status,"unavailable");
 h=harness();assert.equal((await h.listAiSalesWatchdog("x&bad")).status,"unavailable");assert.equal(h.calls.length,0);
});
test("Admin report limits displayed rows truthfully",async()=>{
 const h=harness({rows:Array.from({length:51},(_,i)=>({...issue,issue_key:"watchdog:wait:"+i,kind:"wait",order_code:null}))});
 const r=await h.listAiSalesWatchdog(page);assert.equal(r.issues.length,50);assert.equal(r.limited,true);
});
test("watchdog paid recovery skips only email, leaves original delivery and payment checks",()=>{
 const ast=ts.createSourceFile("worker.ts",worker,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const f=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="handlePaid");assert.ok(f);
 const s=f.getText(ast);
 assert.match(s,/job\.kind==="paid_ticket"&&job\.watchdog_messenger_only===true/);
 assert.match(s,/getAiOrderStatus\(chat.id,code\)/);assert.match(s,/getAiPaidTicketDelivery\(chat\.id,code(?:,|\))/);
 assert.match(s,/order.status!=="paid"/);assert.match(s,/sendAiSalesMessage\(job,chat,\{purpose:"ticket"/);
 const compiled=ts.transpileModule(s+";module.exports={handlePaid};",{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 return (async()=>{for(const only of [false,true]){
  const calls=[],mod={exports:{}};const guard=async()=>{},staffDb=async()=>[],getAiOrderStatus=async()=>({status:"paid"}),deliverTickets=async()=>calls.push("email"),getAiPaidTicketDelivery=async()=>({message:"verified",emailStatus:"queued"}),withinMessengerReplyWindow=()=>true,sendAiSalesMessage=async()=>calls.push("messenger"),aiRpc=async()=>({outcome:"recorded"}),extraPaymentAddress=()=>"mình",extraTicketAddressHistory=async()=>[];
  new Function("module","guard","staffDb","getAiOrderStatus","deliverTickets","getAiPaidTicketDelivery","withinMessengerReplyWindow","sendAiSalesMessage","aiRpc","extraPaymentAddress","extraTicketAddressHistory",compiled)(mod,guard,staffDb,getAiOrderStatus,deliverTickets,getAiPaidTicketDelivery,withinMessengerReplyWindow,sendAiSalesMessage,aiRpc,extraPaymentAddress,extraTicketAddressHistory);
  await mod.exports.handlePaid({kind:"paid_ticket",watchdog_messenger_only:only},{id:chat,last_customer_at:"now"},order);assert.deepEqual(calls,only?["messenger"]:["email","messenger"]);
 }})();
});
test.after(()=>{if(orig===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=orig;if(flag===undefined)delete process.env.EXTRA_AI_WATCHDOG;else process.env.EXTRA_AI_WATCHDOG=flag;});
