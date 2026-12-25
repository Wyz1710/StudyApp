/* Trình xem slide PPT/PPTX trong tab "File gốc".
   App chính chỉ hiện nút tải file gốc cho PPT/PPTX; script này gắn viewer
   slide (16:9, prev/next, thumbnail) lên trên nút tải đó. Dữ liệu lấy từ
   action getSlidePreview (server trích lại từ file gốc đã lưu, có cache),
   nên file upload từ bản cũ vẫn xem được. */
(function () {
  "use strict";

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  async function fetchPreview(blobKey) {
    const res = await fetch("/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "getSlidePreview", args: { blobKey } }),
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

  function renderViewer(root, preview) {
    const slides = preview.slides || [];
    let current = 0;
    root.textContent = "";
    root.classList.add("slide-viewer");
    root.tabIndex = 0;
    root.setAttribute("aria-label", `Xem slide ${preview.name || ""}`);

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

  function attach(anchor) {
    const container = anchor.parentElement;
    if (!container || container.querySelector(".slide-viewer, .slide-viewer-msg")) return;
    let blobKey = "";
    try { blobKey = decodeURIComponent(new URL(anchor.href).pathname.replace(/^\/files\//, "")); }
    catch { return; }
    if (!/\.pptx?$/i.test(blobKey)) return;
    const root = el("div", "slide-viewer-msg", "Đang tải bản xem slide…");
    container.insertBefore(root, anchor);
    fetchPreview(blobKey)
      .then((preview) => {
        if (!preview.slides || !preview.slides.length) {
          root.className = "slide-viewer-msg error";
          root.textContent = "File không có slide nào để hiển thị. Hãy tải file gốc về kiểm tra.";
          return;
        }
        renderViewer(root, preview);
      })
      .catch((error) => {
        root.className = "slide-viewer-msg error";
        root.textContent = "";
        root.appendChild(el("span", "", error.message || "Không xem được slide."));
        const retry = el("button", "slide-nav-btn", "Thử lại");
        retry.type = "button";
        retry.style.marginLeft = "10px";
        retry.addEventListener("click", () => { root.remove(); attach(anchor); });
        root.appendChild(retry);
      });
  }

  function scan() {
    document.querySelectorAll('a[href*="/files/"]').forEach((anchor) => {
      if (anchor.closest('.doc-chat-modal')) return; // chat tự hiện đúng slide nguồn
      if (/Tải file gốc/.test(anchor.textContent || "")
        && (/\.pptx?\b/i.test(anchor.textContent || "") || /\.pptx?($|[?#])/i.test(anchor.getAttribute("href") || ""))) {
        attach(anchor);
      }
    });
  }

  const observer = new MutationObserver(() => scan());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
