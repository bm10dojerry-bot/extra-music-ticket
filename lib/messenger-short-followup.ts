import "server-only";
import {after} from "next/server";
import {staffDb} from "./staff-auth";
import {getMessengerGraphConfig,sendMessengerPageMessage,MessengerSendError} from "./facebook-messenger";
import {currentMessengerPage,withMessengerPage} from "./messenger-page-scope";
import {explicitStop,norm,sensitiveQuestion} from "./ai-sales-timeout-policy";
import {friendlyAcknowledgement} from "./messenger-conversation-style";
import {customerRequestsHuman} from "./messenger-sale-memory";

export const IDLE_QUESTION="Anh/chị có cần tư vấn gì thêm không ạ?";
const defer=/\b(?:doi (?:chut|ti)|de (?:minh|anh|chi|em) (?:nghi|xem|hoi|ban)|bao lai|suy nghi|tham khao da|khong can|chua can|de sau|hen sau|tam biet|da mua|mua roi|co ve roi|ve loi|loi ve)\b/;
export function shouldOfferHelp(customer:string){
  return !!norm(customer) && !customer.includes("@") && !explicitStop(customer) &&
    !sensitiveQuestion(customer) && !customerRequestsHuman(customer) &&
    !friendlyAcknowledgement(customer) && !defer.test(norm(customer));
}
type Candidate={job_id:string;chat_id:string;customer_message_id:number;anchor_reply_id:number;customer_body:string;due_at:string};
type Claim={id:string;token:string};
const rpc=<T>(name:string,args:Record<string,unknown>)=>staffDb("rpc/extra_messenger_ai_"+name,{
  method:"POST",body:JSON.stringify(args),signal:AbortSignal.timeout(6000)
}) as Promise<T>;
const candidates=(page:string,job:string|null)=>rpc<Candidate[]>("idle30_candidates",{p_page_id:page,p_job_id:job});

async function remind(page:string,item:Candidate){
  if(!shouldOfferHelp(item.customer_body))return;
  const delay=Date.parse(item.due_at)-Date.now();
  if(!Number.isFinite(delay)||delay>31000)return;
  if(delay>=0)await new Promise<void>(resolve=>setTimeout(resolve,delay+50));
  // Resolve credentials before the final chat-state check, including on the second Page.
  if((await getMessengerGraphConfig())?.pageId!==page)return;
  const args={p_page_id:page,p_job_id:item.job_id,p_anchor_reply_id:item.anchor_reply_id};
  const claim=await rpc<Claim|null>("idle30_claim",args);
  if(!claim)return;
  let state="skipped",mid:string|null=null;
  const checked=await rpc<{psid:string}|null>("idle30_claim",{...args,p_claim_id:claim.id,p_token:claim.token});
  if(checked?.psid){
    try{mid=(await sendMessengerPageMessage(checked.psid,IDLE_QUESTION)).messageId;state="sent";}
    catch(error){state=error instanceof MessengerSendError&&!error.ambiguous?"failed":"uncertain";}
  }
  await rpc("followup_finish",{p_id:claim.id,p_claim_token:claim.token,p_result:state,p_body:IDLE_QUESTION,p_external_message_id:mid});
}

export async function followUpAfterAnswer(job:string,chat:string,source:number){
  const page=currentMessengerPage();
  const [item]=await candidates(page,job);
  if(!item||item.chat_id!==chat||item.customer_message_id!==source||!shouldOfferHelp(item.customer_body))return;
  after(()=>withMessengerPage(page,()=>remind(page,item)).catch(()=>console.warn("[idle30] Follow-up deferred")));
}

export async function recoverIdleReminders(){
  const page=currentMessengerPage();
  const due=await candidates(page,null);
  await Promise.allSettled(due.map(item=>remind(page,item)));
}
