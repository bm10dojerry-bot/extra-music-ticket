import "server-only";
import {khacVietDetail,itineraryHeading} from "./khac-viet-itinerary";
import {staffDb} from "./staff-auth";
import {listAiSalesShows} from "./ai-sales-checkout";
import {salesPreferences,priceLines,tierPriceQuestion} from "./ai-sales-consultation";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {norm,sensitiveQuestion,explicitStop} from "./ai-sales-timeout-policy";
import {askedOffer,hasPoster} from "./poster-offers";
import {venues} from "./venues";
import {wantsMapDistance,mapDistanceReply,directionUrl} from "./messenger-maps-guide";
import {drinksCounterReply,ticketDrinksReply,emailAddressOnlyQuestion} from "./ai-sales-playbook";
type Turn={sender:string;body:string;staff_name?:string|null};
const clarify="Mình đang hỏi đêm của ca sĩ nào hoặc ngày diễn nào ạ?";
const water=/\b(?:nuoc(?: uong| suoi| ngot)?|do uong|thuc uong)\b/;
const included=/\b(?:kem|mien phi|bao gom|tang|bao nuoc|ve co nuoc|ve co do uong|voucher|combo)\b/;
const route=/\b(?:chi duong|duong di|duong den|duong toi|google map[s]?|ban do duong|dinh vi|map chi duong|vi tri to chuc|dia chi|dia diem(?: moi)?|doi san khau|san khau moi|dien o dau|doi (?:ve|sang) dau|location)\b/;
const tracks=/\b(?:setlist|set list|(?:hat|dien) (?:may|bao nhieu|nhung|cac) (?:ca khuc|bai)|(?:bao nhieu|may) (?:bai|ca khuc)(?: hat)?|danh sach (?:bai|ca khuc)|(?:hat|co) (?:bai|ca khuc) (?:gi|nao))\b/;
const access=/\b(?:xe lan|han che di lai|kho di lai|kho di bo|tranh (?:bac|cau thang)|loi (?:khong bac|xe lan))\b/;
function topics(q:string){
 const s=norm(q);
 return {water:water.test(s)&&!(/\b(?:nuoc ngoai|nuoc mat|nuoc hoa|nuoc nha|ca nuoc|trong nuoc|dat nuoc)\b/.test(s)),
  route:!emailAddressOnlyQuestion(q)&&(wantsMapDistance(q)||route.test(s)||(/\bmap\b/.test(s)&&!/\b(?:ghe|cho ngoi|seat)\b/.test(s))),
  tracks:tracks.test(s),access:access.test(s)};
}
const hasTopic=(t:ReturnType<typeof topics>)=>Object.values(t).some(Boolean);
export async function showServiceReply(body:string,history:readonly Turn[],known?:string|null){
 const query=norm(body);
 // A buyer may mention an existing purchase as context for a logistics question.
 const logistics=khacVietDetail(body);
 const safetyText=logistics?query.replace(/\bda mua ve\b/g,""):body;
 if(sensitiveQuestion(safetyText)||customerRequestsHuman(body)||explicitStop(body)||/\b(?:ve (?:bi )?loi|khieu nai|ma ve (?:hong|loi)|chua nhan duoc ve|khong quet duoc)\b/.test(norm(body))||/\b(?:giu ghe|chot ve|chot don|xac nhan dat|doi don)\b/.test(norm(body)))return null;
 const lastStaff=history.slice(0,-1).findLast(m=>m.sender==="staff");
 let q=body,t=topics(q);
 const asksAgain=lastStaff?.body.includes(clarify);
 if(!hasTopic(t)&&asksAgain){
   const prior=history.slice(0,-1).findLast(m=>m.sender==="customer");
   if(prior&&body.length<85){q=prior.body+" "+body;t=topics(q);}
 }
 const itineraryInfo=q===body?logistics:khacVietDetail(q);
 if(!hasTopic(t)&&!itineraryInfo)return null;
 const s=norm(q),notes:string[]=[];
 const asksIncluded=t.water&&(included.test(s)||/\b(?:ve|tien nuoc|tinh ca|tinh trong)\b/.test(s));
 const asksPrice=tierPriceQuestion(q)||/\b(?:gia ve|gia (?:hang |ve )?vip|ve bao nhieu|bang gia ve)\b/.test(s);
 const asksDrinksPrice=t.water&&/\b(?:gia (?:chai |ly |coc )?(?:nuoc|do uong|thuc uong)|(?:nuoc|do uong|thuc uong)(?: [a-z]+){0,3} (?:gia|bao nhieu)|menu|thuc don|bang gia (?:nuoc|do uong|thuc uong))\b/.test(s);
 const listSongs=/\b(?:danh sach|bai (?:gi|nao)|nhung bai|ca khuc nao|setlist|set list)\b/.test(s);
 const needsSeats=/\b(?:ghe dep|cho (?:nao )?(?:ngoi )?dep|chon ghe|so do(?: ghe)?|con (?:(?:\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi) )?(?:ghe|ve|cho)|ghe trong|ghe lien nhau|chinh dien|gan san khau|link dat ve|(?:muon|can) (?:mua|dat) (?:(?:\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi) )?ve|dat ve)\b/.test(s) && !t.access;
 if(t.water && !itineraryInfo && !asksPrice && !asksDrinksPrice && !needsSeats && !t.route && !t.tracks && !t.access && !/ghe|cho ngoi|so do|dat ve|mang|giao|dat truoc/.test(s))return {body:asksIncluded?ticketDrinksReply:drinksCounterReply,continueSales:false};
 const shows=await listAiSalesShows();
 const confirmedByNotice=history.some(m=>m.sender==="staff"&&m.body.includes(itineraryHeading));
 const memory=salesPreferences(history,shows,known||(confirmedByNotice?"khac-viet-2612":null));
 const show=memory.showSelectionUnresolved?undefined:shows.find(x=>x.id===memory.showId);
 if(itineraryInfo&&show?.id==="khac-viet-2612"&&show.date==="2026-12-26"&&/^19:00(?::00)?$/.test(show.time)&&show.venueId==="the-bell")notes.push(itineraryInfo);
 const explicitVenue=/\bthe bell\b/.test(s)?"the-bell":/\bccc\b/.test(s)?"ccc":/\b(?:san khau lao cai|cam duong|phu thinh)\b/.test(s)?"laocai":undefined;
 const routeVenue=venues.find(v=>v.id===(show?.venueId||(!memory.showSelectionUnresolved?explicitVenue:undefined)));
 const needsShow=t.tracks||(t.route&&!routeVenue)||asksPrice;
 const stopSales=/(?:chi tham khao|xem truoc|chua muon dat)/.test(s);
 if(t.water){
   if(/\bmang\b/.test(s))notes.push("Em chưa có xác nhận về việc mang đồ uống từ ngoài vào.");
   if(asksDrinksPrice)notes.push("Em chưa có bảng giá hoặc thực đơn đồ uống tại quầy.");
   if(/\b(?:tai ghe|den ghe|tan ghe|dat truoc)\b/.test(s))notes.push("Em chưa có xác nhận về dịch vụ đặt trước hoặc giao nước tận ghế.");
   notes.push(asksIncluded?ticketDrinksReply:drinksCounterReply);
 }
 if(t.route && routeVenue){
   const venue=routeVenue;
   if(venue){const destination=venue.name+", "+venue.address;
     if(wantsMapDistance(q))notes.push(await mapDistanceReply(q,venue));
     else notes.push((show?"Đêm "+show.artist+" diễn tại ":"Địa điểm là ")+destination+".\nGoogle Maps chỉ đường cho mình ở đây "+directionUrl(venue));}
 }
 if(t.tracks && show){
   const rows=await staffDb("show_landing_content?show_id=eq."+encodeURIComponent(show.id)+"&select=setlist&limit=1",{signal:AbortSignal.timeout(1800)}).catch(()=>[]) as {setlist:string|null}[];
   const items=(rows[0]?.setlist??"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
   if(!items.length)notes.push("Đêm "+show.artist+" hiện chưa công bố danh sách bài hát, nên em chưa thể báo số bài chính xác ạ.");
   else{
     notes.push("Theo danh sách dự kiến, đêm "+show.artist+" có "+items.length+" bài. Chương trình thực tế có thể điều chỉnh ạ.");
     if(listSongs){const entries=items.map((line,i)=>(i+1)+". "+line.replace(/^\d+[.)\s-]+/,"")).filter(line=>!/(?:https?:\/\/|www\.|[\u0000-\u001f])/.test(line));
       const list=entries.join("\n");if(list.length<=780)notes.push(list);else notes.push("Một số bài trong danh sách dự kiến gồm\n"+entries.slice(0,4).join("\n"));}
   }
 }
 if(t.access)notes.push("Em cần xác nhận lối vào và số bậc tại địa điểm trước khi tư vấn chỗ phù hợp. "+(/xe lan/.test(s)?"Mình cần lối đi bằng xe lăn đến tận ghế hay có thể di chuyển một đoạn ngắn ạ?":"Mình cần tránh bậc thang hay ưu tiên ghế sát lối đi ạ?"));
 if(asksPrice && show)notes.push(priceLines(show,q));
 if(askedOffer(q) && show && hasPoster(show.id) && !t.access)notes.push(askedOffer(q)!);
 if(!show && needsShow && !t.access && !/\b(?:voucher|combo)\b/.test(s))notes.push(clarify);
 // Seat selection and booking still use the normal worker; append the verified FAQ to that reply.
 if(!notes.length)return null;
 return {body:notes.join("\n"),continueSales:needsSeats&&!stopSales,
  venuePhoto:t.route && routeVenue?.id==="the-bell" && !/\b(?:dung|khoi|khong (?:can|muon)) (?:gui )?(?:anh|hinh)\b/.test(s)
    ? "https://iextra.net/the-bell/dia-diem.jpg" : undefined};
}

