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
              if (st.pendingUpdate?.state === "failed") {
                clearInterval(pollTimer);
                pollTimer = null;
                showFailureBanner(st.pendingUpdate);
              } else if (st.state === "ready") {
                // Bộ cài đang được mở; app sẽ đóng khi nó khởi động thật.
                // Nếu không mở được, banner thất bại sẽ hiện thay thế.
                clearInterval(pollTimer);
                pollTimer = null;
                pollInstallOutcome(status, now, later);
              } else if (st.state === "error") {
                clearInterval(pollTimer);
                pollTimer = null;
                now.disabled = false;
                later.disabled = false;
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

  // Lần cập nhật trước chưa thành công (app vẫn bản cũ): báo rõ + cho chạy
  // lại bộ cài đã tải, thay vì im lặng như bản cũ.
  function showFailureBanner(pending) {
    closeBanner();
    banner = el("div", "sa-update");
    banner.setAttribute("role", "alertdialog");
    banner.setAttribute("aria-label", "Cập nhật chưa thành công");
    const head = el("div", "sa-update-head");
    head.append(el("span", "sa-update-tag", "CHƯA XONG"),
      el("strong", "", "Cập nhật chưa thành công"));
    const close = el("button", "sa-update-x", "×");
    close.title = "Để sau";
    close.onclick = () => dismissFailure(pending);
    head.append(close);
    banner.append(head);
    banner.append(el("p", "sa-update-msg", pending.message));
    const status = el("p", "sa-update-status", "");
    status.hidden = true;
    const row = el("div", "sa-update-row");
    const later = el("button", "sa-btn sa-btn-ghost", "Để sau");
    later.onclick = () => dismissFailure(pending);
    row.append(later);
    const manual = el("a", "sa-btn sa-btn-ghost", "Tải thủ công");
    manual.href = appInfo?.releasesPage || "https://github.com/Wyz1710/StudyApp/releases";
    manual.target = "_blank";
    manual.rel = "noopener";
    row.append(manual);
    if (pending.exeExists) {
      const retry = el("button", "sa-btn sa-btn-main", "Chạy lại bộ cài");
      retry.onclick = async () => {
        retry.disabled = true;
        later.disabled = true;
        status.hidden = false;
        status.textContent = "Đang mở lại bộ cài…";
        try {
          const r = await call("retryUpdateInstall");
          status.textContent = r.message;
          if (!r.started) { retry.disabled = false; later.disabled = false; }
          else pollInstallOutcome(status, retry, later);
        } catch (e) {
          status.textContent = `Không chạy lại được bộ cài: ${e.message}. Hãy tải thủ công từ trang Releases.`;
          retry.disabled = false;
          later.disabled = false;
        }
      };
      row.append(retry);
    }
    banner.append(status, row);
    document.body.append(banner);
  }

  function dismissFailure(pending) {
    try {
      localStorage.setItem(DISMISS_KEY,
        `failed:${pending.targetVersion}:${pending.attempts}`);
    } catch { /* ignore */ }
    closeBanner();
  }

  function failureDismissed(pending) {
    try {
      return localStorage.getItem(DISMISS_KEY)
        === `failed:${pending.targetVersion}:${pending.attempts}`;
    } catch { return false; }
  }

  // Sau khi bộ cài được yêu cầu chạy, app sẽ đóng. Nếu bộ cài không khởi
  // động được, app vẫn mở và trạng thái chuyển thành thất bại -> hiện lại
  // banner thay vì để người dùng tưởng đang cập nhật.
  function pollInstallOutcome(status, ...buttons) {
    let ticks = 0;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      ticks++;
      try {
        const st = await call("getUpdateStatus");
        if (st.pendingUpdate?.state === "failed") {
          clearInterval(pollTimer);
          pollTimer = null;
          showFailureBanner(st.pendingUpdate);
          return;
        }
        if (st.state === "error") {
          clearInterval(pollTimer);
          pollTimer = null;
          status.textContent = st.message;
          for (const b of buttons) b.disabled = false;
        }
      } catch { /* app đang đóng để cài bản mới */ }
      if (ticks > 50) { clearInterval(pollTimer); pollTimer = null; }
    }, 600);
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
    // Lần cập nhật trước thất bại thì báo ngay, không chờ kiểm tra bản mới.
    const pending = appInfo.pendingUpdate;
    if (pending?.state === "failed" && !failureDismissed(pending)) {
      showFailureBanner(pending);
      return;
    }
    // Kiểm tra tự động sau khi mở app, không chặn giao diện.
    setTimeout(() => check(false), 2500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
