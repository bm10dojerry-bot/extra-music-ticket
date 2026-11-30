"use client";
import {useState,type FormEvent} from "react";
export default function PreviewChat(){
 const [answer,setAnswer]=useState("");
 const [stage,setStage]=useState<"ask"|"yes"|"no"|"clarify">("ask");
 function reply(event:FormEvent){
   event.preventDefault();
   const text=answer.trim().toLocaleLowerCase("vi").replace(/[.!?,]+$/,"");
   if(!text)return;
   if(/^(không|thôi|để sau|chưa|ko|k)( |$)/.test(text))setStage("no");
   else if(/^(có|đồng ý|ok|ừ|được|gửi link|muốn)( |$)/.test(text))setStage("yes");
   else setStage("clarify");
   setAnswer("");
 }
 return <main lang="vi" style={{maxWidth:480,margin:"3rem auto",padding:"1rem",fontFamily:"system-ui"}}><small>AI SALE · HỘI THOẠI MẪU</small><p>Anh chị có muốn đặt vé trực tiếp thông qua tư vấn viên cho nhanh hơn không?</p>{stage==="yes"?<><p>Bấm vào đây để nói chuyện với tư vấn viên AI của show 5/12.</p><a href="/tu-van-thu-0512.html#noi">Đặt vé trực tiếp thông qua tư vấn viên</a></>:stage==="no"?<p>Dạ, mình tiếp tục nhắn tin ở đây ạ.</p>:<form onSubmit={reply}>{stage==="clarify"&&<p>Anh chị muốn nhận link hay tiếp tục nhắn tin ạ?</p>}<input aria-label="Trả lời AI Sale" value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Nhập câu trả lời"/><button>Gửi</button></form>}</main>;
}