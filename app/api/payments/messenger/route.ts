import {NextResponse} from "next/server";
import {readPaymentView} from "../../../../lib/messenger-payment-link";
import {getAiOrderStatus} from "../../../../lib/ai-sales-checkout";

export const runtime="nodejs";

function reply(data:unknown,status=200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req:Request) {
  const input=await req.json().catch(()=>null);
  if (typeof input?.code!=="string" || typeof input?.key!=="string") return reply({error:"Liên kết không hợp lệ."},400);
  try {
    const view=await readPaymentView(input.code,input.key);
    if (!view) return reply({error:"Liên kết không hợp lệ."},404);
    const {chatId,...summary}=view;
    if (view.status!=="pending" || input.details===false) return reply(summary);
    const order=await getAiOrderStatus(chatId,view.code);
    if (!order) return reply({error:"Không tìm thấy đơn."},404);
    return reply({code:order.code,amount:order.amount,expiresAt:order.expiresAt,status:order.status,payment:order.payment});
  } catch {
    return reply({error:"Chưa tải được thông tin đơn."},503);
  }
}
