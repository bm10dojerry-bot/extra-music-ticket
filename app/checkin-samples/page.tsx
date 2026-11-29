import QRCode from "qrcode";

export default async function Samples({searchParams}:{searchParams:Promise<{ve?:string}>}){
 const used=(await searchParams).ve==="da-dung";
 const label=used?"Vé đã qua sử dụng":"Vé chưa check-in";
 const code=used?"EXTRA-DEMO-USED-01":"EXTRA-DEMO-FRESH-01";
 const image=await QRCode.toDataURL(code,{width:320,margin:4});
 return <main style={{maxWidth:620,margin:"auto",padding:20,textAlign:"center",background:"white",color:"#161719"}}>
  <h1>{label}</h1>
  <img width={320} height={320} style={{maxWidth:"100%",height:"auto"}} alt={label} src={image}/>
  <p><a href={used?"?ve=chua-dung":"?ve=da-dung"}>{used?"Mở vé chưa check-in":"Mở vé đã qua sử dụng"}</a></p>
 </main>;
}
