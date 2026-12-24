// Lớp giao diện trang chủ: các phần tử tương tác thật (rèm, sao, đường chân trời, dây đèn/
// decor/xoắn vở/núm volume) gắn lên DOM hiện có, giữ nguyên logic app + nhạc.
(function () {
  "use strict";
  var PALETTE = ["#2f5d8a", "#8c3b2e", "#3f7a52", "#b07a2a", "#7a4a8a", "#315c5c",
    "#96425e", "#546e8a", "#a85a2a", "#2a7a7a", "#6b4a8a", "#8a6a2a"];
  var lang = "vi";
  try { lang = localStorage.getItem("studyapp-lang") === "en" ? "en" : "vi"; } catch (e) {}

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function svg(w, h, inner) {
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h +
      '" aria-hidden="true">' + inner + "</svg>";
  }
  var DECOR = {
    stack: svg(150, 74, '<rect x="2" y="52" width="146" height="20" rx="2" fill="#7a4a8a"/>' +
      '<rect x="10" y="28" width="130" height="20" rx="2" fill="#3f7a52"/>' +
      '<rect x="18" y="4" width="114" height="20" rx="2" fill="#8c3b2e"/>' +
      '<rect x="12" y="52" width="8" height="20" fill="#f3e6c8"/><rect x="20" y="28" width="8" height="20" fill="#f3e6c8"/>' +
      '<rect x="28" y="4" width="8" height="20" fill="#f3e6c8"/>'),
    pot: svg(56, 84, '<path d="M28 44 C18 30 8 28 4 16 C16 16 24 24 27 36 C28 22 34 12 44 6 C46 20 38 34 30 42 C38 32 48 30 54 34 C48 44 38 46 28 44Z" fill="#4a9a5c"/>' +
      '<path d="M12 48 h32 l-4 32 a4 4 0 0 1 -4 4 H20 a4 4 0 0 1 -4-4Z" fill="#c46a3a"/>' +
      '<rect x="9" y="44" width="38" height="8" rx="3" fill="#a8552c"/>'),
    picture: svg(72, 84, '<rect x="3" y="6" width="66" height="72" rx="3" fill="#8a6238"/>' +
      '<rect x="9" y="12" width="54" height="60" fill="#1d3460"/>' +
      '<circle cx="48" cy="26" r="7" fill="#ffd98a"/>' +
      '<path d="M9 72 L28 44 L40 58 L50 46 L63 72Z" fill="#3f7a52"/>' +
      '<path d="M9 72 L22 54 L34 66 L44 56 L63 72Z" fill="#2c5c3e"/>'),
    clock: svg(58, 84, '<circle cx="29" cy="34" r="25" fill="#f6ead2" stroke="#8a6238" stroke-width="5"/>' +
      '<path d="M29 34 L29 20 M29 34 L39 39" stroke="#43331f" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="29" cy="34" r="3" fill="#c65a2e"/>' +
      '<path d="M14 78 h30 M19 62 l-4 16 M39 62 l4 16" stroke="#8a6238" stroke-width="4" stroke-linecap="round"/>'),
    cat: svg(72, 62, '<path d="M14 22 L10 4 L28 14 M58 22 L62 4 L44 14" fill="#e8933a"/>' +
      '<ellipse cx="36" cy="38" rx="27" ry="22" fill="#f0a04a"/>' +
      '<circle cx="26" cy="36" r="3.2" fill="#33200f"/><circle cx="46" cy="36" r="3.2" fill="#33200f"/>' +
      '<path d="M33 44 q3 3 6 0" stroke="#33200f" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M6 42 h13 M53 42 h13" stroke="#c97a2e" stroke-width="2.2" stroke-linecap="round"/>'),
    candle: svg(40, 84, '<ellipse cx="20" cy="16" rx="6" ry="11" fill="#ffcf7a"/>' +
      '<ellipse cx="20" cy="19" rx="2.8" ry="6" fill="#ff9a4a"/>' +
      '<rect x="18.6" y="26" width="2.8" height="6" fill="#6b4a2a"/>' +
      '<path d="M10 34 h20 v42 a4 4 0 0 1 -4 4 H14 a4 4 0 0 1 -4-4Z" fill="#f3e6c8"/>' +
      '<path d="M10 34 q5 8 10 0 q5 8 10 0 v6 q-10 5 -20 0Z" fill="#e8d9ba"/>'),
    crate: svg(132, 92, '<rect x="4" y="34" width="124" height="54" rx="4" fill="#8a6238"/>' +
      '<rect x="4" y="34" width="124" height="10" fill="#a87a48"/>' +
      '<path d="M4 58 h124 M4 74 h124" stroke="#6e4a2a" stroke-width="4"/>' +
      '<rect x="16" y="2" width="17" height="38" rx="2" fill="#2f5d8a" transform="rotate(-7 24 40)"/>' +
      '<rect x="38" y="0" width="17" height="40" rx="2" fill="#8c3b2e"/>' +
      '<rect x="60" y="3" width="17" height="37" rx="2" fill="#3f7a52" transform="rotate(5 68 40)"/>' +
      '<rect x="84" y="1" width="17" height="39" rx="2" fill="#b07a2a" transform="rotate(10 92 40)"/>'),
    globe: svg(98, 132, '<circle cx="49" cy="52" r="42" fill="#2a5a8a"/>' +
      '<path d="M18 38 q18-14 34-4 q-6 14-22 14 q-14 0-12-10Z M52 62 q20-8 30 6 q-10 16-28 12 q-10-8-2-18Z M30 74 q12 10 26 6 q-4 12-18 10 q-12-4-8-16Z" fill="#4a9a5c"/>' +
      '<ellipse cx="49" cy="52" rx="20" ry="42" fill="none" stroke="#9fc4e8" stroke-width="2" opacity=".55"/>' +
      '<path d="M7 52 h84" stroke="#9fc4e8" stroke-width="2" opacity=".55"/>' +
      '<path d="M20 18 A42 42 0 0 1 82 30" fill="none" stroke="#c98a2e" stroke-width="4"/>' +
      '<path d="M49 94 v16 M30 126 h38 M38 110 h22" stroke="#8a6238" stroke-width="6" stroke-linecap="round"/>'),
    lamp: svg(78, 140, '<circle cx="39" cy="34" r="34" fill="#ffcf7a" opacity=".28"/>' +
      '<path d="M14 52 L24 10 h30 l10 42Z" fill="#ffb35c"/>' +
      '<path d="M14 52 h50 l-3 8 H17Z" fill="#e8933a"/>' +
      '<rect x="36" y="60" width="6" height="58" fill="#6b4a2a"/>' +
      '<ellipse cx="39" cy="130" rx="24" ry="7" fill="#6b4a2a"/>'),
    vinyl: svg(120, 122, '<circle cx="60" cy="58" r="54" fill="#1c1a24"/>' +
      '<circle cx="60" cy="58" r="44" fill="none" stroke="#3a3648" stroke-width="2"/>' +
      '<circle cx="60" cy="58" r="34" fill="none" stroke="#3a3648" stroke-width="2"/>' +
      '<circle cx="60" cy="58" r="19" fill="#c65a2e"/><circle cx="60" cy="58" r="4" fill="#f3e6c8"/>' +
      '<path d="M22 30 A46 46 0 0 1 58 12" fill="none" stroke="#8a86a0" stroke-width="4" stroke-linecap="round" opacity=".7"/>' +
      '<path d="M34 118 h52" stroke="#8a6238" stroke-width="6" stroke-linecap="round"/>'),
    vase: svg(66, 122, '<path d="M33 44 C26 30 16 26 10 14 M33 44 C33 28 38 16 48 8 M33 44 C40 32 50 30 58 32" stroke="#3f8a52" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<circle cx="10" cy="13" r="7" fill="#e88ab0"/><circle cx="49" cy="8" r="7.5" fill="#ffd98a"/><circle cx="58" cy="32" r="6.5" fill="#ff9a7a"/>' +
      '<path d="M24 46 h18 l4 18 c7 8 8 22 3 36 a10 10 0 0 1 -10 8 H27 a10 10 0 0 1 -10-8 c-5-14-4-28 3-36Z" fill="#315c7a"/>' +
      '<path d="M18 84 q15 7 30 0" stroke="#ffd98a" stroke-width="3" fill="none"/>'),
    hourglass: svg(60, 110, '<rect x="6" y="2" width="48" height="8" rx="3" fill="#8a6238"/>' +
      '<rect x="6" y="100" width="48" height="8" rx="3" fill="#8a6238"/>' +
      '<path d="M14 10 h32 c0 22-10 30-16 40 c6 10 16 18 16 40 H14 c0-22 10-30 16-40 C24 40 14 32 14 10Z" fill="#cfe0f2" opacity=".45"/>' +
      '<path d="M20 16 h20 c-1 12-6 19-10 24 c-4-5-9-12-10-24Z" fill="#ffd98a"/>' +
      '<path d="M18 98 c2-12 7-18 12-22 c5 4 10 10 12 22Z" fill="#ffd98a"/>' +
      '<path d="M30 44 v30" stroke="#ffd98a" stroke-width="2.6"/>'),
    mug: svg(92, 86, '<rect x="4" y="66" width="84" height="16" rx="2" fill="#315c5c"/>' +
      '<rect x="12" y="66" width="7" height="16" fill="#f3e6c8"/>' +
      '<path d="M26 22 h40 v34 a10 10 0 0 1 -10 10 H36 a10 10 0 0 1 -10-10Z" fill="#c65a2e"/>' +
      '<path d="M66 30 q20 2 16 16 q-3 13-18 12" fill="none" stroke="#c65a2e" stroke-width="6"/>' +
      '<path d="M38 14 q4-6 0-12 M52 14 q4-6 0-12" stroke="#c9bde0" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>'),
    bigplant: svg(84, 128, '<path d="M42 74 C28 52 12 46 4 26 C22 28 36 42 41 62 C42 40 50 22 66 10 C70 34 58 58 44 72 C56 56 72 50 82 54 C74 70 58 76 42 74Z" fill="#3f8a52"/>' +
      '<path d="M42 74 C36 56 26 48 16 44 M43 72 C46 52 54 40 64 32" stroke="#2c6b3e" stroke-width="3" fill="none"/>' +
      '<path d="M20 80 h44 l-5 42 a5 5 0 0 1 -5 5 H30 a5 5 0 0 1 -5-5Z" fill="#b85c33"/>' +
      '<rect x="16" y="74" width="52" height="10" rx="4" fill="#9a4a28"/>')
  };
  var ROW_DECOR = [["stack", "globe", "pot", "crate"],
    ["picture", "lamp", "vinyl", "clock"],
    ["bigplant", "cat", "vase", "candle"]];

  function skyline() {
    var b = "", x = 0, seed = 7;
    var rnd = function () { seed = (seed * 37 + 11) % 97; return seed / 97; };
    while (x < 292) {
      var w = 22 + Math.floor(rnd() * 26), h = 44 + Math.floor(rnd() * 68);
      b += '<rect x="' + x + '" y="' + (118 - h) + '" width="' + w + '" height="' + h + '" fill="#0a1428"/>';
      for (var wy = 118 - h + 7; wy < 110; wy += 11) {
        for (var wx = x + 4; wx < x + w - 5; wx += 9) {
          if (rnd() > 0.52) b += '<rect x="' + wx + '" y="' + wy + '" width="4" height="5.5" fill="' +
            (rnd() > 0.82 ? "#ff9ecb" : "#ffd98a") + '" opacity=".9"/>';
        }
      }
      x += w + 3;
    }
    b += '<rect x="196" y="30" width="34" height="11" rx="3" fill="none" stroke="#ff7ab8" stroke-width="1.8" opacity=".95"/>' +
      '<circle cx="213" cy="35.5" r="2.6" fill="#7ae0ff"/>';
    return svg(292, 118, b);
  }

  var TZ = "Asia/Bangkok";
  function bangkokHour() {
    try {
      return Number(new Intl.DateTimeFormat("en-GB",
        { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date())) % 24;
    } catch (e) { return new Date().getHours(); }
  }
  function greeting() {
    var h = bangkokHour();
    if (lang === "en") return h < 11 ? "Good morning" : h < 14 ? "Good noon" : h < 18 ? "Good afternoon" : "Good evening";
    return h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
  }
  function whenText() {
    var d = new Date();
    var date = d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN",
      { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
    var time = d.toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN",
      { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ });
    return date.charAt(0).toUpperCase() + date.slice(1) + " · " + time;
  }

  var mutedVol = null;
  var langWrapRef = null;
  var boxRef = null;
  function ensureBoombox() {
    var box = document.getElementById("music-box") || boxRef;
    if (!box) return;
    boxRef = box;
    var homeEl = document.querySelector(".cozy-home");
    // Máy nằm trên thẻ bàn ở trang chủ; rời trang chủ thì về dock cố định.
    // (React gỡ cozy-home sẽ kéo theo máy -> cứu máy về body ngay.)
    if (homeEl && box.parentNode !== homeEl && !document.body.classList.contains("sa-home3d")) homeEl.appendChild(box);
    if (!homeEl && box.parentNode !== document.body) document.body.appendChild(box);
    var face = box.querySelector(".mb-face");
    var transport = box.querySelector(".mb-transport");
    var controls = box.querySelector(".mb-controls");
    // Trang chủ 3D dùng player kem gọn: transport ở .mb-controls như dock,
    // không kéo về mặt boombox 2D (home3d.js cũng giữ nó ở controls).
    var home = !!homeEl && !document.body.classList.contains("sa-home3d");
    if (face && !face.querySelector(".mb-keyrow")) {
      var keyrow = el("div", "mb-keyrow");
      keyrow.appendChild(el("span", "mb-brand", "LOFI-900"));
      face.appendChild(keyrow);
      // Phím stop + playlist nối sau prev/play/next.
      var stopBtn = el("button", "mb-btn extra mb-stop", "■");
      stopBtn.type = "button";
      stopBtn.title = lang === "en" ? "Stop" : "Dừng";
      stopBtn.setAttribute("aria-label", stopBtn.title);
      stopBtn.addEventListener("click", function () {
        var seek = box.querySelector(".mb-seek");
        if (box.classList.contains("playing")) {
          var play = box.querySelector(".mb-btn.main");
          if (play) play.click();
        }
        if (seek) { seek.value = "0"; seek.dispatchEvent(new Event("input", { bubbles: true })); }
        syncBoombox();
      });
      var listBtn = el("button", "mb-btn extra mb-playlist", "☰");
      listBtn.type = "button";
      listBtn.title = lang === "en" ? "Library / playlist" : "Thư viện / playlist";
      listBtn.setAttribute("aria-label", listBtn.title);
      listBtn.addEventListener("click", function () {
        var cassette = box.querySelector(".mb-cassette");
        if (cassette) cassette.click();
      });
      if (transport) { transport.appendChild(stopBtn); transport.appendChild(listBtn); }
      // Núm VOL: kéo dọc / cuộn / phím mũi tên, nhãn VOL %.
      var volWrap = el("span", "home-volwrap");
      var knob = el("button", "home-volknob", "<i></i>");
      knob.type = "button";
      knob.setAttribute("role", "slider");
      knob.setAttribute("aria-valuemin", "0");
      knob.setAttribute("aria-valuemax", "100");
      knob.title = lang === "en" ? "Volume (drag / scroll / arrows)" : "Âm lượng (kéo dọc / cuộn / mũi tên)";
      knob.setAttribute("aria-label", knob.title);
      var volLabel = el("span", "home-vollabel", "VOL 80%");
      volWrap.appendChild(knob); volWrap.appendChild(volLabel);
      keyrow.appendChild(volWrap);
      var vol = box.querySelector(".mb-vol");
      var paint = function () {
        var v = vol ? Number(vol.value) : 0.8;
        knob.style.setProperty("--rot", (-135 + v * 270) + "deg");
        knob.setAttribute("aria-valuenow", String(Math.round(v * 100)));
        volLabel.textContent = "VOL " + Math.round(v * 100) + "%";
        face.querySelectorAll(".mb-speaker").forEach(function (x) {
          x.classList.toggle("muted", v === 0);
        });
      };
      var setVol = function (v) {
        if (!vol) return;
        vol.value = String(Math.max(0, Math.min(1, v)));
        vol.dispatchEvent(new Event("input", { bubbles: true }));
        paint();
      };
      paint();
      if (vol) vol.addEventListener("input", paint);
      knob.addEventListener("wheel", function (e) {
        e.preventDefault();
        setVol((vol ? Number(vol.value) : 0.8) + (e.deltaY < 0 ? 0.06 : -0.06));
      }, { passive: false });
      knob.addEventListener("keydown", function (e) {
        var cur = vol ? Number(vol.value) : 0.8;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); setVol(cur + 0.05); }
        else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); setVol(cur - 0.05); }
        else if (e.key === "Home") { e.preventDefault(); setVol(0); }
        else if (e.key === "End") { e.preventDefault(); setVol(1); }
      });
      knob.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        var y0 = e.clientY, v0 = vol ? Number(vol.value) : 0.8;
        var move = function (ev) { setVol(v0 + (y0 - ev.clientY) / 130); };
        var up = function () {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", up);
        };
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", up);
      });
      // Loa = mute/unmute (pulse khi đang phát do CSS lo).
      face.querySelectorAll(".mb-speaker").forEach(function (sp) {
        sp.title = lang === "en" ? "Mute / unmute" : "Tắt / mở tiếng";
        sp.setAttribute("aria-label", sp.title);
        sp.addEventListener("click", function (e) {
          e.stopImmediatePropagation(); e.preventDefault();
          var cur = vol ? Number(vol.value) : 0.8;
          if (cur > 0) { mutedVol = cur; setVol(0); }
          else setVol(mutedVol || 0.8);
        }, true);
      });
      // Tuner = tua bài: click/kéo kim, phím mũi tên khi focus.
      var tuner = face.querySelector(".mb-tuner");
      if (tuner) {
        tuner.title = lang === "en" ? "Seek (click / drag)" : "Tua bài (click / kéo)";
        var seekTo = function (clientX) {
          var seek = box.querySelector(".mb-seek");
          if (!seek) return;
          var r = tuner.getBoundingClientRect();
          var ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
          seek.value = String(Math.round(ratio * 1000));
          seek.dispatchEvent(new Event("input", { bubbles: true }));
          syncBoombox();
        };
        tuner.addEventListener("pointerdown", function (e) {
          e.preventDefault(); tuner.focus(); seekTo(e.clientX);
          var move = function (ev) { seekTo(ev.clientX); };
          var up = function () {
            document.removeEventListener("pointermove", move);
            document.removeEventListener("pointerup", up);
          };
          document.addEventListener("pointermove", move);
          document.addEventListener("pointerup", up);
        });
        tuner.addEventListener("keydown", function (e) {
          var seek = box.querySelector(".mb-seek");
          if (!seek) return;
          var cur = Number(seek.value) || 0;
          if (e.key === "ArrowRight") { e.preventDefault(); seek.value = String(Math.min(1000, cur + 50)); }
          else if (e.key === "ArrowLeft") { e.preventDefault(); seek.value = String(Math.max(0, cur - 50)); }
          else return;
          seek.dispatchEvent(new Event("input", { bubbles: true }));
          syncBoombox();
        });
      }
    }
    var keyrowEl = face && face.querySelector(".mb-keyrow");
    if (transport && keyrowEl && controls) {
      if (home && transport.parentNode !== keyrowEl) {
        keyrowEl.insertBefore(transport, keyrowEl.querySelector(".home-volwrap"));
      }
      if (!home && transport.parentNode === keyrowEl) controls.appendChild(transport);
    }
    syncBoombox();
  }
  // Đồng bộ LCD tuner + kim + cuộn băng theo seek/title/time hiện có.
  function syncBoombox() {
    var box = boxRef;
    if (!box || !box.isConnected) return;
    var seek = box.querySelector(".mb-seek");
    var prog = seek ? (Number(seek.value) || 0) / 1000 : 0;
    box.style.setProperty("--prog", String(prog));
    box.style.setProperty("--tape", String(prog));
    var tuner = box.querySelector(".mb-tuner");
    if (tuner) tuner.setAttribute("aria-valuenow", String(Math.round(prog * 100)));
    var name = box.querySelector(".mb-lcd-name");
    var title = box.querySelector(".mb-title");
    if (name && title && name.textContent !== title.textContent) name.textContent = title.textContent;
    var lcdTime = box.querySelector(".mb-lcd-time");
    var time = box.querySelector(".mb-time");
    if (lcdTime && time && lcdTime.textContent !== time.textContent) lcdTime.textContent = time.textContent;
  }

  function ensure() {
    ensureBoombox();
    var home = document.querySelector(".cozy-home");
    // VI/EN: trong topbar ở trang chủ, cố định góc khi ở màn khác.
    var langWrap = document.querySelector('[aria-label="Language / Ngôn ngữ"]') || langWrapRef;
    if (langWrap) langWrapRef = langWrap;
    if (langWrap) {
      langWrap.classList.add("home-lang");
      langWrap.removeAttribute("style");
      // VI/EN nằm trong hàng trạng thái đáy cùng badge/version/dock.
      var bar = document.querySelector(".sa-statusbar");
      if (bar && langWrap.parentNode !== bar) bar.appendChild(langWrap);
    }
    if (!home) return;

    var topbar = home.querySelector(".cozy-topbar");
    if (topbar && !topbar.querySelector(".home-greet")) {
      var g = el("div", "home-greet",
        '<div class="hi">' + greeting() + ', <b>Khoi</b></div><div class="when"></div>');
      topbar.insertBefore(g, topbar.firstChild);
      var chip = el("span", "home-due", "<i></i><span></span>");
      topbar.insertBefore(chip, topbar.querySelector(".cozy-search"));
    }
    if (topbar) {
      var when = topbar.querySelector(".home-greet .when");
      if (when) when.textContent = whenText();
      var hi = topbar.querySelector(".home-greet .hi");
      if (hi) hi.innerHTML = greeting() + ', <b>Khoi</b>';
      var dueText = "";
      home.querySelectorAll(".cozy-today li").forEach(function (li) {
        var m = li.textContent.match(/(\d+)\s*(thẻ đến hạn|cards due)/i);
        if (m) dueText = m[1];
      });
      var chipSpan = topbar.querySelector(".home-due span");
      if (chipSpan) chipSpan.textContent = dueText
        ? dueText + (lang === "en" ? " cards due" : " thẻ đến hạn")
        : (lang === "en" ? "No cards due" : "Không có thẻ đến hạn");
    }

    var win = home.querySelector(".cozy-window");
    if (win && !win.querySelector(".home-curtain")) {
      win.appendChild(el("span", "home-curtain"));
      var cr = el("span", "home-curtain right"); win.appendChild(cr);
      var stars = el("span", "home-stars"), seed = 13;
      for (var i = 0; i < 46; i++) {
        seed = (seed * 41 + 17) % 997;
        var st = document.createElement("i");
        var sz = 1.6 + (seed % 3);
        st.style.cssText = "left:" + (8 + (seed % 84)) + "%;top:" + ((seed * 7) % 52) +
          "%;width:" + sz + "px;height:" + sz + "px;animation-delay:" + ((seed % 20) / 10) + "s";
        stars.appendChild(st);
      }
      win.appendChild(stars);
      [[16, 13, 118], [52, 24, 92], [30, 36, 76]].forEach(function (c) {
        var cl = el("span", "home-cloud");
        cl.style.cssText = "left:" + c[0] + "%;top:" + c[1] + "%;width:" + c[2] + "px";
        win.appendChild(cl);
      });
      win.appendChild(el("div", "home-skyline", skyline()));
      var sill = el("div", "home-sill");
      sill.innerHTML = '<span class="plant">' + DECOR.pot.replace('width="56" height="84"', 'width="34" height="51"') +
        '</span><span class="lamp">' + svg(44, 56,
          '<path d="M10 26 L16 6 h12 l6 20Z" fill="#ffb35c"/><rect x="20" y="26" width="4" height="20" fill="#6b4a2a"/>' +
          '<ellipse cx="22" cy="50" rx="13" ry="4" fill="#6b4a2a"/><circle cx="22" cy="18" r="15" fill="#ffcf7a" opacity=".35"/>') +
        "</span>";
      win.appendChild(sill);
    }

    var shelf = home.querySelector(".cozy-shelf");
    if (shelf && !shelf.querySelector(".home-fairy")) {
      var pts = "", bulbs = "";
      for (var j = 0; j < 14; j++) {
        var fx = 14 + j * (872 / 13), fy = 8 + Math.sin(j / 13 * Math.PI * 3) * 4 + 4;
        pts += (j ? " L" : "M") + fx + " " + (fy - 5);
        bulbs += '<circle cx="' + fx + '" cy="' + fy + '" r="3.6"/>';
      }
      shelf.appendChild(el("div", "home-fairy",
        '<svg viewBox="0 0 900 22" preserveAspectRatio="none"><path d="' + pts +
        '" fill="none" stroke="rgba(255,217,160,.45)" stroke-width="1.4"/>' + bulbs + "</svg>"));
    }

    home.querySelectorAll(".shelf-row").forEach(function (row, ri) {
      var books = row.querySelectorAll(".book:not(.book-new)");
      var decor = row.querySelector(".shelf-decor");
      if (decor) {
        var slots = books.length + (row.querySelector(".book-new") ? 1 : 0);
        var full = slots === 0 ? ["crate", "globe", "bigplant", "stack"] : ROW_DECOR[ri % 3];
        var want = slots <= 2 ? full : slots <= 4 ? full.slice(0, 3)
          : slots <= 7 ? full.slice(0, 2) : [];
        var key = want.join(",");
        if (decor.dataset.homeDecor !== key) {
          decor.dataset.homeDecor = key;
          decor.querySelectorAll("svg").forEach(function (n) { n.remove(); });
          want.forEach(function (k) {
            var holder = el("span", null, DECOR[k]);
            holder.firstChild.setAttribute("data-decor", k);
            decor.appendChild(holder.firstChild);
          });
        }
      }
    });
    home.querySelectorAll(".book:not(.book-new)").forEach(function (book, i) {
      book.style.setProperty("--bc", PALETTE[i % PALETTE.length]);
    });

    // Thẻ bàn gỗ bo góc có lề tường (nền sau vở + boombox, không dải tràn ngang).
    if (!home.querySelector(".home-desk")) {
      home.appendChild(el("div", "home-desk"));
    }
    var nb = home.querySelector(".cozy-notebook");
    if (nb && !nb.querySelector(".home-spine")) {
      nb.appendChild(el("span", "home-spine"));
      nb.appendChild(el("span", "home-washi left"));
      nb.appendChild(el("span", "home-washi right"));
    }
    if (nb) {
      var right = nb.querySelector(".cozy-page-right");
      var stats = nb.querySelector(".cozy-notebook-stats");
      var pills = nb.querySelector(".cozy-pills");
      // Pill cam "Mở môn →" đứng đầu trang phải (nút gốc trang trái ẩn, bấm hộ).
      if (pills && !pills.querySelector(".home-open-pill")) {
        var openPill = el("button", "home-open-pill",
          lang === "en" ? "Open course →" : "Mở môn →");
        openPill.type = "button";
        openPill.addEventListener("click", function () {
          var orig = nb.querySelector(".cozy-open");
          if (orig) orig.click();
        });
        pills.insertBefore(openPill, pills.firstChild);
      }
      // Sticky vàng thò ngoài mép dưới, bấm là ôn thẻ.
      if (right && !right.querySelector(".home-sticky")) {
        var stickyBtn = el("button", "home-sticky", "");
        stickyBtn.type = "button";
        stickyBtn.addEventListener("click", function () {
          var target = null;
          nb.querySelectorAll(".cozy-pills button").forEach(function (b) {
            if (/flashcard/i.test(b.textContent)) target = b;
          });
          if (target) target.click();
        });
        right.appendChild(stickyBtn);
      }
      var sticky = right && right.querySelector(".home-sticky");
      if (sticky && stats) {
        var due = Number((stats.textContent.match(/(\d+)\s*(thẻ đến hạn|cards due)/i) || [])[1] || 0);
        sticky.textContent = due > 0
          ? (lang === "en" ? "review " + due + " cards!" : "ôn " + due + " thẻ nhé!")
          : (lang === "en" ? "what to study today?" : "hôm nay học gì?");
        sticky.title = lang === "en" ? "Review flashcards" : "Ôn flashcard";
      }
    }
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; try { ensure(); } catch (e) {} });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule);
  else schedule();
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  setInterval(schedule, 30000); // đồng hồ topbar
  setInterval(function () { try { syncBoombox(); } catch (e) {} }, 250); // kim tuner/cuộn băng
})();
