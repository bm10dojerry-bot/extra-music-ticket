"use strict";const fs=require("node:fs"),a=require("node:assert/strict"),ts=require("typescript"),crypto=require("node:crypto"),os=require("node:os"),path=require("node:path");
const wf="lib/ai-sales.ts",cf="lib/ai-sales-checkout.ts",mf="lib/facebook-messenger.ts",helper=String.raw`
type ExtraPaymentAddress="anh"|"chị"|"mình";
function extraPaymentAddress(history:readonly {sender:string;body:string}[]):ExtraPaymentAddress{
 for(const m of history){
  if(m.sender!=="customer")continue;
  const s=m.body.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/[^a-z0-9 ]+/g," ").trim();
  const male=/(?:^|\s)(?:anh\s+(?:di|muon|chon|dat|mua|lay|xin|xac nhan|dong y|can|co|gui|hoi|thich|se|dang)|(?:cho|giup|bao)\s+anh)(?:\s|$)/.test(s);
  const female=/(?:^|\s)(?:chi\s+(?:di|muon|chon|dat|mua|lay|xin|xac nhan|dong y|can|co|gui|hoi|thich|se|dang)|(?:cho|giup|bao)\s+chi)(?:\s|$)/.test(s);
  if(male!==female)return male?"anh":"chị";
 }
 return "mình";
}
function extraVerifiedQr(order:AiSalesOrder|null,body:string,now=Date.now()):string|null{
 if(!order||order.status!=="pending"||!order.payment||!Number.isSafeInteger(order.amount)||order.amount<=0||!Number.isFinite(Date.parse(order.expiresAt))||Date.parse(order.expiresAt)<=now)return null;
 if(!/^EX[0-9A-F]{16}$/.test(order.code)||!body.includes(order.payment.qr))return null;
 try{
  const url=new URL(order.payment.qr);
  if(url.origin!=="https://img.vietqr.io"||url.username||url.password||url.hash||!/^\/image\/[A-Za-z0-9]+-[0-9]+-[A-Za-z0-9_-]+\.png$/.test(url.pathname))return null;
  const [bank,account]=url.pathname.slice(7).split("-");
  if(bank.toUpperCase()!==order.payment.bank.trim().toUpperCase()||account!==order.payment.account.trim())return null;
  if(url.searchParams.getAll("amount").length!==1||url.searchParams.get("amount")!==String(order.amount)||url.searchParams.getAll("addInfo").length!==1||url.searchParams.get("addInfo")!==order.code)return null;
  if([...url.searchParams.keys()].some(key=>!["amount","addInfo","accountName"].includes(key)))return null;
  return order.payment.qr;
 }catch{return null;}
}
async function extraSendPaymentQr(job:AiJob,chat:AiChat,action:Action):Promise<void>{
 if(action.purpose!=="payment"||!action.orderCode||!withinMessengerReplyWindow(chat.last_customer_at))return;
 const code=action.orderCode;
 try{
  const order=await getAiOrderStatus(chat.id,code);
  const qr=extraVerifiedQr(order,action.body);
  if(!qr||order?.code!==code)return;
  for(const part of ["image","link"] as const){
   const image=part==="image";
   const begin=await aiRpc<{outcome:string;outbox_id?:string;send_token?:string}>("begin_send",{
    p_job_id:job.id,p_lease_token:job.lease_token,p_dedupe_key:job.id+(image?":payment_qr:0":":payment_link:0"),
    p_body:image?"[Ảnh QR thanh toán đính kèm cho đơn "+code+"]":"[Xem QR và thời gian còn lại · "+code+"]",
    p_purpose:"reply",p_quote_id:null,p_order_code:code,
   });
   if(begin.outcome==="already_sent")continue;
   if(begin.outcome!=="send"||!begin.outbox_id||!begin.send_token)return;
   const finish=(result:"sent"|"failed"|"uncertain",mid:string|null,reason:string|null)=>aiRpc("finish_send",{
    p_outbox_id:begin.outbox_id,p_send_token:begin.send_token,p_result:result,p_external_message_id:mid,p_error:reason,
   });
   let acknowledgement:{messageId:string};
   let contactingMeta=false;
   try{
    const current=await getAiOrderStatus(chat.id,code);
    if(current?.code!==code||extraVerifiedQr(current,action.body)!==qr){
     await finish("failed",null,"Đơn không còn chờ thanh toán.").catch(()=>{});return;
    }
    const url=image?null:await messengerPaymentLink(chat.id,code);
    if(!image&&!url){await finish("failed",null,"Không còn liên kết thanh toán cho đơn.").catch(()=>{});return;}
    await guard(job);
    contactingMeta=true;
    acknowledgement=image?await sendMessengerPageImage(chat.messenger_psid,qr):
     await sendMessengerPageMessage(chat.messenger_psid,"Xem QR và thời gian còn lại\n"+url);
   }catch(error){
    const rejected=error instanceof MessengerSendError&&!error.ambiguous;
    await finish(!contactingMeta||rejected?"failed":"uncertain",null,"Chưa hoàn tất gửi thông tin QR.").catch(()=>{});
    if(error instanceof JobStopped)throw error;
    if(image&&rejected)continue;
    return;
   }
   const done=await finish("sent",acknowledgement.messageId,null);
   if(done.outcome!=="sent"&&done.outcome!=="already_sent")return;
  }
 }catch(error){if(error instanceof JobStopped)throw error;console.warn("[ai-sales] Payment attachment unavailable; payment text fallback retained");}
}
`;
const parse=(f,s)=>{const x=ts.createSourceFile(f,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);a.equal(x.parseDiagnostics.length,0,f+" parse failed");return x;};
const hash=s=>crypto.createHash("sha1").update(s).digest("hex");
const fn=(ast,name)=>{const n=ast.statements.filter(x=>ts.isFunctionDeclaration(x)&&x.name?.text===name&&x.body);a.equal(n.length,1,name);return n[0];};
function edits(s,patches){for(const p of patches.sort((a,b)=>b.start-a.start)){s=s.slice(0,p.start)+p.text+s.slice(p.end);}return s;}
function patchMessenger(s){
 const ast=parse(mf,s),n=fn(ast,"sendMessengerPageMessage");a(!s.includes("sendMessengerPageImage"));
 const base=n.getText(ast);a(base.includes('message:{text:message}'));a(base.includes('messaging_type:"RESPONSE"'));a(base.includes('getMessengerGraphConfig()'));a(base.includes('MessengerSendError'));
 const image=base.replace("sendMessengerPageMessage(psid:string,message:string)","sendMessengerPageImage(psid:string,imageUrl:string)").replace('message:{text:message}','message:{attachment:{type:"image",payload:{url:imageUrl,is_reusable:false}}}');
 a.notEqual(image,base);a(image.includes("sendMessengerPageImage(psid:string,imageUrl:string)"));a(image.includes('type:"image"'));a(!image.includes('text:message'));
 const opening=image.indexOf("{",image.indexOf("Promise<{messageId:string}>")+("Promise<{messageId:string}>".length));a(opening>0);
 const guarded=image.slice(0,opening+1)+'\n if(!/^https:\\/\\/img\\.vietqr\\.io\\/image\\//.test(imageUrl))throw new MessengerSendError(false);\n'+image.slice(opening+1);
 return s+"\n\n"+guarded+"\n";
}
function patchCheckout(s){
 const ast=parse(cf,s),changes=[];
 for(const name of ["renderAiQuoteMessage","renderAiPaymentMessage"]){
  const n=fn(ast,name);a.equal(n.parameters.length,1);
  const end=n.parameters[0].getEnd();changes.push({start:end,end,text:',address:"anh"|"chị"|"mình"="mình"'});
  let found=0;
  function walk(x){if(ts.isStringLiteral(x)){
   let v=x.text;
   if(v.includes("Mã QR thanh toán: ")){v=v.replace("Mã QR thanh toán: ","Mã QR dự phòng (nếu ảnh không hiển thị): ");}
   if(/bạn|Bạn/.test(v)||v!==x.text){
    const pieces=v.split(/(bạn|Bạn)/g).filter(Boolean).map(t=>t==="bạn"?"address":t==="Bạn"?'(address.charAt(0).toUpperCase()+address.slice(1))':JSON.stringify(t));
    changes.push({start:x.getStart(ast),end:x.getEnd(),text:"("+pieces.join("+")+")"});found++;
   }
  }ts.forEachChild(x,walk);}walk(n.body);a(found>=2,name+" expected fixed copy");
 }
 const out=edits(s,changes);parse(cf,out);return out;
}
function patchWorker(s){
 a(s.includes("BẮT BUỘC: TƯ VẤN KHUYẾN MẠI EXTRA ĐÃ XÁC MINH")&&s.includes("quickSalesReply"));a(!s.includes("extraSendPaymentQr"));
 const ast=parse(wf,s),changes=[],inbound=fn(ast,"handleInbound"),send=fn(ast,"sendAiSalesMessage");
 const imp=ast.statements.find(n=>ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text==="./facebook-messenger");a(imp&&imp.importClause?.namedBindings&&ts.isNamedImports(imp.importClause.namedBindings));const binding=imp.importClause.namedBindings;const last=binding.elements[binding.elements.length-1].getEnd();changes.push({start:last,end:last,text:",sendMessengerPageImage"});
 let calls=0;function walk(n){if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&["renderAiQuoteMessage","renderAiPaymentMessage"].includes(n.expression.text)){a.equal(n.arguments.length,1);const end=n.arguments[0].getEnd();changes.push({start:end,end,text:",extraPaymentAddress(history)"});calls++;}ts.forEachChild(n,walk);}walk(inbound.body);a(calls>=3,"Expected quote and payment call sites");
 const pos=send.body.getEnd()-1;const sendBody=send.body.getText(ast);a(sendBody.includes('finish_send')&&sendBody.includes('Acknowledgement could not be recorded'));
 changes.push({start:pos,end:pos,text:'\n  if(action.purpose==="payment")await extraSendPaymentQr(job,chat,action);\n'});
 const out='import {messengerPaymentLink} from "./messenger-payment-link";\n'+edits(s,changes)+"\n"+helper;parse(wf,out);return out;
}
function testHelper(){
 const h=helper.slice(0,helper.indexOf("async function extraSendPaymentQr"))+"\nmodule.exports={extraPaymentAddress,extraVerifiedQr};";
 const c=ts.transpileModule(h,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});a.equal(c.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length||0,0);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"extra-qr-"));try{const f=path.join(dir,"helper.cjs");fs.writeFileSync(f,c.outputText);const {extraPaymentAddress:address,extraVerifiedQr:qr}=require(f);
  a.equal(address([{sender:"customer",body:"anh đi 2 người"}]),"anh");a.equal(address([{sender:"customer",body:"em ơi cho chị xin giá vé"}]),"chị");a.equal(address([{sender:"customer",body:"giá vé bao nhiêu"}]),"mình");a.equal(address([{sender:"staff",body:"Anh muốn mua vé"}]),"mình");
  const now=Date.parse("2026-11-24T00:00:00+07:00"),code="EX0123456789ABCDEF",url="https://img.vietqr.io/image/ACB-123456789-compact2.png?amount=948100&addInfo="+code+"&accountName=TEST";
  const order={status:"pending",amount:948100,code,expiresAt:new Date(now+900000).toISOString(),payment:{bank:"ACB",account:"123456789",qr:url}};
  a.equal(qr(order,"Mã QR: "+url,now),url);a.equal(qr({...order,status:"paid"},url,now),null);a.equal(qr({...order,expiresAt:new Date(now).toISOString()},url,now),null);a.equal(qr({...order,amount:1},url,now),null);a.equal(qr({...order,code:"EX1111111111111111"},url,now),null);a.equal(qr({...order,payment:{...order.payment,account:"1"}},url,now),null);a.equal(qr(order,"no matching fallback",now),null);const bad=url.replace("img.vietqr.io","evil.example");a.equal(qr({...order,payment:{...order.payment,qr:bad}},bad,now),null);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const w=fs.readFileSync(wf,"utf8"),c=fs.readFileSync(cf,"utf8"),m=fs.readFileSync(mf,"utf8");a.equal(hash(c),"a8d730ed6c5e574ca053905244b583ad4092f613");a.equal(hash(m),"eea7147c488229cb92ea676fd8da7459789bad3e");testHelper();const wm=patchWorker(w),cm=patchCheckout(c),mm=patchMessenger(m);parse(mf,mm);
a(wm.includes('image?":payment_qr:0":":payment_link:0"'));a(wm.includes('p_order_code:code'));a(wm.includes('extraPaymentAddress(history)'));a(mm.includes('type:"image",payload:{url:imageUrl,is_reusable:false}'));a(cm.includes('order.payment.qr'));
fs.writeFileSync(wf,wm);fs.writeFileSync(cf,cm);fs.writeFileSync(mf,mm);console.log("[EXTRA AI Sale] QR image uses linked pending order and existing guarded outbox; original text URL retained as fallback; 12 validation cases passed; quote/payment copy address updated; payment/seat calculation unchanged.");
