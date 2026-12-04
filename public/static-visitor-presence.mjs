import {startVisitorPresence} from "./visitor-presence.mjs";
const root = document.documentElement;
const page = document.querySelector("script[data-presence-page]")?.dataset.presencePage;
if (page) {
  startVisitorPresence(() => ({
    page, showId: root.dataset.presenceShow || "site",
    stage: root.dataset.presenceStage || "viewing",
  }));
  // A direct campaign visit may be the first page on which a visitor can choose.
  let choice;
  try { choice = sessionStorage.getItem("extra_ads_consent_v1"); } catch {}
  if (!choice) {
    const bar = document.createElement("aside");
    bar.setAttribute("aria-label", "Quyền riêng tư");
    bar.append("Cho phép thống kê lượt truy cập và khu vực gần đúng trên iextra.net, kể cả Google Analytics trên các trang có hỗ trợ? ");
    for (const [value, label] of [["yes", "Đồng ý"], ["no", "Từ chối"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onclick = () => {
        try { sessionStorage.setItem("extra_ads_consent_v1", value); } catch {}
        window.dispatchEvent(new Event("extra:measurement-consent"));
        bar.remove();
      };
      bar.append(button);
    }
    document.body.append(bar);
  }
}
