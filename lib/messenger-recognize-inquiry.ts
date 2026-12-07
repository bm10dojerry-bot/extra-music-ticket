import "server-only";
import {listAiSalesShows} from "./ai-sales-checkout";
import {priceLines,salesPreferences} from "./ai-sales-consultation";
import {norm,sensitiveQuestion,explicitStop} from "./ai-sales-timeout-policy";
import {adPriceQuestion,knownShowFaq,upcomingShowChoices,venueQuestion,venueChoices,venueMapUrl} from "./ad-chat-faq";
import {bellAdsPageId} from "./messenger-extra-ad-shows";
import {bellAdAnswer,bellAdQuestions} from "./khac-viet-itinerary";
import {customerRequestsHuman, type MessengerSaleMemory} from "./messenger-sale-memory";
import {readMessengerImage} from "./ai-sales-inbound-image";
import {recentShowSignal,rememberImageShow,matchShowEvidence} from "./messenger-show-signals";

const marker="[Khách gửi ảnh; chưa đọc nội dung ảnh.]";
type Message={id:number;sender:string;body:string;staff_name?:string|null;external_message_id?:string|null;created_at?:string};
type Recognition={showId?:string|null;since?:string;caption?:string;reply?:string;venuePhoto?:string;reading?:Awaited<ReturnType<typeof readMessengerImage>>};
export function simplePriceQuestion(body:string){
 return adPriceQuestion(body)||/^(?:(?:da |em oi |cho (?:minh|anh|chi|em) (?:hoi|xin) |xin |cho xin )*)(?:gia(?: ve)?(?: (?:show|dem nhac|chuong trinh))?(?: (?:nay|do))?(?: (?:la )?bao nhieu(?: tien)?| the nao)?|ve(?: gia)? bao nhieu(?: tien)?)(?: (?:a|em|voi|nhe|nhi))*$/.test(norm(body));
}
export async function recognizeInquiry(messages:readonly Message[],page:string,psid:string,verifiedContext?:string|null,checkResident=false):Promise<Recognition>{
 const customer=messages.filter(m=>m.sender==="customer"),latest=customer.at(-1);
 if(!latest?.created_at)return {};
 const stamp=Date.parse(latest.created_at),isImage=latest.body.startsWith(marker);
 const previous=messages[messages.indexOf(latest)-1];
 const adjacent=previous?.sender==="customer" && previous.body.startsWith(marker) && Math.abs(stamp-Date.parse(previous.created_at||""))<90000?previous:undefined;
 const image=isImage?latest:adjacent;
 const signal=await recentShowSignal(page,psid,latest.created_at).catch(()=>null);
 const result:Recognition=signal?{showId:signal.show_id,since:signal.occurred_at}:{};
 const onBell=page===bellAdsPageId;
 if(!signal && !image && !bellAdQuestions(latest.body) && !venueQuestion(latest.body))return result;
 let question=isImage?latest.body.slice(marker.length).trim():latest.body;
 // Messenger can deliver one composed message as a text event followed by the attachment.
 if(isImage && !question && previous?.sender==="customer" && simplePriceQuestion(previous.body)){
  const gap=stamp-Date.parse(previous.created_at??"");
  if(gap>=0 && gap<=8000)question=previous.body;
 }
 const shows=await listAiSalesShows();
 const textMatch=matchShowEvidence(question,shows);
 if(image?.external_message_id && process.env.EXTRA_AI_SALE_INBOUND_IMAGE!=="0"){
  const reading=await readMessengerImage(image.external_message_id,psid,page,checkResident);
  if(isImage)result.reading=reading;
  else if(checkResident && reading?.resident)result.reading=reading;
  if(reading?.kind==="poster"||reading?.kind==="seat_map"){
   const visible=matchShowEvidence(reading.showText??"",shows);
   if(!reading.multipleShows && visible.id){
    await rememberImageShow(image.external_message_id,psid,page,visible.id).catch(()=>{});
    result.showId=visible.id;result.since=image.created_at;
   }else if(reading.multipleShows||visible.ambiguous){
    result.showId=null;result.since=image.created_at;
    if(!textMatch.id&&!textMatch.ambiguous && !sensitiveQuestion(question))result.reply="Em thấy ảnh có thông tin của nhiều suất hoặc tên và ngày chưa khớp. Mình muốn xem đêm của ca sĩ nào hoặc ngày nào ạ?";
   }
   if(isImage && !result.reply && (textMatch.id||result.showId) && (question || (visible.id&&!reading.multipleShows)))result.caption=question;
  }else if(isImage)return result; // Receipt and uncertain images stay with the original guarded flow.
 }
 if(textMatch.ambiguous){result.showId=null;delete result.reply;return result;}
 const scoped=messages.filter(m=>!result.since || Date.parse(m.created_at??"")>=Date.parse(result.since)-1000);
 // Read the customer's own caption separately from any text extracted from an image.
 // Existing verified order/quote or comment attribution is only a fallback if no newer signed ad exists.
 const fallback=signal||image?result.showId:(result.showId??verifiedContext);
 const memory:MessengerSaleMemory=salesPreferences(scoped.map(m=>m.id===latest.id?{...m,body:question}:m),shows,fallback);
 let show=shows.find(s=>s.id===(textMatch.id||(!memory.showSelectionUnresolved&&memory.showId)));
 // The venue Page may receive the generic location CTA without referral metadata.
 // Resolve only if its current catalog has exactly one show and no conflicting signal.
 if(!show && onBell && !signal && !image && venueQuestion(question) && !memory.showSelectionUnresolved){
  const only=shows.filter(s=>s.venueId==="the-bell");
  if(only.length===1)show=only[0];
 }
 if((onBell||show?.id==="khac-viet-2612") && !image && !result.reply && !memory.humanRequested && !sensitiveQuestion(question) && !explicitStop(question)){
  // Customers often tap several CTA buttons before the one-minute sale delay ends.
  const lastStaff=messages.findLastIndex(m=>m.sender==="staff");
  const pending=messages.slice(lastStaff+1).filter(m=>m.sender==="customer" && (!result.since || Date.parse(m.created_at??"")>=Date.parse(result.since)-1000));
  const batch=pending.map(m=>m.body).join("\n");
  const topics=bellAdQuestions(batch)||bellAdQuestions(question);
  if(topics && !memory.showSelectionUnresolved){
   // On a new thread an exact configured button can arrive without a Meta referral.
   // Only use the venue's sole show in that case. Unknown ad signals stay ambiguous.
   const venueShows=shows.filter(item=>item.venueId==="the-bell");
   const buttonOnly=onBell && !signal && topics.exact && lastStaff<0 && pending.every(m=>bellAdQuestions(m.body)?.exact);
   const selected=show || (buttonOnly && venueShows.length===1 ? venueShows[0] : undefined);
   if(selected){
    result.reply=bellAdAnswer(selected,topics.topics,messages,topics.topics.has("price")?priceLines(selected,question):"");
    if(result.reply){
     result.showId=selected.id;
     if(topics.topics.has("venue")){result.venuePhoto="https://iextra.net/the-bell/dia-diem.jpg";if(selected.venueAddress)result.reply+="\nBản đồ: "+venueMapUrl(selected); }
    }
   }
  }
 }
 // A multi-show ad is not a missing answer: give the actual venues without selecting an artist.
 // A narrow FAQ never touches checkout, discounts, or sensitive/human-requested messages.
 if(!show && !image && !result.reply && venueQuestion(question) && !memory.humanRequested && !sensitiveQuestion(question) && !explicitStop(question) && !customerRequestsHuman(question)){
  result.reply=venueChoices(onBell?shows.filter(s=>s.venueId==="the-bell"):shows,question);
 }
 if(signal && !show && !result.reply && simplePriceQuestion(question)&&!memory.humanRequested&&!sensitiveQuestion(question)){
  result.reply=upcomingShowChoices(onBell?shows.filter(s=>s.venueId==="the-bell"):shows);
 }
 if(!show||result.reply||sensitiveQuestion(question)||explicitStop(question)||memory.humanRequested||customerRequestsHuman(question))return result;
 result.showId=show.id;
 const name=show.artist+" ngày "+show.date.slice(8,10)+"/"+show.date.slice(5,7);
 const knownAnswer=knownShowFaq(show,question,messages);
 if(knownAnswer)result.reply=knownAnswer;
 else if(simplePriceQuestion(question))result.reply="Dạ, vé đêm "+name+" có các hạng sau ạ.\n"+priceLines(show,question);
 if(isImage && result.caption==="" && !result.reply)result.reply="Dạ, đây là "+(result.reading?.kind==="seat_map"?"sơ đồ ghế của đêm ":"poster đêm ")+name+" tại "+show.venueName+". Mình muốn xem giá vé hay chọn chỗ ngồi ạ?";
 return result;
}
