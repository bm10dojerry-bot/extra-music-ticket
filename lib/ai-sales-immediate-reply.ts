import type {AiSalesShow} from "./ai-sales-checkout";
import {askedTiers, priceLines, salesPreferences} from "./ai-sales-consultation";
import {aiTierName} from "./poster-offers";
import {norm,sensitiveQuestion,explicitStop} from "./ai-sales-timeout-policy";
import {customerRequestsHuman} from "./messenger-sale-memory";

type Message={sender:string;body:string;staff_name?:string|null};
function ordinary(text:string){
 return !!text.trim() && text.length<=180 && !sensitiveQuestion(text) && !explicitStop(text) && !customerRequestsHuman(text)
   && !/\b(?:chot|giu|dat|mua|hoan|doi|huy|khieu nai|sinh nhat|tre em|khuyen mai|giam gia|uu dai|tang ve|ve tang|so do|ghe trong|con ghe|con ve|ma ghe|email|so dien thoai)\b/.test(norm(text))
   && !/@|https?:\/\/|\d{7,}|\b[A-O]\d{2}\b/i.test(text);
}
export async function immediateSalesReply(history:readonly Message[],known:string|null|undefined,load:()=>Promise<AiSalesShow[]>,paidVenueOnly=false):Promise<string|null>{
 const latest=history.at(-1);if(latest?.sender!=="customer"||!ordinary(latest.body))return null;
 const s=norm(latest.body);
 if(!paidVenueOnly&&/^(?:oki|okee|oke|okay|ok) (?:nha|nhe|a|em)$/.test(s))return "Dạ vâng ạ. Khi cần xem thêm thông tin hoặc chọn ghế, mình nhắn em nhé.";
 const selecting=/\b(?:chon|quan tam|muon xem|muon di xem|xem show)\b/.test(s);
 const place=/^(?:(?:o |tai |dien o |to chuc o )?(?:lao cai|sa pa|sapa|ccc|the bell)(?: phai (?:khong|ko|k)| dung (?:khong|ko|k)| (?:khong|ko|k))(?: e| em| a| nhi| nha)?|dia diem o dau|dien o dau|o dau)$/.test(s);
 const requested=askedTiers(latest.body);
 const tierChoice=requested.length===1&&/^(?:(?:da|minh|anh|chi|em) )?(?:\d{1,2}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+ve\s+/.test(s);
 const priceInquiry=/^(?:(?:toi|minh|anh|chi|em) co the )?(?:xem|hoi|xin|cho xem) gia(?: ve)?(?: cua)?(?: su kien| show| dem nhac)?(?: khong| ko| k| a)?$/.test(s);
 if(paidVenueOnly&&!place)return null;
 if(!selecting&&!place&&!tierChoice&&!priceInquiry)return null;
 const shows=await load();const memory=salesPreferences(history,shows,known);
 const show=!memory.showSelectionUnresolved?shows.find(x=>x.id===memory.showId):undefined;
 if(!show)return "Dạ, mình đang hỏi đêm nhạc của ca sĩ nào hoặc ngày nào ạ?";
 const date=show.date.slice(8,10)+"/"+show.date.slice(5,7);
 if(place)return "Dạ, đêm "+show.artist+" ngày "+date+" diễn tại "+show.venueName+", "+show.venueAddress+" ạ.";
 if(priceInquiry)return "Dạ, giá vé đêm "+show.artist+" ngày "+date+" là:\n"+priceLines(show,latest.body);
 if(tierChoice){const zone=requested[0],price=show.prices[zone];if(typeof price!=="number"||!Number.isSafeInteger(price)||price<=0)return null;
   return "Dạ, hạng "+aiTierName(show.id,zone)+" đêm "+show.artist+" ngày "+date+" có giá niêm yết "+price.toLocaleString("vi-VN")+"đ/vé. Mình muốn ghế chính diện hay phía bên để em kiểm tra đúng vị trí ạ?";
 }
 if(selecting)return "Dạ, đêm "+show.artist+" ngày "+date+", lúc "+show.time.slice(0,5)+" tại "+show.venueName+", "+show.venueAddress+" ạ. "+(memory.quantity?"Mình muốn chọn hạng vé nào để em tư vấn ạ?":"Mình dự định đi mấy người để em tư vấn ghế phù hợp ạ?");
 return null;
}
export function safeModelFailureReply(text:string):string|null{
 if(!ordinary(text))return null;
 return "Dạ, em đã nhận được tin nhắn của mình. Hiện em chưa kiểm tra được câu hỏi này. Mình có thể liên hệ hotline EXTRA 0948 650 259 để được hỗ trợ ạ.";
}
