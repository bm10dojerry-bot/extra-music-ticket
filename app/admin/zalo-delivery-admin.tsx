"use client";
import {useEffect,useState} from "react";
type Log={order_code:string;status:string;attempts:number;accepted_at:string|null;last_error:string|null};
type Data={ready:boolean;testReady?:boolean;oaConnected?:boolean;appId?:string;configured:Record<string,boolean>;rows:Log[];error?:string};
export default function ZaloDeliveryAdmin(){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const [testCode, setTestCode] = useState("");
 async function sendTest() {
  setBusy(true);
  setError("");
  setMessage("");
  try {
   const response = await fetch("/api/admin/zalo-delivery/test", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({orderCode: testCode.trim().toUpperCase()})
   });
   const result = await response.json();
   if (!response.ok) throw Error(result.error || "Gửi thử chưa thành công");
   setMessage(result.message);
   await refresh();
  } catch (error) {
   setError(error instanceof Error ? error.message : "Lỗi gửi thử");
  } finally {
   setBusy(false);
  }
 }
 async function refresh(){try{const r=await fetch("/api/admin/zalo-delivery",{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Không tải được");setData(d);setError(d.error||"")}catch(e){setError(e instanceof Error?e.message:"Lỗi kết nối")}}
 useEffect(()=>{void refresh()},[]);
 async function retry(){setBusy(true);setMessage("");try{const r=await fetch("/api/admin/zalo-delivery",{method:"POST"});const d=await r.json();if(!r.ok)throw Error(d.error||"Không gửi lại được");setMessage("Đã xử lý "+d.processed+" đơn: "+d.accepted+" được Zalo tiếp nhận, "+d.failed+" lỗi, "+d.skipped+" bỏ qua.");await refresh()}catch(e){setError(e instanceof Error?e.message:"Lỗi gửi lại")}finally{setBusy(false)}}
 return <section className="admin-report-panel" style={{padding:22,margin:"20px 0",display:"grid",gap:14}}><h3 style={{margin:0}}>Gửi vé QR qua Zalo OA · ZBS</h3><p className="admin-help">Tự động gửi mẫu tin giao dịch đã được Zalo duyệt sau khi SePay xác nhận thanh toán hoặc Admin phát hành vé mời VIP. Email vẫn được gửi độc lập.</p><div style={{padding:16,border:"1px solid #5e4555",borderRadius:12,display:"grid",gap:10}}><strong>Liên kết Zalo Official Account</strong><p className="admin-help">App ID: {data?.appId||"4502345524689201342"} · Callback URL: https://iextra.net/api/zalo/oauth/callback</p><p style={{color:data?.oaConnected?"#9de2ae":"#ffbc9b"}}>{data?.oaConnected?"✓ OA đã cấp quyền, token lưu an toàn":"○ Chưa liên kết OA qua OAuth"}</p><a href="/api/admin/zalo/oauth/start" style={{display:"inline-block",width:"fit-content",padding:"12px 16px",borderRadius:9,background:"#b52d43",color:"#fff",fontWeight:800,textDecoration:"none"}}>Kết nối / Cấp quyền Zalo OA ↗</a><p className="admin-help">Cần cấu hình ZALO_APP_SECRET trên Vercel trước khi bấm. Zalo phải đăng ký chính xác callback URL ở trên. Không nhập App Secret vào chat.</p></div><p><strong>Trạng thái: </strong><span style={{color:data?.ready?"#9de2ae":"#ffbc9b"}}>{data?.ready?"Đã nhập đủ cấu hình cơ bản":"Chưa kết nối đủ App / OA / Template"}</span></p>{data&&!data.ready&&<div style={{padding:15,border:"1px solid #65444c",borderRadius:10}}><p className="admin-help">Cần cấu hình biến môi trường Production trên Vercel (không dán token vào trang web):</p>{["ZALO_APP_ID","ZALO_APP_SECRET","ZALO_OA_REFRESH_TOKEN","ZALO_ZBS_TEMPLATE_ID","ZALO_ZBS_TEMPLATE_FIELDS"].map(k=><p key={k} style={{fontSize:12,margin:"5px 0",color:data.configured[k]?"#9de2ae":"#ffd1c6"}}>{data.configured[k]?"✓":"○"} {k}</p>)}<p className="admin-help">ZALO_ZBS_TEMPLATE_FIELDS là JSON ánh xạ tên biến trong mẫu tin đã duyệt sang: name, phone, code, seat, artist, show, date, venue, url, ticket, vip, amount. Ví dụ mẫu đang tạo: {JSON.stringify({customer_name:"name",order_code:"code",user_ve:"ticket"})}. CTA: https://iextra.net/ve?ticket= + tham số user_ve. Phải khớp đúng mẫu tin được duyệt.</p></div>}
 <div style={{display:"grid",gap:8}}>
  <label htmlFor="zalo-test-order"><strong>Gửi thử một vé qua Zalo</strong></label>
  <p className="admin-help">Nhập mã đơn thử đã thanh toán. Vé sẽ được gửi đến số Zalo của người đặt đơn này.</p>
  <input id="zalo-test-order" value={testCode} onChange={event=>setTestCode(event.target.value)} placeholder="Mã đơn EX…" maxLength={32} autoComplete="off" />
  <button type="button" disabled={busy || !data?.testReady || !/^EX[0-9A-F]{16}$/.test(testCode.trim().toUpperCase())} onClick={()=>void sendTest()}>Gửi vé thử</button>
  {data && !data.testReady && <small>Cần kết nối OA và cấu hình mã mẫu Zalo đã duyệt cho lần gửi thử.</small>}
 </div>
 <div style={{display:"flex",gap:12,flexWrap:"wrap"}}><button type="button" disabled={busy||!data?.ready} onClick={()=>void retry()}>{busy?"Đang xử lý...":"Gửi lại đơn Zalo bị lỗi (tối đa 5)"}</button><button type="button" onClick={()=>void refresh()}>Làm mới</button></div>{message&&<p role="status">{message}</p>}{error&&<p role="alert" style={{color:"#ffb0b0"}}>{error}</p>}<div style={{overflowX:"auto"}}><table style={{width:"100%",fontSize:12}}><thead><tr><th>Mã đơn</th><th>Trạng thái</th><th>Số lần</th><th>Thời gian tiếp nhận</th></tr></thead><tbody>{data?.rows.map(r=><tr key={r.order_code}><td>{r.order_code}</td><td>{r.status==="accepted"?"Zalo đã tiếp nhận":r.status==="failed"?"Lỗi":r.status==="sending"?"Đang gửi":r.status}</td><td>{r.attempts}</td><td>{r.accepted_at?new Date(r.accepted_at).toLocaleString("vi-VN"):"—"}</td></tr>)}{!data?.rows.length&&<tr><td colSpan={4}>Chưa có lần gửi nào.</td></tr>}</tbody></table></div><p className="admin-help">“Zalo đã tiếp nhận” không đồng nghĩa khách đã đọc tin. Cần kiểm tra quyền gửi qua SĐT, số dư ZBS và mẫu tin đã duyệt.</p></section>
}
