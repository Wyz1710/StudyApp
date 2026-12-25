/* Chat hỏi–đáp theo tài liệu đã upload.
   Gắn lên module Hỏi đáp hiện có: lịch sử nhiều cuộc trò chuyện theo môn,
   chọn phạm vi toàn môn/tuần/tài liệu, trích nguồn bấm mở đúng trang/slide.
   Dữ liệu và retrieval nằm ở server (actions listChats/getChat/sendChat...). */
(function () {
  "use strict";
  var lang = "vi";
  try { lang = localStorage.getItem("studyapp-lang") === "en" ? "en" : "vi"; } catch (e) {}
  var T = lang === "en" ? {
    title: "Chat with your materials", sub: "Answers use only the selected uploaded materials, with sources.",
    newChat: "+ New chat", scope: "Scope", whole: "Whole subject", weeks: "Weeks / chapters", files: "One material",
    external: "Expand beyond the materials", externalHint: "Off by default. Extra knowledge is labelled separately.",
    placeholder: "Ask about the uploaded materials… (Enter to send, Shift+Enter for a new line)",
    send: "Send", sending: "Searching materials and answering…", stop: "Stop waiting",
    empty: "Ask a question, or pick a suggestion below.", suggestions: "Suggestions",
    rename: "Rename", del: "Delete", sources: "Sources", openSource: "Open source",
    noThreads: "No conversations yet.", retry: "Retry", close: "Close", download: "Download original",
    page: "page", slide: "slide", untitled: "Conversation", confirmDelete: "Delete this conversation?",
    renamePrompt: "Conversation name", you: "You", assistant: "StudyApp",
    loadError: "Could not load chat.", materialText: "Extracted text"
  } : {
    title: "Chat theo tài liệu", sub: "Chỉ trả lời từ tài liệu đã upload trong phạm vi đã chọn, kèm trích nguồn.",
    newChat: "+ Cuộc trò chuyện mới", scope: "Phạm vi", whole: "Toàn môn", weeks: "Tuần / chương", files: "Một tài liệu",
    external: "Mở rộng ngoài tài liệu", externalHint: "Tắt mặc định. Kiến thức bổ sung sẽ tách mục riêng.",
    placeholder: "Hỏi về tài liệu đã upload… (Enter gửi, Shift+Enter xuống dòng)",
    send: "Gửi", sending: "Đang tìm trong tài liệu và trả lời…", stop: "Dừng chờ",
    empty: "Đặt câu hỏi, hoặc chọn gợi ý bên dưới.", suggestions: "Câu hỏi gợi ý",
    rename: "Đổi tên", del: "Xóa", sources: "Nguồn", openSource: "Mở nguồn",
    noThreads: "Chưa có cuộc trò chuyện nào.", retry: "Thử lại", close: "Đóng", download: "Tải file gốc",
    page: "trang", slide: "slide", untitled: "Cuộc trò chuyện", confirmDelete: "Xóa cuộc trò chuyện này?",
    renamePrompt: "Tên cuộc trò chuyện", you: "Anh", assistant: "StudyApp",
    loadError: "Không tải được chat.", materialText: "Text trích xuất"
  };

  var lastCourseId = null;
  var knownMaterials = {}; // id -> {id,courseId,weekId,name,kind}
  var lastMaterialId = null;
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var body = init && init.body;
      if (url.indexOf("/actions") >= 0 && typeof body === "string") {
        var parsed = JSON.parse(body);
        if (parsed && parsed.args && Number.isInteger(parsed.args.courseId)
            && ["listQa", "listMaterials", "dashboard"].indexOf(parsed.action) >= 0) {
          lastCourseId = parsed.args.courseId;
        }
        if (parsed && parsed.action === "getMaterial" && Number.isInteger(parsed.args.id)) {
          lastMaterialId = parsed.args.id;
        }
        var actionName = parsed && parsed.action;
        var actionCourseId = parsed && parsed.args && parsed.args.courseId;
        var promise = nativeFetch(input, init);
        if (actionName === "listMaterials" || actionName === "getMaterial") {
          promise.then(function (res) {
            return res.clone().json().catch(function () { return null; });
          }).then(function (data) {
            var d = data && data.data;
            if (!d) return;
            if (actionName === "listMaterials" && d.materials) {
              d.materials.forEach(function (m) {
                knownMaterials[m.id] = { id: m.id, courseId: actionCourseId,
                  weekId: m.weekId, name: m.name, kind: m.kind };
              });
            }
            if (actionName === "getMaterial" && d.id) {
              var prev = knownMaterials[d.id] || {};
              knownMaterials[d.id] = { id: d.id, courseId: prev.courseId || lastCourseId,
                weekId: prev.weekId == null ? null : prev.weekId, name: d.name, kind: d.kind };
              lastMaterialId = d.id;
            }
          }).catch(function () {});
        }
        return promise;
      }
    } catch (e) { /* không chặn request gốc */ }
    return nativeFetch(input, init);
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function api(action, args, signal) {
    return nativeFetch("/actions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: action, args: args || {} }), signal: signal
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || data.ok === false) throw new Error(data.message || ("HTTP " + res.status));
        return data.data;
      });
    });
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function renderMarkdown(text) {
    var lines = String(text || "").split("\n"), html = "", inList = false;
    function inline(s) {
      return esc(s)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\[(\d{1,2})\]/g, '<sup class="chat-cite">[$1]</sup>');
    }
    lines.forEach(function (line) {
      var t = line.trim();
      if (/^[-*•]\s+/.test(t)) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + inline(t.replace(/^[-*•]\s+/, "")) + "</li>";
        return;
      }
      if (inList) { html += "</ul>"; inList = false; }
      if (!t) return;
      if (/^#{1,3}\s+/.test(t)) html += "<h4>" + inline(t.replace(/^#{1,3}\s+/, "")) + "</h4>";
      else if (/^\d+[.)]\s+/.test(t)) html += "<p>" + inline(t) + "</p>";
      else html += "<p>" + inline(t) + "</p>";
    });
    if (inList) html += "</ul>";
    return html;
  }

  function mount(root, courseId) {
    if (root.dataset.chatMounted === String(courseId)) return;
    root.dataset.chatMounted = String(courseId);
    root.textContent = "";
    var state = {
      courseId: courseId, threads: [], weeks: [], materials: [], suggestions: [],
      threadId: null, messages: [], scopeType: "course", scopeId: null,
      allowExternal: false, busy: false, controller: null, lastQuestion: ""
    };

    var wrap = el("section", "doc-chat");
    var side = el("aside", "doc-chat-side");
    var main = el("div", "doc-chat-main");
    var head = el("div", "doc-chat-head");
    var titleBox = el("div");
    titleBox.append(el("h3", "", T.title), el("p", "", T.sub));
    var newBtn = el("button", "doc-chat-new", T.newChat); newBtn.type = "button";
    head.append(titleBox, newBtn);
    var threadList = el("div", "doc-chat-threads");
    side.append(head, threadList);

    var controls = el("div", "doc-chat-controls");
    var scopeLabel = el("label", "doc-chat-scope");
    scopeLabel.append(el("span", "", T.scope));
    var scopeSelect = document.createElement("select");
    scopeSelect.setAttribute("aria-label", T.scope);
    scopeLabel.appendChild(scopeSelect);
    var extLabel = el("label", "doc-chat-external");
    var extCheck = document.createElement("input"); extCheck.type = "checkbox";
    var extText = el("span"); extText.append(el("strong", "", T.external), el("small", "", T.externalHint));
    extLabel.append(extCheck, extText);
    controls.append(scopeLabel, extLabel);

    var suggestBox = el("div", "doc-chat-suggestions");
    var messagesBox = el("div", "doc-chat-messages");
    messagesBox.setAttribute("aria-live", "polite");
    var errorBox = el("div", "doc-chat-error"); errorBox.hidden = true;
    var composer = el("div", "doc-chat-composer");
    var input = document.createElement("textarea");
    input.rows = 2; input.placeholder = T.placeholder;
    input.setAttribute("aria-label", T.title);
    var sendBtn = el("button", "doc-chat-send", T.send); sendBtn.type = "button";
    composer.append(input, sendBtn);
    main.append(controls, suggestBox, messagesBox, errorBox, composer);
    wrap.append(side, main);
    root.appendChild(wrap);

    function setError(message, retryQuestion) {
      errorBox.textContent = "";
      if (!message) { errorBox.hidden = true; return; }
      errorBox.hidden = false;
      errorBox.appendChild(el("span", "", message));
      if (retryQuestion) {
        var retry = el("button", "doc-chat-retry", T.retry); retry.type = "button";
        retry.addEventListener("click", function () { send(retryQuestion, true); });
        errorBox.appendChild(retry);
      }
    }
    function scopeValue() {
      if (state.scopeType === "course") return "course";
      return state.scopeType + ":" + state.scopeId;
    }
    function renderScope() {
      scopeSelect.textContent = "";
      var whole = el("option", "", T.whole); whole.value = "course";
      scopeSelect.appendChild(whole);
      if (state.weeks.length) {
        var wg = document.createElement("optgroup"); wg.label = T.weeks;
        state.weeks.forEach(function (w) {
          var o = el("option", "", w.title); o.value = "week:" + w.id; wg.appendChild(o);
        });
        scopeSelect.appendChild(wg);
      }
      if (state.materials.length) {
        var mg = document.createElement("optgroup"); mg.label = T.files;
        state.materials.forEach(function (m) {
          var o = el("option", "", m.name); o.value = "material:" + m.id; mg.appendChild(o);
        });
        scopeSelect.appendChild(mg);
      }
      scopeSelect.value = scopeValue();
      if (scopeSelect.value !== scopeValue()) {
        state.scopeType = "course"; state.scopeId = null; scopeSelect.value = "course";
      }
      extCheck.checked = state.allowExternal;
    }
    function renderThreads() {
      threadList.textContent = "";
      if (!state.threads.length) {
        threadList.appendChild(el("p", "doc-chat-muted", T.noThreads));
        return;
      }
      state.threads.forEach(function (thread) {
        var item = el("div", "doc-chat-thread" + (thread.id === state.threadId ? " active" : ""));
        var open = el("button", "doc-chat-thread-open", thread.title || T.untitled);
        open.type = "button"; open.title = thread.title || "";
        open.addEventListener("click", function () { openThread(thread.id); });
        var rename = el("button", "doc-chat-icon", "✎"); rename.type = "button";
        rename.title = T.rename; rename.setAttribute("aria-label", T.rename);
        rename.addEventListener("click", function () {
          var next = window.prompt(T.renamePrompt, thread.title || "");
          if (!next || !next.trim()) return;
          api("renameChat", { courseId: state.courseId, threadId: thread.id, title: next.trim() })
            .then(loadThreads).catch(function (e) { setError(e.message); });
        });
        var del = el("button", "doc-chat-icon danger", "×"); del.type = "button";
        del.title = T.del; del.setAttribute("aria-label", T.del);
        del.addEventListener("click", function () {
          if (!window.confirm(T.confirmDelete)) return;
          api("deleteChat", { courseId: state.courseId, threadId: thread.id })
            .then(function () {
              if (state.threadId === thread.id) { state.threadId = null; state.messages = []; }
              return loadThreads(true);
            }).catch(function (e) { setError(e.message); });
        });
        item.append(open, rename, del);
        threadList.appendChild(item);
      });
    }
    function renderSuggestions() {
      suggestBox.textContent = "";
      if (state.messages.length || !state.suggestions.length) { suggestBox.hidden = true; return; }
      suggestBox.hidden = false;
      suggestBox.appendChild(el("span", "doc-chat-muted", T.suggestions));
      state.suggestions.forEach(function (q) {
        var chip = el("button", "doc-chat-chip", q); chip.type = "button";
        chip.addEventListener("click", function () { input.value = q; input.focus(); });
        suggestBox.appendChild(chip);
      });
    }
    function sourceButton(source) {
      var label = "[" + (source.index || "") + "] " + (source.source || source.materialName || T.openSource);
      var btn = el("button", "doc-chat-source", label);
      btn.type = "button"; btn.title = source.excerpt || T.openSource;
      btn.addEventListener("click", function () { openSource(source); });
      return btn;
    }
    function renderMessages(pendingText) {
      messagesBox.textContent = "";
      if (!state.messages.length && !pendingText) {
        messagesBox.appendChild(el("div", "doc-chat-empty", T.empty));
      }
      state.messages.forEach(function (m) {
        var row = el("article", "doc-chat-msg " + m.role);
        row.appendChild(el("div", "doc-chat-role", m.role === "user" ? T.you : T.assistant));
        var body = el("div", "doc-chat-body");
        body.innerHTML = renderMarkdown(m.content);
        row.appendChild(body);
        if (m.sources && m.sources.length) {
          var box = el("div", "doc-chat-sources");
          box.appendChild(el("span", "doc-chat-muted", T.sources + ":"));
          m.sources.forEach(function (s) { box.appendChild(sourceButton(s)); });
          row.appendChild(box);
        }
        if (m.providerLabel) row.appendChild(el("div", "doc-chat-provider", m.providerLabel));
        messagesBox.appendChild(row);
      });
      if (pendingText) {
        var row2 = el("article", "doc-chat-msg assistant pending");
        row2.appendChild(el("div", "doc-chat-role", T.assistant));
        var body2 = el("div", "doc-chat-body");
        body2.innerHTML = '<span class="doc-chat-dots"><i></i><i></i><i></i></span> ' + esc(pendingText);
        row2.appendChild(body2);
        messagesBox.appendChild(row2);
      }
      messagesBox.scrollTop = messagesBox.scrollHeight;
      renderSuggestions();
    }
    function openSource(source) {
      if (!source.materialId) return;
      var overlay = el("div", "doc-chat-modal-backdrop");
      var modal = el("div", "doc-chat-modal");
      var mHead = el("div", "doc-chat-modal-head");
      var pageLabel = (source.kind === "ppt" || source.kind === "pptx" ? T.slide : T.page) + " " + (source.page || 1);
      mHead.appendChild(el("strong", "", (source.materialName || "") + " · " + pageLabel));
      var close = el("button", "doc-chat-icon", "×"); close.type = "button";
      close.setAttribute("aria-label", T.close);
      close.addEventListener("click", function () { overlay.remove(); });
      overlay.addEventListener("click", function (e) { if (e.target === overlay) overlay.remove(); });
      mHead.appendChild(close);
      var content = el("div", "doc-chat-modal-body", "…");
      modal.append(mHead, content);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);

      function showText(pages, fileUrl) {
        content.textContent = "";
        var text = (pages && pages[(source.page || 1) - 1]) || source.excerpt || "";
        content.appendChild(el("h4", "", T.materialText + " · " + pageLabel));
        content.appendChild(el("pre", "doc-chat-page-text", text));
        if (fileUrl) {
          var a = el("a", "doc-chat-download", T.download);
          a.href = fileUrl; a.download = source.materialName || "";
          content.appendChild(a);
        }
      }
      if (source.kind === "ppt" || source.kind === "pptx") {
        // Ưu tiên ảnh slide gốc đã render (PowerPoint/LibreOffice); chưa có
        // thì chờ render một lúc, vẫn không được mới hiện bản dựng lại.
        var showOriginal = function (render, mat) {
          var idx = (source.page || 1) - 1;
          if (!render || render.status !== "ready" || !render.images || !render.images[idx]) return false;
          content.textContent = "";
          var img = document.createElement("img");
          img.className = "doc-chat-slide-original";
          img.alt = pageLabel + " (bản gốc)";
          img.src = render.images[idx];
          content.appendChild(img);
          if (mat && mat.fileUrl) {
            var a = el("a", "doc-chat-download", T.download);
            a.href = mat.fileUrl; a.download = source.materialName || "";
            content.appendChild(a);
          }
          return true;
        };
        var waitRender = function (attempt) {
          return api("getSlideRender", { id: source.materialId }).then(function (render) {
            if (render && render.status === "rendering" && attempt < 40 && overlay.isConnected) {
              content.textContent = "Đang render slide gốc…"
                + (render.total ? " (" + Math.min(render.done || 0, render.total) + "/" + render.total + ")" : "");
              return new Promise(function (resolve) { setTimeout(resolve, 1200); })
                .then(function () { return waitRender(attempt + 1); });
            }
            return render;
          }).catch(function () { return null; });
        };
        Promise.all([
          waitRender(0),
          api("getMaterial", { id: source.materialId }).catch(function () { return null; })
        ]).then(function (res) {
          if (showOriginal(res[0], res[1])) return null;
          return Promise.all([
            api("getSlidePreview", { id: source.materialId }),
            Promise.resolve(res[1])
          ]);
        }).then(function (res) {
          if (!res) return;
          var preview = res[0], mat = res[1];
          var slide = preview.slides && preview.slides[(source.page || 1) - 1];
          if (!slide) { showText(mat && mat.pages, mat && mat.fileUrl); return; }
          content.textContent = "";
          var stage = el("div", "doc-chat-slide");
          var lines = String(slide.text || "").split("\n").filter(Boolean);
          if (lines[0]) stage.appendChild(el("h4", "", lines[0]));
          lines.slice(1).forEach(function (line) { stage.appendChild(el("p", "", line)); });
          (slide.images || []).forEach(function (img) {
            var image = document.createElement("img");
            image.alt = ""; image.src = "data:" + img.mime + ";base64," + img.dataBase64;
            stage.appendChild(image);
          });
          content.appendChild(stage);
          if (mat && mat.fileUrl) {
            var a = el("a", "doc-chat-download", T.download);
            a.href = mat.fileUrl; a.download = source.materialName || "";
            content.appendChild(a);
          }
        }).catch(function () {
          api("getMaterial", { id: source.materialId })
            .then(function (mat) { showText(mat.pages, mat.fileUrl); })
            .catch(function (e) { content.textContent = e.message; });
        });
      } else {
        api("getMaterial", { id: source.materialId })
          .then(function (mat) { showText(mat.pages, mat.fileUrl); })
          .catch(function (e) { content.textContent = e.message; });
      }
    }
    function applyThread(thread, messages) {
      state.threadId = thread ? thread.id : null;
      state.messages = messages || [];
      if (thread) {
        state.scopeType = thread.scopeType || "course";
        state.scopeId = thread.scopeId == null ? null : thread.scopeId;
        state.allowExternal = Boolean(thread.allowExternal);
      }
      renderScope(); renderThreads(); renderMessages();
    }
    function openThread(id) {
      setError("");
      return api("getChat", { courseId: state.courseId, threadId: id })
        .then(function (data) { applyThread(data.thread, data.messages); })
        .catch(function (e) { setError(e.message); });
    }
    function loadThreads(keepSelection) {
      return api("listChats", { courseId: state.courseId }).then(function (data) {
        state.threads = data.threads || [];
        state.weeks = data.weeks || [];
        state.materials = data.materials || [];
        state.suggestions = data.suggestions || [];
        renderScope(); renderThreads(); renderSuggestions();
        if (!keepSelection && state.threads.length && state.threadId == null) {
          return openThread(state.threads[0].id);
        }
        if (keepSelection && state.threadId == null) renderMessages();
      }).catch(function (e) { setError(T.loadError + " " + e.message); });
    }
    function send(question, isRetry) {
      question = String(question || "").trim();
      if (question.length < 2 || state.busy) return;
      state.busy = true; state.lastQuestion = question;
      setError("");
      if (!isRetry) {
        state.messages.push({ role: "user", content: question, sources: [] });
        input.value = "";
      }
      renderMessages(T.sending);
      sendBtn.textContent = T.stop;
      state.controller = window.AbortController ? new AbortController() : null;
      api("sendChat", {
        courseId: state.courseId, threadId: state.threadId, question: question,
        scopeType: state.scopeType, scopeId: state.scopeId,
        allowExternal: state.allowExternal, uiLanguage: lang
      }, state.controller && state.controller.signal).then(function (data) {
        state.threadId = data.thread.id;
        // Thay bản optimistic bằng bản server đã lưu.
        if (!isRetry && state.messages.length && state.messages[state.messages.length - 1].role === "user") {
          state.messages[state.messages.length - 1] = data.userMessage;
        } else if (isRetry && !state.messages.some(function (m) { return m.id === data.userMessage.id; })) {
          state.messages.push(data.userMessage);
        }
        state.messages.push(data.message);
        return loadThreads(true).then(function () { renderMessages(); });
      }).catch(function (e) {
        if (e && e.name === "AbortError") setError(lang === "en" ? "Stopped waiting. The answer may still finish on the server." : "Đã dừng chờ. Máy chủ có thể vẫn đang xử lý câu trả lời.");
        else setError(e.message || String(e), question);
        renderMessages();
      }).finally(function () {
        state.busy = false; state.controller = null; sendBtn.textContent = T.send;
        input.focus();
      });
    }

    newBtn.addEventListener("click", function () {
      state.threadId = null; state.messages = [];
      state.scopeType = "course"; state.scopeId = null; state.allowExternal = false;
      setError(""); renderScope(); renderThreads(); renderMessages(); input.focus();
    });
    scopeSelect.addEventListener("change", function () {
      var v = scopeSelect.value;
      if (v === "course") { state.scopeType = "course"; state.scopeId = null; }
      else {
        var parts = v.split(":");
        state.scopeType = parts[0]; state.scopeId = Number(parts[1]);
      }
    });
    extCheck.addEventListener("change", function () { state.allowExternal = extCheck.checked; });
    sendBtn.addEventListener("click", function () {
      if (state.busy && state.controller) state.controller.abort();
      else send(input.value, false);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault(); send(input.value, false);
      }
    });
    renderScope(); renderMessages();
    loadThreads(false);
  }


  /* ---------- Chat ngay trong trình xem tài liệu ---------- */
  var viewerStates = {}; // materialId -> state (giữ lịch sử khi đóng/mở lại)

  function currentViewerPage(modal) {
    var slideCount = modal.querySelector(".slide-count");
    if (slideCount) {
      var sm = (slideCount.textContent || "").match(/(\d+)\s*\//);
      if (sm) return Number(sm[1]);
    }
    var text = modal.innerText || "";
    var pm = text.match(/(?:Trang|Page)\s+(\d+)\s*\/\s*\d+/);
    if (pm) return Number(pm[1]);
    // Tab text: trang có nhãn gần đỉnh vùng cuộn nhất.
    var labels = modal.querySelectorAll(".mono-label");
    var best = 1, bestTop = Infinity;
    labels.forEach(function (label) {
      var m = (label.textContent || "").match(/(\d+)/);
      if (!m) return;
      var top = Math.abs(label.getBoundingClientRect().top - 180);
      if (top < bestTop) { bestTop = top; best = Number(m[1]); }
    });
    return best;
  }

  function jumpViewerToPage(modal, material, page) {
    var tabs = [...modal.querySelectorAll('[role="tab"]')];
    var fileTab = tabs.find(function (t) { return /File gốc|Original/.test(t.textContent || ""); });
    var textTab = tabs.find(function (t) { return /Text trích xuất|Extracted/.test(t.textContent || ""); });
    function highlightTextPage() {
      var labels = [...modal.querySelectorAll(".mono-label")];
      var label = labels.find(function (l) {
        return new RegExp("(?:Trang|Page)\\s+" + page + "\\b").test(l.textContent || "");
      });
      if (label) {
        label.scrollIntoView({ block: "start", behavior: "smooth" });
        var box = label.parentElement;
        if (box) {
          box.classList.add("doc-chat-page-flash");
          setTimeout(function () { box.classList.remove("doc-chat-page-flash"); }, 1800);
        }
        return true;
      }
      return false;
    }
    if ((material.kind === "ppt" || material.kind === "pptx") && fileTab) {
      fileTab.click();
      setTimeout(function () {
        var thumb = modal.querySelector('.slide-thumb[aria-label="Mở slide ' + page + '"]')
          || modal.querySelectorAll(".slide-thumb")[page - 1];
        if (thumb) thumb.click();
        else if (textTab) { textTab.click(); setTimeout(highlightTextPage, 250); }
      }, 350);
      return;
    }
    if (material.kind === "pdf" && fileTab) {
      fileTab.click();
      setTimeout(function () {
        var guard = 0;
        (function step() {
          var m = (modal.innerText || "").match(/(?:Trang|Page)\s+(\d+)\s*\/\s*\d+/);
          var cur = m ? Number(m[1]) : page;
          if (cur === page || guard++ > 60) return;
          var btns = [...modal.querySelectorAll("button")];
          var btn = btns.find(function (b) {
            return cur < page
              ? /Trang sau|Next page/.test(b.getAttribute("aria-label") || b.textContent || "")
              : /Trang trước|Previous page/.test(b.getAttribute("aria-label") || b.textContent || "");
          });
          if (!btn) { if (textTab) { textTab.click(); setTimeout(highlightTextPage, 250); } return; }
          btn.click();
          setTimeout(step, 220);
        })();
      }, 450);
      return;
    }
    if (textTab) { textTab.click(); setTimeout(highlightTextPage, 250); }
  }

  function mountViewerChat(modal, material) {
    var inner = modal.firstElementChild;
    if (!inner || inner.querySelector(".doc-viewer-chat")) return;
    var courseId = material.courseId || lastCourseId;
    if (!courseId) return;
    var isSlide = material.kind === "ppt" || material.kind === "pptx";
    var pageWord = isSlide ? T.slide : T.page;
    var state = viewerStates[material.id] || {
      threadId: null, messages: [], scopeType: "material", scopeId: material.id,
      allowExternal: false, busy: false, loaded: false
    };
    viewerStates[material.id] = state;

    var panel = el("aside", "doc-viewer-chat");
    panel.setAttribute("aria-label", T.title);
    var head = el("div", "doc-viewer-chat-head");
    var back = el("button", "doc-viewer-back", "← " + (lang === "en" ? "Material" : "Tài liệu"));
    back.type = "button";
    var headTitle = el("div", "doc-viewer-chat-title");
    headTitle.append(el("strong", "", lang === "en" ? "Ask this material" : "Hỏi tài liệu này"),
      el("small", "doc-viewer-page-now", ""));
    var newBtn = el("button", "doc-chat-icon", "＋"); newBtn.type = "button";
    newBtn.title = T.newChat;
    var delBtn = el("button", "doc-chat-icon danger", "×"); delBtn.type = "button";
    delBtn.title = T.del;
    head.append(back, headTitle, newBtn, delBtn);

    var controls = el("div", "doc-viewer-controls");
    var scopeSelect = document.createElement("select");
    scopeSelect.setAttribute("aria-label", T.scope);
    var optMat = el("option", "", lang === "en" ? "This material" : "Tài liệu này");
    optMat.value = "material:" + material.id;
    scopeSelect.appendChild(optMat);
    if (material.weekId != null) {
      var optWeek = el("option", "", lang === "en" ? "This week" : "Tuần này");
      optWeek.value = "week:" + material.weekId;
      scopeSelect.appendChild(optWeek);
    }
    var optCourse = el("option", "", T.whole); optCourse.value = "course";
    scopeSelect.appendChild(optCourse);
    var extLabel = el("label", "doc-viewer-external");
    var extCheck = document.createElement("input"); extCheck.type = "checkbox";
    extLabel.append(extCheck, el("span", "", T.external));
    controls.append(scopeSelect, extLabel);

    var suggest = el("div", "doc-chat-suggestions");
    [
      (lang === "en" ? "Explain this " : "Giải thích ") + pageWord + (lang === "en" ? "" : " này"),
      lang === "en" ? "Summarize this material" : "Tóm tắt tài liệu này",
      lang === "en" ? "What are the key points to remember?" : "Ý chính cần nhớ là gì?"
    ].forEach(function (q) {
      var chip = el("button", "doc-chat-chip", q); chip.type = "button";
      chip.addEventListener("click", function () { input.value = q; input.focus(); });
      suggest.appendChild(chip);
    });

    var messagesBox = el("div", "doc-chat-messages doc-viewer-messages");
    var errorBox = el("div", "doc-chat-error"); errorBox.hidden = true;
    var composer = el("div", "doc-chat-composer");
    var input = document.createElement("textarea");
    input.rows = 2;
    input.placeholder = lang === "en"
      ? "Ask about this material… (Enter to send)"
      : "Hỏi về tài liệu đang xem… (Enter gửi)";
    var sendBtn = el("button", "doc-chat-send", T.send); sendBtn.type = "button";
    composer.append(input, sendBtn);
    panel.append(head, controls, suggest, messagesBox, errorBox, composer);
    inner.appendChild(panel);
    inner.classList.add("doc-viewer-with-chat");
    inner.scrollTop = 0;

    var pageNow = headTitle.querySelector(".doc-viewer-page-now");
    function refreshPage() {
      pageNow.textContent = (lang === "en" ? "Viewing " : "Đang xem ")
        + pageWord + " " + currentViewerPage(modal) + " · " + material.name;
    }
    refreshPage();
    var pageTimer = setInterval(function () {
      if (!document.body.contains(panel)) { clearInterval(pageTimer); return; }
      refreshPage();
    }, 900);

    function setError(message, retryQuestion) {
      errorBox.textContent = "";
      if (!message) { errorBox.hidden = true; return; }
      errorBox.hidden = false;
      errorBox.appendChild(el("span", "", message));
      if (retryQuestion) {
        var retry = el("button", "doc-chat-retry", T.retry); retry.type = "button";
        retry.addEventListener("click", function () { send(retryQuestion, true); });
        errorBox.appendChild(retry);
      }
    }
    function render(pending) {
      messagesBox.textContent = "";
      if (!state.messages.length && !pending) {
        messagesBox.appendChild(el("div", "doc-chat-empty",
          lang === "en" ? "Ask about the page/slide you are viewing."
            : "Hỏi về trang/slide đang xem, ví dụ “slide này nói gì?”"));
      }
      state.messages.forEach(function (m) {
        var row = el("article", "doc-chat-msg " + m.role);
        row.appendChild(el("div", "doc-chat-role", m.role === "user" ? T.you : T.assistant));
        var body = el("div", "doc-chat-body");
        body.innerHTML = renderMarkdown(m.content);
        row.appendChild(body);
        if (m.sources && m.sources.length) {
          var box = el("div", "doc-chat-sources");
          box.appendChild(el("span", "doc-chat-muted", T.sources + ":"));
          m.sources.forEach(function (s) {
            var btn = el("button", "doc-chat-source",
              "[" + (s.index || "") + "] " + (s.source || s.materialName || ""));
            btn.type = "button"; btn.title = s.excerpt || "";
            btn.addEventListener("click", function () {
              if (s.materialId === material.id && s.page) jumpViewerToPage(modal, material, s.page);
              else if (s.materialId) {
                api("getMaterial", { id: s.materialId }).then(function (mat) {
                  window.alert((s.source || mat.name) + "\n\n" + (s.excerpt || ""));
                }).catch(function () { window.alert(s.excerpt || s.source || ""); });
              }
            });
            box.appendChild(btn);
          });
          row.appendChild(box);
        }
        messagesBox.appendChild(row);
      });
      if (pending) {
        var row2 = el("article", "doc-chat-msg assistant pending");
        row2.appendChild(el("div", "doc-chat-role", T.assistant));
        var body2 = el("div", "doc-chat-body");
        body2.innerHTML = '<span class="doc-chat-dots"><i></i><i></i><i></i></span> ' + esc(T.sending);
        row2.appendChild(body2);
        messagesBox.appendChild(row2);
      }
      messagesBox.scrollTop = messagesBox.scrollHeight;
    }
    function loadHistory() {
      if (state.loaded) { render(); return; }
      api("listChats", { courseId: courseId }).then(function (data) {
        var mine = (data.threads || []).filter(function (t) {
          return t.materialId === material.id
            || (t.scopeType === "material" && t.scopeId === material.id);
        });
        if (!mine.length) { state.loaded = true; render(); return; }
        return api("getChat", { courseId: courseId, threadId: mine[0].id }).then(function (chat) {
          state.threadId = chat.thread.id;
          state.messages = chat.messages || [];
          state.loaded = true;
          render();
        });
      }).catch(function (e) { setError(e.message); render(); });
    }
    function send(question, isRetry) {
      question = String(question || "").trim();
      if (question.length < 2 || state.busy) return;
      state.busy = true; setError("");
      if (!isRetry) { state.messages.push({ role: "user", content: question, sources: [] }); input.value = ""; }
      render(true);
      sendBtn.disabled = true;
      api("sendChat", {
        courseId: courseId, threadId: state.threadId, question: question,
        scopeType: state.scopeType, scopeId: state.scopeId,
        allowExternal: state.allowExternal, uiLanguage: lang,
        materialId: material.id, currentPage: currentViewerPage(modal)
      }).then(function (data) {
        state.threadId = data.thread.id; state.loaded = true;
        if (!isRetry && state.messages.length
            && state.messages[state.messages.length - 1].role === "user") {
          state.messages[state.messages.length - 1] = data.userMessage;
        } else if (isRetry && !state.messages.some(function (m) { return m.id === data.userMessage.id; })) {
          state.messages.push(data.userMessage);
        }
        state.messages.push(data.message);
        render();
      }).catch(function (e) {
        setError(e.message || String(e), question);
        render();
      }).finally(function () {
        state.busy = false; sendBtn.disabled = false; input.focus();
      });
    }
    back.addEventListener("click", function () {
      inner.classList.remove("doc-viewer-with-chat");
      panel.remove();
      var toggle = inner.querySelector(".doc-viewer-chat-toggle");
      if (toggle) toggle.focus();
    });
    newBtn.addEventListener("click", function () {
      state.threadId = null; state.messages = []; state.loaded = true;
      setError(""); render(); input.focus();
    });
    delBtn.addEventListener("click", function () {
      if (!state.threadId) { state.messages = []; render(); return; }
      if (!window.confirm(T.confirmDelete)) return;
      api("deleteChat", { courseId: courseId, threadId: state.threadId }).then(function () {
        state.threadId = null; state.messages = []; render();
      }).catch(function (e) { setError(e.message); });
    });
    scopeSelect.addEventListener("change", function () {
      var v = scopeSelect.value;
      if (v === "course") { state.scopeType = "course"; state.scopeId = null; }
      else { var parts = v.split(":"); state.scopeType = parts[0]; state.scopeId = Number(parts[1]); }
    });
    extCheck.addEventListener("change", function () { state.allowExternal = extCheck.checked; });
    sendBtn.addEventListener("click", function () { send(input.value, false); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault(); send(input.value, false);
      }
    });
    scopeSelect.value = state.scopeType === "course" ? "course" : state.scopeType + ":" + state.scopeId;
    extCheck.checked = state.allowExternal;
    loadHistory();
    setTimeout(function () { input.focus(); }, 80);
  }

  function scanViewer() {
    document.querySelectorAll('[role="dialog"]').forEach(function (modal) {
      var tabs = [...modal.querySelectorAll('[role="tab"]')];
      var isMaterial = tabs.some(function (t) { return /Text trích xuất|Extracted text/.test(t.textContent || ""); })
        && tabs.some(function (t) { return /File gốc|Original file/.test(t.textContent || ""); });
      if (!isMaterial) return;
      var title = modal.querySelector("h2");
      var name = title ? title.textContent.trim() : "";
      var material = Object.values(knownMaterials).find(function (m) { return m.name === name; })
        || knownMaterials[lastMaterialId];
      if (!material || !material.id) return;
      if (!material.courseId) material.courseId = lastCourseId;
      var tabBar = tabs[0].parentElement;
      if (!tabBar || tabBar.querySelector(".doc-viewer-chat-toggle")) return;
      var toggle = el("button", "doc-viewer-chat-toggle",
        "💬 " + (lang === "en" ? "Ask this material" : "Hỏi tài liệu này"));
      toggle.type = "button";
      toggle.addEventListener("click", function () {
        var inner = modal.firstElementChild;
        var existing = inner && inner.querySelector(".doc-viewer-chat");
        if (existing) {
          inner.classList.remove("doc-viewer-with-chat");
          existing.remove();
        } else {
          mountViewerChat(modal, material);
        }
      });
      tabBar.appendChild(toggle);
    });
  }

  function scan() {
    scanViewer();
    var textarea = document.querySelector('textarea[aria-label="Câu hỏi"]');
    if (!textarea || lastCourseId == null) return;
    var root = textarea.closest(".space-y-4") || textarea.parentElement;
    if (!root) return;
    if (root.dataset.chatMounted === String(lastCourseId) && root.querySelector(".doc-chat")) return;
    mount(root, lastCourseId);
  }
  var observer = new MutationObserver(function () { scan(); });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", scan);
  scan();
})();
