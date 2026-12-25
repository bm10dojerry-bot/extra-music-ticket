"use client";
import {useMemo,useState} from "react";
import {rowCountsFor,seatsFor,showRowCodes,validShowRows,zoneColors,MAX_SHOW_ROW_SEATS,type Seat,type VenueId} from "../../lib/venues";
const inputStyle={background:"#111318",color:"#fff",border:"1px solid #555",borderRadius:7,padding:8,width:80};
export default function ShowLayoutEditor({showId,venue,current,revision,onSaved}:{showId:string;venue:VenueId;current:Seat[];revision:number;onSaved:(rows:Record<string,number>,revision:number)=>void}){
 const initial=useMemo(()=>rowCountsFor(current),[current]);
 const [draft,setDraft]=useState<Record<string,number>>(()=>rowCountsFor(current));
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[confirm,setConfirm]=useState(false);
 const valid=validShowRows(draft),changed=showRowCodes.some(r=>draft[r]!==initial[r]);
 const preview=useMemo(()=>valid?seatsFor(venue,{},showId,draft):[],[venue,showId,draft,valid]);
 const side=venue==="ccc"||venue==="the-bell";
 async function save(){
  if(!valid||!changed||busy)return;
  setBusy(true);setError("");
  try{
   const r=await fetch("/api/admin/show-seat-layout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({showId,rows:draft,revision})});
   const d=await r.json();
   if(!r.ok||!d.ok)throw Error(d.error||"Chưa lưu được sơ đồ");
   onSaved(d.rows,d.revision);setDraft(d.rows);setConfirm(false);
  }catch(e){setError(e instanceof Error?e.message:"Không lưu được sơ đồ");setConfirm(false)}finally{setBusy(false)}
 }
 return <div style={{border:"1px solid #514354",borderRadius:14,padding:16,marginTop:15,background:"#19191f"}}>
  <h3>Chỉnh sơ đồ riêng của show</h3>
  <p>Nhập số ghế của từng hàng A–O. Số 0 là bỏ hàng, số dương là thêm ghế nối tiếp theo mã hiện tại. Không đổi mã ghế hoặc giá vé đã bán.</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(128px,1fr))",gap:8}}>
   {showRowCodes.map(row=><label key={row} style={{background:"#24242c",borderRadius:8,padding:10,display:"grid",gap:5}}>
    <strong>Hàng {row}</strong><span style={{fontSize:12,color:"#ccc"}}>Hiện tại: {initial[row]} ghế</span>
    <input aria-label={"Số ghế hàng "+row} type="number" min={0} max={MAX_SHOW_ROW_SEATS} step={1} value={draft[row]??0} disabled={busy} onChange={e=>{setDraft(old=>({...old,[row]:e.target.value===""?0:Number(e.target.value)}));setConfirm(false);setError("")}} style={inputStyle}/>
   </label>)}
  </div>
  <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginTop:18}}><strong>Xem trước · {preview.length} ghế</strong><span>Hiện tại: {current.length} ghế</span></div>
  <div style={{overflowX:"auto",margin:"12px 0"}}><div style={{position:"relative",minWidth:660,height:450,background:"#101319",border:"1px solid #41434a",borderRadius:12}}>
   <div style={side?{position:"absolute",right:8,top:"32%",height:"36%",width:45,background:"#8f2837",display:"grid",placeItems:"center",fontSize:10}:{position:"absolute",left:"35%",top:5,width:"30%",height:32,background:"#8f2837",display:"grid",placeItems:"center",fontSize:11}}>SÂN KHẤU</div>
   {preview.map(s=><span key={s.id} title={s.id+" · Hạng "+s.zone} style={{position:"absolute",left:s.x+"%",top:s.y+"%",width:5,height:5,borderRadius:2,background:zoneColors[s.zone],transform:"translate(-50%,-50%)"}}/>)}
  </div></div>
  <p style={{fontSize:12,color:"#ccc"}}>Sơ đồ xem trước giữ hướng sân khấu và lối đi giữa theo mẫu địa điểm. Hạng ghế cũ được giữ nguyên.</p>
  {error&&<p role="alert" style={{color:"#fca5a5",overflowWrap:"anywhere"}}>{error} Nếu có thay đổi từ Admin khác, vui lòng tải lại trang.</p>}
  {!valid&&<p role="alert" style={{color:"#fca5a5"}}>Mỗi hàng phải từ 0–{MAX_SHOW_ROW_SEATS} ghế và tổng không được bằng 0.</p>}
  {confirm&&<p role="alert" style={{color:"#ffd0a5"}}>Xác nhận cập nhật {current.length} → {preview.length} ghế cho riêng show này? Hệ thống sẽ từ chối nếu có vé, đơn hoặc khóa ghế bị ảnh hưởng.</p>}
  <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
   <button type="button" disabled={busy||!changed||!valid} onClick={()=>confirm?void save():setConfirm(true)} style={{background:"#b42e3a",color:"white",border:0,borderRadius:8,padding:"10px 18px",fontWeight:700}}>{busy?"Đang lưu...":confirm?"Xác nhận lưu sơ đồ":"Lưu sơ đồ show"}</button>
   <button type="button" disabled={busy} onClick={()=>{setDraft(initial);setConfirm(false);setError("")}} style={{background:"#303039",color:"white",border:0,borderRadius:8,padding:"10px 16px"}}>Hủy thay đổi</button>
  </div>
 </div>
}
