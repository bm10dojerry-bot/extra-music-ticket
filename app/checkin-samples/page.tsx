import QRCode from "qrcode";
export default async function Samples(){
 const samples=[["Vé chưa check-in","EXTRA-DEMO-FRESH-01"],["Vé đã qua sử dụng","EXTRA-DEMO-USED-01"]];
 return <main style={{maxWidth:720,margin:"auto",padding:20,textAlign:"center",background:"#fff",color:"#161719"}}>
 <h1>Vé thử check-in</h1><p>Mở trang này trên màn hình thứ hai. Quét từng mã bằng camera ở chế độ thử.</p>
 {await Promise.all(samples.map(async ([label,code])=><section key={code}><h2>{label}</h2><img width={240} height={240} alt={label} src={await QRCode.toDataURL(code,{width:240,margin:4})}/></section>))}
 </main>
}