import {openCheckinShows} from "../../../../lib/checkin-open-shows";
import {NextRequest,NextResponse} from "next/server";
import {requireRole,staffDb} from "../../../../lib/staff-auth";
import {paidOrder,ticketFare} from "../../../../lib/extra-ticketing";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 const actor=await requireRole(["admin","show_manager","sale","checkin"]);
 if(!actor)return NextResponse.json({error:"Vui lòng đăng nhập nhân viên có quyền check-in"},{status:403});
 const body=await req.json().catch(()=>null);
 const id=String(body?.ticket||""),secret=String(body?.secret||"");
 if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f]{48}$/.test(secret))return NextResponse.json({error:"Mã QR không hợp lệ"},{status:400});
 try{
 const show=typeof body?.show==="string"?body.show:"";
 if(show){
  if(!/^[a-z0-9-]{3,100}$/.test(show))return NextResponse.json({error:"Show không hợp lệ"},{status:400});
 }
 const rows=await staffDb("extra_tickets?id=eq."+encodeURIComponent(id)+"&select=seat_id,order_code,show_id,qr_secret,checked_in_at&limit=1") as {seat_id:string;order_code:string;show_id:string;qr_secret:string;checked_in_at:string|null}[];
 const ticket=rows[0];
 if(!ticket||ticket.qr_secret!==secret)return NextResponse.json({error:"QR không hợp lệ"},{status:404});
 if(show&&ticket.show_id!==show)return NextResponse.json({error:"Vé không thuộc show đang chọn"},{status:409});
 if(!(await openCheckinShows()).some(s=>s.id===ticket.show_id))return NextResponse.json({result:"show_closed",error:"Show đã đóng check-in"},{status:409});
 const order=await paidOrder(ticket.order_code);
 if(!order||order.status!=="paid")return NextResponse.json({error:"Vé chưa thanh toán"},{status:409});
 const details={seat:ticket.seat_id,fare:ticketFare(order,ticket.seat_id)};
 if(body?.action==="inspect")return NextResponse.json({...details,used:Boolean(ticket.checked_in_at)});
 const result=await staffDb("rpc/extra_checkin_ticket",{method:"POST",body:JSON.stringify({p_id:id,p_secret:secret,p_staff:actor.display_name})});
 return NextResponse.json({...details,result,success:result==="checked_in"},{status:result==="checked_in"?200:409});
 }catch{return NextResponse.json({error:"Không thể check-in. Kiểm tra SQL 013."},{status:503})}
}
