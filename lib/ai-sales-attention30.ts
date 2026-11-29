import "server-only";
import {staffDb} from "./staff-auth";
import {getMessengerConfig,sendMessengerPageMessage} from "./facebook-messenger";
type Due={chat_id:string;customer_message_id:number;waiting_since:string};
type Claim={outcome:string;id?:string;claim_token?:string};
type Verified={outcome:string;psid?:string};
type Stats={enabled:boolean;eligible:number;sent:number;skipped:number;uncertain:number};
export const ATTENTION30_TEXT="Dạ, em xin lỗi vì mình phải đợi. Mình còn cần em hỗ trợ thêm về đêm nhạc, giá vé hoặc chọn vị trí ghế không ạ?";
const rpc=async<T>(name:string,args:Record<string,unknown>):Promise<T>=>staffDb("rpc/extra_messenger_ai_"+name,{method:"POST",body:JSON.stringify(args),signal:AbortSignal.timeout(5000)}) as Promise<T>;
export async function runAttention30():Promise<Stats>{
 const stats:Stats={enabled:false,eligible:0,sent:0,skipped:0,uncertain:0};
 if(process.env.EXTRA_AI_ATTENTION30==="0")return stats;
 try{
  const config=getMessengerConfig();if(!config)return stats;
  stats.enabled=true;
  const rows=await rpc<Due[]>("attention30_due",{p_page_id:config.pageId});
  const due=Array.isArray(rows)?rows.slice(0,4):[];
  stats.eligible=due.length;
  for(const item of due){
   try{
    const c=await rpc<Claim>("attention30_claim",{p_page_id:config.pageId,p_chat_id:item.chat_id,p_customer_message_id:item.customer_message_id});
    if(c.outcome!=="claimed"||!c.id||!c.claim_token){stats.skipped++;continue;}
    const finish=(result:string,mid:string|null)=>rpc<{outcome:string}>("timeout_finish",{p_id:c.id,p_claim_token:c.claim_token,p_result:result,p_body:ATTENTION30_TEXT,p_external_message_id:mid});
    const v=await rpc<Verified>("attention30_verify",{p_page_id:config.pageId,p_id:c.id,p_claim_token:c.claim_token}).catch(()=>null);
    if(v?.outcome!=="ok"||!v.psid){await finish("skipped",null).catch(()=>{});stats.skipped++;continue;}
    let mid:string;
    try{mid=(await sendMessengerPageMessage(v.psid,ATTENTION30_TEXT)).messageId;}
    catch{await finish("uncertain",null).catch(()=>{});stats.uncertain++;continue;}
    if(!mid||mid.length<4||mid.length>200){await finish("uncertain",null).catch(()=>{});stats.uncertain++;continue;}
    try{const f=await finish("sent",mid);if(f.outcome==="sent")stats.sent++;else stats.uncertain++;}
    catch{stats.uncertain++;}
   }catch{stats.skipped++;console.warn("[attention30] action unavailable; no automatic resend");}
  }
 }catch{console.warn("[attention30] scheduled check unavailable");}
 if(stats.eligible||stats.uncertain)console.info("[attention30]",JSON.stringify(stats));
 return stats;
}
