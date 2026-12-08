import {NextResponse} from "next/server";
import {readSalePaymentView} from "../../../../lib/sale-payment-link";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Referrer-Policy":"no-referrer"};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

export async function POST(req:Request) {
  const input=await req.json().catch(()=>null);
  if(typeof input?.code!=="string"||typeof input?.key!=="string")return reply({error:"Liên kết thanh toán không hợp lệ."},400);
  try {
    const order=await readSalePaymentView(input.code,input.key);
    if(!order)return reply({error:"Không tìm thấy đơn thanh toán được phép truy cập."},404);
    if(order.status!=="pending"||input.details===false)return reply(order);
    const account=process.env.SEPAY_BANK_ACCOUNT,bank=(process.env.SEPAY_BANK_CODE||"").toUpperCase(),holder=process.env.SEPAY_ACCOUNT_NAME;
    if(!account||bank!=="ACB"||!holder||process.env.SEPAY_CHECKOUT_ENABLED!=="true")
      return reply({error:"Chưa tải được thông tin chuyển khoản. Vui lòng liên hệ Sale."},503);
    const qr="https://img.vietqr.io/image/"+encodeURIComponent(bank)+"-"+encodeURIComponent(account)+
      "-compact2.png?amount="+order.amount+"&addInfo="+encodeURIComponent(order.code)+"&accountName="+encodeURIComponent(holder);
    return reply({...order,payment:{bank,account,holder,qr}});
  }catch{
    return reply({error:"Chưa tải được thông tin đơn. Vui lòng thử lại."},503);
  }
}
