import "server-only";
import {createHmac, timingSafeEqual} from "node:crypto";
import {staffDb} from "./staff-auth";

const orderCode = /^EX[0-9A-F]{16}$/;
type PaymentRow = {code:string; access_token:string; amount_vnd:number; expires_at:string; status:string};
type LinkedOrder = {chat_id:string; order:PaymentRow};

// The Messenger link can read the payment screen only. It cannot open tickets.
function viewKey(order:PaymentRow) {
  return createHmac("sha256",order.access_token).update("messenger-payment-view:v1:"+order.code).digest("hex");
}

async function linkedOrder(code:string) {
  if (!orderCode.test(code)) return null;
  const rows = await staffDb("extra_messenger_ai_orders?order_code=eq."+code+
    "&select=chat_id,order:extra_payment_orders!inner(code,access_token,amount_vnd,expires_at,status)&limit=1") as LinkedOrder[];
  const row = rows[0];
  return row?.order?.code===code && /^[a-f0-9]{48}$/.test(row.order.access_token) ? row : null;
}

export async function messengerPaymentLink(chatId:string, code:string) {
  const row = await linkedOrder(code);
  if (!row || row.chat_id!==chatId || row.order.status!=="pending" || !(Date.parse(row.order.expires_at)>Date.now())) return null;
  return "https://iextra.net/thanh-toan.html#"+code+"."+viewKey(row.order);
}

export async function readPaymentView(code:string, key:string) {
  if (!/^[a-f0-9]{64}$/.test(key)) return null;
  const row = await linkedOrder(code);
  if (!row || !timingSafeEqual(Buffer.from(viewKey(row.order),"hex"),Buffer.from(key,"hex"))) return null;
  const {expires_at:expiresAt,amount_vnd:amount,status:stored} = row.order;
  const status = stored==="pending" && !(Date.parse(expiresAt)>Date.now()) ? "expired" : stored;
  return {chatId:row.chat_id,code,amount,expiresAt,status};
}
