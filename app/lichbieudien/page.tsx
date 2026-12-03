import type { Metadata } from "next";
import { loadShows, type ManagedShow } from "../../lib/show-data";
import { venues } from "../../lib/venues";
import { formatShowDate } from "../../lib/shows";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Lịch biểu diễn tháng 12/2026 | +1 Extra Music Show",
  description: "Chọn đêm nhạc yêu thích tại Sa Pa và Lào Cai, xem poster và đặt vé trực tiếp.",
  alternates: { canonical: "https://iextra.net/lichbieudien" },
};
const datePrefix = "2026-12-";
const labels: Record<string, string> = {
  "minh-vuong-0512": "Minh Vương M4U & SOLPA Band",
};
const css = `
.extra-calendar { box-sizing:border-box; min-height:100vh; background:radial-gradient(ellipse at 50% 0,#5e1018 0%,#17090d 28%,#0c090b 65%);color:#fff;font-family:Arial,sans-serif;padding:24px 12px 48px; }
.extra-calendar * {box-sizing:border-box;}
.extra-calendar .calendar-wrap {max-width:1000px;margin:0 auto;}
.extra-calendar .calendar-head {text-align:center;padding:8px 0 22px;}
.extra-calendar .calendar-brand {display:inline-block;color:#fff;text-decoration:none;letter-spacing:.08em;font-size:13px;font-weight:700;}
.extra-calendar .calendar-brand b {color:#ff4651;}
.extra-calendar h1 {font-size:clamp(25px,6vw,48px);line-height:1.12;margin:15px 0 4px;color:#fff;letter-spacing:.01em;}
.extra-calendar .calendar-month {font-size:clamp(18px,5vw,30px);color:#f5cf81;font-weight:800;letter-spacing:.07em;}
.extra-calendar .calendar-lede {font-size:14px;line-height:1.5;color:#f2dfe0;margin:12px 0 0;}
.extra-calendar .calendar-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;}
.extra-calendar .calendar-card {min-width:0;display:flex;flex-direction:column;background:#1e1115;border:1px solid #75404b;border-radius:12px;overflow:hidden;color:#fff;text-decoration:none;box-shadow:0 6px 24px #0005;}
.extra-calendar .calendar-card:hover {border-color:#ffd38d;}
.extra-calendar .calendar-card:focus-visible,.extra-calendar .calendar-foot a:focus-visible {outline:3px solid #f5cf81;outline-offset:3px;}
.extra-calendar .calendar-poster {display:block;width:100%;height:auto;max-width:100%;object-fit:contain;background:#17090d;}
.extra-calendar .calendar-missing {min-height:180px;display:grid;place-items:center;text-align:center;padding:16px;color:#ebc7a2;}
.extra-calendar .calendar-info {padding:10px;display:flex;flex-direction:column;gap:6px;}
.extra-calendar .calendar-date {color:#f5cf81;font-size:12px;font-weight:800;letter-spacing:.03em;}
.extra-calendar .calendar-artist {font-size:clamp(14px,3.7vw,21px);line-height:1.2;margin:0;font-weight:800;color:#fff;}
.extra-calendar .calendar-venue {font-size:12px;line-height:1.4;color:#e9d9da;margin:0;overflow-wrap:anywhere;}
.extra-calendar .calendar-action {display:block;margin-top:4px;text-align:center;background:#b71e2d;color:#fff;border-radius:7px;font-size:13px;font-weight:800;padding:12px 4px;min-height:44px;line-height:20px;}
.extra-calendar .calendar-foot {text-align:center;font-size:14px;line-height:1.7;color:#f1d9dc;margin-top:28px;}
.extra-calendar .calendar-foot a {color:#f5cf81;text-decoration:underline;}
@media(min-width:700px){.extra-calendar {padding:36px 24px 64px;}.extra-calendar .calendar-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;}.extra-calendar .calendar-info{padding:15px;}.extra-calendar .calendar-venue,.extra-calendar .calendar-date{font-size:14px;}.extra-calendar .calendar-action{font-size:15px;}}
@media(max-width:340px){.extra-calendar .calendar-grid{grid-template-columns:1fr;}}
`;

export default async function DecemberSchedulePage() {
  let shows: ManagedShow[] = [];
  let unavailable = false;
  try {
    shows = (await loadShows()).filter(s => s.date.startsWith(datePrefix)).sort((a,b) => a.date.localeCompare(b.date));
  } catch { unavailable = true; }
  return <main className="extra-calendar">
    <style>{css}</style>
    <div className="calendar-wrap">
      <header className="calendar-head">
        <a className="calendar-brand" href="/">+1 <b>EXTRA</b> MUSIC SHOW</a>
        <h1>LỊCH BIỂU DIỄN</h1>
        <div className="calendar-month">THÁNG 12/2026</div>
        <p className="calendar-lede">Sa Pa &amp; Lào Cai · Chạm vào poster để xem thông tin và đặt vé.</p>
      </header>
      {unavailable ? <p role="alert">Lịch biểu diễn đang được tải lại. Vui lòng thử tải lại trang hoặc gọi hotline.</p> : shows.length === 0 ? <p>Chưa có lịch biểu diễn trong tháng này.</p> :
      <section className="calendar-grid" aria-label="Các đêm nhạc tháng 12">
        {shows.map(show => {
          const venue = venues.find(v => v.id === show.venue);
          const venueName = venue?.id === "the-bell" ? "The Bell Coffee – Sa Pa" : venue?.id === "ccc" ? "CCC Sa Pa" : venue?.name || "Địa điểm đang cập nhật";
          const name = labels[show.id] || show.artist;
          const action = show.status === "ended" ? "Xem thông tin" : show.status === "sold_out" ? "Đã hết vé · Chi tiết" : show.status === "pending" ? "Xem thông tin" : show.status === "live" ? "Đang diễn · Chi tiết" : "ĐẶT VÉ →";
          return <a key={show.id} className="calendar-card" href={"/show/" + encodeURIComponent(show.id)} aria-label={name + " – " + formatShowDate(show.date) + " – " + action}>
            {show.posterUrl ? <img className="calendar-poster" src={show.posterUrl} alt={"Poster " + name} loading="lazy" decoding="async"/> : <div className="calendar-missing">{name}</div>}
            <div className="calendar-info">
              <time className="calendar-date" dateTime={show.date}>{formatShowDate(show.date)}</time>
              <h2 className="calendar-artist">{name}</h2>
              <p className="calendar-venue">{venueName}</p>
              <span className="calendar-action">{action}</span>
            </div>
          </a>;
        })}
      </section>}
      <footer className="calendar-foot">Hotline đặt vé: <a href="tel:0948650259">094 865 02 59</a><br/><a href="/">iextra.net</a> · +1 Extra Music Show</footer>
    </div>
  </main>;
}
