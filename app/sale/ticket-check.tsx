"use client";
import {useRef,useState,type FormEvent} from "react";

type Result={code:string;show:string;detail:string;waiting?:boolean;confirmed:boolean;url?:string;mail?:string};
export default function TicketCheck({selectedMode}:{selectedMode?:"normal"|"urgent"}){
  const [localMode,setMode]=useState<"normal"|"urgent"|null>(null);
  const mode=selectedMode??localMode;
  const [results,setResults]=useState<Result[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const generation=useRef(0);
  function clear(){
    generation.current++;
    setResults([]);setMessage("");setBusy(false);
  }
  async function check(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    clear();
    const current=generation.current;
    setBusy(true);
    try{
      const response=await fetch("/api/staff/ticket-diagnostics",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({field:mode==="urgent"?"buyer_email":data.get("field"),value:data.get("value")})});
      const body=await response.json();
      if(current!==generation.current)return;
      if(!response.ok)throw Error(body.error);
      const rows:Result[]=await Promise.all((body.results as Result[]).map(async row=>{
        if(!row.confirmed)return row;
        try{
          const res=await fetch("/api/staff/ticket-link?code="+encodeURIComponent(row.code),{cache:"no-store"});
          const link=await res.json();
          if(res.ok&&link.code===row.code&&typeof link.url==="string"&&link.url.startsWith("https://iextra.net/ve?ticket="+row.code+"."))return {...row,url:link.url};
        }catch{}
        return {...row,detail:row.detail+" Chưa lấy được link vé, vui lòng kiểm tra lại."};
      }));
      if(current!==generation.current)return;
      setResults(rows);
      if(!body.results.length)setMessage("Chưa tìm thấy đơn trong phạm vi phụ trách. Sale xác minh lại email nhận vé và mã đơn với khách.");
    }catch(error){if(current===generation.current)setMessage(error instanceof Error?error.message:"Tra cứu gián đoạn.");}
    finally{if(current===generation.current)setBusy(false);}
  }
  async function deliver(row:Result){
    const current=generation.current;
    setBusy(true);
    try{
      const response=await fetch("/api/staff/ticket-link?code="+encodeURIComponent(row.code),{method:"POST"});
      const data=await response.json();
      if(current!==generation.current)return;
      if(!response.ok)throw Error(data.error);
      setResults(rows=>rows.map(item=>item.code===row.code?{...item,url:data.url,mail:data.mail}:item));
    }catch{if(current===generation.current)setMessage("Chưa xác nhận gửi email. Vui lòng kiểm tra lại.");}
    finally{if(current===generation.current)setBusy(false);}
  }
  return <section className="ticket-check" aria-label="Kiểm tra vé khách hàng">
    {!selectedMode&&<div className="check-modes">
    <button type="button" aria-pressed={mode==="normal"} onClick={()=>{clear();setMode("normal");}}>Kiểm tra vé</button>{" "}
    <button type="button" aria-pressed={mode==="urgent"} onClick={()=>{clear();setMode("urgent");}}>Check vé khẩn cấp</button>
    </div>}
    {mode&&<form key={mode} onSubmit={check} onChange={clear}>
      {mode==="urgent"&&<aside><strong>Khách đã chuyển tiền nhưng chưa nhận vé?</strong><p>Tra theo email đặt vé khi khách chuyển sau 15 phút giữ ghế hoặc ghi sai nội dung chuyển khoản.</p></aside>}
      {mode==="normal"&&<label>Tra theo <select name="field"><option value="code">Mã đơn</option><option value="buyer_phone">Số điện thoại</option><option value="buyer_email">Email</option></select></label>}{" "}
      <label>{mode==="urgent"?"Email đã dùng khi đặt vé":"Thông tin khách"} <input type={mode==="urgent"?"email":"text"} required maxLength={160} name="value"/></label>{" "}
      <button disabled={busy}>{busy?"Đang kiểm tra…":"Kiểm tra ngay"}</button>
      <div aria-live="polite">{message&&<p className="check-message">{message}</p>}{results.map(row=><article key={row.code}><header><strong>{row.code}</strong><span>{row.show}</span></header><p>{row.detail}</p><div className="check-actions"> {row.url&&<><button type="button" disabled={busy} onClick={()=>void deliver(row)}>Gửi vé qua email</button> <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(row.url!);setMessage("Đã sao chép link vé.");}catch{setMessage("Chọn đường dẫn để sao chép thủ công.");}}}>Sao chép link vé</button> {row.mail} <a href={row.url} target="_blank" rel="noreferrer">Mở vé</a> <input aria-label="Link vé gửi khách" readOnly value={row.url} onFocus={event=>event.currentTarget.select()}/></>} {!row.confirmed&&<><strong>{row.waiting?"Chờ đối soát":"Chưa ghi nhận tiền cho đơn này"}</strong> <button type="button" onClick={()=>setMessage(`Anh/chị kiểm tra giúp em giao dịch của đơn ${row.code} đã thành công chưa. Anh/chị gửi em ảnh biên lai có mã giao dịch, số tiền, giờ chuyển, nội dung và tài khoản nhận nhé. Anh/chị chưa cần chuyển lại.`)}>Yêu cầu biên lai</button> <button type="button" disabled={busy||row.waiting} onClick={async()=>{const current=generation.current;setBusy(true);try{const res=await fetch("/api/staff/ticket-diagnostics",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:row.code})});if(current!==generation.current)return;if(!res.ok)throw Error();setResults(items=>items.map(item=>item.code===row.code?{...item,waiting:true}:item));}catch{if(current===generation.current)setMessage("Chưa lưu được ca. Vui lòng kiểm tra lại.");}finally{if(current===generation.current)setBusy(false);}}}>Lưu chờ đối soát</button> <button type="submit" disabled={busy}>Kiểm tra lại</button></>}</div> {!row.confirmed&&<p>{"Xin biên lai và đối chiếu tiền thực nhận trước khi xác nhận với khách."}</p>}</article>)}</div>
    </form>}
    <style>{`
.ticket-check{display:grid;gap:16px;min-width:0}.ticket-check .check-modes,.ticket-check .check-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ticket-check button{min-height:42px;padding:8px 14px;border-radius:9px}.ticket-check .check-modes button[aria-pressed=true],.ticket-check form>button{background:#ae2034;color:white;border:1px solid #ae2034}.ticket-check form{display:grid;gap:14px;max-width:760px}.ticket-check label{display:grid;gap:6px;font-weight:600}.ticket-check input,.ticket-check select{box-sizing:border-box;min-width:0;width:100%;min-height:42px;padding:8px 12px;border-radius:8px}.ticket-check aside,.ticket-check article,.ticket-check .check-message{padding:14px;border:1px solid #8886;border-radius:10px}.ticket-check aside{border-left:4px solid #b83949}.ticket-check p{margin:6px 0;line-height:1.5}.ticket-check article{display:grid;gap:8px;margin-top:10px}.ticket-check header{display:flex;gap:10px;flex-wrap:wrap}.ticket-check .check-actions>strong{width:100%}@media(max-width:520px){.ticket-check .check-modes{display:grid;grid-template-columns:1fr 1fr}.ticket-check .check-actions button{flex:1 1 135px}.ticket-check .check-actions input{flex-basis:100%}}
    `}</style>
  </section>;
}