import {createHmac,timingSafeEqual} from "node:crypto";
// A gate-only credential: never put the order's access token itself in the gate QR.
export function groupCheckinSignature(code:string,accessToken:string):string {
 return createHmac("sha256",accessToken).update("extra-checkin-order-v1:"+code).digest("hex");
}
export function groupCheckinMatches(code:string,accessToken:string,signature:string):boolean {
 if(!/^[a-f0-9]{64}$/.test(signature))return false;
 return timingSafeEqual(Buffer.from(groupCheckinSignature(code,accessToken),"hex"),Buffer.from(signature,"hex"));
}
export function groupCheckinQr(code:string,accessToken:string):string {
 return "https://iextra.net/checkin?order="+encodeURIComponent(code)+"&group="+groupCheckinSignature(code,accessToken);
}
