// Tiến trình AI: hiện trạng thái khi Gemini/Ollama đang tạo nội dung
// (thời gian đã chờ, đang nhận dữ liệu streaming, lần thử lại).
(function () {
  let banner = null;
  let badge = null;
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
  function ensure() {
    if (banner) return banner;
    banner = document.createElement("div");
    banner.className = "sa-ai-progress";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    document.body.append(banner);
    return banner;
  }
  async function tick() {
    try {
      const p = await call("getAiProgress");
      if (!p.active) { banner?.remove(); banner = null; return; }
      const el = ensure();
      const chars = p.charsReceived > 0 ? ` · đã nhận ${p.charsReceived.toLocaleString("vi-VN")} ký tự` : "";
      const attempt = p.attempt > 1 ? ` · lần thử ${p.attempt}` : "";
      el.textContent = `AI đang làm việc: ${p.model || p.provider} · ${p.phase || "đang xử lý"} · ${p.elapsedSec}s${chars}${attempt}`;
    } catch { /* server đang bận/đóng: bỏ qua nhịp này */ }
  }
  async function tickBadge() {
    try {
      const st = await call("getAiSettings");
      if (!badge) {
        badge = document.createElement("div");
        badge.className = "sa-ai-badge";
        badge.title = "AI đang dùng cho generate — mở Cài đặt AI để đổi";
        document.body.append(badge);
      }
      const a = st.apiStatus || {};
      badge.textContent = st.provider === "gemini"
        ? `AI: Gemini · ${st.geminiModel}${a.keyHint ? " " + a.keyHint : ""} — ${a.label || ""}`
        : `AI: Ollama (local)${a.hasKey ? " · key Gemini đã lưu" : ""}`;
      badge.dataset.state = st.provider === "gemini" ? (a.state || "") : "ollama";
    } catch { /* bỏ qua */ }
  }
  setInterval(tick, 1000);
  tickBadge();
  setInterval(tickBadge, 5000);
})();
