"use strict";
const fs=require("node:fs"),path=require("node:path"),test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript");
const transform=require("./apply-ai-sales-payment-claim.cjs");
function compile(source,mocks={}){
 const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports","fetch",output)(id=>id==="zod"?require("zod"):(mocks[id]||{}),mod,mod.exports,async()=>{throw Error("Unexpected network in isolated test");});
 return mod.exports;
}
const policy=compile(fs.readFileSync("lib/ai-sales-payment-claim.ts","utf8"));
function generated(file,fn){
 const local=fs.readFileSync(file,"utf8");
 if(local.includes('from "./ai-sales-payment-claim"'))return local;
 assert.ok(process.env.EXTRA_PAYMENT_TEST_BASELINE,"Run after build transforms, or supply the reviewed composed baseline for isolated tests");
 return fn(fs.readFileSync(path.join(process.env.EXTRA_PAYMENT_TEST_BASELINE,file),"utf8"));
}
const worker=generated("lib/ai-sales.ts",transform.transformWorker),timeout=generated("lib/ai-sales-manual-timeout.ts",transform.transformTimeout);
const CODE="EX0123456789ABCDEF",OTHER="EXFFFFFFFFFFFFFFFF";
const QR="https://img.vietqr.io/image/ACB-123456789-compact2.png?amount=1796000&addInfo="+CODE+"&accountName=FIXTURE";
const ORDER={code:CODE,status:"pending",showId:"fixture-show",venueId:"ccc",seats:["C01","C02","C03","C04"],amount:1796000,expiresAt:"2099-12-26T12:00:00Z",payment:{bank:"ACB",account:"123456789",holder:"FIXTURE",qr:QR}};
const baseChat={id:"fixture-chat",customer_name:"Fixture",channel:"messenger",messenger_page_id:"1223940670813189",messenger_psid:"1234567890",last_customer_at:"2026-11-30T12:00:00Z",ai_mode:"auto",status:"open"};
const job={id:"fixture-job",chat_id:baseChat.id,kind:"inbound",source_message_id:10,lease_token:"fixture-lease",attempts:1,max_attempts:4};
const stamp="2026-11-30T12:00:00Z";
const paymentTurn={id:1,sender:"staff",staff_name:"EXTRA AI",body:"Mã đơn: "+CODE+"\nNội dung chuyển khoản: "+CODE,created_at:stamp};
const customer=(body,id=10)=>({id,sender:"customer",staff_name:null,body,created_at:stamp});
function harness(body,options={}){
 const chat={...baseChat,...options.chat};
 const calls={sent:[],rpc:[],reads:[],model:0,recognition:0,booking:0,tickets:0,orderReads:0};
 const history=options.history||[paymentTurn,customer(body)];
 const state={status:"awaiting_payment",summary:null,reason:null,current_order_code:CODE,...options.state};
 const current={...ORDER,...options.order};
 let guardCount=0;
 const staffDb=async(url,init)=>{
  if(url.startsWith("rpc/")){
   const params=JSON.parse(init.body),name=url.slice("rpc/extra_messenger_ai_".length);calls.rpc.push({name,...params});
   if(name==="guard"){guardCount++;return {outcome:guardCount===options.guardFailAt?"stopped":"ok"};}
   if(name==="begin_send"&&options.seen?.has(params.p_dedupe_key))return {outcome:"already_sent"};
   if(name==="begin_send")return {outcome:"send",outbox_id:"fixture-outbox-"+calls.rpc.length,send_token:"fixture-send"};
   if(name==="finish_send")return {outcome:params.p_result};
   if(name==="set_state"){Object.assign(state,{status:params.p_status,reason:params.p_reason,current_order_code:params.p_order_code});return {outcome:"updated"};}
   if(name==="handoff"){Object.assign(state,{status:"needs_attention",reason:params.p_reason,current_order_code:params.p_order_code});return {outcome:"updated",mode:"manual"};}
   if(name==="record_email_delivery")return {outcome:"recorded"};
   throw Error("Unexpected RPC "+name);
  }
  calls.reads.push(url);
  if(url.startsWith("extra_support_messages?"))return [...history].reverse().map(x=>({...x}));
  if(url.startsWith("extra_messenger_ai_state?"))return [{...state}];
  if(url.startsWith("extra_messenger_ai_outbox?"))return (options.recorded||[]).map(row=>typeof row==="string"?{body:row,state:"sent"}:row).filter(row=>!url.includes("state=eq.sent")||row.state==="sent");
  if(url.startsWith("extra_support_chats?"))return [chat];
  if(url.startsWith("extra_messenger_ai_outcomes?"))return [];
  throw Error("Unexpected database read "+url);
 };
 const checkout={
  getAiLatestQuote:async()=>options.quote||null,
  getAiOrderStatus:async(_chat,code)=>{calls.orderReads++;if(code!==CODE)return null;return {...current,...(options.orderAtRead?.(calls.orderReads)||{})};},
  getAiPaidTicketDelivery:async()=>({message:"VERIFIED_TICKET",emailStatus:"sent"}),
  isAiPurchaseConfirmation:s=>/^(ok|okay|oke|vang|vâng|đồng ý|dong y)$/i.test(s.trim()),
  renderAiPaymentMessage:()=>"VERIFIED_PAYMENT "+QR,
  reserveAiQuote:async()=>{calls.booking++;throw Error("Unexpected reservation");},
  buildAiQuote:async()=>{calls.booking++;throw Error("Unexpected quote");},
  listAiSalesShows:async()=>[],AiCheckoutError:class extends Error{},
 };
 const mocks={
  "./ai-sales-payment-claim":policy,
  "./messenger-payment-link":{messengerPaymentLink:async(chatId,code)=>{assert.equal(chatId,chat.id);assert.equal(code,CODE);return "https://iextra.net/thanh-toan.html#fixture";}},
  "./staff-auth":{staffDb},
  "./ai-sales-checkout":checkout,
  "./facebook-messenger":{getMessengerConfig:()=>({pageId:chat.messenger_page_id}),getMessengerGraphConfig:async()=>null,MessengerSendError:class extends Error{},sendMessengerPageMessage:async(_psid,body)=>{calls.sent.push({type:"text",body});return {messageId:"m_fixture"};},sendMessengerPageImage:async(_psid,url)=>{calls.sent.push({type:"image",url});return {messageId:"m_fixture_image"};}},
  "./ai-sales-policy":{withinMessengerReplyWindow:()=>true,customerDeclined:()=>false,safeAiConversationText:()=>true,AI_SALES_MODEL:"test-only"},
  "./ai-comment-context":{getCommentContextForChat:async()=>null},
  "./ai-sales-24":{asksForStaff:()=>false,unableToAnswer:()=>false,seatCodes:()=>[],simpleSeatQuestion:()=>false,autoClarification:()=>null},
  "./messenger-recognize-inquiry":{recognizeInquiry:async()=>{calls.recognition++;return options.recognition||{};}},
  "./messenger-question-reply":{allowedQuestionReply:async()=>undefined,questionMessageId:()=>undefined},
  "./messenger-contact-validation":{inspectBookingContacts:()=>({active:false}),unresolvedContactFields:()=>[]},
  "./ai-sales-contact-help":{bookingEmailHelp:()=>null},
  "./messenger-conversation-style":{styleSalesReply:x=>x,friendlyAcknowledgement:()=>null,wantsBookingPage:()=>false},
  "./messenger-show-service":{showServiceReply:async()=>null},
  "./ai-sales-seat-advisor":{seatAdviceEnabled:()=>false},
  "./ai-sales-seat-map":{isSeatMapRequest:()=>false},
  "./ai-sales-consultation":{directTierReply:async()=>null},
  "./ai-sales-receipt-decision":compile(fs.readFileSync("lib/ai-sales-receipt-decision.ts","utf8")),
  "./extra-ticketing":{deliverTickets:async()=>{calls.tickets++;}},
  "./ai-sales-timeout-policy":{selectWaitingQuestion:()=>body,sensitiveQuestion:()=>true,explicitStop:()=>false},
  "./messenger-sale-memory":{customerRequestsHuman:()=>false},
  ai:{tool:x=>x,isStepCount:()=>()=>false,ToolLoopAgent:class{
   constructor(config){this.config=config;}
   async generate(){calls.model++;if(options.modelAction!=="reply")await this.config.tools.order_status.execute({code:CODE});return {text:"FIXTURE_REPLY"};}
  }},
 };
 const exports=compile(worker+'\nexport const __test={handleInbound,extraSendPaymentQr,JobStopped,SendUncertain};',mocks);
 const timeoutExports=compile(timeout+'\nexport const __test={plan};',mocks);
 return {calls,state,current,run:()=>exports.__test.handleInbound({...job,...options.job},chat),send:action=>exports.sendAiSalesMessage(job,chat,action),sendQr:action=>exports.__test.extraSendPaymentQr(job,chat,action),plan:()=>timeoutExports.__test.plan({chat_id:chat.id,first_waiting_id:10,customer_message_id:10}),JobStopped:exports.__test.JobStopped};
}
for(const text of ["Tk trừ tiền r đấy e","đã ck","da ck","chuyển rồi","chuyen tien roi","Anh đã chuyển khoản rồi mà chưa có vé","Tài khoản bị trừ tiền","tiền đã bị trừ rồi","vừa chuyển khoản","mới ck xong","chuyển khoản thành công"])
 test("reported transfer: "+text,()=>assert.equal(policy.customerReportsPayment(text),true));
for(const text of ["chưa chuyển","chưa thanh toán","sẽ chuyển rồi báo em","chưa chuyển rồi","tài khoản chưa bị trừ tiền","Nếu đã chuyển khoản thì sao?","gửi lại QR","chưa chuyển tiền, gửi lại QR nhé","sẽ chuyển khoản thành công","chưa chuyển khoản thành công","đã chuyển khoản không thành công"])
 test("not a paid assertion: "+text,()=>assert.equal(policy.customerReportsPayment(text),false));
test("explicit resend distinguishes requested QR from charge reports",()=>{
 assert.equal(policy.explicitPaymentResend("Gửi lại mã QR giúp anh"),true);
 assert.equal(policy.explicitPaymentResend("Cho anh xin lại thông tin chuyển khoản"),true);
 assert.equal(policy.explicitPaymentResend("Đã chuyển rồi, gửi lại QR"),false);
 assert.equal(policy.explicitPaymentResend("Đừng gửi QR nữa"),false);
});
for(const status of ["pending","expired","review"]){
 test(status+" report stops before model and booking",async()=>{
  const h=harness("Tk trừ tiền r đấy e",{order:{status}});await h.run();
  assert.equal(h.calls.model,0);assert.equal(h.calls.recognition,0);assert.equal(h.calls.booking,0);
  assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.match(h.calls.sent[0].body,/chưa chuyển thêm/);
  assert.equal(h.state.status,"needs_attention");assert.equal(h.state.reason,policy.paymentClaimReason(CODE));
 });
}
test("paid report uses verified delivery, never assertion to payment mutation",async()=>{
 const h=harness("đã ck",{order:{status:"paid"}});await h.run();
 assert.equal(h.calls.tickets,1);assert.equal(h.calls.sent[0].body,"VERIFIED_TICKET");assert.equal(h.calls.booking,0);assert.equal(h.calls.model,0);
 assert.ok(h.calls.rpc.every(x=>!["mark_paid","reserve_quote"].includes(x.name)));
});
test("pending plain status check sends status only",async()=>{
 const h=harness("Kiểm tra đơn giúp anh");await h.run();assert.equal(h.calls.model,1);
 assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.match(h.calls.sent[0].body,/đang chờ hệ thống xác nhận/);assert.equal(h.calls.booking,0);
});
test("explicit resend on unclaimed pending order sends canonical text and QR",async()=>{
 const h=harness("Gửi lại mã QR giúp anh");await h.run();
 assert.deepEqual(h.calls.sent.map(x=>x.type),["text","image","text"]);assert.equal(h.calls.sent[1].url,QR);assert.equal(h.calls.booking,0);
});
test("negative payment assertion still allows explicitly requested QR",async()=>{
 const h=harness("Chưa chuyển tiền, gửi lại QR nhé");await h.run();assert.deepEqual(h.calls.sent.map(x=>x.type),["text","image","text"]);
});
test("simultaneous paid claim and QR request never asks to pay again",async()=>{
 const h=harness("Đã chuyển rồi, gửi lại QR");await h.run();assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.equal(h.calls.model,0);
});
for(const report of ["vừa chuyển khoản","mới ck xong","chuyển khoản thành công"])
 test("completed-payment wording with QR request: "+report,async()=>{
  const h=harness(report+", gửi lại QR");await h.run();assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.equal(h.calls.model,0);
 });
test("pending OK cannot reserve existing quote or resend payment",async()=>{
 const h=harness("OK",{quote:{id:"fixture-quote",sentAt:stamp}});await h.run();
 assert.equal(h.calls.booking,0);assert.equal(h.calls.model,0);assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.doesNotMatch(h.calls.sent[0].body,/VERIFIED_PAYMENT/);
});
test("expired historical claim survives follow-up OK",async()=>{
 const h=harness("OK",{order:{status:"expired"},history:[paymentTurn,customer("đã ck",2),customer("OK")]});await h.run();
 assert.equal(h.calls.booking,0);assert.equal(h.calls.model,0);assert.match(h.calls.sent[0].body,/hết thời gian giữ ghế/);
});
test("old unrelated order claim does not taint current order",async()=>{
 const old={...paymentTurn,id:0,body:paymentTurn.body.replaceAll(CODE,OTHER)};
 const h=harness("Gửi lại QR",{history:[old,customer("đã ck",1),{...paymentTurn,id:2},customer("Gửi lại QR")]});await h.run();
 assert.deepEqual(h.calls.sent.map(x=>x.type),["text","image","text"]);
});
test("paid order with historical claim can answer ordinary questions without repeating tickets",async()=>{
 const h=harness("Show mấy giờ?",{order:{status:"paid"},modelAction:"reply",history:[paymentTurn,customer("đã ck",2),customer("Show mấy giờ?")]});await h.run();
 assert.equal(h.calls.tickets,0);assert.equal(h.calls.model,1);assert.equal(h.calls.sent[0].body,"FIXTURE_REPLY");
});
test("pending receipt enters reconciliation and survives enqueue reason reset",async()=>{
 const image="[Khách gửi ảnh; chưa đọc nội dung ảnh.]";
 const h=harness(image,{recognition:{reading:{kind:"transfer_receipt",amount:ORDER.amount,reference:CODE}}});await h.run();
 assert.equal(h.calls.model,0);assert.match(h.calls.sent[0].body,/chưa chuyển thêm/);assert.equal(h.state.reason,policy.paymentClaimReason(CODE));
 const next=harness("Gửi lại QR",{state:{reason:null},history:[paymentTurn,customer(image,2),{id:3,sender:"staff",staff_name:"EXTRA AI",body:h.calls.sent[0].body,created_at:stamp},customer("Gửi lại QR")]});await next.run();
 assert.deepEqual(next.calls.sent.map(x=>x.type),["text"]);assert.equal(next.calls.model,0);
});
test("recorded order-scoped reply preserves claim after history truncation",async()=>{
 const h=harness("OK",{order:{status:"expired"},recorded:[policy.paymentVerificationReply(ORDER)],history:[{...paymentTurn,body:"Dạ vâng."},customer("OK")]});await h.run();
 assert.equal(h.calls.booking,0);assert.equal(h.calls.model,0);assert.match(h.calls.sent[0].body,/chưa chuyển thêm/);
});
test("status tool checks durable claim even when current state order is missing",async()=>{
 const h=harness("Gửi lại mã QR",{state:{current_order_code:null},recorded:[policy.paymentVerificationReply(ORDER)]});await h.run();
 assert.equal(h.calls.model,1);assert.deepEqual(h.calls.sent.map(x=>x.type),["text"]);assert.match(h.calls.sent[0].body,/chưa chuyển thêm/);
 const scoped=h.calls.reads.find(x=>x.startsWith("extra_messenger_ai_outbox?"));
 assert.ok(scoped.includes("chat_id=eq."+baseChat.id));assert.ok(scoped.includes("order_code=eq."+CODE));assert.ok(scoped.includes("purpose=eq.reply"));assert.ok(!scoped.includes("state="));
});
test("failed or uncertain verification acknowledgement preserves claim after state reset",async()=>{
 for(const state of ["failed","uncertain"]){
  const h=harness("Gửi lại mã QR",{state:{reason:null},history:[{...paymentTurn,body:"Dạ vâng."},customer("Gửi lại mã QR")],recorded:[{body:policy.paymentVerificationReply(ORDER),state}]});await h.run();
  assert.deepEqual(h.calls.sent.map(x=>x.type),["text"],state);assert.match(h.calls.sent[0].body,/chưa chuyển thêm/);assert.equal(h.calls.model,0);assert.equal(h.calls.booking,0);assert.equal(h.calls.tickets,0);
 }
});
test("mismatched receipt never marks paid or creates another order",async()=>{
 const h=harness("[Khách gửi ảnh; chưa đọc nội dung ảnh.]",{recognition:{reading:{kind:"transfer_receipt",amount:1,reference:OTHER}}});await h.run();
 assert.equal(h.calls.tickets,0);assert.equal(h.calls.booking,0);assert.equal(h.state.status,"needs_attention");
});
test("source mismatch stops before any send or model",async()=>{
 const h=harness("đã ck",{job:{source_message_id:9}});await assert.rejects(h.run(),h.JobStopped);assert.equal(h.calls.sent.length,0);assert.equal(h.calls.model,0);
});
test("job guard failure before claim handler sends nothing",async()=>{
 const h=harness("đã ck",{guardFailAt:1});await assert.rejects(h.run(),h.JobStopped);assert.equal(h.calls.sent.length,0);
});
test("pause after text outbox claim is known unsent",async()=>{
 const h=harness("fixture",{guardFailAt:1});await assert.rejects(h.send({purpose:"reply",body:"fixture"}),h.JobStopped);
 assert.equal(h.calls.sent.length,0);assert.equal(h.calls.rpc.find(x=>x.name==="finish_send").p_result,"failed");
});
test("payment text is suppressed if order becomes paid immediately before transport",async()=>{
 const h=harness("fixture",{order:{status:"paid"}});await assert.rejects(h.send({purpose:"payment",body:"VERIFIED_PAYMENT "+QR,orderCode:CODE}),h.JobStopped);
 assert.equal(h.calls.sent.length,0);assert.equal(h.calls.rpc.find(x=>x.name==="finish_send").p_result,"failed");
});
test("pause after QR order reread sends no image and is known unsent",async()=>{
 const h=harness("fixture",{guardFailAt:1});await assert.rejects(h.sendQr({purpose:"payment",body:"VERIFIED_PAYMENT "+QR,orderCode:CODE}),h.JobStopped);
 assert.equal(h.calls.orderReads,2);assert.equal(h.calls.sent.length,0);assert.equal(h.calls.rpc.find(x=>x.name==="finish_send").p_result,"failed");
});
test("manual timeout handles colloquial charged claim without model or QR",async()=>{
 const h=harness("Tk trừ tiền r đấy e");const plan=await h.plan();assert.match(plan.body,/chưa chuyển thêm/);assert.equal(plan.image,undefined);assert.equal(h.calls.model,0);
});

test("each sales Page sends the payment link after the QR, including after resuming an acknowledged image",async()=>{
 const action={purpose:"payment",body:"VERIFIED_PAYMENT "+QR,orderCode:CODE};
 for(const pageId of ["1223940670813189","872878119252348"]){
  const opts={chat:{messenger_page_id:pageId}};
  const h=harness("fixture",opts);await h.sendQr(action);
  assert.deepEqual(h.calls.sent.map(x=>x.type),["image","text"]);
  assert.equal(h.calls.sent[1].body,"Xem QR và thời gian còn lại\nhttps://iextra.net/thanh-toan.html#fixture");
  const keys=h.calls.rpc.filter(x=>x.name==="begin_send").map(x=>x.p_dedupe_key);
  assert.deepEqual(keys,[job.id+":payment_qr:0",job.id+":payment_link:0"]);
  const resumed=harness("fixture",{...opts,seen:new Set([keys[0]])});await resumed.sendQr(action);
  assert.deepEqual(resumed.calls.sent,[h.calls.sent[1]]);
  const done=harness("fixture",{...opts,seen:new Set(keys)});await done.sendQr(action);assert.equal(done.calls.sent.length,0);
  const changed=harness("fixture",{...opts,orderAtRead:n=>n>=3?{status:"paid"}:{}});await changed.sendQr(action);
  assert.deepEqual(changed.calls.sent.map(x=>x.type),["image"]);
 }
});
