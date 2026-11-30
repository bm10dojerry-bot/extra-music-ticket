"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");

// Exercise the exact prepare_quote handler composed by the build transforms.
// No database, Messenger client, network, or reservation implementation is loaded.
function composeQuoteHandler(){
 const src=fs.readFileSync("scripts/apply-messenger-22.cjs","utf8");
 const ast=ts.createSourceFile("patch.cjs",src,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),changes=[];
 function visit(n){
  if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==="change"&&n.arguments.length===2&&n.arguments.every(ts.isStringLiteral))
   changes.push(n.arguments.map(a=>a.text));
  ts.forEachChild(n,visit);
 }
 visit(ast);
 const seed=changes.find(([before,after])=>before.startsWith("const quote=await buildAiQuote(context,input);action=")&&after.includes('reserveAiQuote(context,quote.id,"details")'));
 assert.ok(seed,"Expected the real direct-checkout build transform");
 let body=seed[0];
 for(const [before,after] of changes)if(body.includes(before))body=body.replace(before,()=>after);
 assert.ok(body.includes("correctedBookingContact"),"Contact checks must be part of the exercised handler");
 assert.ok(body.includes("missingContactProof"),"Missing evidence must still be handled");
 return new Function("deps","input",[
  "return (async()=>{",
  "const {context,contactEvidence,correctedBookingContact,checkoutContactIssues,missingContactProof,contactCorrectionReply,buildAiQuote,reserveAiQuote,renderAiQuoteMessage,extraPaymentAddress,directPaymentBody,getAiPaidTicketDelivery,history,chat,JobStopped}=deps;",
  "let action,needsSupport=false;",
  "const result=await(async()=>{",body,"})();",
  "return {action,needsSupport,result};})();"
 ].join("\n"));
}
function contactFunctions(){
 const source=fs.readFileSync("lib/messenger-contact-validation.ts","utf8"),m={exports:{}};
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("module","exports",js)(m,m.exports);return m.exports;
}
const executeQuote=composeQuoteHandler(),contacts=contactFunctions();
const canonical={
 id:"fixture-new-quote",artist:"Khắc Việt",date:"2026-12-26",time:"20:00",
 venueName:"CCC Sa Pa",venueAddress:"Sa Pa",showId:"khac-viet-2612",
 seats:["C01","C02","C03","C04"],giftSeats:[],amount:1796000,
 name:"Nguyễn Văn Mẫu",phone:"0901234567",email:"fixture@example.com"
};
const input={showId:canonical.showId,seats:canonical.seats,name:canonical.name,phone:canonical.phone,email:canonical.email};
const prompt={sender:"staff",staff_name:"EXTRA AI",body:"Đêm Khắc Việt ghế C01, C02, C03, C04. Mình gửi họ tên, số điện thoại và email để em lập đơn và gửi QR thanh toán nhé.",created_at:"2026-11-30T11:01:31Z"};
const details={sender:"customer",body:"Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com",created_at:"2026-11-30T11:02:11Z"};
const freshOk={sender:"customer",body:"Ok a",created_at:"2026-11-30T12:14:08Z"};
function harness(history,error="AI_DETAILS_NOT_READY"){
 const calls=[],renders=[];
 const deps={
  context:{chatId:"fixture-chat",sourceMessageId:103},history,chat:{id:"fixture-chat"},
  contactEvidence:contacts.inspectBookingContacts(history),...contacts,JobStopped:class JobStopped extends Error{},
  buildAiQuote:async(_ctx,checked)=>{calls.push("build");assert.deepEqual(checked,input);return canonical;},
  reserveAiQuote:async(_ctx,id,mode)=>{calls.push({reservationAttempt:mode,quoteId:id});if(error)throw Error(error);return {code:"EX0000000000000001",status:"pending",amount:canonical.amount,seats:canonical.seats};},
  renderAiQuoteMessage:(quote,address)=>{renders.push({quote,address});return "CANONICAL_QUOTE "+JSON.stringify(quote)+" Reply OK to confirm.";},
  extraPaymentAddress:()=> "mình",
  directPaymentBody:()=>{calls.push("payment");return "VERIFIED_PAYMENT";},
  getAiPaidTicketDelivery:async()=>{throw Error("Unexpected ticket delivery");}
 };
 return {deps,calls,renders};
}
test("expired direct evidence sends a new canonical quote without reservation success or handoff",async()=>{
 const h=harness([prompt,details,freshOk]),out=await executeQuote(h.deps,input);
 assert.deepEqual(h.calls,["build",{reservationAttempt:"details",quoteId:canonical.id}]);
 assert.equal(out.action.purpose,"quote");assert.equal(out.action.quoteId,canonical.id);
 assert.equal(out.needsSupport,false);
 assert.equal(out.result.prepared,true);assert.equal(out.result.waitingForCustomerConfirmation,true);
 assert.deepEqual(h.renders,[{quote:canonical,address:"mình"}]);
 assert.match(out.action.body,/1796000/);assert.match(out.action.body,/fixture@example.com/);
 assert.doesNotMatch(out.action.body,/VERIFIED_PAYMENT|img\.vietqr\.io|EX0000000000000001/);
});
test("missing contact evidence still requests only the missing field",async()=>{
 const h=harness([prompt,{sender:"customer",body:"Nguyễn Văn Mẫu\nEmail fixture@example.com"}]),out=await executeQuote(h.deps,input);
 assert.equal(out.action.purpose,"reply");assert.match(out.action.body,/số điện thoại/);
 assert.equal(h.renders.length,0);assert.equal(out.needsSupport,false);
});
test("inactive booking context still asks about the desired seats",async()=>{
 const h=harness([details]),out=await executeQuote(h.deps,input);
 assert.equal(out.action.purpose,"reply");assert.match(out.action.body,/muốn đặt ghế/);
 assert.equal(h.renders.length,0);assert.equal(out.needsSupport,false);
});
test("successful direct checkout retains its existing payment path",async()=>{
 const h=harness([prompt,details],null),out=await executeQuote(h.deps,input);
 assert.equal(out.action.purpose,"payment");assert.equal(out.result.reserved,true);assert.equal(h.renders.length,0);
});
test("other reservation failures are not downgraded to quote recovery",async()=>{
 const h=harness([prompt,details],"AI_SEAT_CONFLICT");
 await assert.rejects(executeQuote(h.deps,input),/AI_SEAT_CONFLICT/);assert.equal(h.renders.length,0);
});

// Extract the existing worker branch that consumes a sent quote and a NEW
// affirmative customer turn. SQL itself additionally enforces source/time/expiry,
// canonical-price and stock guards; these tests never call that SQL.
function confirmationBranch(){
 const src=fs.readFileSync("lib/ai-sales.ts","utf8");
 const ast=ts.createSourceFile("worker.ts",src,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="handleInbound");
 assert.ok(fn?.body,"Expected worker handleInbound");
 const branch=fn.body.statements.find(n=>ts.isIfStatement(n)&&n.expression.getText(ast).includes("isAiPurchaseConfirmation(latest.body)")&&n.expression.getText(ast).includes("latestQuote?.sentAt"));
 assert.ok(branch,"Expected existing guarded quote-confirmation route");
 const source=[
 "async function run(deps){",
 "const {latest,latestQuote,context,job,chat,history,isAiPurchaseConfirmation,reserveAiQuote,handlePaid,sendAiSalesMessage,sendInbound,renderAiPaymentMessage,extraPaymentAddress,setState,JobStopped}=deps;",
 "let confirmationProblem=false,confirmationFailure='';",branch.getText(ast),
 "return {confirmationProblem,confirmationFailure};} exports.run=run;"
 ].join("\n");
 const m={exports:{}},js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("exports","module",js)(m.exports,m);return m.exports.run;
}
const runConfirmation=confirmationBranch();
test("an unsent quote cannot use the old OK; a later confirmation takes the existing confirmation route",async()=>{
 const attempts=[],sent=[],order={code:"EX0000000000000001",status:"pending",amount:canonical.amount,seats:canonical.seats};
 const deps={
  latest:{id:103,body:"OK",created_at:"2026-11-30T12:14:08Z"},latestQuote:{...canonical,sentAt:null},
  context:{sourceMessageId:103},job:{},chat:{},history:[],JobStopped:class JobStopped extends Error{},
  isAiPurchaseConfirmation:body=>body==="OK",
  reserveAiQuote:async(_ctx,id,mode)=>{attempts.push({source:_ctx.sourceMessageId,quoteId:id,mode:mode??"confirmation"});return order;},
  handlePaid:async()=>{throw Error("Unexpected paid flow");},
  sendAiSalesMessage:async(_job,_chat,action)=>sent.push(action),
  sendInbound:async action=>sent.push(action),
  renderAiPaymentMessage:()=> "VERIFIED_PAYMENT",extraPaymentAddress:()=> "mình",setState:async()=>{}
 };
 await runConfirmation(deps);assert.deepEqual(attempts,[]);assert.deepEqual(sent,[]);
 deps.latestQuote={...canonical,sentAt:"2026-11-30T12:15:00Z"};
 deps.latest={id:104,body:"OK",created_at:"2026-11-30T12:15:10Z"};deps.context={sourceMessageId:104};
 await runConfirmation(deps);
 assert.deepEqual(attempts,[{source:104,quoteId:canonical.id,mode:"confirmation"}]);
 assert.equal(sent.length,1);assert.equal(sent[0].purpose,"payment");assert.equal(sent[0].body,"VERIFIED_PAYMENT");
});
