import type {AiSalesShow} from "./ai-sales-checkout";
import {priceLines,askedTiers} from "./ai-sales-consultation";
import {norm,sensitiveQuestion,explicitStop} from "./ai-sales-timeout-policy";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {bellAdQuestions,bellAdAnswer} from "./khac-viet-itinerary";

type Turn={sender:string;body:string;staff_name?:string|null};
function plainQuestion(body:string){
 return norm(body)
  .replace(/^(?:(?:da|em oi|shop oi|ad oi|ban oi|cho (?:minh|anh|chi|em|toi) (?:hoi|xin|biet)|(?:minh|anh|chi|em|toi) (?:muon hoi|muon biet|xin hoi|xin)|cho xin|xin)\s+)+/,"")
  .replace(/(?:\s+(?:a|em|voi|nhe|nhi|ban|nha|vay|giup minh|duoc khong))+$/,"");
}
export function adPriceQuestion(body:string){
 const s=plainQuestion(body);
 if(/^(?:(?:bao gia|bang gia)(?: (?:ve|show|cac hang))?|(?:1|mot) (?:chiec )?ve (?:gia )?(?:bn|bnh|bao nhieu)(?: tien)?|(?:ve|gia ve|ve nay|gia ve nay) (?:het |la |gia )?(?:may tien|nhieu tien|bao nhieu|bn|bnh)(?: tien)?|(?:gia|gia ve) (?:tung hang|cac hang)|ve co nhung muc gia nao)$/.test(s))return true;
 return /^(?:(?:da |em oi |cho (?:minh|anh|chi|em) (?:hoi|xin) |xin |cho xin )*)(?:gia(?: ve)?(?: (?:show|dem nhac|chuong trinh))?(?: (?:nay|do))?(?: (?:la )?(?:bao nhieu(?: tien)?|bn|bnh|the nao|ntn))?|ve(?: gia)? (?:bao nhieu(?: tien)?|bn|bnh)|bao nhieu(?: tien)? (?:mot|1) ve|gia ve xem show cua nghe s[iy])(?: (?:mot nguoi|1 nguoi|vay|a|em|voi|nhe|nhi|ban))*$/.test(s);
}
function simpleTopics(body:string){
 const s=plainQuestion(body);
 const price=adPriceQuestion(body)||(askedTiers(body).length>0 &&
  /^(?:(?:gia|gia ve) (?:hang(?: ve)?|khu(?: vuc)?|zone|loai ve) [a-d]|(?:ve )?(?:hang(?: ve)?|khu(?: vuc)?|zone|loai ve) [a-d] (?:gia )?(?:bao nhieu(?: tien)?|bn|bnh|may tien))$/.test(s));
 const time=/^(?:(?:show |dem nhac |chuong trinh )?(?:dien|bat dau) (?:luc |tu )?may gio|may gio(?: dien| bat dau)?|gio dien|thoi gian dien(?: ra(?: tu may gio| su kien)?)?|dien (?:hom|ngay) nao|khi nao dien|ngay gio dien|lich dien|dien luc may gio)$/.test(s);
 const venue=/^(?:o dau|dia diem(?: to chuc)?(?: o dau)?|dia chi(?: cu the| to chuc)?|to chuc o dau|(?:show|dem nhac|san khau|chuong trinh) (?:to chuc |dien ra )?o dau|dien o dau|dien tai dau)$/.test(s);
 const artist=/^(?:(?:show|dem nhac|chuong trinh)(?: nay)? (?:cua (?:ca si )?ai|co (?:ca si |nghe si )?nao)|ai (?:hat|bieu dien)|(?:ca si|nghe si) nao(?: (?:hat|bieu dien))?)$/.test(s);
 return {price,time,venue,artist};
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
 const date=show.date.slice(8,10)+"/"+show.date.slice(5,7)+"/"+show.date.slice(0,4);
 const name=show.artist+" ngày "+date;
 if(/^(?:(?:minh|em|toi|anh|chi) (?:quan tam|muon (?:tim hieu|biet them)(?: thong tin)?) (?:ve )?|(?:cho xin |xin |cho (?:minh|em|toi|anh|chi) (?:xin |biet )?|tu van (?:giup )?)?(?:them )?thong tin (?:ve )?)(?:quang cao|chuong trinh|show|dem nhac|su kien)(?: nay| do)?$/.test(plainQuestion(body))){
  return "Dạ, đây là đêm nhạc "+name+" tại "+show.venueName+", bắt đầu lúc "+show.time.slice(0,5)+". Mình muốn xem giá vé hay sơ đồ ghế ạ?";
 }
 const parts=body.split(/[,;?!\n]+|\s+và\s+/iu).filter(part=>norm(part));
 const topics=parts.map(simpleTopics);
 // Leave mixed requests (for example a price and a refund) to the full conversation flow.
 if(!topics.length||topics.some(t=>!t.price&&!t.time&&!t.venue&&!t.artist))return null;
 const lines:string[]=[];
 if(topics.some(t=>t.artist)&&topics.every(t=>!t.price&&!t.time&&!t.venue))lines.push("Dạ, đây là đêm nhạc "+name+" tại "+show.venueName+".");
 if(topics.some(t=>t.price))lines.push("Dạ, giá vé đêm "+name+" tính theo từng người:",priceLines(show,body));
 if(topics.some(t=>t.time))lines.push("Đêm nhạc "+name+" bắt đầu lúc "+show.time.slice(0,5)+".");
 if(topics.some(t=>t.venue)&&show.venueName&&show.venueAddress)lines.push("Đêm nhạc "+name+" tổ chức tại "+show.venueName+" – "+show.venueAddress+".");
 return lines.length?lines.join("\n"):null;
}
export function upcomingShowChoices(shows:readonly AiSalesShow[]){
 const list=shows.slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8);
 if(!list.length)return "Em chưa xác minh được lịch mở bán hiện tại. Nhân viên sẽ kiểm tra thêm ạ.";
 return "Bài quảng cáo có thể giới thiệu nhiều đêm nhạc. Các chương trình đang mở bán gồm:\n"+list.map(s=>s.date.slice(8,10)+"/"+s.date.slice(5,7)+" – "+s.artist).join("\n")+"\nMình chọn ngày hoặc tên đêm nhạc để em báo đúng thông tin nhé.";
}
