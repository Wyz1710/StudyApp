// Tự cập nhật StudyApp: kiểm tra GitHub Releases khi mở app + nút thủ công.
// Không tự tải/cài ngầm — người dùng bấm "Cập nhật ngay" mới tải.
(function () {
  const DISMISS_KEY = "studyapp-dismissed-update";
  let appInfo = null;
  let banner = null;
  let pollTimer = null;

  async function call(action, args) {
    const res = await fetch("/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args: args ?? {} }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.message || `Lỗi HTTP ${res.status}`);
    return data.data;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function closeBanner() {
    banner?.remove();
    banner = null;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function showBanner(info) {
    closeBanner();
    banner = el("div", "sa-update");
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cập nhật StudyApp");
    const head = el("div", "sa-update-head");
    head.append(el("span", "sa-update-tag", "BẢN MỚI"), el("strong", "", `StudyApp v${info.latestVersion}`));
    const close = el("button", "sa-update-x", "×");
    close.title = "Để sau";
    close.onclick = () => dismiss(info.latestVersion);
    head.append(close);
    banner.append(head);
    banner.append(el("p", "sa-update-msg",
      `Bạn đang dùng v${info.version}. Dữ liệu học của bạn giữ nguyên khi cập nhật.`));
    if (info.notes) {
      const notes = el("div", "sa-update-notes", info.notes.slice(0, 500));
      banner.append(notes);
    }
    const status = el("p", "sa-update-status", "");
    status.hidden = true;
    const barWrap = el("div", "sa-update-bar");
    const bar = el("div", "sa-update-bar-fill");
    barWrap.append(bar);
    barWrap.hidden = true;
    const row = el("div", "sa-update-row");
    const later = el("button", "sa-btn sa-btn-ghost", "Để sau");
    later.onclick = () => dismiss(info.latestVersion);
    row.append(later);
    if ((info.canSelfUpdate ?? info.portable) && info.asset) {
      const now = el("button", "sa-btn sa-btn-main", "Cập nhật ngay");
      now.onclick = async () => {
        now.disabled = true;
        later.disabled = true;
        status.hidden = false;
        barWrap.hidden = false;
        status.textContent = "Đang tải bản mới…";
        try {
          const r = await call("downloadUpdate");
          if (!r.started) {
            status.textContent = r.message;
            now.disabled = false;
            later.disabled = false;
            return;
          }
          pollTimer = setInterval(async () => {
            try {
              const st = await call("getUpdateStatus");
              bar.style.width = `${st.percent ?? 0}%`;
              status.textContent = st.state === "downloading"
                ? `Đang tải… ${st.percent ?? 0}%`
                : st.message;
              if (st.state === "ready" || st.state === "error") {
                clearInterval(pollTimer);
                pollTimer = null;
                if (st.state === "error") { now.disabled = false; later.disabled = false; }
              }
            } catch { /* app sắp đóng để mở bản mới */ }
          }, 600);
        } catch (e) {
          status.textContent = `Cập nhật thất bại: ${e.message}. App hiện tại không bị ảnh hưởng, hãy thử lại.`;
          now.disabled = false;
          later.disabled = false;
        }
      };
      row.append(now);
    } else {
      const open = el("a", "sa-btn sa-btn-main", "Mở trang tải bản mới");
      open.href = info.releasesPage;
      open.target = "_blank";
      open.rel = "noopener";
      row.append(open);
      if (!info.asset) status.hidden = false, status.textContent = info.message;
    }
    banner.append(barWrap, status, row);
    document.body.append(banner);
  }

  function dismiss(version) {
    try { localStorage.setItem(DISMISS_KEY, version); } catch { /* ignore */ }
    closeBanner();
  }

  async function check(manual) {
    try {
      const info = await call("checkUpdate");
      if (info.hasUpdate) {
        const dismissed = (() => { try { return localStorage.getItem(DISMISS_KEY); } catch { return null; } })();
        if (manual || dismissed !== info.latestVersion) showBanner(info);
      } else if (manual) {
        showToast(info.message);
      }
      return info;
    } catch (e) {
      if (manual) showToast(`Không kiểm tra được cập nhật: ${e.message}`);
      return null;
    }
  }

  function showToast(message) {
    closeBanner();
    banner = el("div", "sa-update");
    banner.append(el("p", "sa-update-msg", message));
    const row = el("div", "sa-update-row");
    const ok = el("button", "sa-btn sa-btn-main", "Đã hiểu");
    ok.onclick = closeBanner;
    row.append(ok);
    banner.append(row);
    document.body.append(banner);
    setTimeout(() => { if (banner) closeBanner(); }, 8000);
  }

  async function init() {
    try {
      appInfo = await call("getAppInfo");
    } catch {
      return; // server chưa sẵn sàng, bỏ qua lặng lẽ
    }
    const btn = el("button", "sa-version-btn", `StudyApp v${appInfo.version} · Kiểm tra cập nhật`);
    btn.title = "Kiểm tra bản mới trên GitHub Releases";
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = "Đang kiểm tra cập nhật…";
      await check(true);
      btn.disabled = false;
      btn.textContent = `StudyApp v${appInfo.version} · Kiểm tra cập nhật`;
    };
    document.body.append(btn);
    // Kiểm tra tự động sau khi mở app, không chặn giao diện.
    setTimeout(() => check(false), 2500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
