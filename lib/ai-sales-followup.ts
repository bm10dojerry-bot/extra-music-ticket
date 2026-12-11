import "server-only";
import {staffDb} from "./staff-auth";
import {getMessengerConfig,sendMessengerPageMessage} from "./facebook-messenger";
import {explicitStop,norm,sensitiveQuestion} from "./ai-sales-timeout-policy";
import {friendlyAcknowledgement} from "./messenger-conversation-style";
import {customerRequestsHuman} from "./messenger-sale-memory";
type Due={chat_id:string;customer_message_id:number;anchor_reply_id:number;stage:3|60};
type Claim={outcome:string;id?:string;claim_token?:string;psid?:string;stage?:3|60};
type Verified={outcome:string;psid?:string};
type Message={id:number|string;sender:string;staff_name:string|null;body:string};
const rpc=async<T>(name:string,body:Record<string,unknown>):Promise<T>=>staffDb("rpc/extra_messenger_ai_followup_"+name,{method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(5000)}) as Promise<T>;

/** Conservative, deterministic wording. Never infer an order, price, available
 * seat or promotion. Null means the customer's last reply needs no nudge. */
export function contextualFollowUp(customer:string,anchor:string):string|null{
 if(!customer.trim()||!anchor.trim()||customer.includes("@")||explicitStop(customer)||sensitiveQuestion(customer)||customerRequestsHuman(customer)||friendlyAcknowledgement(customer))return null;
 const c=norm(customer),a=norm(anchor);
 if(/\b(?:khong|ko|k|chua|thoi|de sau|hen sau|tham khao|suy nghi|bao lai|hoi vo|hoi chong|hoi gia dinh|doi chut|doi ti|da mua|mua roi|co ve roi|bao gio|the nao|nhu nao|lam sao)\b/.test(c))return null;
 if(/\b(?:chuyen khoan|thanh toan|bien lai|hoan tien|khieu nai|ma qr|ma don|ve dien tu|check in|checkin|nhan vien|loi ve|email|so dien thoai|sdt)\b/.test(c+" "+a))return null;
 // An open question or a request for missing data is already a next step.
 if(/[?？]/.test(anchor)||/\b(?:minh muon|minh chon|minh gui|minh cho em|cho em xin|anh chi cho em|cho em biet|anh chi muon|anh chi chon|anh chi gui|da giu|da dat|da tao don|da chot|chua xac nhan|khong con|het ve)\b/.test(a))return null;
 const ready=/\b(?:muon|can|cho (?:em|minh|anh|chi)|giup (?:em|minh|anh|chi)) (?:dat|giu|chot|lay|mua)\b/.test(c)||/^(?:dat|giu|chot|lay)\b/.test(c);
 if(!ready||!/\b(?:ve|ghe|cho)\b/.test(c)||!/\b(?:ve|ghe|hang|vi tri)\b/.test(a))return null;
 if(/\b(?:lien nhau|canh nhau|ngoi cung)\b/.test(c))return "Khi mình sẵn sàng đặt, em hỗ trợ kiểm tra lại các ghế liền nhau và báo tổng tiền ngay trong chat ạ.";
 return "Khi mình sẵn sàng đặt vé, em hỗ trợ kiểm tra lại vị trí ghế và báo tổng tiền ngay trong chat ạ.";
}
export async function runAiSalesFollowup():Promise<{enabled:boolean;sent:number;result?:string}>{
 let enabled=false;
 try{
  const config=getMessengerConfig();
  if(!config)return {enabled:false,sent:0};
  const control=await staffDb("extra_messenger_ai_followup_control?singleton=eq.true&select=enabled&limit=1",{signal:AbortSignal.timeout(5000)}) as {enabled:boolean}[];
  if(control?.[0]?.enabled!==true)return {enabled:false,sent:0};
  enabled=true;
  const rows=await rpc<Due[]>("due",{p_page_id:config.pageId,p_chat_id:null});
  const item=rows?.[0];
  if(!item||![3,60].includes(item.stage))return {enabled,sent:0,result:"none_due"};
  const chat=encodeURIComponent(item.chat_id),cutoff=encodeURIComponent(new Date(Date.now()-86400000).toISOString());
  const dayReminder=await staffDb("extra_messenger_day_before?chat_id=eq."+chat+"&claimed_at=gte."+cutoff+"&select=chat_id&limit=1") as unknown[];
  if(dayReminder.length)return {enabled,sent:0,result:"day_before_already_contacted"};
  const claim=await rpc<Claim>("claim",{p_page_id:config.pageId,p_chat_id:item.chat_id,p_customer_message_id:item.customer_message_id,p_anchor_reply_id:item.anchor_reply_id,p_stage:item.stage});
  if(claim.outcome!=="send"||!claim.id||!claim.claim_token||!claim.psid||claim.stage!==item.stage)return {enabled,sent:0,result:claim.outcome};
  let body="";
  const finish=(result:string,mid:string|null)=>rpc<{outcome:string}>("finish",{p_id:claim.id,p_claim_token:claim.claim_token,p_result:result,p_body:body,p_external_message_id:mid});
  // The legacy 60-minute candidate can point at a global next show, not
  // necessarily the customer's show. Do not send a cross-show sales pitch.
  if(item.stage===60){await finish("skipped",null);return {enabled,sent:0,result:"context_required"};}
  try{
   const ids=[item.customer_message_id,item.anchor_reply_id].map(String);
   if(ids.some(id=>!/^\d+$/.test(id))){await finish("skipped",null);return {enabled,sent:0,result:"invalid_context"};}
   const recent=await staffDb("extra_messenger_ai_followup_ledger?chat_id=eq."+chat+"&state=in.(sent,uncertain)&created_at=gte."+cutoff+"&select=id&limit=1",{signal:AbortSignal.timeout(5000)}) as unknown[];
   if(!Array.isArray(recent)||recent.length){await finish("skipped",null);return {enabled,sent:0,result:"recent_followup"};}
   const messages=await staffDb("extra_support_messages?chat_id=eq."+chat+"&id=in.("+ids.join(",")+")&select=id,sender,staff_name,body",{signal:AbortSignal.timeout(5000)}) as Message[];
   if(!Array.isArray(messages)){await finish("skipped",null);return {enabled,sent:0,result:"invalid_context"};}
   const customer=messages.find(m=>String(m.id)===ids[0]&&m.sender==="customer");
   const anchor=messages.find(m=>String(m.id)===ids[1]&&m.sender==="staff"&&m.staff_name==="EXTRA AI");
   body=customer&&anchor?contextualFollowUp(customer.body,anchor.body)||"":"";
   if(!body){await finish("skipped",null);return {enabled,sent:0,result:"not_relevant"};}
  }catch{await finish("skipped",null).catch(()=>{});return {enabled,sent:0,result:"context_unavailable"};}
  let checked:Verified;
  try{checked=await rpc<Verified>("verify",{p_id:claim.id,p_claim_token:claim.claim_token,p_page_id:config.pageId});}
  catch{await finish("skipped",null).catch(()=>{});return {enabled,sent:0,result:"recheck_unavailable"};}
  if(checked.outcome!=="ok"||checked.psid!==claim.psid){await finish("skipped",null);return {enabled,sent:0,result:"stale"};}
  let messageId:string;
  try{const sent=await sendMessengerPageMessage(claim.psid,body);messageId=sent.messageId;}
  catch{await finish("uncertain",null).catch(()=>{});return {enabled,sent:0,result:"delivery_uncertain"};}
  if(!messageId||messageId.length<4||messageId.length>200){await finish("uncertain",null).catch(()=>{});return {enabled,sent:0,result:"receipt_invalid"};}
  const finished=await finish("sent",messageId);
  return {enabled,sent:finished.outcome==="sent"?1:0,result:finished.outcome};
 }catch{console.warn("[ai-sales-followup] unavailable; no automatic resend");return {enabled,sent:0,result:"unavailable"};}
}
