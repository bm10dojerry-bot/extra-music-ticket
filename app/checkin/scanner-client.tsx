"use client";
import {usedTicketAudio} from "./used-ticket-audio";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {readPendingGroup,savePendingGroup,clearPendingGroup,type PendingGroup} from "../../lib/group-checkin-retry";
type Stats={shows:{id:string;artist:string;date:string;venue:string}[];showId:string;total:number;checkedIn:number;remaining:number;updatedAt:string};
type Scanner={detect:(v:HTMLVideoElement)=>Promise<{rawValue:string}[]>};
type Group={result:string;code:string;total:number;checkedIn:number;remaining:number;remainingSeats:string[];admitted?:number;admittedSeats?:string[]};
type Code={kind:"group";code:string;signature:string}|{kind:"seat";ticket:string;secret:string};
function parse(value:string):Code{
 const raw=value.trim();
 if(raw==="EXTRA-DEMO-FRESH-01"||raw==="EXTRA-DEMO-USED-01")throw Error("Đây là vé mẫu. Mở trang quét ở chế độ thử.");
 let u:URL;
 try{u=new URL(raw)}catch{throw Error("Mã vừa quét không phải đường dẫn vé Extra.")}
 if(u.protocol!=="https:"||!["iextra.net","checkin.iextra.net"].includes(u.hostname)||u.pathname!=="/checkin")throw Error("QR không thuộc Extra Music Show");
 const code=u.searchParams.get("order")||"",signature=u.searchParams.get("group")||"";
 if(code||signature){if(!/^EX[0-9A-F]{16}$/.test(code)||!/^[a-f0-9]{64}$/.test(signature))throw Error("QR nhóm không hợp lệ");return {kind:"group",code,signature}}
 const ticket=u.searchParams.get("ticket")||"",secret=u.searchParams.get("secret")||"";
 if(!/^[0-9a-f-]{36}$/i.test(ticket)||!/^[a-f0-9]{48}$/.test(secret))throw Error("QR vé không hợp lệ");
 return {kind:"seat",ticket,secret};
}
const labels:Record<string,string>={invalid:"QR không hợp lệ",wrong_show:"Vé không thuộc show đang chọn",unpaid:"Đơn chưa thanh toán",show_closed:"Show đã đóng check-in",tickets_incomplete:"Đơn chưa đủ vé, chuyển bàn hỗ trợ",already_used:"Vé đã sử dụng hết",not_enough:"Số người vượt quá lượt còn lại",request_conflict:"Yêu cầu trùng không hợp lệ"};
const button={padding:"14px 18px",border:0,borderRadius:10,background:"#be343b",color:"#fff",fontWeight:700 as const,cursor:"pointer"};
export default function CheckinPage({embedded=false}:{embedded?:boolean}){
 function fareLabel(d:{seat:string;fare:string}){
   return (d.fare==="child"?"VÉ TRẺ EM":d.fare==="adult"?"VÉ NGƯỜI LỚN":"VÉ")+" · "+d.seat;
 }
 const [value,setValue]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[camera,setCamera]=useState(false);
 const [stats,setStats]=useState<Stats|null>(null),[show,setShow]=useState(""),[statsError,setStatsError]=useState("");
 const [group,setGroup]=useState<Group|null>(null),[quantity,setQuantity]=useState(1),[uncertain,setUncertain]=useState(false);
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),rawRef=useRef(""),busyRef=useRef(false);
 const request=useRef<PendingGroup|null>(null);
 const [storageBlocked,setStorageBlocked]=useState(false);
 const inputRef=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{
  if(!embedded && show && !value && !busy && !uncertain && !storageBlocked) inputRef.current?.focus();
 },[embedded,show,value,busy,uncertain,storageBlocked]);
 const stageRef=useRef<HTMLDivElement>(null);
 const [demo,setDemo]=useState(false);
 const [scanSequence,setScanSequence]=useState(0);
 const [scanHint,setScanHint]=useState("");
 const demoUsed=useRef(false),audio=useRef<AudioContext|null>(null),spoken=useRef<Promise<AudioBuffer>|null>(null);
 useEffect(()=>{setDemo(new URLSearchParams(window.location.search).get("demo")==="1");return ()=>{void audio.current?.close()}},[]);
 function prepareSound(){
  try{
   window.speechSynthesis?.getVoices();
   const ctx=audio.current??new AudioContext();
   audio.current=ctx;void ctx.resume().catch(()=>{});
   if(!spoken.current)spoken.current=ctx.decodeAudioData(Uint8Array.from(atob(usedTicketAudio),c=>c.charCodeAt(0)).buffer);
   void spoken.current.catch(()=>{spoken.current=null});
  }catch{/* Visual feedback is always available. */}
 }
 function signal(used:boolean){
  setScanSequence(n=>n+1);
  const ctx=audio.current;
  if(!ctx||ctx.state!=="running")return;
  if(used){
   navigator.vibrate?.([90,60,90]);
   const fallback=()=>{void spoken.current?.then(buffer=>{const voice=ctx.createBufferSource();voice.buffer=buffer;voice.connect(ctx.destination);voice.start()}).catch(()=>{});};
   const synth=window.speechSynthesis;
   const voices=synth?.getVoices().filter(v=>/^vi(?:[-_]|$)/i.test(v.lang));
   const preferred=voices?.find(v=>v.localService && /premium|enhanced|natural/i.test(v.name))??voices?.find(v=>v.localService);
   if(!preferred){fallback();return}
   try{
    synth.cancel();
    const phrase=new SpeechSynthesisUtterance("Vé đã qua sử dụng.");
    phrase.voice=preferred;phrase.lang=preferred.lang;phrase.rate=0.95;phrase.volume=1;
    phrase.onerror=event=>{if(event.error!=="interrupted" && event.error!=="canceled")fallback()};
    synth.speak(phrase);
   }catch{fallback()}
   return;
  }
  const tone=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
  tone.frequency.value=920;gain.gain.setValueAtTime(0.16,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.12);
  tone.connect(gain);gain.connect(ctx.destination);tone.start(now);tone.stop(now+0.13);
 }
 function toggleCamera(){
  if(!uncertain)clearScan();
  setMessage("");
  if(!camera){
   prepareSound();
   const stage=stageRef.current;
   if(stage?.requestFullscreen)void stage.requestFullscreen().catch(()=>{});
  }
  setCamera(!camera);
 }
 useEffect(()=>{
  if(!camera)return;
  const stage=stageRef.current;
  const root=document.documentElement,body=document.body;
  const oldRoot=root.style.overflow,oldBody=body.style.overflow;
  root.style.overflow="hidden";body.style.overflow="hidden";
  function onFullscreenChange(){if(!document.fullscreenElement)setCamera(false)}
  document.addEventListener("fullscreenchange",onFullscreenChange);
  return ()=>{
   document.removeEventListener("fullscreenchange",onFullscreenChange);
   root.style.overflow=oldRoot;body.style.overflow=oldBody;
   if(stage && document.fullscreenElement===stage)void document.exitFullscreen().catch(()=>{});
  };
 },[camera]);
 const captured=useRef<(s:string)=>void>(()=>{});
 function setRaw(s:string){rawRef.current=s;setValue(s)}
 function clearScan(){if(request.current)return;setRaw("");setGroup(null);setQuantity(1);setUncertain(false)}
 function startBusy(){if(busyRef.current)return false;busyRef.current=true;setBusy(true);return true}
 function endBusy(){busyRef.current=false;setBusy(false)}
 async function refresh(){try{const r=await fetch("/api/staff/checkin-stats?show="+encodeURIComponent(show),{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Lỗi thống kê");setStats(d);setStatsError("")}catch(e){setStatsError(e instanceof Error?e.message:"Lỗi thống kê")}}
 useEffect(()=>{let active=true;async function load(){try{const r=await fetch("/api/staff/checkin-stats?show="+encodeURIComponent(show),{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"Lỗi thống kê");if(active){setStats(d);setStatsError("")}}catch(e){if(active)setStatsError(e instanceof Error?e.message:"Lỗi thống kê")}}void load();const timer=setInterval(load,10000);return()=>{active=false;clearInterval(timer)}},[show]);
 useEffect(()=>{
  if(embedded)return;
  try{const pending=readPendingGroup(window.sessionStorage);if(pending){request.current=pending;setShow(pending.show);setRaw(pending.raw);setQuantity(pending.quantity);setUncertain(true);setMessage("Còn yêu cầu từ trước khi tải lại trang. Thử lại đúng yêu cầu để tránh đếm hai lần.");return}}
  catch{setStorageBlocked(true);setMessage("Không đọc được dữ liệu check-in trên máy. Chuyển bàn hỗ trợ đối soát trước khi tiếp tục.");return}
  const q=new URLSearchParams(window.location.search);if((q.has("ticket")&&q.has("secret"))||(q.has("order")&&q.has("group")))setRaw(window.location.href);
 },[embedded]);
 async function groupCall(code:Extract<Code,{kind:"group"}>,action:"inspect"|"admit",retry?:{id:string;quantity:number}):Promise<Group>{
  const r=await fetch("/api/staff/checkin/group",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,code:code.code,signature:code.signature,show,...(retry?{requestId:retry.id,quantity:retry.quantity}:{})})});
  const d=await r.json();
  if(r.status>=500||r.status===403)throw Error(d.error||"Chưa nhận được kết quả; thử lại");
  if(!d.result)throw Error(d.error||"Không đọc được QR");
  return d as Group;
 }
 async function read(raw:string,autoAdmitSingle=false){
  let singleOrder:Group|undefined;
  if(storageBlocked||request.current){setMessage("Cần hoàn tất yêu cầu trước khi quét mã khác");return}
  if(!show){setMessage("Chọn show trước khi quét");return}
  if(!startBusy())return;
  setMessage("Đang xác minh vé với hệ thống…");
  try{const c=parse(raw);if(c.kind==="group"){const d=await groupCall(c,"inspect");if(d.result==="already_used")signal(true);if(d.result!=="ready"){if(autoAdmitSingle)clearScan();throw Error(labels[d.result]||"Không xác minh được đơn")}setGroup(d);setQuantity(d.remaining>0?1:0);if(autoAdmitSingle && d.total===1 && d.remaining===1)singleOrder=d;if(!d.remaining){signal(true);setMessage("⚠️ Đơn đã check-in đủ");if(autoAdmitSingle)clearScan()}}else{setGroup(null);const res=await fetch("/api/staff/checkin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket:c.ticket,secret:c.secret,show,action:"inspect"})});const info=await res.json();if(!res.ok){if(autoAdmitSingle)clearScan();throw Error(info.error||labels[info.result]||"Chưa đọc được vé")}setMessage(fareLabel(info)+(info.used?" · Đã sử dụng":" · Chờ xác nhận"))}}
  catch(e){if(autoAdmitSingle)clearScan();setMessage(e instanceof Error?e.message:"Không đọc được QR")}finally{endBusy()}
  if(singleOrder && rawRef.current===raw)await confirm(singleOrder);
 }
 captured.current=(raw:string)=>{
  if((!show&&!demo)||storageBlocked||rawRef.current||busyRef.current||request.current)return;
  if(demo){
   if(raw!=="EXTRA-DEMO-FRESH-01" && raw!=="EXTRA-DEMO-USED-01"){setMessage("Chế độ thử · chỉ nhận vé mẫu");return}
   const used=raw==="EXTRA-DEMO-USED-01"||demoUsed.current;
   if(raw==="EXTRA-DEMO-FRESH-01")demoUsed.current=true;
   setMessage(used?"THỬ · Vé đã qua sử dụng":"THỬ · Đã check-in");signal(used);return;
  }
  setRaw(raw);
  try{
   if(parse(raw).kind==="seat"){void confirm(undefined,true);return}
   void read(raw,true);
  }catch(error){clearScan();setMessage(error instanceof Error?error.message:"QR không hợp lệ")}
 };
 useEffect(()=>{if(!camera)return;setScanHint("Đang khởi động bộ đọc QR…");let alive=true,detecting=false,lastSeen="";let timer:ReturnType<typeof setInterval>|undefined;
 async function enableAutoFocus(track:MediaStreamTrack){
  try{
   const capabilities=track.getCapabilities?.() as (MediaTrackCapabilities & {focusMode?:string[]})|undefined;
   if(capabilities?.focusMode?.includes("continuous")){
    const focus:MediaTrackConstraintSet & {focusMode:string}={focusMode:"continuous"};
    await track.applyConstraints({advanced:[focus]});
   }
  }catch{/* Keep scanning with the camera's default focus when a driver rejects this setting. */}
 }
 async function start(){try{const w=window as unknown as {BarcodeDetector?:new(o:{formats:string[]})=>Scanner;jsQR?:(data:Uint8ClampedArray,width:number,height:number)=>{data:string}|null};
 let native:Scanner|undefined;
 try{if(w.BarcodeDetector)native=new w.BarcodeDetector({formats:["qr_code"]})}catch{}
 const canvas=document.createElement("canvas");
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 let loading:Promise<void>|undefined;
 async function fallback(v:HTMLVideoElement){
  if(!w.jsQR){loading??=new Promise<void>((resolve,reject)=>{const script=document.createElement("script");script.src="/qr-decoder.js";script.onload=()=>resolve();script.onerror=()=>reject(Error("Không tải được bộ đọc QR"));document.head.appendChild(script)});await loading}
  if(!ctx||!w.jsQR||!v.videoWidth||!v.videoHeight)throw Error("Bộ đọc QR chưa sẵn sàng. Thử tắt và mở lại camera.");
  const scale=Math.min(1,720/Math.max(v.videoWidth,v.videoHeight));
  canvas.width=Math.max(1,Math.round(v.videoWidth*scale));canvas.height=Math.max(1,Math.round(v.videoHeight*scale));
  ctx.drawImage(v,0,0,canvas.width,canvas.height);
  const result=w.jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  return result?[{rawValue:result.data}]:[];
 }
 const detector:Scanner={async detect(v){if(native){try{return await native.detect(v)}catch{native=undefined}}return fallback(v)}};const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});if(!alive){s.getTracks().forEach(t=>t.stop());return}stream.current=s;if(video.current){video.current.srcObject=s;await video.current.play();setScanHint("Đưa mã QR vào giữa camera · đang tìm mã…")}
 const track=s.getVideoTracks()[0];
 if(!alive)return;
 if(track)void enableAutoFocus(track);
 timer=setInterval(async()=>{if(detecting||!video.current||video.current.readyState<2)return;detecting=true;try{const f=await detector.detect(video.current);if(!alive)return;const raw=f[0]?.rawValue||"";if(!raw){lastSeen="";return}if(raw!==lastSeen&&!rawRef.current&&!busyRef.current&&!request.current){lastSeen=raw;setScanHint("");captured.current(raw)}}catch(e){if(alive){setScanHint("Không thể giải mã QR");setMessage(e instanceof Error?e.message:"Không đọc được QR")}}finally{detecting=false}},300);
 }catch(e){if(alive){setMessage(e instanceof Error?e.message:"Không mở được camera");setCamera(false)}}}
 void start();return()=>{alive=false;if(timer)clearInterval(timer);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null}},[camera]);
 async function confirm(singleOrder?:Group,cameraSeat=false){
  if(storageBlocked||!show||!startBusy())return;
  setMessage("Đang xác minh vé với hệ thống…");
  try{
   const c=parse(rawRef.current);
   if(c.kind==="group"){
    if(!request.current){
     const inspected=singleOrder??group;
     const count=singleOrder?1:quantity;
     if(!inspected)throw Error("Đọc QR nhóm trước khi xác nhận");
     if(!Number.isSafeInteger(count)||count<1||count>inspected.remaining)throw Error("Số người không hợp lệ");
     const pending:PendingGroup={id:crypto.randomUUID(),quantity:count,show,raw:rawRef.current};
     try{savePendingGroup(window.sessionStorage,pending)}catch{setStorageBlocked(true);throw Error("Không lưu được yêu cầu trên máy; chưa gửi check-in. Chuyển bàn hỗ trợ.")}
     request.current=pending;
    }
    const pending=request.current;
    if(pending.show!==show||pending.raw!==rawRef.current)throw Error("Không khớp yêu cầu trước đó");
    const d=await groupCall(c,"admit",pending);
    // Do not discard the ID until a definitive response and successful local removal.
    clearPendingGroup(window.sessionStorage,pending.id);
    request.current=null;setUncertain(false);
    if(d.result==="checked_in"){signal(false);setMessage("✅ "+d.admitted+" người đã vào · "+d.remaining+" lượt còn lại");clearScan();void refresh();return}
    if(typeof d.remaining==="number"){setGroup(d);setQuantity(d.remaining>0?1:0)}else{setGroup(null)}
    if(d.result==="already_used")signal(true);
    throw Error(labels[d.result]||"Không thể check-in nhóm");
   }
   const r=await fetch("/api/staff/checkin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket:c.ticket,secret:c.secret,show}),signal:AbortSignal.timeout(12000)});
   const d=await r.json();if(d.result!=="checked_in"){
    if(d.result==="already_used")signal(true);
    if(cameraSeat && r.status>=400 && r.status<500)clearScan();
    throw Error(d.result==="already_used"?"⚠️ Vé đã check-in trước đó":d.error||labels[d.result]||"Vé không hợp lệ");
   }
   signal(false);setMessage(fareLabel(d)+" · Đã check-in");clearScan();void refresh();
  }catch(e){
   if(request.current){setUncertain(true);setMessage(e instanceof Error?e.message:"Chưa nhận được kết quả check-in nhóm");}
   else if(e instanceof Error && (e.name==="TimeoutError"||e.name==="AbortError"||e instanceof TypeError)){
    // A timeout does not prove the database write failed. Never automatically admit again.
    setUncertain(true);
    setMessage("Chưa rõ kết quả do mất kết nối. Đang đối soát trạng thái vé…");
    try{
     const c=parse(rawRef.current);
     if(c.kind==="seat"){
      const r=await fetch("/api/staff/checkin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket:c.ticket,secret:c.secret,show,action:"inspect"}),signal:AbortSignal.timeout(8000)});
      const d=await r.json();
      if(!r.ok)throw Error(d.error||"Không thể đối soát");
      setMessage(d.used?"Vé đã được ghi nhận trên hệ thống. Kiểm tra với nhân viên trước khi cho khách vào.":"Vé chưa được ghi nhận. Có thể xác minh lại trước khi quét tiếp.");
      if(!d.used)setUncertain(false);
     }
    }catch{setMessage("Không thể đối soát trạng thái vé. Giữ nguyên mã, chuyển bàn hỗ trợ; không quét lại liên tục.");}
   }else setMessage(e instanceof Error?e.message:"Chưa nhận được kết quả check-in");
  }finally{endBusy()}
 }

 const duplicate=/đã qua sử dụng|đã check-in trước đó|đã check-in đủ|đã sử dụng/i.test(message);
 const admitted=!duplicate && (/· Đã check-in$/.test(message)||message.startsWith("✅ "));
 useEffect(()=>{
  if(!camera||(!duplicate&&!admitted)||uncertain)return;
  const timer=window.setTimeout(()=>setMessage(""),2000);
  return ()=>window.clearTimeout(timer);
 },[camera,message,duplicate,admitted,scanSequence,uncertain]);

 const feedback=message?(<div className={camera?"gate-feedback":undefined} role={duplicate?"alert":"status"} style={{background:camera?"transparent":duplicate?"#991b1b":admitted?"#14532d":"#493406",color:camera?(duplicate?"#ffb4b4":admitted?"#61ff91":"white"):"white",padding:camera?0:16,borderRadius:camera?0:12,textAlign:"center"}}>
 <strong style={{display:"block",fontSize:camera?"clamp(18px,5vw,26px)":"clamp(16px,5vw,38px)",maxWidth:"100%",whiteSpace:"normal",overflowWrap:"anywhere",wordBreak:"normal",textAlign:"center",textShadow:camera?(duplicate?"0 0 2px white, 0 0 4px white":"0 1px 2px #222"):undefined,lineHeight:1.15}}>{duplicate?"VÉ ĐÃ QUA SỬ DỤNG":admitted?"ĐÃ CHECK-IN":message}</strong>
 {!camera&&(duplicate||admitted)&&<div style={{marginTop:5,fontSize:18}}>{duplicate?"Dừng lại · Không cộng thêm lượt":message}</div>}
 </div>):null;
 return <main style={{minHeight:embedded?"auto":"100vh",background:embedded?"transparent":"#0e1015",color:"white",fontFamily:"Arial,sans-serif",padding:embedded?0:20}}><div style={{maxWidth:embedded?"100%":560,margin:embedded?0:"auto"}}>
 {!embedded&&<><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><a href="https://iextra.net" style={{color:"#f87171"}}>+1 EXTRA MUSIC</a><div style={{display:"flex",gap:10,alignItems:"center"}}><a href="/reset-password?from=checkin" style={{color:"#ffb1b6"}}>Đổi mật khẩu</a><form action="/api/staff/logout" method="post"><button type="submit">Đăng xuất</button></form></div></div><h1>Check-in nhanh</h1></>}
 {embedded&&<h2>Báo cáo check-in theo chương trình</h2>}
 <section style={{background:"#1b202b",padding:16,borderRadius:14,marginBottom:16}}><label style={{display:"grid",gap:6}}>Chọn show<select disabled={busy||uncertain||storageBlocked} value={show} onChange={e=>{setShow(e.target.value);clearScan();setCamera(false)}} style={{padding:12,borderRadius:8}}><option value="">{embedded?"Tất cả show":"Chọn chương trình tại cổng"}</option>{stats?.shows.map(s=><option key={s.id} value={s.id}>{s.artist} · {s.date.split("-").reverse().join("/")}</option>)}</select></label>
 <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,marginTop:12}}>{[["Vé phát hành",stats?.total],["Đã vào",stats?.checkedIn],["Chưa vào",stats?.remaining]].map(([label,n])=><div key={String(label)} style={{padding:12,background:"#2a3040",borderRadius:9,textAlign:"center"}}><div style={{fontSize:12}}>{label}</div><strong style={{display:"block",fontSize:26}}>{n??"—"}</strong></div>)}</div>
 {statsError&&<p role="alert">{statsError}</p>}<p style={{fontSize:12,color:"#aeb3bd"}}>Thống kê vé điện tử, cập nhật mỗi 10 giây.</p></section>
 {!embedded&&<div ref={stageRef} className={camera?"camera-stage":undefined}><style>{`
.camera-stage{position:fixed;inset:0;z-index:9999;background:#101010;isolation:isolate;overflow:auto;padding:env(safe-area-inset-top) 14px env(safe-area-inset-bottom)}
.camera-stage video{position:absolute;inset:0;width:100%!important;height:100%;margin:0!important;object-fit:cover;object-position:center;border-radius:0!important;z-index:-1}
.camera-stage>button:first-of-type{position:absolute;top:max(12px,env(safe-area-inset-top));right:12px}
.camera-stage>h2,.camera-stage>section,.camera-stage>p[role=alert]{position:absolute;bottom:max(16px,env(safe-area-inset-bottom));left:4%;right:4%;max-height:65%;overflow:auto;background:#20232a!important;border-radius:12px;color:white;text-align:center}
.gate-feedback{position:fixed!important;top:50%!important;left:16px!important;right:16px!important;bottom:auto!important;transform:translateY(-50%)!important;width:auto!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;margin:0!important;pointer-events:none;z-index:10000;background:#1b202be8!important;padding:16px!important;border:2px solid #f8c46d;box-shadow:0 6px 30px #0009;overflow-wrap:anywhere;white-space:normal;text-align:center!important}
`}</style><button disabled={(!show&&!demo)||storageBlocked} style={button} onClick={toggleCamera}>{camera?"Tắt camera":"Mở camera liên tục"}</button>{demo&&<strong> CHẾ ĐỘ THỬ</strong>}{camera&&<><video ref={video} playsInline muted style={{width:"100%",marginTop:12,borderRadius:12}}/>{!message&&scanHint&&<p style={{position:"absolute",top:"45%",left:"5%",right:"5%",textAlign:"center",background:"#0009",padding:10,borderRadius:8,pointerEvents:"none",whiteSpace:"normal"}}>{scanHint}</p>}</>}
 {!camera&&<><p>Quét QR cả đơn hoặc QR từng ghế. Camera không tự tắt sau mỗi lượt.</p>
 <textarea ref={inputRef} aria-label="Quét vé USB hoặc dán đường dẫn QR" onKeyDown={event=>{
  if(event.key!=="Enter" || event.shiftKey || event.nativeEvent.isComposing)return;
  event.preventDefault();
  const raw=event.currentTarget.value.trim();
  if(raw && !event.repeat && !busyRef.current)void read(raw);
 }} rows={2} value={value} disabled={busy||uncertain||storageBlocked} onChange={e=>{setRaw(e.target.value);setGroup(null)}} placeholder="Quét vé bằng máy USB (Enter) hoặc dán đường dẫn QR" style={{width:"100%",boxSizing:"border-box",padding:10}}/>
 <div style={{display:"flex",gap:8,marginTop:8,flexWrap:"wrap"}}><button style={button} disabled={busy||uncertain||storageBlocked||!value||!show} onClick={()=>void read(value)}>Đọc QR</button><button style={button} disabled={busy||uncertain||storageBlocked||!value} onClick={()=>{clearScan();setMessage("")}}>Bỏ mã</button></div></>}
 {group&&<section style={{background:"#252b36",padding:16,borderRadius:14,marginTop:14}}><h2 style={{marginTop:0}}>Đơn {group.code}</h2><p style={{fontSize:20}}>{group.total} vé · đã vào {group.checkedIn} · còn <strong>{group.remaining}</strong></p>
 {group.remaining>0&&<><p>Chọn số người thực tế đang vào cổng:</p><div style={{display:"flex",gap:8,alignItems:"center"}}><button style={button} disabled={busy||uncertain||quantity<=1} onClick={()=>setQuantity(n=>n-1)}>−</button><strong style={{fontSize:32,minWidth:48,textAlign:"center"}}>{quantity}</strong><button style={button} disabled={busy||uncertain||quantity>=group.remaining} onClick={()=>setQuantity(n=>n+1)}>+</button><button style={button} disabled={busy||uncertain} onClick={()=>setQuantity(group.remaining)}>Cả nhóm</button></div><p style={{fontSize:12}}>Hệ thống ghi nhận các ghế chưa sử dụng theo thứ tự. Nếu cần xác nhận ghế cụ thể, quét QR riêng của ghế đó.</p><button style={{...button,width:"100%",fontSize:20,background:"#18783b"}} disabled={busy||storageBlocked} onClick={()=>void confirm()}>{busy?"Đang xác nhận…":uncertain?"Thử lại cùng yêu cầu":"Xác nhận "+quantity+" người"}</button></>}
 </section>}
 {uncertain&&!group&&value&&<button style={{...button,width:"100%",marginTop:12,background:"#18783b"}} disabled={busy||storageBlocked||!show} onClick={()=>void confirm()}>Thử lại yêu cầu {quantity} người trước đó</button>}
 {!camera&&!uncertain&&!group&&value&&<button style={{...button,marginTop:12}} disabled={busy||storageBlocked||!show} onClick={()=>void confirm()}>Xác nhận vé riêng / tiếp tục</button>}
 {uncertain&&<p role="alert">Kết quả chưa rõ. Giữ nguyên số người và thử lại cùng yêu cầu để tránh đếm hai lần.</p>}
 {camera&&feedback?createPortal(feedback,document.body):feedback}</div>}
 {embedded&&<p>Quét vé thực tế trên trang check-in dành riêng cho nhân viên tại cổng.</p>}
 </div></main>
}
