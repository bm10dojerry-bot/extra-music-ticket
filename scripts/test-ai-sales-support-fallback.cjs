"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");

// Execute the actual support branch emitted by the production build transform.
// All dependencies are closed in-memory doubles; these tests never contact
// Messenger, read customer data, reserve a seat, or create a production order.
const patch=fs.readFileSync(path.join(__dirname,"apply-ai-sales-24.cjs"),"utf8");
const start=patch.indexOf("'  if(needsSupport){',");
const end=patch.indexOf("\n'  if(!action){',",start);
assert.ok(start>=0&&end>start,"Expected one support branch in the build transform");
assert.equal(patch.indexOf("'  if(needsSupport){',",start+1),-1);
const branch=vm.runInNewContext("["+patch.slice(start,end)+"]").join("\n");
const run=vm.runInNewContext("(async function(d){const {needsSupport,latest,currentOrder,state,latestQuote,history,autoClarification,guard,sendAiSalesMessage,setState,handoffToSale,job,chat,action}=d;\n"+branch+"\nreturn 'continued';})");

function fixture(options={}){
 const trace=[];
 const knownReply={purpose:"reply",body:"Dạ, em đã ghi nhận các thông tin mình cung cấp. Hệ thống chưa hoàn tất lập đơn, em cần nhờ bộ phận phụ trách kiểm tra thêm. Mình không cần gửi lại thông tin ạ."};
 const d={
  needsSupport:true,latest:{body:"Khách mẫu; 0900000000; fixture@example.com"},
  currentOrder:null,state:null,latestQuote:{id:"fixture-quote"},history:[],
  autoClarification:()=>null,
  job:{id:"fixture-job",lease_token:"fixture-lease"},chat:{id:"fixture-chat"},
  action:knownReply,
  guard:async()=>{trace.push("guard");if(options.stale)throw new Error("Job is no longer current");},
  sendAiSalesMessage:async(_job,_chat,action)=>{
   trace.push({send:JSON.parse(JSON.stringify(action))});
   if(options.sendFailure)throw new Error("Provider acknowledgement missing");
  },
  setState:async(_job,status,summary,reason)=>{trace.push({state:status,summary,reason});},
  handoffToSale:async(_job,summary,reason,code)=>{trace.push({handoff:{summary,reason,code}});},
  ...options.dependencies,
 };
 return {trace,d,run:()=>run(d)};
}

test("a failed checkout sends its existing factual reply before guarded handoff",async()=>{
 const f=fixture();await f.run();
 assert.equal(f.trace[0],"guard");
 assert.deepEqual(f.trace[1],{send:f.d.action});
 assert.equal(f.trace.filter(x=>x.send).length,1);
 assert.ok(f.trace[2].handoff);
 assert.equal(f.trace[2].handoff.code,null);
 assert.equal(f.trace.filter(x=>x.state).length,0);
 assert.doesNotMatch(f.trace[1].send.body,/đã giữ ghế|đã thanh toán|chuyển khoản ngay|QR thanh toán/i);
});

test("an existing order link is preserved without sending a new payment instruction",async()=>{
 const f=fixture({dependencies:{currentOrder:{code:"EX0000000000000001",status:"pending"}}});
 await f.run();
 assert.equal(f.trace.filter(x=>x.send).length,1);
 assert.equal(f.trace.find(x=>x.handoff).handoff.code,"EX0000000000000001");
 assert.equal(f.trace.find(x=>x.send).send.purpose,"reply");
});

test("support with no reply uses a neutral fallback without order or hold claims",async()=>{
 const f=fixture({dependencies:{action:undefined}});await f.run();
 const sent=f.trace.filter(x=>x.send);
 assert.equal(sent.length,1);assert.equal(sent[0].send.purpose,"reply");
 assert.match(sent[0].send.body,/cần kiểm tra thêm/);
 assert.doesNotMatch(sent[0].send.body,/đã giữ|đã tạo đơn|đã thanh toán|chưa tạo đơn|QR|đã chuyển|sẽ liên hệ/i);
 assert.ok(f.trace.at(-1).handoff);
});

test("a stale job cannot send the fallback or change handoff state",async()=>{
 const f=fixture({stale:true});
 await assert.rejects(f.run(),/Job is no longer current/);
 assert.deepEqual(f.trace,["guard"]);
});

test("a support branch cannot reuse an unrelated payment action",async()=>{
 const f=fixture({dependencies:{action:{purpose:"payment",body:"Unverified payment text",orderCode:"EX0000000000000001"}}});
 await f.run();
 const sent=f.trace.find(x=>x.send).send;
 assert.equal(sent.purpose,"reply");
 assert.match(sent.body,/cần kiểm tra thêm/);
 assert.equal(sent.orderCode,undefined);
 assert.doesNotMatch(sent.body,/Unverified payment text/);
});

test("an uncertain send is propagated instead of being marked completed",async()=>{
 const f=fixture({sendFailure:true});
 await assert.rejects(f.run(),/Provider acknowledgement missing/);
 assert.equal(f.trace.filter(x=>x.send).length,1);
 assert.equal(f.trace.filter(x=>x.handoff).length,0);
 assert.equal(f.trace.filter(x=>x.state).length,0);
});

test("an existing one-question clarification still sends once without handoff",async()=>{
 const clarification="Mình muốn xem đêm nhạc nào ạ?";
 const f=fixture({dependencies:{latestQuote:null,autoClarification:()=>clarification}});
 await f.run();
 assert.equal(f.trace.filter(x=>x.send).length,1);
 assert.equal(f.trace.find(x=>x.send).send.body,clarification);
 assert.equal(f.trace.filter(x=>x.handoff).length,0);
 assert.equal(f.trace.find(x=>x.state).state,"in_progress");
});

test("a normal successful action bypasses the support fallback entirely",async()=>{
 const f=fixture({dependencies:{needsSupport:false,action:{purpose:"payment",body:"Verified payment text"}}});
 assert.equal(await f.run(),"continued");
 assert.deepEqual(f.trace,[]);
});
