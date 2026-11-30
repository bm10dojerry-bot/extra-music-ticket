type Turn={sender:string;body:string;staff_name?:string|null};
type State={reason?:string|null;current_order_code?:string|null};
type Order={code:string;status:string};
const codePattern=/\bEX[0-9A-F]{16}\b/g;
const norm=(text:string)=>text.normalize("NFD").replace(/\p{M}/gu,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/[^a-z0-9 ]+/g," ").trim().replace(/\s+/g," ");

/** A claim routes to verification; it never supplies payment authority. */
export function customerReportsPayment(body:string):boolean{
 return body.split(/[.!?;,\n]|\b(?:nhưng|nhung|mà|ma)\b/iu).some(part=>{
  const text=norm(part);
  if(/\b(?:neu|gia su|se|sap|dinh)\b/.test(text))return false;
  const positive=/\b(?:(?:da|vua|moi) (?:chuyen(?: khoan| tien)?|ck|thanh toan|tra tien)|(?:chuyen(?: khoan| tien)?|ck|thanh toan|tra tien) (?:(?:xong )?(?:roi|r)|xong|thanh cong)|(?:tk|tai khoan|ngan hang|the)(?: cua (?:anh|chi|em|minh))? (?:(?:da|bi) )?tru tien|(?:da |bi |da bi )tru tien|tien (?:da )?(?:bi )?tru (?:roi|r))\b/;
  const match=positive.exec(text);if(!match)return false;
  const prefix=text.slice(0,match.index).trim().split(" ").slice(-3).join(" ");
  const suffix=text.slice(match.index+match[0].length).trim();
  return !/\b(?:chua|khong|ko|k)\b/.test(prefix)&&!/^(?:(?:roi|r) )?(?:(?:khong|chua|ko) (?:thanh cong|duoc)|that bai)\b/.test(suffix);
 });
}

export function explicitPaymentResend(body:string):boolean{
 const text=norm(body);
 if(customerReportsPayment(body)||/\b(?:dung|ngung|khong can|khong muon|ko can)\b/.test(text))return false;
 return /\b(?:gui|cho|xin|lay)(?: [a-z0-9]+){0,5} (?:ma qr|qr|thong tin (?:chuyen khoan|thanh toan)|huong dan (?:chuyen khoan|thanh toan)|so tai khoan|stk)\b/.test(text);
}

export function paymentClaimCode(body:string,fallback:string|null=null):string|null{
 const codes=[...new Set(body.toUpperCase().match(codePattern)||[])];
 return codes.length===1?codes[0]:codes.length>1?null:fallback;
}
export function paymentClaimReason(code:string):string{
 return "[payment_reported:"+code+"] Khách báo đã chuyển tiền; chờ đối soát, không yêu cầu thanh toán lại.";
}
export function hasUnverifiedPaymentClaim(history:readonly Turn[],code:string,state?:State|null):boolean{
 if(state?.current_order_code===code&&state.reason?.startsWith("[payment_reported:"+code+"]"))return true;
 let active:string|null=null;
 for(const turn of history){
  if(turn.sender==="staff"&&turn.staff_name==="EXTRA AI"&&isPaymentVerificationMessage(turn.body,code))return true;
  if(turn.sender==="staff"&&turn.staff_name==="EXTRA AI"&&/\bnoi dung chuyen khoan\b/.test(norm(turn.body))){
   active=paymentClaimCode(turn.body);continue;
  }
  if(turn.sender==="customer"&&active===code&&customerReportsPayment(turn.body)&&paymentClaimCode(turn.body,code)===code)return true;
 }
 return false;
}
export function isPaymentVerificationMessage(body:string,code:string):boolean{
 return body.includes("em đã kiểm tra đơn "+code+".")&&body.includes("Mình giữ lại biên lai và chưa chuyển thêm hoặc đặt lại đơn nhé; giao dịch này cần được đối soát trước khi xử lý tiếp.");
}
export function paymentVerificationReply(order:Order|null):string{
 if(!order)return "Dạ, em đã ghi nhận mình báo đã chuyển tiền. Mình chưa chuyển thêm nhé; cho em mã đơn EXTRA để đối chiếu đúng giao dịch ạ.";
 const status=order.status==="expired"?"Đơn đã hết thời gian giữ ghế và hệ thống chưa xác nhận thanh toán.":"Hệ thống chưa xác nhận thanh toán.";
 return "Dạ, em đã kiểm tra đơn "+order.code+". "+status+" Mình giữ lại biên lai và chưa chuyển thêm hoặc đặt lại đơn nhé; giao dịch này cần được đối soát trước khi xử lý tiếp.";
}
export function paymentStatusReply(order:Order|null):string{
 if(!order)return "Dạ, hiện em chưa đọc được trạng thái đơn. Mình chưa chuyển thêm và cho em mã đơn EXTRA để đối chiếu nhé.";
 if(order.status==="paid")return "Đơn "+order.code+" đã được hệ thống xác nhận thanh toán. Mình không cần chuyển thêm nhé.";
 if(order.status==="pending")return "Đơn "+order.code+" đang chờ hệ thống xác nhận thanh toán. Vé sẽ được xử lý sau khi giao dịch được xác nhận ạ.";
 return paymentVerificationReply(order);
}
