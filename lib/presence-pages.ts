import catalogue from "./public-presence-pages.json";
const dynamicPages=catalogue.filter(page=>page.includes("[")).map(page=>({
 page, parts:page.split("/"),
}));
export function presencePage(value:string){
 const path=value.split(/[?#]/,1)[0].replace(/\/$/,"")||"/";
 if(catalogue.includes(path))return path;
 const segments=path.split("/");
 return dynamicPages.find(({parts})=>parts.length===segments.length&&parts.every((part,index)=>
  part===segments[index]||(/^\[\w+\]$/.test(part)&&Boolean(segments[index]))))?.page||"";
}
export const presenceLabels:Record<string,string>={
 "/":"Trang chủ", "/lichbieudien":"Lịch biểu diễn", "/show/[id]":"Trang show",
 "/minh-vuong-giai-dieu.html":"Quà tặng Minh Vương · Vé Giai Điệu 99.000đ",
 "/thanh-toan.html":"Thanh toán vé qua Messenger", "/thanh-toan-sale.html":"Thanh toán đơn do Sale tạo", "/ve":"Vé điện tử",
 "/checkin-samples":"Vé mẫu check-in", "/gioi-thieu":"Giới thiệu", "/lien-he":"Liên hệ", "/tuyen-dung":"Tuyển dụng",
 "/chinh-sach-quyen-rieng-tu":"Chính sách quyền riêng tư", "/xoa-du-lieu":"Yêu cầu xóa dữ liệu",
};

export const ticketPageLabels:Record<string,string>={
 invitation:"Vé mời VIP", promotional:"Vé khuyến mại", child:"Vé trẻ em",
};
