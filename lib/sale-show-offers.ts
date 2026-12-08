/** Resident offers available only when a Sale creates the specified show's order. */
export const SALE_OFFER_SHOW_ID = "trinh-dinh-quang-1212";
export const saleShowOffers = {
  tdq_all5: {label:"Giảm 5% tổng tiền vé (khách ngoài Lào Cai)",shortLabel:"Giảm 5% tổng vé",paid:12,gifts:0},
  tdq_solo50: {label:"1 vé · giảm 50% (Chạm Sao, Mộng Mơ, Ngân Vang)",shortLabel:"1 vé giảm 50%",paid:1,gifts:0},
  tdq_pair50: {label:"Mua 2 vé giảm 50% 1 vé",shortLabel:"Mua 2 vé giảm 50% 1 vé",paid:2,gifts:0},
  tdq_buy3gift1: {label:"Mua 3 vé tặng 1 · tổng 4 ghế",shortLabel:"3 tặng 1",paid:3,gifts:1},
  tdq_buy5gift2: {label:"Mua 5 vé tặng 2 · tổng 7 ghế",shortLabel:"5 tặng 2",paid:5,gifts:2},
} as const;
export type SaleShowOffer = keyof typeof saleShowOffers;
export type SaleShowOfferLine = {id:string;zone:string;price:number};
const rank:Record<string,number>={A:0,B:1,C:2,D:3};
export function isSaleShowOffer(value:string):value is SaleShowOffer {
  return Object.prototype.hasOwnProperty.call(saleShowOffers,value);
}
export function saleShowOfferValidation(offer:SaleShowOffer,paidLines:SaleShowOfferLine[],giftLines:SaleShowOfferLine[],childSeatIds:string[]=[]):string|null {
  if(!isSaleShowOffer(offer))return "Ưu đãi Sale không hợp lệ.";
  const rule=saleShowOffers[offer];
  if((offer==="tdq_all5"?(paidLines.length<1||paidLines.length>12):paidLines.length!==rule.paid)||giftLines.length!==rule.gifts)return `Ưu đãi này cần ${rule.paid} vé mua và ${rule.gifts} vé tặng.`;
  if(childSeatIds.length)return "Ưu đãi Sale áp dụng giá vé người lớn, không cộng dồn giảm giá trẻ em.";
  const all=[...paidLines,...giftLines];
  if(all.some(line=>!line.id||!Object.prototype.hasOwnProperty.call(rank,line.zone)||!Number.isSafeInteger(line.price)||line.price<=0)||new Set(all.map(line=>line.id)).size!==all.length)return "Ghế hoặc giá vé ưu đãi không hợp lệ.";
  if(offer==="tdq_solo50"&&!['A','B','C'].includes(paidLines[0].zone))return "Ưu đãi 1 vé giảm 50% chỉ áp dụng hạng Chạm Sao, Mộng Mơ, Ngân Vang.";
  const lowest=Math.max(...paidLines.map(line=>rank[line.zone]));
  if(giftLines.some(line=>rank[line.zone]<lowest))return "Ghế tặng phải cùng hạng hoặc thấp hơn hạng vé mua thấp nhất.";
  if(!Number.isSafeInteger(paidLines.reduce((sum,line)=>sum+line.price,0)))return "Tổng giá vé không hợp lệ.";
  return null;
}
export function saleShowOfferAmount(offer:SaleShowOffer,paidLines:SaleShowOfferLine[]):number {
  if(!isSaleShowOffer(offer)||(offer==="tdq_all5"?(paidLines.length<1||paidLines.length>12):paidLines.length!==saleShowOffers[offer].paid)||paidLines.some(line=>!Number.isSafeInteger(line.price)||line.price<=0))throw Error("Số vé hoặc giá vé ưu đãi không hợp lệ.");
  const total=paidLines.reduce((sum,line)=>sum+line.price,0);
  if(!Number.isSafeInteger(total))throw Error("Tổng giá vé không hợp lệ.");
  if(offer==="tdq_all5")return Math.round(total*95/100);
  if(offer==="tdq_solo50")return Math.round(total/2);
  if(offer==="tdq_pair50")return Math.round(total-Math.min(...paidLines.map(line=>line.price))/2);
  return total;
}
