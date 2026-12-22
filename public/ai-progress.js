// Tiến trình AI: hiện trạng thái khi Gemini/Ollama đang tạo nội dung
// (thời gian đã chờ, đang nhận dữ liệu streaming, lần thử lại).
// Chữ giữ ngắn để toast/badge góc dưới không tràn che nút khác.
(function () {
  let banner = null;
  let bannerText = null;
  let badge = null;
  let dismissed = false; // người dùng đóng toast của lượt generate hiện tại
  async function call(action) {
    const res = await fetch("/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args: {} }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.message || `Lỗi HTTP ${res.status}`);
    return data.data;
  }
  // gemini-3.8-flash -> Gemini 3.8 Flash; gemini-3.5-flash-lite -> Gemini 3.5 Flash-Lite
  function prettyModel(model) {
    const m = String(model || "").trim();
    const hit = m.match(/^gemini-([\d.]+)-(.+)$/i);
    if (!hit) return m;
    const rest = hit[2].split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("-");
    return `Gemini ${hit[1]} ${rest}`;
  }
  function shortPhase(phase) {
    return String(phase || "đang xử lý")
      .replace("đang chờ Gemini bắt đầu trả dữ liệu", "đang chờ dữ liệu")
      .replace("đang chờ Gemini phản hồi", "đang chờ phản hồi")
      .replace("đang nhận dữ liệu từ Gemini", "đang nhận dữ liệu")
      .replace("Gemini đang xử lý", "đang xử lý")
      .replace(/ \(phủ 100% tài liệu\)$/, "")
      .replace(/, đang tự thử lại…$/, ", thử lại…");
  }
  function ensure() {
    if (banner) return banner;
    banner = document.createElement("div");
    banner.className = "sa-ai-progress";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    bannerText = document.createElement("span");
    bannerText.className = "sa-ai-progress-text";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "sa-ai-progress-x";
    close.textContent = "×";
    close.title = "Ẩn thông báo tiến trình";
    close.setAttribute("aria-label", "Ẩn thông báo tiến trình");
    close.onclick = () => { dismissed = true; banner?.remove(); banner = null; bannerText = null; };
    banner.append(bannerText, close);
    document.body.append(banner);
    return banner;
  }
  async function tick() {
    try {
      const p = await call("getAiProgress");
      if (!p.active) { dismissed = false; banner?.remove(); banner = null; bannerText = null; return; }
      if (dismissed) return;
      ensure();
      const chars = p.charsReceived > 0
        ? ` · ${(p.charsReceived / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k ký tự`
        : "";
      const attempt = p.attempt > 1 ? ` · lần ${p.attempt}` : "";
      bannerText.textContent =
        `${prettyModel(p.model || p.provider)} · ${shortPhase(p.phase)} · ${p.elapsedSec}s${chars}${attempt}`;
    } catch { /* server đang bận/đóng: bỏ qua nhịp này */ }
  }
  async function tickBadge() {
    try {
      const st = await call("getAiSettings");
      if (!badge) {
        badge = document.createElement("div");
        badge.className = "sa-ai-badge";
        document.body.append(badge);
      }
      const a = st.primaryStatus || st.apiStatus || {};
      const label = st.primaryLabel || (st.provider === "gemini" ? "Gemini" : "Ollama");
      const model = st.primaryModel || st.geminiModel || "";
      badge.textContent = st.provider === "gemini"
        ? `${prettyModel(model)}${a.keyHint ? " " + a.keyHint : ""} · ${a.label || ""}`
        : `${label} · ${model}${a.keyHint ? " " + a.keyHint : ""} · ${a.label || ""}`;
      badge.title = `AI chính: ${label} · ${model}${a.keyHint ? " " + a.keyHint : ""} — ${a.label || ""}. Mở Cài đặt AI để đổi.`;
      badge.dataset.state = a.state || "";
    } catch { /* bỏ qua */ }
  }
  setInterval(tick, 1000);
  tickBadge();
  setInterval(tickBadge, 5000);
})();
