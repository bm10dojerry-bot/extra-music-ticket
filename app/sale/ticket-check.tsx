"use client";
import styles from "./sale-workspace.module.css";
import {useRef,useState,type FormEvent} from "react";

type Result={code:string;show:string;detail:string;waiting?:boolean;confirmed:boolean;url?:string;mail?:string};
export default function TicketCheck(){
  const [mode,setMode]=useState<"normal"|"urgent">("urgent");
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
  return <section className={styles.ticketPanel} aria-label="Kiểm tra vé khách hàng">
    <p className={styles.ticketNotice}><strong>Chỉ dùng khi khách đã chuyển tiền nhưng chưa nhận vé</strong> do chuyển sau 15 phút giữ ghế hoặc ghi sai nội dung chuyển khoản.</p>
    <div className={styles.ticketModes}><button type="button" aria-pressed={mode==="urgent"} onClick={()=>{clear();setMode("urgent");}}>Check vé khẩn cấp</button>
    <button type="button" aria-pressed={mode==="normal"} onClick={()=>{clear();setMode("normal");}}>Kiểm tra vé</button></div>
    {mode&&<form key={mode} onSubmit={check} onChange={clear}>
      {mode==="normal"&&<label>Tra theo <select name="field"><option value="code">Mã đơn</option><option value="buyer_phone">Số điện thoại</option><option value="buyer_email">Email</option></select></label>}{" "}
      <label>{mode==="urgent"?"Email nhận vé":"Thông tin khách"} <input type={mode==="urgent"?"email":"text"} required maxLength={160} name="value"/></label>{" "}
      <button type="submit" disabled={busy}>{busy?"Đang kiểm tra…":"Kiểm tra ngay"}</button>
      <div aria-live="polite">{message}{results.map(row=><p key={row.code}><strong>{row.code} · {row.show}</strong> — {row.detail} {row.url&&<><button type="button" disabled={busy} onClick={()=>void deliver(row)}>Xuất vé trả khách</button> <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(row.url!);setMessage("Đã sao chép link vé.");}catch{setMessage("Chọn đường dẫn để sao chép thủ công.");}}}>Copy link vé gửi khách</button> {row.mail} <a href={row.url} target="_blank" rel="noreferrer">Mở vé</a> <input aria-label="Link vé gửi khách" readOnly value={row.url} onFocus={event=>event.currentTarget.select()}/></>} {!row.confirmed&&<><strong>{row.waiting?"Chờ đối soát":"Chưa ghi nhận tiền cho đơn này"}</strong> <button type="button" onClick={()=>setMessage(`Anh/chị kiểm tra giúp em giao dịch của đơn ${row.code} đã thành công chưa. Anh/chị gửi em ảnh biên lai có mã giao dịch, số tiền, giờ chuyển, nội dung và tài khoản nhận nhé. Anh/chị chưa cần chuyển lại.`)}>Yêu cầu biên lai</button> <button type="button" disabled={busy||row.waiting} onClick={async()=>{const current=generation.current;setBusy(true);try{const res=await fetch("/api/staff/ticket-diagnostics",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:row.code})});if(current!==generation.current)return;if(!res.ok)throw Error();setResults(items=>items.map(item=>item.code===row.code?{...item,waiting:true}:item));}catch{if(current===generation.current)setMessage("Chưa lưu được ca. Vui lòng kiểm tra lại.");}finally{if(current===generation.current)setBusy(false);}}}>Lưu chờ đối soát</button> <button type="submit" disabled={busy}>Kiểm tra lại</button></>} {!row.confirmed&&"Sale liên hệ lại với khách, hỏi giao dịch đã báo thành công chưa và xin ảnh biên lai chuyển khoản có mã giao dịch, số tiền, giờ chuyển và nội dung chuyển khoản. Đối chiếu với khoản tiền thực nhận rồi xác nhận lại với khách."}</p>)}</div>
    </form>}
  </section>;
}