import {loadDailySummary} from "./daily-report-sales";
type Sale = {id:string;order_code:string;event_name:string;venue_name:string;customer_name:string;customer_email:string|null;seats:string[];amount_vnd:number;payment_method:string;seller_name:string|null;paid_at:string;payment_verified:boolean};
const env = (name:string) => { const v=process.env[name]; if(!v) throw new Error("Missing "+name); return v; };
const escapeHtml=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]||c));
async function db(path:string,init:RequestInit={}) { const res=await fetch(env("SUPABASE_URL")+"/rest/v1/"+path,{...init,headers:{"apikey":env("SUPABASE_SERVICE_ROLE_KEY"),"Authorization":"Bearer "+env("SUPABASE_SERVICE_ROLE_KEY"),"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"}); const body=await res.text();if(!res.ok)throw new Error("Database error "+res.status+": "+body.slice(0,300));return body.trim()?JSON.parse(body):null; }
export async function getVerifiedSale(id:string):Promise<Sale|null>{ const rows=await db("ticket_sales?id=eq."+encodeURIComponent(id)+"&payment_verified=eq.true&select=*");return rows[0]||null; }
export async function getSalesInRange(start:string,end:string):Promise<Sale[]>{return db("ticket_sales?payment_verified=eq.true&paid_at=gte."+encodeURIComponent(start)+"&paid_at=lt."+encodeURIComponent(end)+"&select=*&limit=10000");}
async function claim(key:string):Promise<boolean>{return db("rpc/claim_report_delivery",{method:"POST",body:JSON.stringify({p_key:key})});}
async function release(key:string){await db("report_deliveries?delivery_key=eq."+encodeURIComponent(key),{method:"DELETE",headers:{"Prefer":"return=minimal"}});}
async function sendEmail(subject:string,html:string,key:string){if(!await claim(key))return {sent:false,reason:"already_claimed"};try{const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({from:env("REPORT_FROM_EMAIL"),to:[env("REPORT_TO_EMAIL")],subject,html})});if(!res.ok)throw new Error("Email provider error "+res.status+": "+(await res.text()).slice(0,300));return {sent:true};}catch(e){try{await release(key);}catch{console.error("Report delivery claim release failed");}throw e;}}
const money=(n:number)=>new Intl.NumberFormat("vi-VN").format(n)+"đ";
export async function sendSaleReport(sale:Sale){const html=`<h2>+1 EXTRA MUSIC SHOW — Bán vé thành công</h2><p><b>Mã đơn:</b> ${escapeHtml(sale.order_code)}</p><p><b>Show:</b> ${escapeHtml(sale.event_name)}</p><p><b>Địa điểm:</b> ${escapeHtml(sale.venue_name)}</p><p><b>Khách:</b> ${escapeHtml(sale.customer_name)}</p><p><b>Ghế:</b> ${escapeHtml(sale.seats.join(", "))}</p><p><b>Thanh toán:</b> ${escapeHtml(sale.payment_method)}</p><p><b>Sale:</b> ${escapeHtml(sale.seller_name||"Online")}</p><p><b>Tổng tiền:</b> ${money(sale.amount_vnd)}</p><p><b>Thời gian:</b> ${escapeHtml(new Date(sale.paid_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}))}</p>`;return sendEmail("Extra Music | Bán vé thành công #"+sale.order_code,html,"sale-"+sale.id);}
export async function sendDailyReport(){
 const now=new Date();
 const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const start=new Date(date+"T00:00:00+07:00").toISOString();
 const end=now.toISOString();
 const {total,rows}=await loadDailySummary(db,start,end);
 const details=rows.map(v=>"<tr><td>"+escapeHtml(v.name)+"</td><td>"+v.orders+"</td><td>"+v.paidTickets+"</td><td>"+v.gifts+"</td><td>"+v.invitations+"</td><td>"+v.unclassified+"</td><td>"+money(v.amount)+"</td></tr>").join("");
 const html="<h2>+1 EXTRA MUSIC SHOW — Báo cáo ngày "+date+"</h2>"+
 "<p>Chốt lúc "+escapeHtml(now.toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}))+" (giờ Việt Nam)</p>"+
 "<p><b>Đơn thu tiền:</b> "+total.orders+" | <b>Vé mua:</b> "+total.paidTickets+" | <b>Vé tặng:</b> "+total.gifts+" | <b>Khách mời:</b> "+total.invitations+" | <b>Chưa phân loại:</b> "+total.unclassified+" | <b>Doanh thu:</b> "+money(total.amount)+"</p>"+
 '<table border="1" cellpadding="8"><tr><th>Show</th><th>Đơn thu tiền</th><th>Vé mua</th><th>Vé tặng</th><th>Khách mời</th><th>Chưa phân loại</th><th>Doanh thu</th></tr>'+details+"</table>"+
 "<p>Đơn online đã thanh toán và vé bán trực tiếp đã xác minh; loại trùng mã đơn, không tính pending/review/expired. Vé bán trực tiếp có thu tiền chưa có chi tiết khuyến mại được tính theo số ghế đã hạch toán. Không thay đổi dữ liệu thanh toán.</p>";
 return sendEmail("Extra Music | Báo cáo doanh thu "+date,html,"daily-"+date);
}
