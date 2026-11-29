// A pending admission survives reload in this tab. Never invent a new ID after a lost response.
export type PendingGroup = {id:string;quantity:number;show:string;raw:string};
const key="extra.checkin.pending.v1";
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
function valid(value:unknown):value is PendingGroup {
 if(!value||typeof value!=="object")return false;
 const v=value as PendingGroup;
 if(typeof v.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.id)||!Number.isSafeInteger(v.quantity)||v.quantity<1||v.quantity>550||typeof v.show!=="string"||!/^[a-z0-9-]{3,100}$/.test(v.show)||typeof v.raw!=="string")return false;
 try{const u=new URL(v.raw);return u.protocol==="https:"&&["iextra.net","checkin.iextra.net"].includes(u.hostname)&&u.pathname==="/checkin"&&/^EX[0-9A-F]{16}$/.test(u.searchParams.get("order")||"")&&/^[a-f0-9]{64}$/.test(u.searchParams.get("group")||"")}catch{return false}
}
export function readPendingGroup(store:Store):PendingGroup|null {
 const raw=store.getItem(key);
 if(raw===null)return null;
 const value:unknown=JSON.parse(raw);
 if(!valid(value))throw Error("Yêu cầu check-in lưu trên máy không hợp lệ; cần bàn hỗ trợ đối soát.");
 return value;
}
export function savePendingGroup(store:Store,value:PendingGroup):void {
 if(!valid(value))throw Error("Yêu cầu check-in không hợp lệ");
 const existing=readPendingGroup(store);
 if(existing&&(existing.id!==value.id||existing.quantity!==value.quantity||existing.show!==value.show||existing.raw!==value.raw))throw Error("Còn yêu cầu check-in chưa đối soát; không tạo lượt mới.");
 store.setItem(key,JSON.stringify(value));
}
export function clearPendingGroup(store:Store,id:string):void {
 const existing=readPendingGroup(store);
 if(existing?.id===id)store.removeItem(key);
}
