import "server-only";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {getAiSeatSnapshot} from "./ai-sales-checkout";
import {tierName} from "./poster-offers";
import {resolveSeatMapMarks,type MapMarks} from "./seat-map-image";
export const HANDOFF_REPLY="Dạ, anh/chị vui lòng đợi ít phút, bộ phận Sale hoặc chăm sóc khách hàng sẽ trực tiếp hỗ trợ mình ạ.";
const norm=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function asksForStaff(body:string){
 const s=norm(body);
 if(/\b(?:khong|ko|k) (?:can|muon|xin) (?:gap |lien he |noi chuyen voi )?(?:ban quan ly|quan ly|cskh|cham soc khach hang|hotline)\b/.test(s))return false;
 return customerRequestsHuman(body)||/\b(?:gap|lien he|noi chuyen voi|chuyen cho|chuyen den|goi|xin so|cho xin|cho minh xin|cho anh xin|cho chi xin)\s+(?:voi )?(?:(?:bo phan|ben|phong|so|nguoi) )?(?:cskh|cham soc khach hang|ban quan ly|quan ly|hotline|admin)\b/.test(s)||/^(?:cskh|cham soc khach hang|ban quan ly|hotline)(?: (?:oi|a|em|giup minh|ho tro))?$/.test(s);
}
export function unableToAnswer(body:string){
 const s=norm(body);
 return /\b(?:em|ben em|he thong) (?:chua|khong|tam chua|hien chua) (?:the )?(?:hieu|doc (?:duoc |ro )?(?:noi dung|anh|tin nhan)|biet cach tra loi|co du (?:du lieu|thong tin)|kiem tra duoc|tai duoc|xac minh duoc)\b/.test(s)
 || /\b(?:ngoai tham quyen|ngoai pham vi ho tro|can nguoi phu trach kiem tra|can nho bo phan phu trach kiem tra|chua hoan tat lap don)\b/.test(s);
}
// A clarification is a normal AI reply, never a financial or seat operation.
export function autoClarification(body:string,kind:"image"|"seat"|"support",hasOrderOrQuote:boolean):string|null{
 const s=norm(body);
 if(hasOrderOrQuote||asksForStaff(body)||/\b(?:thanh toan|chuyen khoan|doi soat|hoan tien|tra tien|nhan tien|khieu nai|huy don|doi ve|doi ghe|ma don|ma ve|da mua|da dat|da chuyen|mat tien|khong nhan duoc ve|khong mua nua|khong di nua|khong can nua|khong can tu van|dung nhan|dung gui|ngung nhan|thoi khong|khong muon|dat luon|chot luon|xac nhan|giu ghe)\b/.test(s))return null;
 if(kind==="image")return "Dạ, em đã nhận ảnh. Mình gửi ảnh rõ hơn hoặc nhắn giúp em phần cần kiểm tra (show, giá vé hay mã ghế) nhé. Nếu là ảnh chuyển khoản, mình cho em mã đơn để đối chiếu trên hệ thống ạ.";
 if(kind==="seat")return "Dạ, mình cho em tên đêm nhạc và mã ghế muốn kiểm tra nhé. Em chưa giữ ghế nào.";
 if(/\b(?:gia|ve|ghe|show|dem nhac|ca si|lich|gio|dia diem|san khau)\b/.test(s))return "Dạ, mình cho em biết đêm nhạc hoặc phần thông tin cần kiểm tra thêm nhé. Em sẽ tra lại thông tin của show để tư vấn chính xác.";
 return null;
}
export function seatCodes(body:string){
 const out:string[]=[];
 for(const m of body.toUpperCase().matchAll(/(?:^|[^A-Z0-9])([A-O])([0-9]{1,2})(?![A-Z0-9])/g)){
  const n=Number(m[2]);if(n>=1&&n<=80)out.push(m[1]+String(n).padStart(2,"0"));
 }
 return [...new Set(out)].slice(0,20);
}
export function simpleSeatQuestion(body:string){
 const s=norm(body);
 return seatCodes(body).length>0&&s.length<150&&!/@|(?:0[0-9]{8,10})/.test(body)&&!/\b(?:dat|chot|mua|giu|thanh toan|chuyen khoan|ten|email|dien thoai|tang)\b/.test(s)&&(/\b(?:ghe|cho|vi tri|hang|con|trong|gia|bao nhieu|o dau)\b/.test(s)||/^(?:[a-o][0-9]{1,2}\s*)+$/.test(s));
}
function seatDetailsFromSnapshot(fresh:Awaited<ReturnType<typeof getAiSeatSnapshot>>,ids:readonly string[]){
 const showId=fresh.show.id;
 const rows=ids.map(id=>{
  const seat=fresh.seats.find(s=>s.id===id);
  if(!seat)return {id,status:"not_found" as const};
  const price=fresh.show.prices[seat.zone as "A"|"B"|"C"|"D"];
  return {id,status:fresh.taken.has(id)||price===null?"unavailable" as const:"available" as const,row:seat.row,number:seat.number,tier:tierName(showId,seat.zone),price};
 });
 return {show:fresh.show,rows,checkedAt:new Date().toISOString()};
}
export async function exactSeatDetails(showId:string,ids:readonly string[]){
 return seatDetailsFromSnapshot(await getAiSeatSnapshot(showId),ids);
}
export async function verifiedMarkedSeatDetails(showId:string,marks:MapMarks){
 const fresh=await getAiSeatSnapshot(showId);
 if(fresh.show.venueId!=="the-bell"&&fresh.show.venueId!=="ccc"&&fresh.show.venueId!=="laocai")return null;
 const result=resolveSeatMapMarks(marks,fresh.show.venueId,fresh.seats,showId);
 return result?{...seatDetailsFromSnapshot(fresh,result.ids),needsSelection:result.needsSelection}:null;
}
export function formatExactSeats(data:Awaited<ReturnType<typeof exactSeatDetails>>){
 const lines=data.rows.map(s=>s.status==="not_found"?s.id+": không có trong sơ đồ show này.":s.id+" · hàng "+s.row+", ghế "+s.number+" · "+s.tier+" · "+(s.status==="available"?"đang trống":"không khả dụng")+(typeof s.price==="number"?" · "+s.price.toLocaleString("vi-VN")+"đ":""));
 return "Đêm "+data.show.artist+" tại "+data.show.venueName+":\n"+lines.join("\n")+"\nĐây là tình trạng lúc kiểm tra, chưa giữ ghế.";
}

export function formatMarkedSeats(data:NonNullable<Awaited<ReturnType<typeof verifiedMarkedSeatDetails>>>,address="mình"){
 const a=address==="chị"?"chị":address==="anh"?"anh":"mình";
 const ids=data.rows.map(s=>s.id).join(", ");
 const available=data.rows.filter(s=>s.status==="available").map(s=>s.id);
 const unavailable=data.rows.filter(s=>s.status!=="available").map(s=>s.id);
 const heading="Đêm "+data.show.artist+" ngày "+data.show.date+" tại "+data.show.venueName+": ";
 if(data.needsSelection){
  return heading+"Em thấy "+data.rows.length+" ghế trong vùng "+a+" đánh dấu: "+ids+". "+(unavailable.length?"Ghế không khả dụng: "+unavailable.join(", ")+". ":"")+(available.length?(a==="mình"?"Mình":a==="chị"?"Chị":"Anh")+" muốn lấy ghế nào trong số này hay lấy tất cả các ghế còn trống ạ?":"Các ghế này hiện không còn trống. "+(a==="mình"?"Mình":a==="chị"?"Chị":"Anh")+" muốn em tìm vị trí gần đó không ạ?")+" Em chưa giữ ghế nào.";
 }
 return "Em đã kiểm tra "+data.rows.length+" ghế "+a+" đánh dấu: "+ids+".\n"+formatExactSeats(data)+(available.length?"\n"+(a==="mình"?"Mình":a==="chị"?"Chị":"Anh")+" muốn đặt "+(unavailable.length?"các ghế còn trống này":"đúng "+data.rows.length+" ghế này")+" không ạ?":"");
}
