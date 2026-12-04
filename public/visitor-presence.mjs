// Operational presence is one expiring row per browser tab across all public pages.
export function startVisitorPresence(currentPage) {
  let sessionId;
  try {
    const key = "extra_live_presence_session_v1";
    sessionId = sessionStorage.getItem(key);
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId || "")) {
      sessionId = crypto.randomUUID();
      sessionStorage.setItem(key, sessionId);
    }
  } catch { return () => {}; }

  const pulse = () => {
    if (document.visibilityState !== "visible") return;
    let allowRegion = false;
    try { allowRegion = sessionStorage.getItem("extra_ads_consent_v1") === "yes"; } catch {}
    const page = currentPage();
    void fetch("/api/public/live-presence", {
      method: "POST", headers: {"Content-Type": "application/json"}, cache: "no-store",
      referrerPolicy: "origin", body: JSON.stringify({...page, sessionId, allowRegion}),
    }).catch(() => {});
  };
  pulse();
  const timer = window.setInterval(pulse, 20000);
  document.addEventListener("visibilitychange", pulse);
  window.addEventListener("extra:measurement-consent", pulse);
  window.addEventListener("extra:visitor-stage", pulse);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", pulse);
    window.removeEventListener("extra:measurement-consent", pulse);
    window.removeEventListener("extra:visitor-stage", pulse);
  };
}
