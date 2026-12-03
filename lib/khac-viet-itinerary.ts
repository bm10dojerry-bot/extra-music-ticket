import {drinksCounterReply, ticketDrinksReply} from "./ai-sales-playbook";
import {posterGifts} from "./poster-offers";
import {khacVietSoundcheck} from "./show-family-policy";

type Turn = {sender: string; body: string};
type Show = {id: string; date: string; time: string; artist: string; title: string; venueId: string};

export const itineraryDedupeKey = (chatId: string) => "itinerary:khac-viet-2612:20261203:" + chatId;
export const itineraryHeading = "Lịch trình đêm nhạc Khắc Việt ngày 26/12/2026";
const pickup = "15h00 – Xe đón anh/chị tại Nhà thờ đá Sa Pa.";
const meal = "18h00–19h00 – Anh/chị có thể dùng bữa tại khu check-in. Chi phí ẩm thực không bao gồm trong vé.";
const returnTrip = "21h30 – Xe đưa anh/chị về Nhà thờ đá Sa Pa.";
export const khacVietItinerary = [
  itineraryHeading + " tại The Bell Coffee, Sa Pa",
  pickup,
  "15h00–16h30 – Check-in tại Tu viện cổ và khu vực sân khấu.",
  khacVietSoundcheck,
  meal,
  "19h00 – Đêm nhạc bắt đầu.",
  "21h30 – Chương trình kết thúc, xe đưa anh/chị về Nhà thờ đá ở trung tâm Sa Pa.",
  "Anh/chị có muốn đăng ký xem soundcheck và chụp hình cùng ca sĩ không ạ?",
].join("\n");

// Match whole ad prompts. Other enquiries continue through the normal conversation.
const bellPrompts = {
  price: "Giá vé xem show của Khắc Việt?",
  venue: "Địa điểm tổ chức có đưa đón không?",
  schedule: "Thời gian diễn ra từ mấy giờ?",
  meal: "Có phục vụ ăn tối trước buổi biểu diễn không?",
  soundcheck: "Thời gian soundcheck là mấy giờ?",
};
type BellTopic = keyof typeof bellPrompts | "travel" | "counter" | "booking" | "water" | "menu" | "benefits";
const buttonTopic = new Map(Object.entries(bellPrompts).map(([key, value]) => [words(value), key as BellTopic]));
const oldPrompts: [BellTopic, RegExp][] = [
  ["price", /^(?:gia ve(?: xem show(?: cua nghe s[iy])?| dem nhac| cac hang)?|ve)(?: la)?(?: bao nhieu(?: mot nguoi)?)?(?: a)?$/],
  ["price", /^(?:gia ve (?:xem show (?:cua )?khac viet|show khac viet|dem 26 12)|gia ve cac hang|co nhung hang ve nao|gia ve) (?:la )?(?:bao nhieu|vay|tn)(?: mot nguoi| vay| a| ban| khong)?(?: a| ban)?$/],
  ["price", /^(?:thees |the )?gia (?:bn|bao nhieu)(?: vay)?(?: a| ban)?$/],
  ["counter", /^(?:co the )?mua ve (?:truc tiep|tai quay) o dau(?: a)?$/],
  ["booking", /^dat ve (?:nhu the nao|the nao)(?: vay| a)?$/],
  ["water", /^(?:da |ve (?:da )?)?(?:bao gom|kem) (?:nc|nuoc(?: uong)?)(?: chua| khong)?(?: a| ban)?$/],
  ["menu", /^(?:quan (?:co )?)?menu (?:do uong|nuoc)(?: ko| khong)?(?: a)?$/],
  ["benefits", /^gia ve bao gom (?:gi|nhung gi)(?: chua| vay| a)*$/],
  ["schedule", /^(?:thoi gian dien ra su kien|dem nhac bat dau (?:vao )?luc may gio|chuong trinh tu may gio|dien ra (?:hom nao|hnao)|may gio (?:bat dau|dien)|gio dien)(?: vay)?(?: a| b)?$/],
  ["venue", /^(?:dia diem(?: to chuc)?(?: o dau)?|dia chi (?:to chuc|cu the)|to chuc o dau)(?: a)?$/],
  ["travel", /^(?:di chuyen (?:nhu the nao|the nao|nhu nao)|di (?:den do|den day) (?:the nao|nhu nao)|(?:co )?xe (?:dua don|don tien|don|dua ve)(?: khong)?|(?:don|tra) (?:khach )?o dau)(?: a)?$/],
  ["meal", /^(?:an uong (?:the nao|nhu the nao)|co (?:do an|bua toi) khong)(?: a)?$/],
];
export function bellAdQuestions(body: string) {
  const questions = body.split(/[?\n]+/).map(words).filter(Boolean);
  if (!questions.length) return;
  const topics = new Set<BellTopic>();
  let exact = true;
  for (const question of questions) {
    if (question === "xin dia chi cu the va gia ve") {
      topics.add("venue");
      topics.add("price");
      exact = false;
      continue;
    }
    const button = buttonTopic.get(question.replace(/\bsou(?:n)?d ?check\b/g, "soundcheck").replace(/ a$/, ""));
    const topic = button ?? oldPrompts.find(([, pattern]) => pattern.test(question))?.[0];
    if (!topic) return;
    topics.add(topic);
    if (!button) exact = false;
  }
  return {topics, exact};
}

export function introducedBellTravel(history: readonly Turn[]) {
  return history.some(m => m.sender === "staff" && m.body.includes(pickup)) &&
    history.some(m => m.sender === "staff" && m.body.includes(meal));
}

export function bellAdAnswer(show: Show & {venueAddress: string}, topics: ReadonlySet<BellTopic>,
  history: readonly Turn[], prices: string, now = Date.now()) {
  if (!currentKhacVietShow("", [show], now)) return;
  const venue = "The Bell Coffee, " + show.venueAddress;
  const lines: string[] = [];
  const intro = !introducedBellTravel(history);
  if (topics.has("price")) lines.push("Vé đêm Khắc Việt ngày 26/12/2026 tại The Bell Coffee tính theo từng người.", prices);
  if (topics.has("schedule")) lines.push("Đêm Khắc Việt bắt đầu biểu diễn lúc 19h00 ngày 26/12/2026 tại " + venue + ".");
  else if (topics.has("venue")) lines.push("Đêm Khắc Việt ngày 26/12/2026 tổ chức tại " + venue + ".");
  if (topics.has("counter")) lines.push("Mình có thể đặt vé Khắc Việt ngay trong Messenger này. Nếu muốn mua tại quầy, mình nhắn em khu vực mình đang ở để bên em xác nhận điểm bán thuận tiện ạ.");
  if (topics.has("booking")) lines.push("Mình có thể đặt vé Khắc Việt ngay tại đây. Mình đi mấy người và muốn chọn hạng nào để em kiểm tra ghế còn trống ạ?");
  if (topics.has("benefits")) lines.push("Vé gồm chỗ ngồi đã chọn và quyền xem đêm nhạc Khắc Việt. " + posterGifts);
  if (topics.has("water") || topics.has("benefits")) lines.push(ticketDrinksReply);
  if (topics.has("menu")) lines.push("Em chưa có thực đơn và giá từng món nước. " + drinksCounterReply);
  if (topics.has("meal") || topics.has("benefits")) lines.push(meal);
  if (topics.has("soundcheck")) lines.push(khacVietSoundcheck);
  if (topics.has("travel") || topics.has("venue") || topics.has("schedule") || (topics.has("price") && intro)) lines.push(pickup, returnTrip);
  if (intro && !topics.has("meal") && !topics.has("benefits") && (topics.has("price") || topics.has("schedule") || topics.has("venue") || topics.has("travel"))) lines.push(meal);
  return lines.join("\n");
}

function words(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

const named = /\bkhac viet\b/;
const dated = /\b26 (?:thang )?12\b/;
const yes = /^(?:da |vang )?(?:dung(?: roi)?|chinh xac|vang|da|ok(?:ay|e)?|dong y|chinh no|show do)(?: (?:roi|a|em|nhe|nha|anh|chi))*$/;
const negativeOrTransactional = /\b(?:khong (?:xac nhan|chon|phai|di|xem|mua|dat|lay|can|muon)|(?:ko|k) (?:xac nhan|chon|phai|di|xem|mua|dat|lay|can|muon)|chua (?:chon|xac nhan|quyet)|khoi gui|dung gui|dung nhan|thoi khong|huy|so sanh|phan van|hay show|hay la|hoac show|show nao|chuyen khoan|thanh toan|bao gia|xac nhan don|ma don|ma qr|giu ghe|khieu nai|gap nhan vien)\b/;

export function selectionEvidence(history: readonly Turn[]): string | undefined {
  const last = history.at(-1);
  if (last?.sender !== "customer" || last.body.startsWith("[Khách gửi ảnh")) return;
  const body = words(last.body);
  if (negativeOrTransactional.test(body) || khacVietDetail(last.body)) return;
  if (yes.test(body)) {
    const prior = history.at(-2);
    if (prior?.sender !== "staff") return;
    const prompt = words(prior.body);
    if (!named.test(prompt) || !/\b(?:dung khong|phai khong|phai show|co phai|dung chu|xac nhan show)\b/.test(prompt)) return;
    if (/\b(?:ghe|hang ve|gia ve|thanh toan|xac nhan don|ma don|so dien thoai|email|hay|hoac)\b/.test(prompt)) return;
    return prompt;
  }
  if (!named.test(body) && !dated.test(body)) return;
  const pure = /^(?:(?:da|vang|em|anh|chi|minh|show|dem nhac|ca si|ngay|toi|xem|chon|quan tam|la|muon) )*(?:khac viet|26 (?:thang )?12)(?: (?:ngay|26|thang|12|2026|a|nhe|nha|em|oi|do|nay))*$/;
  const interest = /\b(?:xac nhan|chon|quan tam|muon (?:dat|di|xem|mua|lay)|dat ve|lay ve|mua ve|di xem|xem show|xin gia ve)\b/;
  if (!pure.test(body) && !interest.test(body)) return;
  return body;
}

export function currentKhacVietShow(evidence: string, shows: readonly Show[], now = Date.now()) {
  // The itinerary includes transport. Stop offering it once the show starts.
  if (now >= Date.parse("2026-12-26T19:00:00+07:00")) return false;
  const target = shows.find(show => show.id === "khac-viet-2612");
  if (!target || target.date !== "2026-12-26" || !/^19:00(?::00)?$/.test(target.time) || target.venueId !== "the-bell") return false;
  const otherShow = shows.some(show => show.id !== target.id &&
    [show.title, ...show.artist.split(/\s+(?:\+|&|và)\s+/i)].map(words)
      .some(name => name.length >= 4 && (" " + evidence + " ").includes(" " + name + " ")));
  if (otherShow) return false;
  const dates = [...evidence.matchAll(/\b(\d{1,2}) (?:thang )?(\d{1,2})(?: (20\d{2}))?\b/g)];
  return dates.every(date => +date[1] === 26 && +date[2] === 12 && (!date[3] || date[3] === "2026"));
}

export function khacVietDetail(body: string): string {
  const text = words(body);
  if (/\b(?:lich trinh|lich chuong trinh)\b/.test(text)) return khacVietItinerary;
  const notes: string[] = [];
  if (/\b(?:sou(?:n)?d ?check|tong duyet|thu am|chup (?:anh|hinh)|dang ky (?:o lai|xem))\b/.test(text)) notes.push(khacVietSoundcheck);
  if (/\b(?:xe don|diem don|xe dua|dua don|don tien|di chuyen|don (?:khach|minh|o dau)|nha tho|xe ve|xe tra|tra khach)\b/.test(text)) notes.push(pickup + " " + returnTrip);
  if (/\b(?:check ?in|tu vien)\b/.test(text)) notes.push("Mình check-in tại Tu viện cổ và khu vực sân khấu từ 15h00 đến 16h30 ạ.");
  if (/\b(?:am thuc|do an|an uong|dung bua|bua an|an toi)\b/.test(text)) notes.push("Từ 18h00 đến 19h00 mình có thể dùng bữa tại khu check-in. Chi phí ẩm thực không bao gồm trong vé.");
  if (!notes.length && /\b(?:bat dau|gio dien|may gio|gio nao|ket thuc|lich dien|thoi gian|dien luc|khi nao dien|ngay dien|ngay nao)\b/.test(text)) notes.push("Đêm nhạc bắt đầu lúc 19h00 ngày 26/12/2026 tại The Bell Coffee và kết thúc lúc 21h30.");
  return notes.join("\n");
}

