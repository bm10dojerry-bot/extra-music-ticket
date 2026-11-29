import {NextRequest,NextResponse} from "next/server";
import {requireRole,staffDb} from "../../../../lib/staff-auth";
import {ticketLinkUrl} from "../../../../lib/ticket-link";
import {readAllSaleReportRows} from "../../../../lib/sale-performance";
import {
  canReadSaleOrder,hasCompleteIssuedTickets,ticketEmailStatus,
  type SaleTicketOrder,type SaleIssuedTicket,
} from "../../../../lib/sale-order-access";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Referrer-Policy":"no-referrer"};
const respond=(body:Record<string,unknown>,status=200)=>NextResponse.json(body,{status,headers});
const notFound=()=>respond({error:"Không tìm thấy đơn vé được phép truy cập."},404);
const notReady=()=>respond({error:"Vé đang được hoàn tất. Vui lòng thử lại sau."},409);
const fields="id,code,show_id,venue_id,seats,status,sale_staff_id";

export async function GET(req:NextRequest){
  const actor=await requireRole(["sale","admin"]);
  if(!actor)return respond({error:"Không có quyền truy cập vé."},403);
  const code=(req.nextUrl.searchParams.get("code")||"").trim().toUpperCase();
  if(!/^EX[0-9A-F]{16}$/.test(code))return notFound();
  try{
    const path="extra_payment_orders?code=eq."+encodeURIComponent(code);
    const rows=await staffDb(path+"&select="+fields+"&limit=1") as SaleTicketOrder[];
    const order=rows?.[0];
    if(!order||order.code!==code||!canReadSaleOrder(actor,order))return notFound();
    if(order.status!=="paid")return respond({error:"Đơn chưa ở trạng thái đã thanh toán. Chưa thể lấy liên kết vé."},409);
    const tickets=await readAllSaleReportRows<SaleIssuedTicket>(staffDb,
      "extra_tickets?order_id=eq."+encodeURIComponent(order.id)+"&order_code=eq."+encodeURIComponent(code)+
      "&select=order_id,order_code,show_id,venue_id,seat_id,issued_at&order=seat_id.asc");
    if(!hasCompleteIssuedTickets(order,tickets))return notReady();
    // Only retrieve the signing input after authorization and issuance checks.
    // Recheck current ownership, payment and seats before returning the capability.
    const currentRows=await staffDb(path+"&select="+fields+",access_token,email_status&limit=1") as Array<SaleTicketOrder&{
      access_token:string;email_status:unknown;
    }>;
    const current=currentRows?.[0];
    if(!current||current.code!==code||!canReadSaleOrder(actor,current))return notFound();
    if(current.status!=="paid")return respond({error:"Trạng thái đơn đã thay đổi. Vui lòng tải lại trước khi lấy liên kết vé."},409);
    if(!hasCompleteIssuedTickets(current,tickets))return notReady();
    const emailStatus=ticketEmailStatus(current.email_status);
    return respond({code,url:ticketLinkUrl(code,current.access_token),...(emailStatus?{emailStatus}:{})});
  }catch{
    return respond({error:"Chưa thể lấy liên kết vé. Vui lòng thử lại."},503);
  }
}

export async function POST(req:NextRequest){
  const actor=await requireRole(["sale","admin"]);
  if(!actor)return respond({error:"Không có quyền trả vé."},403);
  const verified=await GET(req);
  if(!verified.ok)return verified;
  const {code,url}=await verified.json();
  try{
    const orders=await staffDb("extra_payment_orders?code=eq."+encodeURIComponent(code)+"&status=eq.paid&select=buyer_email,sale_staff_id,access_token&limit=1");
    const order=orders?.[0];
    if(!order||!canReadSaleOrder(actor,order)||ticketLinkUrl(code,order.access_token)!==url)return notFound();
    const to=order.buyer_email,from=process.env.REPORT_FROM_EMAIL,key=process.env.RESEND_API_KEY;
    if(!to||!from||!key)return respond({code,url,mail:"Chưa gửi được email. Sale có thể sao chép link gửi khách."});
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{
      Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"sale-ticket-return-"+code+"-"+encodeURIComponent(to)
    },body:JSON.stringify({from,to,subject:"Vé +1 Extra Music Show · "+code,text:"Anh/chị mở vé điện tử tại đường dẫn sau:\n"+url})});
    return respond({code,url,mail:response.ok?"Dịch vụ email đã nhận yêu cầu gửi vé.":"Chưa xác nhận gửi email. Sale có thể sao chép link gửi khách."});
  }catch{return respond({code,url,mail:"Chưa xác nhận gửi email. Sale có thể sao chép link gửi khách."});}
}
