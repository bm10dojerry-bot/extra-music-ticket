const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const source=fs.readFileSync(require("node:path").join(__dirname,"../app/api/admin/ai-sales/route.ts"),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const chatId="00000000-0000-4000-8000-000000000001";
const pageId="1223940670813189";
function fixture({managedPages=[pageId],actor={id:"owner",role:"admin"},chatExists=true,settings={enabled:true,provider_checked_at:"2026-11-30",provider_error:null},result={outcome:"updated",mode:"manual",paused:true,in_flight:false}}={}){
 const calls=[],afterCalls=[],auth=[];
 const mocks={
  "next/server":{NextResponse:{json:(body,init)=>new Response(JSON.stringify(body),{...init,headers:{"content-type":"application/json",...init.headers}})},after:fn=>afterCalls.push(fn)},
  "../../../../lib/staff-auth":{requireRole:async roles=>{auth.push(roles);return actor&&roles.includes(actor.role)?actor:null;},staffDb:async path=>{calls.push(["db",path]);return chatExists?[{id:chatId}]:[];}},
  "../../../../lib/facebook-messenger":{getMessengerConfig:()=>({pageId})},
  "../../../../lib/messenger-page-scope":{managedMessengerPageIds:async()=>managedPages,withMessengerPage:async(_id,work)=>work()},
  "../../../../lib/facebook-page-connection":{},
  "../../../../lib/facebook-page-oauth":{},
  "../../../../lib/ai-sales":{aiRpc:async(name,args)=>{calls.push(["rpc",name,args]);return result;},getAiSalesSettings:async()=>settings,aiSalesConfigurationReady:()=>true,runAiSalesQueue:async()=>{throw Error("Test must not run an external worker");}},
  "../../../../lib/ai-sales-policy":{AI_SALES_MODEL:"fixture",AI_SALES_MODEL_LABEL:"fixture"},
  "../../../../lib/ai-sales-watchdog":{listAiSalesWatchdog:async()=>({status:"ok",issues:[],limited:false})},
  "../../../../lib/ai-sales-notifications":{sendAiSalesOwnerNotifications:async()=>{throw Error("Test must not send notifications");}}
 };
 const mod={exports:{}};
 new Function("require","module","exports",code)(n=>{if(!(n in mocks))throw Error("Unexpected import "+n);return mocks[n];},mod,mod.exports);
 const request=(input={action:"set_mode",chatId,mode:"manual"},origin="https://iextra.net")=>new Request("https://iextra.net/api/admin/ai-sales",{method:"PATCH",headers:{host:"iextra.net",...(origin?{origin}:{}),"content-type":"application/json"},body:JSON.stringify(input)});
 return {...mod.exports,calls,afterCalls,auth,request};
}
test("cross-origin and absent-origin requests cannot reach admin RPC",async()=>{
 for(const origin of ["https://elsewhere.invalid",null]){
  const f=fixture(),r=await f.PATCH(f.request(undefined,origin));
  assert.equal(r.status,403);assert.deepEqual(f.calls,[]);assert.deepEqual(f.auth,[]);
 }
});
test("unauthenticated and Sale actors cannot pause AI",async()=>{
 for(const actor of [null,{id:chatId,role:"sale"}]){
  const f=fixture({actor}),r=await f.PATCH(f.request());
  assert.equal(r.status,403);assert.deepEqual(f.calls,[]);assert.deepEqual(f.auth,[["admin"]]);
 }
});
test("owner session pauses only the page-scoped chat and exposes in-flight truth",async()=>{
 const f=fixture({result:{outcome:"updated",mode:"manual",paused:true,in_flight:true}}),r=await f.PATCH(f.request());
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,mode:"manual",paused:true,inFlight:true});
 assert.deepEqual(f.calls.filter(x=>x[0]==="rpc"),[["rpc","admin_set_mode",{p_page_id:pageId,p_chat_id:chatId,p_mode:"manual"}]]);
 assert.match(f.calls.find(x=>x[0]==="db")[1],new RegExp("id=eq."+chatId+".*channel=eq.messenger.*messenger_page_id=eq."+pageId));
 assert.equal(f.afterCalls.length,1);
});
test("chat outside the connected page is rejected before RPC",async()=>{
 const f=fixture({chatExists:false}),r=await f.PATCH(f.request());
 assert.equal(r.status,404);assert.equal(f.calls.filter(x=>x[0]==="rpc").length,0);assert.equal(f.afterCalls.length,0);
});
test("blocked or mismatched database outcomes do not claim success",async()=>{
 for(const result of [{outcome:"blocked",mode:"auto",paused:false},{outcome:"updated",mode:"auto",paused:false}]){
  const f=fixture({result}),r=await f.PATCH(f.request());
  assert.equal(r.status,409);assert.equal(f.afterCalls.length,0);
 }
});
test("explicit resume requires healthy enabled AI and uses the admin RPC",async()=>{
 const f=fixture({result:{outcome:"updated",mode:"auto",paused:false,in_flight:false}}),r=await f.PATCH(f.request({action:"set_mode",chatId,mode:"ai"}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,mode:"ai",paused:false,inFlight:false});
 assert.deepEqual(f.calls.filter(x=>x[0]==="rpc"),[["rpc","admin_set_mode",{p_page_id:pageId,p_chat_id:chatId,p_mode:"auto"}]]);
 for(const settings of [null,{enabled:false},{enabled:true,provider_checked_at:null},{enabled:true,provider_checked_at:"today",provider_error:"provider down"}]){
  const blocked=fixture({settings}),res=await blocked.PATCH(blocked.request({action:"set_mode",chatId,mode:"ai"}));
  assert.equal(res.status,409);assert.equal(blocked.calls.length,0);
 }
});
test("malformed chat id and mode never invoke a control RPC",async()=>{
 for(const input of [{action:"set_mode",chatId:"invalid",mode:"manual"},{action:"set_mode",chatId,mode:"all"}]){
  const f=fixture(),r=await f.PATCH(f.request(input));assert.equal(r.status,400);assert.equal(f.calls.length,0);
 }
});


test("an admin can take over a chat on a connected second Page only",async()=>{
 const second="872878119252348";
 const f=fixture({managedPages:[pageId,second]});
 const makeRequest=id=>new Request("https://iextra.net/api/admin/ai-sales?pageId="+id,{
  method:"PATCH",headers:{host:"iextra.net",origin:"https://iextra.net","content-type":"application/json"},
  body:JSON.stringify({action:"set_mode",chatId,mode:"manual"}),
 });
 assert.equal((await f.PATCH(makeRequest("10000000000999"))).status,404);
 assert.deepEqual(f.calls,[]);
 assert.equal((await f.PATCH(makeRequest(second))).status,200);
 assert.equal(f.calls.find(x=>x[0]==="rpc")[2].p_page_id,second);
 assert.match(f.calls.find(x=>x[0]==="db")[1],new RegExp("messenger_page_id=eq."+second));
});
