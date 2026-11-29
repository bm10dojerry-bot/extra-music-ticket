"use client";
import {useRef,useState,type FormEvent} from "react";

type Result={code:string;show:string;detail:string;confirmed:boolean};
export default function TicketCheck(){
  const [mode,setMode]=useState<"normal"|"urgent"|null>(null);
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
      setResults(body.results);
      if(!body.results.length)setMessage("Chưa tìm thấy đơn trong phạm vi phụ trách. Sale xác minh lại email nhận vé và mã đơn với khách.");
    }catch(error){if(current===generation.current)setMessage(error instanceof Error?error.message:"Tra cứu gián đoạn.");}
    finally{if(current===generation.current)setBusy(false);}
  }
  return <section aria-label="Kiểm tra vé khách hàng">
    <button type="button" aria-pressed={mode==="normal"} onClick={()=>{clear();setMode("normal");}}>Kiểm tra vé</button>{" "}
    <p>Chỉ dùng “Check vé khẩn cấp” khi khách báo đã chuyển tiền nhưng chưa nhận được vé trong một trong hai trường hợp: khách chuyển tiền sau 15 phút giữ ghế hoặc khách ghi sai nội dung chuyển khoản.</p>
    <button type="button" aria-pressed={mode==="urgent"} onClick={()=>{clear();setMode("urgent");}}>Check vé khẩn cấp</button>
    {mode&&<form key={mode} onSubmit={check} onChange={clear}>
      {mode==="normal"&&<label>Tra theo <select name="field"><option value="code">Mã đơn</option><option value="buyer_phone">Số điện thoại</option><option value="buyer_email">Email</option></select></label>}{" "}
      <label>{mode==="urgent"?"Email đã dùng khi đặt vé":"Thông tin khách"} <input type={mode==="urgent"?"email":"text"} required maxLength={160} name="value"/></label>{" "}
      <button disabled={busy}>{busy?"Đang kiểm tra…":"Kiểm tra ngay"}</button>
      <div aria-live="polite">{message}{results.map(row=><p key={row.code}><strong>{row.code} · {row.show}</strong> — {row.detail} {mode==="urgent"&&!row.confirmed&&"Sale trực tiếp xin mã giao dịch, số tiền và giờ chuyển để đối chiếu và phản hồi khách. Kiểm tra ghế trước khi xác nhận với khách."}</p>)}</div>
    </form>}
  </section>;
}