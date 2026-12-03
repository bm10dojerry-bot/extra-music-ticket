import {inspectBookingContacts, validBookingContact, type ContactField} from "./messenger-contact-validation";
import {isMinhVuongGiftSeat, MINH_VUONG_GIFT_MAX_SEATS, MINH_VUONG_GIFT_PRICE, MINH_VUONG_GIFT_SHOW_ID} from "./minh-vuong-gift-policy";
import {explicitStop, norm} from "./ai-sales-timeout-policy";

type Turn = {sender: string; body: string; staff_name?: string | null};
type Checkout = {seats: string[]; name: string; phone: string; email: string};
export type GiftPlan = {body: string} | {checkout: Checkout};
type Dependencies = {getFreeSeats(): Promise<string[]>; now?: number};
export const giftLandingPage = "https://iextra.net/minh-vuong-giai-dieu.html?v=1#ghe";
const offerName = "ưu đãi Giai Điệu 99.000đ";
const otherTier = /\b(?:vip|premium|hang a|standard 1|std1|cham sao|chom sao|mong mo|ngan vang)\b/;
const switchAway = /\b(?:doi show|show khac|ve thuong|gia thuong|gia niem yet|bo uu dai|khong (?:lay|mua|dat|chon|can|muon)(?: (?:mua|lay|dat))? (?:ve |goi )?(?:99|uu dai|khuyen mai)|khong mua|huy don|huy ve)\b/;
const selfService = /\b(?:tu (?:chon|dat|mua|thanh toan)|(?:gui|xin|lay|cho|mo)(?: [a-z]+){0,3} (?:link|trang)|duong (?:dan|link)|link|landing page|thanh toan (?:o dau|the nao)|dat (?:o dau|the nao))\b/;
const assistance = /\b(?:(?:dat|lam|lay|mua|giu|chon|thanh toan)(?: (?:ve|ghe|cho))? (?:ho|giup|dum)|(?:dat|giu|mua|lay|chon|chot) (?:cho|ve|ghe)|minh muon dat)\b/;
const separateShow = /\b(?:khac viet|khanh phuong|trinh dinh quang|ho quang hieu|thai hoc|dinh dung|pham truong|duy khoa|onis)\b/;
const separateDate = /\b(?:12|19|24|26|31) (?:thang )?12\b|\b(?:2|02) (?:thang )?(?:1|01)\b/;
const otherSubject = /\b(?:nuoc|do uong|ship|tien xe|an uong|phi gui xe|nap tien|so du)\b/;
const yes = /^(?:(?:da|vang) )?(?:ok(?:e|ay)?|dong y|chot(?: luon)?|dung roi|lay(?: luon)?|duoc|xac nhan)(?: (?:a|em|nhe|nha|di|giup|anh|chi|minh|roi))*$/;
const fields: ContactField[] = ["name","phone","email"];
const fieldNames = {name:"họ tên", phone:"số điện thoại", email:"email nhận vé"};
const quantityWords = ["","mot","hai","ba","bon","nam","sau","bay","tam","chin","muoi"];

function mentionsOffer(raw: string, known?: string | null) {
  const s = norm(raw);
  if (otherSubject.test(s) && !/\b(?:ve|ghe|giai dieu)\b/.test(s)) return false;
  if (/\b(?:khong|ko|k) (?:phai |hoi |can |muon )*(?:ve |gia )?99\s*(?:k|nghin|ngan|000)\b/.test(s)) return false;
  return /\b99\s*(?:k|nghin|ngan)\b|\b99\s*000(?:\s*(?:d|vnd|dong))?\b/.test(s)
    || (/\bve qua tang\b/.test(s) && (known === MINH_VUONG_GIFT_SHOW_ID || /\b(?:minh vuong|solpa)\b/.test(s)))
    || (/\bgiai dieu\b/.test(s) && /\b(?:khuyen mai|uu dai|qua tang|giam gia)\b/.test(s));
}

function seatCodes(value: string) {
  return [...new Set((value.toUpperCase().match(/\b[A-Z]\d{1,3}\b/g) || []))];
}
function wantedQuantity(s: string): number | undefined {
  const found = s.match(/\b(\d{1,3}|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\s+(?:ve|ghe|nguoi|cho)\b/);
  if (!found) return undefined;
  const count = found[1];
  return /^\d+$/.test(count) ? Number(count) : count === "tu" ? 4 : quantityWords.indexOf(count);
}
function adjacentSeats(free: string[], count: number) {
  const available = new Set(free);
  for (const seat of free) {
    const n = Number(seat.slice(1));
    const block = Array.from({length:count}, (_, i) => seat[0]+(n+i));
    if (block.every(id => available.has(id)) && !(n <= 40 && n+count-1 > 40)) return block;
  }
  return [];
}

// Normalize only contact replies inside this offer. Preserve dots in email addresses
// and formatted phone numbers, and leave ambiguous text to the shared validator.
function giftContactTurn(turn: Turn): Turn {
  if (turn.sender !== "customer") return turn;
  const body = turn.body.replace(/\.\s+(?=(?:họ(?: và)? tên|tên người nhận|tên|name|số điện thoại|điện thoại|sđt|sdt|phone|so dien thoai|e-?mail|mail|gmail)\s*[:：])/giu, "\n");
  if (/[:：?？]/u.test(body)) return {...turn, body};

  const {fields: parsed} = inspectBookingContacts([{...turn, body}]);
  const email = parsed.email?.valid ? parsed.email.value : undefined;
  const phone = parsed.phone?.valid ? parsed.phone.value : undefined;
  if (!email || !phone) return {...turn, body};
  const remaining = body.replace(email, "\n").replace(phone, "\n")
    .split(/[\n\r,;|]+/u).map(part => part.trim()).filter(Boolean);
  if (remaining.length !== 1) return {...turn, body};
  const name = remaining[0];
  // In a free-form message, accept only a complete, standalone name, never a
  // sentence, a seat selection or fragments around two competing recipients.
  if (!/^(?:\p{Lu}[\p{L}\p{M}’'-]*)(?:[ \t]+\p{Lu}[\p{L}\p{M}’'-]*){1,7}$/u.test(name) ||
      !validBookingContact("name", name)) return {...turn, body};
  return {...turn, body: "Họ tên: " + name + "\nSĐT: " + phone + "\nEmail: " + email};
}

function isAssistant(m: Turn) {
  return m.sender === "ai" || (m.sender === "staff" && m.staff_name === "EXTRA AI");
}
function isPromoReply(m: Turn) {
  return isAssistant(m) && (m.body.includes(offerName) || m.body.includes(giftLandingPage));
}
function answer(body: string): GiftPlan {return {body};}

export async function planMinhVuongGift(body: string, history: readonly Turn[], knownShowId: string | null | undefined, deps: Dependencies): Promise<GiftPlan|null> {
  const s = norm(body);
  const turns = [...history];
  if (turns.at(-1)?.sender === "customer" && turns.at(-1)?.body === body) turns.pop();
  const previousStaff = turns.findLast(m => m.sender === "staff" || m.sender === "ai");
  const continuing = previousStaff ? isPromoReply(previousStaff) : false;
  const explicit = mentionsOffer(body,knownShowId);
  if (!explicit && !continuing) return null;
  // Explicit interest can be informational; declining a booking must never reserve seats.
  if (/\b(?:chua|khong|ko|k) (?:muon |can )?(?:chot|dat|giu|chon|xac nhan)|\b(?:dung|khoan|ngung) (?:dat|tao don|giu|chot)|\b(?:khoi|dung) (?:gui|dat|giu|chot)|\bchi (?:hoi|tham khao)\b/.test(s)) return explicit ? answer("Dạ, vé quà tặng Giai Điệu của Minh Vương M4U & SOLPA Band ngày 05/12 có giá 99.000đ/vé ạ.") : continuing ? answer("Dạ, em dừng ở bước tư vấn. Khi nào anh/chị muốn đặt vé thì nhắn em nhé.") : null;
  if (explicitStop(body) || switchAway.test(s) || /\b(?:da chuyen|da thanh toan|hoan tien|chua nhan (?:duoc )?ve|khieu nai|gap (?:sale|nhan vien))\b/.test(s)) return null;
  const wrongShow = separateShow.test(s) || separateDate.test(s)
    || (knownShowId && knownShowId !== MINH_VUONG_GIFT_SHOW_ID && !/\b(?:minh vuong|solpa)\b/.test(s) && !continuing);
  if (wrongShow || otherTier.test(s)) return explicit ? answer("Dạ, vé 99.000đ chỉ áp dụng cho ghế Giai Điệu trong chương trình của Minh Vương M4U & SOLPA Band ngày 05/12 ở CCC Sa Pa. Anh/chị muốn xem chương trình này hay kiểm tra giá của hạng vé và show mình vừa hỏi ạ?") : null;
  // Changing the subject ends the old selection even while the offer is open in chat history.
  if (!explicit && (/\bgiai dieu\b/.test(s) && /\b(?:gia|bao nhieu|khuyen mai)\b/.test(s))) return null;
  if (!explicit && /\b(?:nuoc|dia diem|gio dien|lich (?:dien|trinh)|soundcheck|chinh sach|gia ve cac hang|gia ve binh thuong|mua nam tang mot)\b/.test(s)) return null;
  if ((deps.now ?? Date.now()) >= Date.parse("2026-12-06T00:00:00+07:00")) return answer("Dạ, chương trình vé Giai Điệu 99.000đ của đêm Minh Vương ngày 05/12 đã kết thúc ạ.");
  const linkReply = answer("Dạ, anh/chị tự chọn ghế trên trang " + offerName + ", điền họ tên, số điện thoại, email nhận vé rồi quét mã QR của đơn để chuyển khoản ạ. " + giftLandingPage);

  // Read only this uninterrupted offer conversation. Human or ordinary replies break the chain.
  let start = turns.length;
  while (start > 0) {
    const turn = turns[start-1];
    if (turn.sender !== "customer" && !isPromoReply(turn)) break;
    if (turn.sender === "customer" && (switchAway.test(norm(turn.body)) || explicitStop(turn.body))) break;
    start--;
  }
  const contiguous = [...turns.slice(start), {sender:"customer",body}];
  const firstOffer = contiguous.findIndex(m => isPromoReply(m) || (m.sender === "customer" && mentionsOffer(m.body,knownShowId)));
  const session = contiguous.slice(firstOffer >= 0 ? firstOffer : contiguous.length-1);
  const previousOffer = session.findLast(m => isPromoReply(m) && /Ghế đề xuất:/.test(m.body));
  const oldSeats = previousOffer ? seatCodes(previousOffer.body.split("Ghế đề xuất:")[1].split(".")[0]) : [];
  const seatText = body.replace(/[^\s,;]+@[^\s,;]+/g, " ");
  if (/\b[a-z]\d{1,3}\s*(?:[-–—]|đến|tới|den|toi)\s*[a-z]?\d{1,3}\b/iu.test(seatText)) return answer("Dạ, anh/chị gửi giúp em từng mã ghế muốn chọn cho " + offerName + " (ví dụ G16, G17, G18) để em kiểm tra chính xác nhé.");
  const requested = seatCodes(seatText);
  const shortCount = continuing ? s.match(/^(\d{1,2}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)(?: (?:a|nhe|em|thoi))*$/) : null;
  const count = wantedQuantity(s) ?? (shortCount ? wantedQuantity(shortCount[1] + " ve") : undefined);
  const confirmedContact = inspectBookingContacts(session.map(giftContactTurn));
  const isFollowOn = continuing && (yes.test(s) || confirmedContact.currentIsContact || /\b(?:ho ten|dien thoai|email|giu|chot|chon|dat|ghe|ve)\b/.test(s));
  const assisted = assistance.test(s) || requested.length > 0 || isFollowOn || (count !== undefined && /\b(?:lay|dat|mua|giu|can|muon|chon)\b/.test(s));
  const availability = /\b(?:con|het|trong)\b/.test(s);
  if (!explicit && !assisted && count === undefined && !availability && !selfService.test(s)) return null;
  let free: string[];
  try { free = (await deps.getFreeSeats()).filter(id=>isMinhVuongGiftSeat(id)); }
  catch { return answer("Dạ, em chưa kiểm tra được ghế trống của " + offerName + ". Anh/chị có thể kiểm tra trực tiếp trên trang này ạ. " + giftLandingPage); }
  if (free.length === 0) return answer("Dạ, hiện trang " + offerName + " không có ghế đang mở để đặt ạ.");
  if (selfService.test(s)) return linkReply;
  if (requested.some(id => !isMinhVuongGiftSeat(id))) return answer("Dạ, " + offerName + " chỉ áp dụng cho G16–G65 và H16–H65. Anh/chị muốn em tìm mấy ghế trong khu này ạ?");
  if (count !== undefined && (count < 1 || count > MINH_VUONG_GIFT_MAX_SEATS) || requested.length > MINH_VUONG_GIFT_MAX_SEATS) return answer("Dạ, mỗi đơn " + offerName + " cho chọn từ 1 đến 5 ghế. Anh/chị muốn chọn mấy ghế cho đơn này ạ?");
  if (requested.length && count !== undefined && requested.length !== count) return answer("Dạ, số ghế anh/chị nêu và số vé muốn mua chưa khớp. Anh/chị gửi giúp em các mã ghế muốn chọn cho " + offerName + " nhé.");
  if (!assisted && !count) return answer("Dạ, " + offerName + " của show Minh Vương M4U & SOLPA Band ngày 05/12 tại CCC Sa Pa hiện còn ghế, giá 99.000đ/vé. Anh/chị muốn tự chọn ghế hay để em kiểm tra và đặt giúp mình ạ?");
  if (!requested.length && !oldSeats.length && !count) return answer("Dạ, anh/chị muốn đặt mấy vé theo " + offerName + " để em kiểm tra ghế trống ạ?");
  const seats = requested.length ? requested : count !== undefined && count !== oldSeats.length ? adjacentSeats(free,count) : oldSeats;
  if (!seats.length) return answer("Dạ, em chưa tìm được đủ ghế liền nhau theo số lượng mình hỏi. Anh/chị có thể xem các ghế còn trống trên trang " + offerName + " tại " + giftLandingPage);
  if (seats.some(id=>!free.includes(id))) return answer("Dạ, trong nhóm ghế vừa chọn có ghế đã có người giữ hoặc mua. Anh/chị cho em biết số vé để em tìm nhóm ghế khác trong " + offerName + " nhé.");
  const summary = "Dạ, em vừa kiểm tra " + offerName + ". Ghế đề xuất: " + seats.join(", ") + ". Tổng tiền " + (MINH_VUONG_GIFT_PRICE * seats.length).toLocaleString("vi-VN") + "đ.";
  const missing = fields.filter(f => !confirmedContact.fields[f]?.valid);
  if (missing.length || !oldSeats.length || oldSeats.join(",") !== seats.join(",")) {
    const question = missing.length ? " Nếu mình chọn các ghế này, anh/chị cho em xin " + missing.map(f=>fieldNames[f]).join(", ") + " để lập thông tin đặt vé nhé." : " Anh/chị chọn các ghế này để em lập thông tin đặt vé nhé?";
    return answer(summary + question);
  }
  // A question about price or availability must never authorize a checkout.
  if (!yes.test(s) && !confirmedContact.currentIsContact && !(assistance.test(s) && !/[?？]/.test(body))) return answer(summary + " Anh/chị chốt các ghế này để em lập thông tin đặt vé nhé?");
  const data = {name:confirmedContact.fields.name!.value, phone:confirmedContact.fields.phone!.value, email:confirmedContact.fields.email!.value};
  if (!fields.every(f => validBookingContact(f, data[f]))) return answer(summary + " Anh/chị kiểm tra lại thông tin nhận vé giúp em nhé.");
  return {checkout:{seats,...data}};
}
