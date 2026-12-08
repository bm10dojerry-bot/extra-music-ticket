import "server-only";
import {createHmac, timingSafeEqual} from "node:crypto";
import {staffDb} from "./staff-auth";

const orderCode = /^EX[0-9A-F]{16}$/;
const accessToken = /^[a-f0-9]{48}$/;
const paymentKey = /^[a-f0-9]{64}$/;
type SalePaymentOrder = {
  code:string; access_token:string; sale_staff_id:string|null;
  show_id:string; seats:string[]; amount_vnd:number; expires_at:string; status:string;
};

function viewKey(code:string, token:string) {
  return createHmac("sha256", token).update("sale-payment-view:v1:"+code).digest("hex");
}

/** A payment-only capability. It does not expose the token that opens tickets. */
export function salePaymentLink(code:string, token:string) {
  if(!orderCode.test(code)||!accessToken.test(token))throw Error("Invalid sale payment link input");
  return "https://iextra.net/thanh-toan-sale.html#"+code+"."+viewKey(code,token);
}

export async function readSalePaymentView(code:string, key:string, now=Date.now()) {
  if(!orderCode.test(code)||!paymentKey.test(key))return null;
  const rows=await staffDb("extra_payment_orders?code=eq."+code+
    "&sale_staff_id=not.is.null&select=code,access_token,sale_staff_id,show_id,seats,amount_vnd,expires_at,status&limit=1") as SalePaymentOrder[];
  const order=rows?.[0];
  if(!order||order.code!==code||!order.sale_staff_id||!accessToken.test(order.access_token)||
    !Number.isSafeInteger(order.amount_vnd)||order.amount_vnd<=0||
    !Array.isArray(order.seats)||!order.seats.length||
    order.seats.some(seat=>typeof seat!=="string"||!seat)||
    !Number.isFinite(Date.parse(order.expires_at)))return null;
  if(!timingSafeEqual(Buffer.from(viewKey(order.code,order.access_token),"hex"),Buffer.from(key,"hex")))return null;
  const status=order.status==="pending"&&Date.parse(order.expires_at)<=now?"expired":order.status;
  return {code:order.code,showId:order.show_id,seats:order.seats,amount:order.amount_vnd,expiresAt:order.expires_at,status};
}
