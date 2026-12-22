// Panel provider AI bổ sung trong Cài đặt AI: Ưu tiên tốc độ, provider
// free/trial/custom (Groq, OpenRouter, Cloudflare, Cerebras, Claude, Custom),
// thứ tự dự phòng. Key chỉ gửi tới server local của app, hiện dạng che.
(function () {
  async function call(action, args = {}) {
    const res = await fetch("/actions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.message || `Lỗi HTTP ${res.status}`);
    return data.data;
  }
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const LABELS = { gemini: "Gemini", builtin: "Ollama (local)" };

  async function render(host) {
    const st = await call("getAiSettings");
    host.replaceChildren();
    host.append(el("h2", "", "Provider AI & tốc độ"));
    host.append(el("p", "sa-p-note",
      "Thêm provider free để dự phòng khi Gemini hết quota. Key lưu riêng trên máy này, hiện dạng che, không nằm trong backup."));

    // Ưu tiên tốc độ
    const speed = el("label", "sa-speed");
    const speedBox = document.createElement("input");
    speedBox.type = "checkbox";
    speedBox.checked = Boolean(st.speedPriority);
    const speedText = el("span");
    speedText.append(el("strong", "", "Ưu tiên tốc độ (khuyên bật)"),
      el("span", "", "Gemini dùng Flash-Lite cho mọi việc (quota Flash free rất thấp, hết sau vài lần tạo); provider khác dùng model nhanh cho flashcard/quiz/mindmap/bài tập/hỏi đáp. Tắt: dùng đúng model đã chọn, tóm tắt/luyện thi giữ model chính."));
    speed.append(speedBox, speedText);
    speedBox.onchange = async () => {
      speedBox.disabled = true;
      try { await call("saveProviderSettings", { speedPriority: speedBox.checked }); }
      catch { speedBox.checked = !speedBox.checked; }
      speedBox.disabled = false;
    };
    host.append(speed);

    // Từng provider
    for (const p of st.providers) {
      const card = el("details", "sa-p-card");
      if (st.provider === p.id || p.status.state === "error") card.open = true;
      const summary = el("summary");
      const state = el("span", "sa-p-state", p.status.label);
      state.dataset.state = p.status.state;
      summary.append(el("span", "", p.label), state,
        el("span", "", p.status.keyHint ? `${p.model} ${p.status.keyHint}` : p.model));
      card.append(summary);
      const body = el("div", "sa-p-body");
      body.append(el("p", "sa-p-limits", p.limits));
      if (p.status.lastTest) {
        body.append(el("p", "sa-p-limits",
          `Kiểm tra gần nhất: ${p.status.lastTest.ok ? "OK" : "lỗi"} — ${p.status.lastTest.message}`));
      }
      const keyLabel = el("label", "", p.status.hasKey ? "Key đang lưu (dán key mới để thay)" : "API key");
      const keyInput = document.createElement("input");
      keyInput.type = "password";
      keyInput.autocomplete = "off";
      keyInput.placeholder = p.status.keyHint ? `Đã lưu ${p.status.keyHint}` : "Dán API key của bạn";
      keyLabel.append(keyInput);
      body.append(keyLabel);

      let accountInput = null;
      if (p.needsAccountId) {
        const l = el("label", "", "Account ID");
        accountInput = document.createElement("input");
        accountInput.value = p.accountId || "";
        accountInput.placeholder = "Account ID Cloudflare";
        l.append(accountInput); body.append(l);
      }
      let baseInput = null;
      if (p.needsBaseUrl) {
        const l = el("label", "", "Base URL (OpenAI-compatible)");
        baseInput = document.createElement("input");
        baseInput.value = p.baseUrl || "";
        baseInput.placeholder = "https://…/v1";
        l.append(baseInput); body.append(l);
      }
      const modelLabel = el("label", "", "Model");
      let modelInput;
      if (p.models.length) {
        modelInput = document.createElement("select");
        for (const m of [...new Set([p.model, ...p.models])]) {
          const opt = el("option", "", m === p.fastModel ? `${m} (nhanh)` : m);
          opt.value = m;
          modelInput.append(opt);
        }
        modelInput.value = p.model;
      } else {
        modelInput = document.createElement("input");
        modelInput.value = p.model || "";
        modelInput.placeholder = "Tên model";
      }
      modelLabel.append(modelInput);
      body.append(modelLabel);

      const msg = el("p", "sa-p-msg", "");
      const row = el("div", "sa-p-row");
      const collect = () => ({
        apiKey: keyInput.value.trim() || undefined,
        model: modelInput.value.trim(),
        accountId: accountInput ? accountInput.value.trim() : undefined,
        baseUrl: baseInput ? baseInput.value.trim() : undefined,
      });
      const saveBtn = el("button", "sa-p-btn sa-p-btn-main", "Lưu & kiểm tra");
      saveBtn.onclick = async () => {
        saveBtn.disabled = true; msg.textContent = "Đang lưu và kiểm tra kết nối…";
        try {
          const out = await call("saveProviderSettings",
            { providers: { [p.id]: collect() }, testProvider: p.id });
          msg.textContent = out.message;
          await render(host);
        } catch (e) { msg.textContent = e.message; saveBtn.disabled = false; }
      };
      const mainBtn = el("button", "sa-p-btn",
        st.provider === p.id ? "Đang là provider chính" : "Đặt làm provider chính");
      mainBtn.disabled = st.provider === p.id;
      mainBtn.onclick = async () => {
        mainBtn.disabled = true;
        try {
          const out = await call("saveProviderSettings",
            { providers: { [p.id]: collect() }, provider: p.id });
          msg.textContent = out.message;
          await render(host);
        } catch (e) { msg.textContent = e.message; mainBtn.disabled = false; }
      };
      row.append(saveBtn, mainBtn);
      if (p.keyUrl) {
        const link = el("a", "sa-p-btn", "Lấy key");
        link.href = p.keyUrl; link.target = "_blank"; link.rel = "noopener";
        row.append(link);
      }
      if (p.status.hasKey) {
        const delBtn = el("button", "sa-p-btn", "Xóa key");
        delBtn.onclick = async () => {
          await call("saveProviderSettings", { providers: { [p.id]: { apiKey: null } } });
          await render(host);
        };
        row.append(delBtn);
      }
      body.append(row, msg);
      card.append(body);
      host.append(card);
    }

    // Thứ tự dự phòng
    const order = el("div", "sa-order");
    order.append(el("strong", "", "Thứ tự dự phòng khi provider chính lỗi/hết quota"));
    order.append(el("p", "sa-p-limits",
      "App tự chuyển xuống provider tiếp theo đã cấu hình và ghi rõ provider/model thực tế đã tạo nội dung."));
    const list = el("ol");
    const ids = [...st.fallbackOrder];
    const labelOf = (id) => LABELS[id]
      || st.providers.find((x) => x.id === id)?.label || id;
    ids.forEach((id, i) => {
      const li = el("li", "", labelOf(id) + (id === st.provider ? " (chính)" : ""));
      const up = el("button", "", "↑");
      up.disabled = i === 0;
      up.onclick = async () => {
        [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
        await call("saveProviderSettings", { fallbackOrder: ids });
        await render(host);
      };
      const down = el("button", "", "↓");
      down.disabled = i === ids.length - 1;
      down.onclick = async () => {
        [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]];
        await call("saveProviderSettings", { fallbackOrder: ids });
        await render(host);
      };
      li.append(up, down);
      list.append(li);
    });
    order.append(list);
    host.append(order);
  }

  function mount() {
    const heading = [...document.querySelectorAll("h1")]
      .find((h) => h.textContent.trim() === "Cài đặt AI");
    if (!heading || document.querySelector(".sa-providers")) return;
    const host = el("section", "sa-providers");
    const container = heading.closest("main") || heading.parentElement?.parentElement || document.body;
    container.append(host);
    render(host).catch(() => host.remove());
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
