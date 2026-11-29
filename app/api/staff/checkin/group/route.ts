import {openCheckinShows} from "../../../../../lib/checkin-open-shows";
import {NextRequest,NextResponse} from "next/server";
import {requireRole,staffDb} from "../../../../../lib/staff-auth";
import {paidOrder} from "../../../../../lib/extra-ticketing";
import {groupCheckinMatches} from "../../../../../lib/group-checkin";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 const actor=await requireRole(["admin","show_manager","sale","checkin"]);
 if(!actor)return NextResponse.json({error:"Vui lòng đăng nhập nhân viên có quyền check-in"},{status:403});
 const body=await req.json().catch(()=>null);
 const code=typeof body?.code==="string"?body.code:"";
 const signature=typeof body?.signature==="string"?body.signature:"";
 const show=typeof body?.show==="string"?body.show:"";
 const inspect=body?.action==="inspect",admit=body?.action==="admit";
 const quantity=body?.quantity,requestId=body?.requestId;
 if(!/^EX[0-9A-F]{16}$/.test(code)||!/^[a-f0-9]{64}$/.test(signature)||!/^[a-z0-9-]{3,100}$/.test(show)||(!inspect&&!admit)||
  (admit&&(!Number.isSafeInteger(quantity)||quantity<1||quantity>550||typeof requestId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))))
  return NextResponse.json({error:"Mã nhóm hoặc số người không hợp lệ"},{status:400});
 try{
  const order=await paidOrder(code);
  if(!order||!groupCheckinMatches(code,order.access_token,signature))return NextResponse.json({result:"invalid"},{status:404});
  if(order.commission_lines?.some(line=>line.fareType==="child"))return NextResponse.json({error:"Đơn có vé trẻ em. Vui lòng quét mã riêng từng ghế."},{status:409});
 if(!(await openCheckinShows()).some(s=>s.id===show))return NextResponse.json({result:"show_closed",error:"Show đã đóng check-in"},{status:409});
  const result=await staffDb("rpc/extra_checkin_group",{method:"POST",body:JSON.stringify({
   p_code:code,p_access_token:order.access_token,p_show:show,p_quantity:inspect?null:quantity,
   p_request_id:inspect?null:requestId,p_staff:actor.display_name
  })}) as {result:string};
  return NextResponse.json(result,{status:result.result==="ready"||result.result==="checked_in"?200:409,headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Chưa xác nhận được check-in nhóm. Thử lại cùng yêu cầu, không tạo lượt mới."},{status:503})}
}
