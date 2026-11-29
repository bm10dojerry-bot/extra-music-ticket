import {inspectBookingContacts, type ContactEvidence} from "./messenger-contact-validation";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {explicitStop, norm, sensitiveQuestion} from "./ai-sales-timeout-policy";

type Turn = {sender:string; body:string; staff_name?:string|null};
export type BookingEmailHelp = {body:string; needsSupport:boolean};
export const bookingEmailExplanation = "Email là địa chỉ hộp thư điện tử mình dùng để nhận thư, không phải địa chỉ nhà ạ. Ví dụ định dạng là ten@example.com; đây chỉ là ví dụ, mình không dùng địa chỉ mẫu để đặt vé nhé.";
export const bookingEmailAlternative = "Dạ, bước lập đơn hiện cần một email nhận vé. Mình có thể dùng email đang truy cập được, hoặc email của người đi cùng khi họ đồng ý nhận vé giúp. Mình có email nào như vậy không ạ?";
const emailWord = /\b(?:e-?mail|mail|gmail|hop thu dien tu)\b/;
const concept = /\b(?:e-?mail|mail|gmail|dia chi e-?mail) (?:la (?:cai )?gi|la (?:noi|cho|dia chi|nha)|co phai|nghia la|o dau|lay o dau)|\b(?:khong biet|chua biet|khong hieu) (?:dia chi )?(?:e-?mail|mail|gmail)\b/;
const unavailable = /\b(?:khong|ko|k|chua) (?:co|dung|su dung|nho|biet) (?:dia chi )?(?:e-?mail|mail|gmail)\b|\b(?:e-?mail|mail|gmail)\s*:?\s*(?:khong|ko|k|chua) (?:co|dung|nho)\b|\b(?:khong|ko|chua) (?:truy cap|vao|mo|dang nhap) (?:duoc )?(?:e-?mail|mail|gmail)\b/;
const unavailableFollowup = /^(?:(?:da|vang|anh|chi|minh|em|toi)\s+)*(?:khong|ko|k|chua)(?:\s+(?:co|co dau|co luon|co that|co em|co email nao|co mail nao|dung|nho|biet|duoc))?(?:\s+(?:dau|luon|a|nhe|em|nha|that|roi))*[.!]*$/;
const otherQuestion = /\b(?:gia ve|gia hang|so do|ghe trong|con ve|con ghe|doi ghe|hoan tien|thanh toan|chuyen khoan|ma qr|gio dien|may gio|chi duong|duong di|google maps?|dia chi (?:san khau|to chuc|ccc|chuong trinh)|dien o dau|to chuc o dau)\b/;

/** Explains an actual checkout obstacle; never supplies contacts or performs a booking. */
export function bookingEmailHelp(body:string, history:readonly Turn[], evidence:ContactEvidence=inspectBookingContacts(history)):BookingEmailHelp|null {
  const s=norm(body);
  if(sensitiveQuestion(body)||explicitStop(body)||customerRequestsHuman(body)||otherQuestion.test(s))return null;
  // An address supplied by the customer must go through normal syntax validation.
  if(body.includes("@"))return null;
  const lastStaff=history.slice(0,-1).findLast(t=>t.sender==="staff"||t.sender==="ai");
  const offeredAlternative=history.slice(-16,-1).some(t=>(t.sender==="staff"||t.sender==="ai")&&t.body.includes(bookingEmailAlternative));
  const askedEmail=Boolean(lastStaff&&emailWord.test(norm(lastStaff.body)));
  const isUnavailable=unavailable.test(s)||(evidence.active&&askedEmail&&unavailableFollowup.test(s));
  const isConcept=emailWord.test(s)&&concept.test(s);
  if(!isUnavailable&&!isConcept)return null;
  if(isUnavailable&&offeredAlternative&&evidence.active){
    return {body:"Dạ, em đã ghi nhận mình không có email nhận vé. Em chuyển yêu cầu để nhân viên hỗ trợ cách đặt phù hợp; mình không cần gửi lại các thông tin đã cung cấp ạ.",needsSupport:true};
  }
  if(isConcept)return {body:bookingEmailExplanation+(evidence.active?" Mình có hộp thư nào đang dùng để nhận vé không ạ?":""),needsSupport:false};
  if(!evidence.active)return {body:"Dạ, mình vẫn có thể hỏi thông tin và chọn ghế ngay trong cuộc trò chuyện này. Bước lập đơn hiện cần email nhận vé; khi mình muốn đặt, em sẽ hướng dẫn cụ thể ạ.",needsSupport:false};
  return {body:bookingEmailAlternative,needsSupport:false};
}
