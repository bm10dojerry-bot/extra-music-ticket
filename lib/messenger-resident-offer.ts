import {deriveMessengerSaleMemory, customerRequestsHuman} from "./messenger-sale-memory";
import {explicitStop, norm, sensitiveQuestion} from "./ai-sales-timeout-policy";
import type {AiSalesShow, AiSalesOrder} from "./ai-sales-checkout";

const showId = "trinh-dinh-quang-1212";
export function canDiscussResidentOrder(order:Pick<AiSalesOrder,"status"|"showId">|null|undefined) {
  return !order || order.status==="expired" || (order.status==="paid" && order.showId!==showId);
}
const label = "Ưu đãi cư dân · Trịnh Đình Quang 12/12";
const whichShow = "Mình đang hỏi ưu đãi cư dân cho đêm Trịnh Đình Quang ngày 12/12 đúng không ạ?";
const askProof = "Mình gửi giúp em ảnh mục Giới thiệu trên Facebook đang nhắn tin, thấy tên, dòng “Sống tại” và dấu Công khai cạnh dòng đó nhé. Mình có thể che thông tin khác hoặc gửi link trang cá nhân để sale kiểm tra.";
const offers: Record<number,string> = {
  1:"Đi một mình giảm 50% cho Chạm Sao, Mộng Mơ hoặc Ngân Vang.",
  2:"Đi 2 người, giảm 50% giá vé rẻ hơn trong hai vé.",
  4:"Đi 4 người, mua 3 tặng 1.",
  7:"Đi 7 người, mua 5 tặng 2.",
};
const menuGroups = [1,2,4,7] as const;
const terms = menuGroups.map((group,index)=>`${index} - ${offers[group]}`).join("\n");
const imageMarker = "[Khách gửi ảnh; chưa đọc nội dung ảnh.]";
type Turn = {sender:string; body:string; staff_name?:string|null; created_at?:string};
export type ResidentEvidence = {sameName:boolean; city:"lao_cai"|"sa_pa"|"elsewhere"|"unknown"; publicResidence:boolean};
type Options = {messages:readonly Turn[]; known?:string|null; since?:string; imageKind?:string; evidence?:ResidentEvidence|null; faq?:string; now?:number};
type Plan = {body:string; review?:string};

const local = /\b(?:lao cai|lc|sa ?pa)\b/;
const discount = /\b(?:uu dai|khuyen ma[ij]|khuyen mai|giam gia|giam ve|ma giam|combo|gia (?:nhom|cu dan)|dia phuong|cu dan|ho khau|mua \d+(?: ve)? tang|(?:tang|giam) (?:mot nua|50)|50\s*%)/;
const reference = /\b(?:trinh dinh quang|tdq)\b/;
const party = /\b(?:mot minh|1 minh|di le|(?:\d+|mot|hai|ba|bon|nam|bay) (?:nguoi|ve|ghe)|mua \d+ tang \d+)\b/;
const deniesResidence = /\b(?:khong|ko) (?:phai (?:la )?nguoi|song (?:tai|o)|o) (?:lao cai|lc|sa ?pa)\b/;
const nonResident = /\b(?:khong|ko) (?:phai |song |o |can |lay |dung |muon )*(?:cu dan|nguoi dia phuong|o lao cai|o sa ?pa|uu dai)|\b(?:ve thuong|gia thuong|bo qua uu dai)\b/;
const profileLink = /(?:^|[\s(])(?:https?:\/\/)?(?:(?:www|m|mbasic)\.)?(?:facebook\.com|fb\.com)\/(?!events?\/|groups?\/|reel[s]?\/|watch\/|marketplace\/|share\/[vrp]\/)[^\s)]+/i;

function lastPrompt(messages:readonly Turn[]) {
  const last = messages.findLast(m => m.sender === "staff");
  return last?.staff_name === "EXTRA AI" && last.body.includes(label) ? last : undefined;
}

export function inspectResidentImage(messages:readonly Turn[], now=Date.now()) {
  if (now >= Date.parse("2026-12-13T00:00:00+07:00")) return false;
  const last = messages.at(-1);
  const prev = messages.at(-2);
  const accompanyingText = last && prev?.sender==="customer" && prev.body.startsWith(imageMarker)
    && Math.abs(Date.parse(last.created_at??"")-Date.parse(prev.created_at??""))<90000;
  if (last?.sender !== "customer" || (!last.body.startsWith(imageMarker) && !accompanyingText)) return false;
  const pending = messages.slice(messages.findLastIndex(m => m.sender === "staff")+1).map(m=>norm(m.body)).join(" ");
  return Boolean(lastPrompt(messages)) || (discount.test(pending) && (local.test(pending) || reference.test(pending)));
}

export async function residentOfferPlan(options:Options, loadShows:()=>Promise<AiSalesShow[]>):Promise<Plan|null> {
  const {known, since, imageKind, evidence, faq, now=Date.now()} = options;
  if (now >= Date.parse("2026-12-13T00:00:00+07:00")) return null;
  const messages = options.messages.filter(m=>!since || !m.created_at || Date.parse(m.created_at)>=Date.parse(since)-1000);
  const last = messages.at(-1);
  if (!last || last.sender!=="customer") return null;
  const body = last.body.replace(imageMarker,"").trim();
  const current = norm(body);
  if (explicitStop(body) || customerRequestsHuman(body) || sensitiveQuestion(body) || /\b(?:sinh nhat|birthday)\b/.test(current)) return null;
  const plainBody=body.replace(/https?:\/\/[^\s]+/gi,"");
  const ask80=/(?:^|[^0-9])80\s*%/.test(plainBody)||/\b(?:giam|tang|uu dai|khuyen mai)(?: den| toi)? 80\b/.test(current);
  const ask5=/(?:^|[^0-9])5\s*%/.test(plainBody)||/\b(?:giam|uu dai) 5\b/.test(current);
  const outside=deniesResidence.test(current)||/\b(?:ngoai (?:lao cai|lc|sa ?pa|dia phuong|tinh)|khong phai (?:cu dan|nguoi dia phuong))\b/.test(current);
  const asksPair=/\b(?:2|hai) (?:ve|nguoi|ghe)\b|\bcap doi\b/.test(current);
  const asksOutsidePair=outside&&(ask5||asksPair);
  const special=ask80||ask5||asksOutsidePair;
  if (!special && (nonResident.test(current) || deniesResidence.test(current))) return null;
  if (imageKind && !["other","unreadable","error"].includes(imageKind)) return null;
  const pending = messages.slice(messages.findLastIndex(m=>m.sender==="staff")+1).filter(m=>m.sender==="customer").map(m=>m.body).join(" ");
  const text = norm(pending);
  const prior = lastPrompt(messages);
  const lastStaff=messages.findLast(m=>m.sender==="staff");
  const explicitMenuCode=current.match(/^(?:uu dai|ma uu dai|chon ma|chon uu dai|ma) ([0-3])(?: a| nhe)?$/)?.[1];
  const numberedMenu=prior && menuGroups.every((_,index)=>prior.body.includes(index+" - "));
  const menuCode=explicitMenuCode??(numberedMenu&&/^[0-3]$/.test(current)?current:undefined);
  const confirmedShow=lastStaff?.staff_name==="EXTRA AI" && lastStaff.body.includes(whichShow)
    && /^(?:dung(?: roi)?|da dung|vang|phai|ok|chinh xac)(?: (?:a|em|nhe|roi))*$/.test(current);
  const hasLink = profileLink.test(pending);
  const localIntent = discount.test(text) || /\b(?:nguoi|dan|cu dan|(?:minh|em|anh|chi|toi|nha) (?:song (?:o|tai)|o)|facebook (?:o|ghi)|fb (?:o|ghi)) (?:lao cai|lc|sa ?pa)\b/.test(text);
  const priceOrGreeting = /\b(?:gia ve|ve bao nhieu|xin gia|bao gia|mua ve|dat ve|quan tam|chao|hello|xin thong tin)\b/.test(text) || /^(?:hi|alo|ad oi|em oi|gia)$/.test(text);
  if (!confirmedShow && !localIntent && !party.test(text) && !prior && !priceOrGreeting && !hasLink && !special && menuCode===undefined) return null;
  if (!known && !prior && !reference.test(norm(messages.map(m=>m.body).join(" "))) && !localIntent) return null;
  const shows = await loadShows();
  if (!shows.some(s=>s.id===showId)) return null;
  const scopedKnown = confirmedShow ? showId : known ?? (prior ? showId : undefined);
  const history = messages.map(m=>({sender:m.sender==="customer"?"customer" as const:"staff" as const, body:m.body.replace(/\btdq\b/gi,"Trịnh Đình Quang")}));
  const memory = deriveMessengerSaleMemory({messages:history, shows, referral:scopedKnown?{ref:scopedKnown}:undefined});
  if (memory.showSelectionUnresolved || memory.showId !== showId) {
    if (!memory.showId && localIntent && (local.test(text) || /mua (?:3|5)(?: ve)? tang (?:1|2)/.test(text)))
      return {body:whichShow};
    return null;
  }
  if (ask80) return {body:"Dạ, show Trịnh Đình Quang ngày 12/12 không có ưu đãi giảm 80%. Bên em chỉ có 4 ưu đãi cư dân và chương trình giảm 5% cho khách ngoài Lào Cai/Sa Pa mua đúng 2 vé. Mình đi bao nhiêu người và đang sinh sống ở đâu để em tư vấn đúng ạ?"};
  if (asksOutsidePair || (ask5 && outside)) return {body:"Dạ, khách ngoài Lào Cai/Sa Pa mua đúng 2 vé người lớn được giảm 5% trên tổng giá hai vé, không cộng dồn với ưu đãi khác. Sale sẽ kiểm tra ghế và chốt giá cho mình ạ.",review:"Khách hỏi ưu đãi ngoài địa phương; xác nhận đúng 2 vé người lớn, chọn ghế và áp dụng tdq_all5 nếu đủ điều kiện."};
  if (ask5) return {body:"Dạ, ưu đãi giảm 5% tổng giá đúng 2 vé dành cho khách ngoài Lào Cai/Sa Pa, do Sale tạo đơn. Anh/chị đang sinh sống tại Lào Cai/Sa Pa hay ngoài khu vực ạ?"};
  const partyCounts = new Set([...text.matchAll(/\b([1-9]\d*) nguoi\b/g)].map(m=>Number(m[1])));
  const people = partyCounts.size===1 ? [...partyCounts][0] : undefined;
  const group = menuCode!==undefined ? menuGroups[Number(menuCode)] : /\bmua (?:3|ba)(?: ve)? tang (?:1|mot)\b/.test(text) ? 4
    : /\bmua (?:5|nam)(?: ve)? tang (?:2|hai)\b/.test(text) ? 7
    : /\b(?:(?:1|mot) minh|di le)\b/.test(text) ? 1 : people ?? memory.quantity;
  const applicable = (group && offers[group]) || terms;
  if (hasLink) return {body:label+"\nEm đã nhận link Facebook. Sale sẽ đối chiếu nơi sống công khai trên đúng trang của mình trước khi chốt ưu đãi.",review:"Đối chiếu link với người đang nhắn và dòng Sống tại công khai trước khi áp dụng ưu đãi."};
  if ((last.body.startsWith(imageMarker) || evidence || inspectResidentImage(messages,now)) && (prior || localIntent)) {
    if (evidence?.sameName && evidence.publicResidence && ["lao_cai","sa_pa"].includes(evidence.city)) {
      const place = evidence.city==="sa_pa"?"Sa Pa":"Lào Cai";
      return {body:label+"\nẢnh có tên khớp Messenger và dòng “Sống tại "+place+"” hiển thị Công khai. "+applicable+" Sale sẽ hỗ trợ mình chốt hạng vé và số ghế.",review:"Ảnh khớp tên Messenger, nơi sống "+place+" hiển thị Công khai. Sale chốt số vé, hạng và giá theo chương trình."};
    }
    return {body:label+"\nEm đã nhận ảnh. Sale sẽ kiểm tra thêm vì ảnh chưa xác nhận đủ tên Facebook, nơi sống tại Lào Cai/Sa Pa và chế độ Công khai.",review:"Ảnh chưa đủ để đối chiếu. Kiểm tra trang Facebook của chính người nhắn trước khi chốt ưu đãi."};
  }
  if(prior && /\b(?:dia diem|o dau|may gio|duong di|gui xe|an toi)\b/.test(current) && !localIntent) return null;
  const intro = faq && priceOrGreeting && !prior && !discount.test(norm(faq)) ? faq.trim()+"\n" : "";
  return {body:intro+label+"\n"+applicable+" Điều kiện là Facebook của người mua công khai nơi sống tại Lào Cai hoặc Sa Pa. "+askProof};
}
