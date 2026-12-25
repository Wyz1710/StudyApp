/* Trình xem slide PPT/PPTX trong tab "File gốc".
   Ưu tiên ảnh slide GỐC do server render bằng Microsoft PowerPoint hoặc
   LibreOffice trên máy người dùng (action getSlideRender, có cache theo
   hash file). Máy không có bộ render hoặc render lỗi thì hiện bản dựng
   lại text+ảnh (getSlidePreview) kèm ghi chú rõ ràng, không giả vờ là gốc.
   File upload từ bản cũ vẫn render được khi mở. */
(function () {
  "use strict";

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  async function fetchAction(action, args) {
    const res = await fetch("/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || `Không tải được bản xem slide (HTTP ${res.status}).`);
    }
    return data.data;
  }

  function slideTitle(slide, index) {
    const first = String(slide.text || "").split("\n").map((l) => l.trim()).find(Boolean);
    return first || `Slide ${index + 1}`;
  }

  /* ---------- Viewer ảnh slide gốc ---------- */
  function renderOriginalViewer(root, render) {
    const images = render.images || [];
    let current = 0;
    let zoomed = false;
    root.textContent = "";
    root.classList.add("slide-viewer");
    root.tabIndex = 0;
    root.setAttribute("aria-label", `Xem slide gốc ${render.name || ""}`);

    const bar = el("div", "slide-viewer-bar");
    const prev = el("button", "slide-nav-btn", "← Trước");
    prev.type = "button";
    const count = el("span", "slide-count", "");
    const badge = el("span", "slide-original-badge",
      `Slide gốc${render.engine ? ` · ${render.engine}` : ""}`);
    const hint = el("span", "slide-hint", "Bấm thumbnail hoặc dùng phím ← → để chuyển slide");
    const zoomBtn = el("button", "slide-nav-btn", "Phóng to");
    zoomBtn.type = "button";
    const next = el("button", "slide-nav-btn", "Sau →");
    next.type = "button";
    bar.append(prev, count, badge, hint, zoomBtn, next);

    const stage = el("div", "slide-stage slide-stage-original");
    if (render.width && render.height) {
      stage.style.aspectRatio = `${render.width} / ${render.height}`;
    }
    const stageImg = document.createElement("img");
    stageImg.className = "slide-original-img";
    stageImg.alt = "";
    stage.appendChild(stageImg);
    stage.title = "Bấm để phóng to / thu về vừa khung";
    stage.addEventListener("click", () => setZoom(!zoomed));

    const thumbs = el("div", "slide-thumbs");
    const thumbBtns = images.map((src, i) => {
      const btn = el("button", "slide-thumb slide-thumb-original");
      btn.type = "button";
      btn.setAttribute("aria-label", `Mở slide ${i + 1}`);
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = src;
      btn.appendChild(img);
      btn.appendChild(el("span", "slide-thumb-no", `SLIDE ${i + 1}`));
      btn.addEventListener("click", () => show(i));
      thumbs.appendChild(btn);
      return btn;
    });

    function setZoom(value) {
      zoomed = value;
      stage.classList.toggle("zoomed", zoomed);
      zoomBtn.textContent = zoomed ? "Vừa khung" : "Phóng to";
      if (!zoomed) { stage.scrollTop = 0; stage.scrollLeft = 0; }
    }
    zoomBtn.addEventListener("click", () => setZoom(!zoomed));

    function show(index) {
      current = Math.max(0, Math.min(images.length - 1, index));
      count.textContent = `Slide ${current + 1}/${render.totalSlides || images.length}`;
      prev.disabled = current === 0;
      next.disabled = current >= images.length - 1;
      thumbBtns.forEach((btn, i) => btn.classList.toggle("active", i === current));
      const activeThumb = thumbBtns[current];
      if (activeThumb) activeThumb.scrollIntoView({ block: "nearest", inline: "nearest" });
      stageImg.src = images[current];
      stageImg.alt = `Slide ${current + 1} (bản gốc)`;
      setZoom(false);
      // Tải trước slide kế để chuyển slide không chờ.
      if (images[current + 1]) { const pre = new Image(); pre.src = images[current + 1]; }
    }

    prev.addEventListener("click", () => show(current - 1));
    next.addEventListener("click", () => show(current + 1));
    root.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") { event.preventDefault(); show(current - 1); }
      if (event.key === "ArrowRight") { event.preventDefault(); show(current + 1); }
    });

    root.append(bar, stage);
    if (images.length > 1) root.appendChild(thumbs);
    if (render.truncated) {
      root.appendChild(el("p", "slide-viewer-note",
        `Chỉ render ${images.length} slide đầu trong tổng số ${render.totalSlides} slide để tránh quá tải. Tải file gốc để xem đầy đủ.`));
    }
    show(0);
  }

  /* ---------- Viewer dựng lại (fallback) ---------- */
  function renderViewer(root, preview, bannerText) {
    const slides = preview.slides || [];
    let current = 0;
    root.textContent = "";
    root.classList.add("slide-viewer");
    root.tabIndex = 0;
    root.setAttribute("aria-label", `Xem slide ${preview.name || ""}`);

    if (bannerText) root.appendChild(el("div", "slide-fallback-banner", bannerText));

    const bar = el("div", "slide-viewer-bar");
    const prev = el("button", "slide-nav-btn", "← Trước");
    prev.type = "button";
    const count = el("span", "slide-count", "");
    const hint = el("span", "slide-hint", "Bấm thumbnail hoặc dùng phím ← → để chuyển slide");
    const next = el("button", "slide-nav-btn", "Sau →");
    next.type = "button";
    bar.append(prev, count, hint, next);

    const stage = el("div", "slide-stage");
    const thumbs = el("div", "slide-thumbs");
    const thumbBtns = slides.map((slide, i) => {
      const btn = el("button", "slide-thumb");
      btn.type = "button";
      btn.setAttribute("aria-label", `Mở slide ${i + 1}`);
      if (slide.images && slide.images[0]) {
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.src = `data:${slide.images[0].mime};base64,${slide.images[0].dataBase64}`;
        btn.appendChild(img);
      }
      btn.appendChild(el("span", "slide-thumb-no", `SLIDE ${i + 1}`));
      btn.appendChild(el("span", "slide-thumb-title", slideTitle(slide, i)));
      btn.addEventListener("click", () => show(i));
      thumbs.appendChild(btn);
      return btn;
    });

    function show(index) {
      current = Math.max(0, Math.min(slides.length - 1, index));
      const slide = slides[current] || { text: "", images: [] };
      count.textContent = `Slide ${current + 1}/${preview.totalSlides || slides.length}`;
      prev.disabled = current === 0;
      next.disabled = current >= slides.length - 1;
      thumbBtns.forEach((btn, i) => btn.classList.toggle("active", i === current));
      const activeThumb = thumbBtns[current];
      if (activeThumb) activeThumb.scrollIntoView({ block: "nearest", inline: "nearest" });

      stage.textContent = "";
      const lines = String(slide.text || "").split("\n");
      const titleIdx = lines.findIndex((l) => l.trim());
      const hasText = titleIdx >= 0;
      const images = slide.images || [];
      stage.classList.toggle("only-images", !hasText && images.length > 0);
      if (hasText) {
        const textBox = el("div", "slide-stage-text");
        textBox.appendChild(el("h3", "slide-stage-title", lines[titleIdx].trim()));
        const body = el("div", "slide-stage-body");
        for (const raw of lines.slice(titleIdx + 1)) {
          const line = raw.trim();
          if (!line) continue;
          const isBullet = /^[•·\-–*▪◦]\s*/.test(line);
          body.appendChild(el("div", isBullet ? "slide-bullet" : "slide-line",
            isBullet ? `• ${line.replace(/^[•·\-–*▪◦]\s*/, "")}` : line));
        }
        textBox.appendChild(body);
        stage.appendChild(textBox);
      }
      if (images.length) {
        const imgBox = el("div", `slide-stage-images count-${Math.min(images.length, 4)}`);
        for (const image of images) {
          const img = document.createElement("img");
          img.alt = `Ảnh trong slide ${current + 1}`;
          img.src = `data:${image.mime};base64,${image.dataBase64}`;
          imgBox.appendChild(img);
        }
        stage.appendChild(imgBox);
      }
      if (!hasText && !images.length) {
        stage.appendChild(el("div", "slide-stage-empty",
          "Slide này không có text hoặc ảnh trích xuất được."));
      }
    }

    prev.addEventListener("click", () => show(current - 1));
    next.addEventListener("click", () => show(current + 1));
    root.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") { event.preventDefault(); show(current - 1); }
      if (event.key === "ArrowRight") { event.preventDefault(); show(current + 1); }
    });

    root.append(bar, stage);
    if (slides.length > 1) root.appendChild(thumbs);
    const notes = [];
    if (preview.warning) notes.push(preview.warning);
    if (preview.truncatedSlides) notes.push(`Chỉ hiển thị ${slides.length} slide đầu trong tổng số ${preview.totalSlides} slide.`);
    if (preview.omittedImages) notes.push(`${preview.omittedImages} ảnh quá lớn hoặc vượt giới hạn hiển thị đã được bỏ qua; tải file gốc để xem đầy đủ.`);
    if (notes.length) root.appendChild(el("p", "slide-viewer-note", notes.join(" ")));
    show(0);
  }

  function showFallback(root, blobKey, bannerText, anchor) {
    fetchAction("getSlidePreview", { blobKey })
      .then((preview) => {
        if (!preview.slides || !preview.slides.length) {
          root.className = "slide-viewer-msg error";
          root.textContent = "File không có slide nào để hiển thị. Hãy tải file gốc về kiểm tra.";
          return;
        }
        renderViewer(root, preview, bannerText);
        // Cho phép thử render lại (ví dụ vừa cài LibreOffice xong).
        const retry = el("button", "slide-nav-btn slide-render-retry", "Thử render slide gốc");
        retry.type = "button";
        retry.addEventListener("click", () => { root.remove(); attach(anchor, true); });
        root.appendChild(retry);
      })
      .catch((error) => {
        root.className = "slide-viewer-msg error";
        root.textContent = "";
        root.appendChild(el("span", "", error.message || "Không xem được slide."));
        const retry = el("button", "slide-nav-btn", "Thử lại");
        retry.type = "button";
        retry.style.marginLeft = "10px";
        retry.addEventListener("click", () => { root.remove(); attach(anchor, true); });
        root.appendChild(retry);
      });
  }

  function pollRender(root, blobKey, anchor, retry, startedAt) {
    fetchAction("getSlideRender", { blobKey, retry: Boolean(retry) })
      .then((render) => {
        if (!root.isConnected) return; // modal đã đóng
        if (render.status === "ready" && render.images && render.images.length) {
          renderOriginalViewer(root, render);
          return;
        }
        if (render.status === "rendering") {
          root.className = "slide-viewer-msg slide-rendering";
          root.textContent = "";
          const progress = render.total
            ? ` (${Math.min(render.done || 0, render.total)}/${render.total} slide)` : "";
          root.appendChild(el("div", "",
            `Đang render slide gốc${render.engine ? ` bằng ${render.engine}` : ""}…${progress}`));
          root.appendChild(el("div", "slide-rendering-sub",
            "Lần đầu mở file sẽ lâu hơn một chút; các lần sau lấy từ bộ nhớ đệm."));
          if (render.total) {
            const track = el("div", "slide-render-progress");
            const fill = el("div", "slide-render-progress-fill");
            fill.style.width = `${Math.round(100 * Math.min(render.done || 0, render.total) / render.total)}%`;
            track.appendChild(fill);
            root.appendChild(track);
          }
          if (Date.now() - startedAt > 15 * 60 * 1000) {
            showFallback(root, blobKey,
              "Bản dựng lại — render slide gốc quá lâu nên đã dừng chờ. Bấm “Thử render slide gốc” để thử lại.", anchor);
            return;
          }
          setTimeout(() => { if (root.isConnected) pollRender(root, blobKey, anchor, false, startedAt); }, 1200);
          return;
        }
        // unavailable / error: hiện bản dựng lại, ghi rõ lý do.
        const banner = render.status === "error"
          ? `Bản dựng lại — render slide gốc thất bại: ${render.message || "lỗi không rõ"}. Cài PowerPoint hoặc LibreOffice rồi bấm “Thử render slide gốc”, hoặc tải file gốc về mở.`
          : (render.message || "Bản dựng lại — cài PowerPoint hoặc LibreOffice để xem slide gốc.");
        showFallback(root, blobKey, banner, anchor);
      })
      .catch((error) => {
        if (!root.isConnected) return;
        showFallback(root, blobKey,
          `Bản dựng lại — không gọi được bộ render slide gốc (${error.message || "lỗi không rõ"}).`, anchor);
      });
  }

  function attach(anchor, retry) {
    const container = anchor.parentElement;
    if (!container || container.querySelector(".slide-viewer, .slide-viewer-msg")) return;
    let blobKey = "";
    try { blobKey = decodeURIComponent(new URL(anchor.href).pathname.replace(/^\/files\//, "")); }
    catch { return; }
    if (!/\.pptx?$/i.test(blobKey)) return;
    const root = el("div", "slide-viewer-msg", "Đang render slide gốc…");
    container.insertBefore(root, anchor);
    pollRender(root, blobKey, anchor, retry, Date.now());
  }

  function scan() {
    document.querySelectorAll('a[href*="/files/"]').forEach((anchor) => {
      if (anchor.closest('.doc-chat-modal')) return; // chat tự hiện đúng slide nguồn
      if (/Tải file gốc/.test(anchor.textContent || "")
        && (/\.pptx?\b/i.test(anchor.textContent || "") || /\.pptx?($|[?#])/i.test(anchor.getAttribute("href") || ""))) {
        attach(anchor, false);
      }
    });
  }

  const observer = new MutationObserver(() => scan());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
