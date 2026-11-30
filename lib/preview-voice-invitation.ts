/** Messenger Send API message body for the 5 December preview. */
export function previewVoiceInvitation(showId: string, previewHost: string) {
  if (showId !== "minh-vuong-0512") return null;
  const origin = new URL(previewHost);
  if (origin.protocol !== "https:" || !origin.hostname.endsWith(".vercel.app")) return null;
  return {
    attachment: {
      type: "template",
      payload: {
        template_type: "button",
        text: "Anh/chị muốn nói chuyện với AI để được tư vấn và chọn ghế cho show 5/12 không ạ? Đây là bản thử với ghế mẫu.",
        buttons: [{ type: "web_url", title: "Nhận tư vấn mua vé", url: new URL("/tu-van-thu-0512.html#noi", origin.origin).href }]
      }
    }
  };
}
