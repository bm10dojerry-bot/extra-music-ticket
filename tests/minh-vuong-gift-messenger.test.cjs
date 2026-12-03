"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

const worker = fs.readFileSync("lib/ai-sales.ts","utf8");
const timeout = fs.readFileSync("lib/ai-sales-manual-timeout.ts","utf8");
const promo = "minh-vuong-gift";
const show = "minh-vuong-0512";
const url = "https://iextra.net/minh-vuong-giai-dieu.html?v=1#ghe";
const highlight = "Báo giá ưu đãi Giai Điệu 99.000đ";
const quote = {id:"quote", offer:promo, sentAt:new Date().toISOString(), expiresAt:new Date(Date.now()+600000).toISOString(), seats:["G16","G17"],sourceMessageId:1};

function handler(source,start,end) {
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0 && b>a,"Gift branch is installed in the generated production handler");
  const js=ts.transpileModule("async function handle(){"+source.slice(a,b)+"\nreturn 'ordinary-flow';}",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return (env)=>new Function(...Object.keys(env),js+"\nreturn handle();")(...Object.values(env));
}
const inbound=handler(worker,'  if(chat.messenger_page_id==="1223940670813189" && !isNewImage','  const reading24=');
const planTimeout=handler(timeout,' if(target?.messenger_page_id==="1223940670813189"){',' const contactHelp=');
function fixture(overrides={}){
 const calls=[],paid={code:"order",status:"pending",showId:show,amount:198000,seats:["G16","G17"]};
 const latest={id:3,sender:"customer",body:"ĐỒNG Ý"};
 const context={};
 const env={
   chat:{messenger_page_id:"1223940670813189",ai_mode:"auto"}, recognition:{},isNewImage:false, latest,
   messages:[{id:1,sender:"customer",body:"thông tin nhận vé"},{id:2,sender:"staff",staff_name:"EXTRA AI",body:highlight},latest],history:[],
   state:{},commentContext:null,currentOrder:null,latestQuote:null,context,job:{},
   MINH_VUONG_GIFT_OFFER:promo,MINH_VUONG_GIFT_SHOW_ID:show,MINH_VUONG_GIFT_PRICE:99000,
   customerDeclined:()=>false,explicitStop:()=>false,isAiPurchaseConfirmation:s=>s==="ĐỒNG Ý",
   getGiftFreeSeats:()=>{throw Error("Unexpected inventory access");},
   planMinhVuongGift:async()=>({body:"Vé Giai Điệu"}),guard:async()=>{calls.push("guard");},
   sendInbound:async(action)=>{calls.push(action);},setState:async(...args)=>{calls.push(args[1]);},
   buildMinhVuongGiftQuote:async()=>{calls.push("quote");return quote;},
   reserveAiQuote:async()=>{calls.push("reserve");return paid;},handoffToSale:async()=>{calls.push("staff");},
   handlePaid:async()=>{calls.push("ticket");},extraPaymentAddress:()=>"mình",
   renderAiQuoteMessage:()=>"ĐỒNG Ý",renderAiPaymentMessage:()=>"QR",paymentStatusReply:()=>"Trạng thái đơn",
   JobStopped:class extends Error{},AiCheckoutError:class extends Error{},
   ...overrides
 };
 return {env,calls};
}

test("promo replies run before standard price, contact and checkout, after staff and payment guards",async()=>{
 const start=worker.indexOf('  if(chat.messenger_page_id==="1223940670813189" && !isNewImage');
 assert.ok(worker.indexOf("if(asksForStaff(latest.body))")<start && worker.indexOf("if(reportedPayment||unresolvedPayment)")<start);
 assert.ok(worker.indexOf("simpleSeatQuestion(latest.body)",start)>start && worker.indexOf("  const contactEvidence=inspectBookingContacts(messages);",start)>start);
 assert.ok(worker.indexOf("if(isAiPurchaseConfirmation(latest.body)&&latestQuote?.sentAt)",start)>start);
 const {env,calls}=fixture({latestQuote:{...quote,offer:undefined}});
 assert.equal(await inbound(env),undefined);
 assert.deepEqual(calls,["guard",{purpose:"reply",body:"Vé Giai Điệu"}]);
});
test("a verified selection creates only its 99k quote and waits for explicit consent",async()=>{
 const {env,calls}=fixture({planMinhVuongGift:async()=>({checkout:{seats:["G16","G17"],name:"Test",phone:"0123456789",email:"fixture@example.com"}})});
 await inbound(env);
 assert.deepEqual(calls.slice(0,3),["guard","quote","guard"]);
 assert.equal(calls[3].purpose,"quote"); assert.equal(calls[3].quoteId,quote.id);
 assert.match(calls[3].body,/99.000đ/); assert.equal(calls[4],"in_progress");
 assert.ok(!calls.includes("reserve"));
});
test("a fresh delivered promo quote and matching paid amount produce only the guarded QR path",async()=>{
 const {env,calls}=fixture({latestQuote:quote});
 await inbound(env);
 assert.deepEqual(calls,["guard","reserve","guard",{purpose:"payment",body:"QR",orderCode:"order"},"awaiting_payment"]);
});
test("expired, interrupted and mismatched offers never issue payment",async()=>{
 for(const overrides of [{latestQuote:{...quote,expiresAt:"2000-01-01"}},{latestQuote:quote,messages:[{id:3,sender:"customer",body:"OK"}]}]){
  const {env,calls}=fixture(overrides); await inbound(env); assert.ok(!calls.includes("reserve")); assert.ok(calls.some(c=>c.purpose==="reply"));
 }
 const {env,calls}=fixture({latestQuote:quote,reserveAiQuote:async()=>({showId:show,amount:398000,seats:["G16","G17"],status:"pending"})});
 await inbound(env); assert.ok(calls.includes("staff")); assert.ok(!calls.some(c=>c.purpose==="payment"));
});
test("an open or unresolved existing order prevents a new assisted quote",async()=>{
 for(const currentOrder of [null,{status:"pending"},{status:"review"},{status:"paid"}]){
  const {env,calls}=fixture({state:{current_order_code:"existing"},currentOrder,planMinhVuongGift:async()=>({checkout:{}})});
  await inbound(env); assert.ok(!calls.includes("quote"));assert.ok(!calls.includes("reserve"));assert.equal(calls[1].purpose,"reply");
 }
});
test("ordinary, declined, image, and other Page traffic bypass the promo branch",async()=>{
 for(const overrides of [{planMinhVuongGift:async()=>null},{customerDeclined:()=>true},{isNewImage:true},{chat:{messenger_page_id:"other"}}]){
  const {env,calls}=fixture(overrides); assert.equal(await inbound(env),"ordinary-flow"); assert.deepEqual(calls,[]);
 }
});
test("timeout remains read-only and suppresses an assigned human's promo thread",async()=>{
 const env={target:{messenger_page_id:"1223940670813189"},question:"đặt giúp",logical:[],known:show,getGiftFreeSeats:async()=>[],planMinhVuongGift:async()=>({checkout:{}}),reply:body=>({body}),giftLandingPage:url};
 assert.match((await planTimeout(env)).body,/https:\/\/iextra.net\/minh-vuong-giai-dieu.html\?v=1#ghe/);
 env.target.assigned_staff_id="human";assert.equal(await planTimeout(env),null);
 assert.ok(timeout.includes('const claim=await rpc<Claim>("claim"')&&timeout.includes("const v=await verify()"));
});
