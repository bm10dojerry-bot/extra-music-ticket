import type {AiSalesShow} from "./ai-sales-checkout";
import {priceLines} from "./ai-sales-consultation";
import {norm,sensitiveQuestion,explicitStop} from "./ai-sales-timeout-policy";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {bellAdQuestions,bellAdAnswer} from "./khac-viet-itinerary";

type Turn={sender:string;body:string;staff_name?:string|null};
export function adPriceQuestion(body:string){
 const s=norm(body);
 return /^(?:(?:da |em oi |cho (?:minh|anh|chi|em) (?:hoi|xin) |xin |cho xin )*)(?:gia(?: ve)?(?: (?:show|dem nhac|chuong trinh))?(?: (?:nay|do))?(?: (?:la )?(?:bao nhieu(?: tien)?|bn|bnh|the nao|ntn))?|ve(?: gia)? (?:bao nhieu(?: tien)?|bn|bnh)|bao nhieu(?: tien)? (?:mot|1) ve|gia ve xem show cua nghe s[iy])(?: (?:mot nguoi|1 nguoi|vay|a|em|voi|nhe|nhi|ban))*$/.test(s);
}
function simpleTopics(body:string){
 const s=norm(body).replace(/^(?:da |em oi |cho (?:anh|chi|em|minh) (?:hoi|xin) |xin |cho xin )+/,"").replace(/ (?:a|em|vay|voi|nhe|nhi|ban|nha)+$/,"");
 const price=adPriceQuestion(body);
 const time=/^(?:(?:show |dem nhac |chuong trinh )?(?:dien|bat dau) (?:luc |tu )?may gio|may gio(?: dien| bat dau)?|gio dien|thoi gian dien(?: ra(?: tu may gio| su kien)?)?|dien (?:hom|ngay) nao|khi nao dien|ngay gio dien|lich dien|dien luc may gio)$/.test(s);
 const venue=/^(?:o dau|dia diem(?: to chuc)?(?: o dau)?|dia chi(?: cu the)?|to chuc o dau|(?:show|dem nhac|san khau|chuong trinh) o dau|dien o dau|dien tai dau)$/.test(s);
 return {price,time,venue};
}
/** Read-only FAQ. The caller is responsible for guarded delivery and human takeover. */
export function knownShowFaq(show:AiSalesShow,body:string,history:readonly Turn[],channel:"messenger"|"website"="messenger",now=Date.now()):string|null{
 if(sensitiveQuestion(body)||explicitStop(body)||customerRequestsHuman(body))return null;
 const q=norm(body);
 if(/\b(?:giu ghe|chot ve|chot don|xac nhan dat|doi don|con ghe|con ve|chon ghe|mua ve|dat ve|99k|99 000|uu dai|khuyen mai|mien phi|giam gia|tre em|tre nho|khieu nai)\b/.test(q))return null;
 const exact=bellAdQuestions(body);
 if(show.id==="khac-viet-2612"&&exact&&[...exact.topics].every(topic=>["price","schedule","venue","travel","meal","soundcheck"].includes(topic))){
  const answer=bellAdAnswer(show,exact.topics,history,exact.topics.has("price")?priceLines(show,body):"",now);
  if(answer)return answer;
 }
 const t=simpleTopics(body);
 const date=show.date.slice(8,10)+"/"+show.date.slice(5,7)+"/"+show.date.slice(0,4);
 const name=show.artist+" ngày "+date;
 const lines:string[]=[];
 if(t.price)lines.push("Dạ, giá vé đêm "+name+" tính theo từng người:",priceLines(show,body));
 if(t.time)lines.push("Đêm nhạc "+name+" bắt đầu lúc "+show.time.slice(0,5)+".");
 if(t.venue&&show.venueName&&show.venueAddress)lines.push("Đêm nhạc "+name+" tổ chức tại "+show.venueName+" – "+show.venueAddress+".");
 return lines.length?lines.join("\n"):null;
}
export function upcomingShowChoices(shows:readonly AiSalesShow[]){
 const list=shows.slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8);
 if(!list.length)return "Em chưa xác minh được lịch mở bán hiện tại. Nhân viên sẽ kiểm tra thêm ạ.";
 return "Bài quảng cáo có thể giới thiệu nhiều đêm nhạc. Các chương trình đang mở bán gồm:\n"+list.map(s=>s.date.slice(8,10)+"/"+s.date.slice(5,7)+" – "+s.artist).join("\n")+"\nMình chọn ngày hoặc tên đêm nhạc để em báo đúng thông tin nhé.";
}
