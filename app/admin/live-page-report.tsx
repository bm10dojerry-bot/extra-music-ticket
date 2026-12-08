"use client";
import {useEffect,useState} from "react";
import {regionKey,regionLabel,rowsForMap,summarizeLivePages,type LivePageReport} from "../../lib/live-pages";
import styles from "./google-analytics-map.module.css";

export function useLivePages(){
 const [report,setReport]=useState<LivePageReport|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{
  let disposed=false,controller:AbortController|null=null;
  async function load(){
   if(document.visibilityState!=="visible"||controller)return;
   controller=new AbortController();
   try{
    const response=await fetch("/api/admin/live-pages",{cache:"no-store",signal:controller.signal});
    if(!response.ok)throw Error();
    const next=await response.json();
    if(!Array.isArray(next.rows))throw Error();
    if(!disposed){setReport(next);setError("");}
   }catch{if(!disposed)setError("Không tải được số liệu mới.");}
   finally{controller=null;}
  }
  void load();const timer=setInterval(load,10000);
  document.addEventListener("visibilitychange",load);
  return ()=>{disposed=true;controller?.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load);};
 },[]);
 return {report,error};
}

type Props={report:LivePageReport|null;error:string;selection:string;onSelect:(region:string)=>void;scope:"site"|"vietnam"|"world"};
export function LivePageTable({report,error,selection,onSelect,scope}:Props){
 const all=report?.rows||[];
 const {total}=summarizeLivePages(all);
 const rows=rowsForMap(all,scope);
 const {areas,total:scopeTotal}=summarizeLivePages(rows);
 const unknown=all.reduce((sum,row)=>sum+(row.region?0:row.sessions),0);
 const {pages,total:shown}=summarizeLivePages(selection?rows.filter(row=>regionKey(row.region)===selection):rows);
 return <div className={styles.liveReport}>
  <div className={styles.liveHeading}><h3>Toàn website · {report?total:"—"} phiên</h3>
   {report&&<small>Cập nhật {new Date(report.checkedAt).toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})} · hoạt động trong 75 giây qua</small>}
  </div>
  {error&&<p role="alert">{error} {report?"Đang hiển thị lần cập nhật gần nhất.":""}</p>}
  {!report&&!error&&<p role="status">Đang tải số phiên…</p>}
  {report&&<>
   {scope==="vietnam"&&<div className={styles.regionSummary}>
    <p><strong>{scopeTotal} phiên tại Việt Nam</strong>{unknown>0&&" · "+unknown+" phiên toàn website chưa xác định khu vực"}</p>
    {areas.map(({region,sessions})=><button type="button" key={regionKey(region)} aria-pressed={selection===regionKey(region)}
     onClick={()=>onSelect(selection===regionKey(region)?"":regionKey(region))}>{regionLabel(region)} · {sessions} phiên</button>)}
    {scopeTotal===0&&<p>Chấm xanh xuất hiện khi có phiên hoạt động xác định được vị trí ở Việt Nam.</p>}
   </div>}
   <label>Khu vực <select value={selection} onChange={e=>onSelect(e.target.value)}>
    <option value="">{scope==="vietnam"?"Toàn Việt Nam":scope==="world"?"Tất cả quốc gia":"Tất cả khu vực"}</option>
    {selection&&!areas.some(area=>regionKey(area.region)===selection)&&<option value={selection}>Khu vực đã chọn · 0 phiên</option>}
    {areas.map(area=><option key={regionKey(area.region)} value={regionKey(area.region)}>{regionLabel(area.region)} · {area.sessions} phiên</option>)}
   </select></label>
   <div className={styles.tableScroll}><table><caption>Trang khách đang mở · {shown} phiên</caption>
    <thead><tr><th>Trang / chương trình</th><th>Đang xem</th><th>Chọn ghế</th><th>Thanh toán</th><th>Tổng</th></tr></thead>
    <tbody>{pages.map(p=><tr key={JSON.stringify([p.page,p.label])}><th scope="row">{p.label}</th><td>{p.viewing}</td><td>{p.selecting}</td><td>{p.payment}</td><td>{p.total}</td></tr>)}
    {!pages.length&&<tr><td colSpan={5}>{all.length?"Chưa ghi nhận phiên trong khu vực đang chọn.":"Chưa ghi nhận phiên hoạt động trong 75 giây qua."}</td></tr>}</tbody>
   </table></div>
  </>}
 </div>;
}
