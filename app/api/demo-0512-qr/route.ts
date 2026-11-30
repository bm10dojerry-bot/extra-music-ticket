import QRCode from "qrcode";
export async function GET() {
 const svg = await QRCode.toString("EXTRA-DEMO-0512-NONPAYABLE", {type:"svg",margin:4,width:256});
 return new Response(svg,{headers:{"Content-Type":"image/svg+xml"}});
}