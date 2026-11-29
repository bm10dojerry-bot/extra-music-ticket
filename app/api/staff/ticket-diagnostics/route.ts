import {requireRole,staffDb} from "../../../../lib/staff-auth";
import {hasCompleteIssuedTickets,type SaleTicketOrder,type SaleIssuedTicket} from "../../../../lib/sale-order-access";

const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
type Order=SaleTicketOrder & {email_status:string|null;sale_review_requested_at:string|null};
export async function POST(request:Request){
  const actor=await requireRole(["sale","admin"]);
  if(!actor)return reply({error:"Không có quyền tra cứu."},403);
  const input=await request.json().catch(()=>null);
  const value=typeof input?.value==="string"?input.value.trim():"";
  const field=input?.field;
  if(!["code","buyer_phone","buyer_email"].includes(field)||!value||value.length>160)
    return reply({error:"Nhập mã đơn, số điện thoại hoặc email đăng ký."},400);
  const params=new URLSearchParams({select:"id,code,show_id,venue_id,seats,status,sale_staff_id,email_status,sale_review_requested_at",order:"created_at.desc",limit:"10"});
  params.set(field,"eq."+value);
  if(actor.role==="sale")params.set("sale_staff_id","eq."+actor.id);
  try{
    const orders:Order[]=await staffDb("extra_payment_orders?"+params);
    const results=await Promise.all(orders.map(async order=>{
      let detail="Hệ thống chưa xác nhận thanh toán.";
      if(order.status==="expired")detail="Đơn hết hạn giữ ghế. Chưa có xác nhận thanh toán.";
      if(order.status==="cancelled")detail="Đơn đã hủy. Cần đối soát nếu khách đã chuyển tiền.";
      if(order.status==="paid"){
        const tickets:SaleIssuedTicket[]=await staffDb("extra_tickets?order_id=eq."+encodeURIComponent(order.id)+"&select=order_id,order_code,show_id,venue_id,seat_id,issued_at");
        detail=!hasCompleteIssuedTickets(order,tickets)?"Đã thanh toán, chưa xác nhận phát hành đủ vé.":
          order.email_status==="sent"?"Đã thanh toán, đủ vé. Dịch vụ email đã nhận thư để gửi.":
          order.email_status==="failed"?"Đã thanh toán, đủ vé. Gửi email lỗi.":
          order.email_status==="sending"||order.email_status==="queued"?"Đã thanh toán, đủ vé. Email đang chờ gửi hoặc đang gửi.":
          "Đã thanh toán, đủ vé. Chưa xác nhận gửi email.";
      }
      return {waiting:!!order.sale_review_requested_at&&order.status!=="paid",code:order.code,show:order.show_id,detail,confirmed:order.status==="paid"};
    }));
    return reply({results});
  }catch{return reply({error:"Không đọc được dữ liệu đối soát. Vui lòng thử lại."},503);}
}
export async function PATCH(request:Request){
  const actor=await requireRole(["sale","admin"]);
  if(!actor)return reply({error:"Không có quyền."},403);
  const input=await request.json().catch(()=>null);
  if(!/^EX[0-9A-F]{16}$/.test(input?.code||""))return reply({error:"Mã đơn không hợp lệ."},400);
  const filter=new URLSearchParams({code:"eq."+input.code,status:"neq.paid",select:"code"});
  if(actor.role==="sale")filter.set("sale_staff_id","eq."+actor.id);
  try{
    const rows=await staffDb("extra_payment_orders?"+filter,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({sale_review_requested_at:new Date().toISOString()})});
    return rows?.length?reply({ok:true}):reply({error:"Đơn đã thay đổi. Hãy kiểm tra lại."},409);
  }catch{return reply({error:"Chưa lưu được ca chờ đối soát."},503);}
}
