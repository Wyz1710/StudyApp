// Trang chủ 3D thật (Three.js bundle local, không CDN).
// DOM 2D gốc (.cozy-home) vẫn là nguồn dữ liệu thật: sách 3D đọc tên môn từ
// .book, bấm sách bấm hộ nút .book gốc, drawer module bấm hộ .cozy-pills,
// hộp nhạc 3D mở panel nhạc thật (popup căn giữa). WebGL lỗi -> giữ 2D.
import * as THREE from "./vendor/three.module.min.js";

(function () {
  "use strict";
  var PALETTE = [0x3a6ea8, 0x9c4636, 0x4a7d5c, 0xc79a45, 0x77618f, 0xc96a42,
    0x3d647f, 0x8f4a3a, 0x557f5e, 0xb0823d, 0x6390b8, 0x82a98b];
  var lang = "vi";
  try { lang = localStorage.getItem("studyapp-lang") === "en" ? "en" : "vi"; } catch (e) {}
  var T = lang === "en"
    ? { open: "Open notebook", rain: "Rain", lamp: "Lamp", view: "View", search: "Search",
        ai: "AI settings", newCourse: "+ Course", today: "Today", close: "Close",
        hint: "Drag to look around · click a book to pick a course · click the boombox for music",
        music: "Boombox — open playlist", notebook: "Notebook — open modules",
        window: "Window — toggle rain", lampTip: "Lamp — on/off", newBook: "+ New course",
        searchPh: "Search courses, materials, concepts…", noResult: "No results", shelf: "Shelf" }
    : { open: "Mở vở", rain: "Mưa", lamp: "Đèn", view: "Góc nhìn", search: "Tìm kiếm",
        ai: "Cài đặt AI", newCourse: "+ Môn mới", today: "Hôm nay", close: "Đóng",
        hint: "Kéo để xoay góc nhìn · bấm sách để chọn môn · bấm hộp nhạc để mở playlist",
        music: "Hộp nhạc — mở playlist", notebook: "Cuốn vở — mở các module",
        window: "Cửa sổ — bật/tắt mưa", lampTip: "Đèn bàn — bật/tắt", newBook: "+ Môn mới",
        searchPh: "Tìm môn, tài liệu, khái niệm…", noResult: "Không có kết quả", shelf: "Kệ" };

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- đọc dữ liệu thật từ DOM 2D ---------- */
  function readHome() {
    var home = document.querySelector(".cozy-home");
    if (!home) return null;
    var books = Array.prototype.slice.call(home.querySelectorAll(".book:not(.book-new)"));
    var pills = Array.prototype.slice.call(home.querySelectorAll(".cozy-pills button"));
    var stats = home.querySelector(".cozy-notebook-stats");
    var title = home.querySelector(".cozy-page-right h2") || home.querySelector(".cozy-notebook h2");
    var today = Array.prototype.slice.call(home.querySelectorAll(".cozy-today li"))
      .map(function (li) { return li.textContent.trim(); }).filter(Boolean);
    return {
      home: home,
      books: books.map(function (b) {
        return { name: b.textContent.trim(), selected: b.classList.contains("selected"), node: b };
      }),
      newBook: home.querySelector(".book-new"),
      pills: pills.map(function (p) { return { label: p.textContent.trim(), node: p }; }),
      stats: stats ? stats.textContent.trim() : "",
      title: title ? title.textContent.trim() : "",
      today: today
    };
  }
  function signature(d) {
    return d.books.map(function (b) { return b.name + (b.selected ? "*" : ""); }).join("|") +
      "#" + d.title + "#" + d.stats + "#" + d.pills.map(function (p) { return p.label; }).join("|") +
      "#" + d.today.join("|");
  }

  /* ---------- trạng thái ---------- */
  var root = null, canvas = null, renderer = null, scene = null, camera = null;
  var raf = 0, active = false, failed = false, lastSig = "", data = null;
  var bookGroup = null, clickables = [], reels = [], speakers = [];
  var rain = null, rainOn = true, lampLight = null, lampShade = null, lampOn = true;
  var notebookLeftTex = null, notebookTodaySig = "";
  var fairyLight = null, dust = null, notebookTex = null, notebookName = "";
  var shelfPage = 0, shelfPages = 1, shelfManual = false, shelfLastSel = -2; // 21 slot/trang kệ (7 sách x 3 tầng)
  var yaw = 0, pitch = 0, radius = 8.6, targetYaw = 0, targetPitch = 0, targetRadius = 8.6;
  var dragging = false, dragMoved = 0, lastX = 0, lastY = 0, downX = 0, downY = 0, idleAt = 0;
  var raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  var ui = {};
  var reduced = false;
  try { reduced = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

  function mat(color, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough == null ? 0.82 : rough, metalness: metal || 0 });
  }
  function box(w, h, d, material, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function cyl(rt, rb, h, material, x, y, z, seg) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 24), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function sph(r, material, x, y, z) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    return m;
  }
  // hộp bo tròn cạnh (shape bo góc + extrude có bevel) — mặt trước XY, sâu Z
  function rbox(w, h, d, r, material, x, y, z) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    var sh = new THREE.Shape(), hw = w / 2 - r, hh = h / 2 - r;
    sh.moveTo(-hw, -h / 2);
    sh.lineTo(hw, -h / 2); sh.absarc(hw, -hh, r, -Math.PI / 2, 0);
    sh.lineTo(w / 2, hh); sh.absarc(hw, hh, r, 0, Math.PI / 2);
    sh.lineTo(-hw, h / 2); sh.absarc(-hw, hh, r, Math.PI / 2, Math.PI);
    sh.lineTo(-w / 2, -hh); sh.absarc(-hw, -hh, r, Math.PI, Math.PI * 1.5);
    var geo = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.01, d - r * 1.2), bevelEnabled: true,
      bevelThickness: r * 0.6, bevelSize: r * 0.55, bevelSegments: 3, curveSegments: 8 });
    geo.center();
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  // bóng tiếp xúc mềm dưới vật trên bàn/sàn
  function contactShadow(w, d, x, y, z, opacity) {
    var m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32),
      new THREE.MeshBasicMaterial({ color: 0x120a06, transparent: true,
        opacity: opacity == null ? 0.3 : opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.scale.set(w, d, 1);
    m.position.set(x, y, z); m.renderOrder = 2;
    return m;
  }
  function canvasTex(w, h, draw) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  /* ---------- texture vẽ tay ---------- */
  function spineTexture(name, colorHex) {
    return canvasTex(160, 512, function (g, w, h) {
      g.fillStyle = colorHex; g.fillRect(0, 0, w, h);
      var grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, "rgba(0,0,0,.38)"); grad.addColorStop(0.22, "rgba(255,255,255,.16)");
      grad.addColorStop(0.5, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(0,0,0,.42)");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = "#e8c87a"; g.fillRect(14, 26, w - 28, 5); g.fillRect(14, h - 31, w - 28, 5);
      g.save();
      g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2);
      g.fillStyle = (colorHex === "#f3e6c8" || colorHex === "#d9a441") ? "#6b4a2a" : "#fff6e0"; g.textAlign = "center"; g.textBaseline = "middle";
      var size = 46;
      g.font = "700 " + size + "px 'Be Vietnam Pro',sans-serif";
      while (g.measureText(name).width > h - 110 && size > 20) {
        size -= 3; g.font = "700 " + size + "px 'Be Vietnam Pro',sans-serif";
      }
      g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 4; g.shadowOffsetY = 2;
      g.fillText(name, 0, 2);
      g.restore();
    });
  }
  function windowTexture() {
    return canvasTex(512, 840, function (g, w, h) {
      var sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#0d1b3d"); sky.addColorStop(0.55, "#16294f"); sky.addColorStop(1, "#1d3460");
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      var seed = 7, rnd = function () { seed = (seed * 37 + 11) % 997; return seed / 997; };
      g.fillStyle = "#ffeec4";
      for (var i = 0; i < 130; i++) {
        g.globalAlpha = 0.35 + rnd() * 0.65;
        g.beginPath(); g.arc(rnd() * w, rnd() * h * 0.62, 0.8 + rnd() * 1.7, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
      // trăng
      g.fillStyle = "#f7ead0"; g.beginPath(); g.arc(w * 0.74, h * 0.15, 34, 0, 7); g.fill();
      g.fillStyle = "#12234a"; g.beginPath(); g.arc(w * 0.74 + 17, h * 0.15 - 7, 29, 0, 7); g.fill();
      // mây
      g.fillStyle = "rgba(190,205,235,.16)";
      [[0.24, 0.2, 120], [0.62, 0.3, 150], [0.36, 0.42, 100]].forEach(function (c) {
        g.beginPath(); g.ellipse(w * c[0], h * c[1], c[2] / 2, 15, 0, 0, 7); g.fill();
      });
      // thành phố
      var x = 0;
      while (x < w) {
        var bw = 34 + rnd() * 44, bh = 90 + rnd() * 190;
        g.fillStyle = "#081226"; g.fillRect(x, h - bh, bw, bh);
        for (var wy = h - bh + 12; wy < h - 14; wy += 17) {
          for (var wx = x + 6; wx < x + bw - 8; wx += 14) {
            if (rnd() > 0.5) {
              g.fillStyle = rnd() > 0.85 ? "#ff9ecb" : "#ffd98a";
              g.globalAlpha = 0.75 + rnd() * 0.25;
              g.fillRect(wx, wy, 6, 8);
            }
          }
        }
        g.globalAlpha = 1; x += bw + 4;
      }
      // neon
      g.save();
      g.translate(w * 0.33, h * 0.58); g.rotate(-0.045);
      g.font = "700 66px Caveat,cursive"; g.textAlign = "center";
      g.shadowColor = "#ffb35c"; g.shadowBlur = 26; g.fillStyle = "#ffd9a0";
      g.fillText("lofi", 0, 0); g.fillText("study", 0, 72);
      g.restore();
    });
  }
  function notebookTexture(name, stats) {
    return canvasTex(560, 560, function (g, w, h) {
      g.fillStyle = "#fdf6e3"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(160,122,74,.35)"; g.lineWidth = 2;
      for (var y = 150; y < h - 90; y += 46) { g.beginPath(); g.moveTo(36, y); g.lineTo(w - 36, y); g.stroke(); }
      g.strokeStyle = "rgba(198,90,46,.5)";
      g.beginPath(); g.moveTo(58, 20); g.lineTo(58, h - 20); g.stroke();
      g.fillStyle = "#4a2f18"; g.font = "700 52px Caveat,cursive"; g.textAlign = "left";
      var label = name || (lang === "en" ? "Pick a course" : "Chọn một môn học");
      var size = 52;
      while (g.measureText(label).width > w - 130 && size > 24) {
        size -= 3; g.font = "700 " + size + "px Caveat,cursive";
      }
      g.fillText(label, 76, 84);
      g.fillStyle = "#7a6a52"; g.font = "500 24px 'Be Vietnam Pro',sans-serif";
      if (stats) String(stats).split("\n").slice(0, 5).forEach(function (line, i) {
        if (line.indexOf("☐ ") === 0) {
          g.strokeStyle = "rgba(122,106,82,.8)"; g.lineWidth = 2;
          g.strokeRect(78, 168 + i * 46, 20, 20);
          g.fillText(line.slice(2), 112, 186 + i * 46);
        } else g.fillText(line, 76, 140 + i * 46);
      });
      g.fillStyle = "#b44a1f"; g.font = "700 40px Caveat,cursive";
      g.fillText(lang === "en" ? "open the notebook →" : "mở vở học thôi →", 76, h - 52);
    });
  }

  var woodTexCache = null;
  function woodTexture() {
    if (woodTexCache) return woodTexCache;
    woodTexCache = canvasTex(512, 256, function (g, w, h) {
      g.fillStyle = "#e3c9a2"; g.fillRect(0, 0, w, h);
      var seed = 13, rnd = function () { seed = (seed * 41 + 7) % 997; return seed / 997; };
      for (var y = 0; y < h; y += 3) {
        g.fillStyle = "rgba(" + (90 + rnd() * 70 | 0) + "," + (52 + rnd() * 40 | 0) + ",22," + (0.07 + rnd() * 0.14) + ")";
        g.fillRect(0, y, w, 2);
      }
      for (var i = 0; i < 26; i++) {
        g.strokeStyle = "rgba(70,42,16," + (0.14 + rnd() * 0.2) + ")";
        g.lineWidth = 1 + rnd() * 1.6; g.beginPath();
        var yy = rnd() * h; g.moveTo(0, yy);
        g.bezierCurveTo(w * 0.3, yy + (rnd() - 0.5) * 14, w * 0.7, yy + (rnd() - 0.5) * 14, w, yy);
        g.stroke();
      }
      for (var k = 0; k < 5; k++) {
        var kx = rnd() * w, ky = rnd() * h;
        g.strokeStyle = "rgba(60,36,14,.4)"; g.lineWidth = 2;
        g.beginPath(); g.ellipse(kx, ky, 7 + rnd() * 8, 3.5 + rnd() * 3, 0, 0, 7); g.stroke();
      }
    });
    woodTexCache.wrapS = woodTexCache.wrapT = THREE.RepeatWrapping;
    return woodTexCache;
  }
  function woodMat(tint, rough) {
    return new THREE.MeshStandardMaterial({
      map: woodTexture(), color: tint, roughness: rough == null ? 0.72 : rough });
  }

  /* ---------- decor nhỏ ---------- */
  function decorPlant() {
    var g = new THREE.Group();
    g.add(cyl(0.13, 0.1, 0.2, mat(0xc46a3a), 0, 0.1, 0));
    g.add(cyl(0.145, 0.145, 0.05, mat(0xa8552c), 0, 0.21, 0));
    for (var i = 0; i < 6; i++) {
      var leaf = sph(0.11, mat(i % 2 ? 0x3f8a52 : 0x4a9a5c), 0, 0.42, 0);
      leaf.scale.set(0.45, 1.5, 0.45);
      var a = i / 6 * Math.PI * 2;
      leaf.position.x = Math.cos(a) * 0.09; leaf.position.z = Math.sin(a) * 0.09;
      leaf.rotation.z = Math.cos(a) * 0.55; leaf.rotation.x = -Math.sin(a) * 0.55;
      g.add(leaf);
    }
    return g;
  }
  function decorGlobe() {
    var g = new THREE.Group();
    var tex = canvasTex(256, 128, function (c, w, h) {
      c.fillStyle = "#2a5a8a"; c.fillRect(0, 0, w, h); c.fillStyle = "#4a9a5c";
      [[40, 36, 52, 30], [120, 26, 66, 38], [86, 76, 44, 30], [196, 70, 40, 34], [24, 84, 30, 22]]
        .forEach(function (b) { c.beginPath(); c.ellipse(b[0], b[1], b[2] / 2, b[3] / 2, 0.4, 0, 7); c.fill(); });
    });
    var ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 20),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
    ball.position.y = 0.42; ball.rotation.z = 0.41; ball.castShadow = true; g.add(ball);
    g.add(cyl(0.02, 0.02, 0.2, mat(0x8a6238), 0, 0.12, 0));
    g.add(cyl(0.14, 0.16, 0.04, mat(0x6e4a2a), 0, 0.02, 0));
    return g;
  }
  function decorStack() {
    var g = new THREE.Group(), cols = [0x7a4a8a, 0x3f7a52, 0x8c3b2e];
    cols.forEach(function (c, i) {
      var b = box(0.62 - i * 0.07, 0.11, 0.44, mat(c), (i - 1) * 0.012, 0.055 + i * 0.115, 0);
      b.rotation.y = (i - 1) * 0.018; g.add(b);
      g.add(box(0.05, 0.1, 0.4, mat(0xf3e6c8), -0.26 + i * 0.035, 0.055 + i * 0.115, 0));
    });
    return g;
  }
  function decorCrate() {
    var g = new THREE.Group();
    g.add(box(0.66, 0.3, 0.42, mat(0x8a6238), 0, 0.15, 0));
    g.add(box(0.68, 0.06, 0.44, mat(0xa87a48), 0, 0.31, 0));
    [0x2f5d8a, 0x8c3b2e, 0x3f7a52, 0xb07a2a].forEach(function (c, i) {
      var b = box(0.09, 0.42, 0.3, mat(c), -0.22 + i * 0.15, 0.42, 0);
      b.rotation.z = (i - 1.5) * 0.06; g.add(b);
    });
    return g;
  }
  function decorPicture() {
    var g = new THREE.Group();
    g.add(box(0.46, 0.56, 0.04, mat(0x8a6238), 0, 0.3, 0));
    var tex = canvasTex(128, 160, function (c, w, h) {
      c.fillStyle = "#1d3460"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#ffd98a"; c.beginPath(); c.arc(92, 36, 13, 0, 7); c.fill();
      c.fillStyle = "#3f7a52"; c.beginPath();
      c.moveTo(0, h); c.lineTo(42, 74); c.lineTo(72, 108); c.lineTo(96, 82); c.lineTo(w, h); c.fill();
      c.fillStyle = "#2c5c3e"; c.beginPath();
      c.moveTo(0, h); c.lineTo(30, 102); c.lineTo(58, 128); c.lineTo(84, 104); c.lineTo(w, h); c.fill();
    });
    var p = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.48),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    p.position.set(0, 0.3, 0.025); g.add(p);
    g.rotation.x = -0.06;
    return g;
  }
  function decorVinyl() {
    var g = new THREE.Group();
    var disc = cyl(0.3, 0.3, 0.025, mat(0x1c1a24, 0.4), 0, 0.34, 0, 36);
    disc.rotation.x = Math.PI / 2 - 0.1; g.add(disc);
    var label = cyl(0.11, 0.11, 0.03, mat(0xc65a2e), 0, 0.34, 0.012, 28);
    label.rotation.x = Math.PI / 2 - 0.1; g.add(label);
    g.add(box(0.4, 0.04, 0.16, mat(0x8a6238), 0, 0.02, 0));
    return g;
  }
  function decorClock() {
    var g = new THREE.Group();
    var face = cyl(0.21, 0.21, 0.05, mat(0xf6ead2), 0, 0.34, 0, 32);
    face.rotation.x = Math.PI / 2; g.add(face);
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 12, 36), mat(0x8a6238));
    rim.position.set(0, 0.34, 0.02); g.add(rim);
    var now = new Date();
    var hh = (now.getHours() % 12 + now.getMinutes() / 60) / 12 * Math.PI * 2;
    var mm = now.getMinutes() / 60 * Math.PI * 2;
    [[hh, 0.11], [mm, 0.16]].forEach(function (hand) {
      var hnd = box(0.022, hand[1], 0.012, mat(0x43331f), 0, 0, 0);
      hnd.geometry.translate(0, hand[1] / 2, 0);
      hnd.position.set(0, 0.34, 0.035); hnd.rotation.z = -hand[0]; g.add(hnd);
    });
    g.add(box(0.3, 0.04, 0.14, mat(0x8a6238), 0, 0.02, 0));
    return g;
  }
  function decorCat() {
    var g = new THREE.Group();
    var body = sph(0.21, mat(0xf0a04a), 0, 0.17, 0); body.scale.set(1.15, 0.82, 0.9); g.add(body);
    [-0.13, 0.13].forEach(function (x) {
      var ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 4), mat(0xe8933a));
      ear.position.set(x, 0.36, 0); ear.rotation.y = Math.PI / 4; ear.castShadow = true; g.add(ear);
      g.add(sph(0.026, mat(0x33200f), x * 0.62, 0.2, 0.185));
    });
    var nose = sph(0.02, mat(0xc65a2e), 0, 0.145, 0.195); g.add(nose);
    var tail = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 10, 24, 2.1), mat(0xe8933a));
    tail.position.set(0.2, 0.1, -0.05); tail.rotation.set(0.4, 0.6, 1.2); g.add(tail);
    return g;
  }
  function decorCandle() {
    var g = new THREE.Group();
    g.add(cyl(0.09, 0.1, 0.34, mat(0xf3e6c8), 0, 0.17, 0));
    var flame = sph(0.045, new THREE.MeshStandardMaterial({
      color: 0xffcf7a, emissive: 0xff9a4a, emissiveIntensity: 2.4 }), 0, 0.42, 0);
    flame.scale.set(0.75, 1.5, 0.75); g.add(flame);
    g.userData.flame = flame;
    return g;
  }
  function decorVase() {
    var g = new THREE.Group();
    g.add(cyl(0.07, 0.11, 0.34, mat(0x315c7a), 0, 0.17, 0));
    [[-0.12, 0.52, 0xe88ab0], [0.02, 0.6, 0xffd98a], [0.14, 0.5, 0xff9a7a]].forEach(function (f) {
      var stem = cyl(0.012, 0.012, 0.3, mat(0x3f8a52), f[0] / 2, 0.42, 0);
      stem.rotation.z = -f[0] * 1.4; g.add(stem);
      g.add(sph(0.055, mat(f[2]), f[0], f[1], 0));
    });
    return g;
  }
  function decorLampSmall() {
    var g = new THREE.Group();
    g.add(cyl(0.11, 0.13, 0.04, mat(0x6b4a2a), 0, 0.02, 0));
    g.add(cyl(0.018, 0.018, 0.34, mat(0x6b4a2a), 0, 0.2, 0));
    var shade = cyl(0.1, 0.16, 0.2, new THREE.MeshStandardMaterial({
      color: 0xffb35c, emissive: 0xff9a4a, emissiveIntensity: 0.55, roughness: 0.7 }), 0, 0.46, 0);
    g.add(shade);
    return g;
  }
  var ROW_DECOR = [
    [decorStack, decorGlobe, decorPlant, decorCrate],
    [decorPicture, decorLampSmall, decorVinyl, decorClock],
    [decorPlant, decorCat, decorVase, decorCandle]
  ];
  var flames = [];

  /* ---------- dựng scene ---------- */
  var SHELF = { x0: -1.7, x1: 4.4, planks: [1.42, 2.66, 3.9], top: 5.14, z: -1.05 };
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b1e42);
    scene.fog = new THREE.Fog(0x1b1e42, 17, 32);
    camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);

    scene.add(new THREE.HemisphereLight(0x93a7dd, 0x4a3826, 0.72));
    var key = new THREE.DirectionalLight(0xffe7c4, 1.22);
    key.position.set(4.5, 7, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4;
    key.shadow.camera.left = -7; key.shadow.camera.right = 7;
    key.shadow.camera.top = 7; key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0006;
    scene.add(key);
    fairyLight = new THREE.PointLight(0xffc98a, 8, 7, 1.9);
    fairyLight.position.set(1.2, 4.3, 0.4); scene.add(fairyLight);
    lampLight = new THREE.PointLight(0xffc184, 12.5, 7.5, 1.8);
    lampLight.position.set(-2.3, 2.19, 0.75);
    scene.add(lampLight);

    // tường + sàn + thảm
    var wallTex = canvasTex(512, 512, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#363c72"); grad.addColorStop(0.7, "#303664"); grad.addColorStop(1, "#2a2f5c");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      var seed = 29, rnd = function () { seed = (seed * 31 + 5) % 997; return seed / 997; };
      g.fillStyle = "rgba(255,240,200,.5)";
      for (var i = 0; i < 90; i++) {
        g.globalAlpha = 0.05 + rnd() * 0.16;
        g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 1.4, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    });
    var wall = new THREE.Mesh(new THREE.PlaneGeometry(17, 8.4),
      new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95 }));
    wall.position.set(0, 3.4, -1.62); wall.receiveShadow = true; scene.add(wall);
    // tường bên + trần tạo góc phòng (demo)
    var sideL = new THREE.Mesh(new THREE.PlaneGeometry(7, 8.4), mat(0x2e3364, 0.95));
    sideL.rotation.y = Math.PI / 2; sideL.position.set(-6.4, 3.4, 1.6);
    sideL.receiveShadow = true; scene.add(sideL);
    var sideR = new THREE.Mesh(new THREE.PlaneGeometry(7, 8.4), mat(0x2e3364, 0.95));
    sideR.rotation.y = -Math.PI / 2; sideR.position.set(6.6, 3.4, 1.6);
    sideR.receiveShadow = true; scene.add(sideR);
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(17, 7), mat(0x262a56, 0.98));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 6.1, 1.4); scene.add(ceil);
    // poster tường phải
    var posterTex = canvasTex(256, 340, function (g, w, h) {
      g.fillStyle = "#f7eed9"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#22254e"; g.fillRect(14, 14, w - 28, h - 90);
      g.fillStyle = "#ffd98a"; g.beginPath(); g.arc(w * 0.68, 86, 30, 0, 7); g.fill();
      g.fillStyle = "#3f7a5c"; g.beginPath();
      g.moveTo(14, h - 76); g.lineTo(90, 150); g.lineTo(140, 210); g.lineTo(190, 160);
      g.lineTo(w - 14, h - 76); g.fill();
      g.fillStyle = "#4a2f18"; g.font = "700 40px Caveat,cursive"; g.textAlign = "center";
      g.fillText("stay cozy", w / 2, h - 28);
    });
    var poster = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.13),
      new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.85 }));
    poster.position.set(5.35, 3.9, -1.58); poster.rotation.z = 0.02; scene.add(poster);
    var floorTex = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = "#77522f"; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 64) {
        g.fillStyle = y % 128 ? "#7d5834" : "#6b4828"; g.fillRect(0, y, w, 62);
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, y + 62, w, 2);
        g.fillRect(((y * 7) % w), y, 2, 62);
      }
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(3, 2);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(17, 9),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 2.2);
    floor.receiveShadow = true; scene.add(floor);
    // thảm tím viền nhiều màu dưới bàn (demo 5.6x3.4)
    var rugTex = canvasTex(512, 320, function (g, w, h) {
      g.fillStyle = "#38315c"; g.fillRect(0, 0, w, h);
      var cols = ["#8f5a4a", "#a0865c", "#677d6c", "#5a6f8c", "#86708a"];
      cols.forEach(function (c, i) {
        g.strokeStyle = c; g.lineWidth = 4;
        g.strokeRect(16 + i * 15, 16 + i * 15, w - 32 - i * 30, h - 32 - i * 30);
      });
      g.fillStyle = "rgba(247,238,217,.16)";
      for (var x = 70; x < w - 50; x += 44) for (var y = 60; y < h - 40; y += 44) {
        g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore();
      }
    });
    var rug = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.4),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.98 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0.25, 0.012, 2.35);
    rug.receiveShadow = true; scene.add(rug);

    buildWindow();
    buildShelf();
    buildDesk();
    buildForeground();
    bookGroup = new THREE.Group(); scene.add(bookGroup);

    // bụi sáng
    var dustGeo = new THREE.BufferGeometry(), pos = [];
    for (var i = 0; i < 220; i++) {
      pos.push(-5 + Math.random() * 10, 0.6 + Math.random() * 4.8, -0.8 + Math.random() * 2.6);
    }
    dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xffd9a0, size: 0.022, transparent: true, opacity: 0.55, depthWrite: false }));
    scene.add(dust);
  }

  // Vật tiền cảnh cắt mép khung tạo chiều sâu (demo): cây lớn trái,
  // đèn sàn phải, lưng ghế dưới-trái.
  function buildForeground() {
    // chỉ đèn sàn phải làm tiền cảnh; cây/ghế cắt mép gây rối khung đã bỏ
    var fl = new THREE.Group(); fl.position.set(4.52, 0, 0.85); fl.scale.setScalar(0.86);
    fl.add(cyl(0.3, 0.36, 0.07, mat(0x65401f), 0, 0.035, 0));
    fl.add(cyl(0.035, 0.035, 2.5, mat(0x65401f), 0, 1.3, 0));
    var shade = cyl(0.34, 0.46, 0.55, new THREE.MeshStandardMaterial({
      color: 0xe9dbc0, emissive: 0xffa54e, emissiveIntensity: 0.26, roughness: 0.8,
      side: THREE.DoubleSide }), 0, 2.72, 0);
    fl.add(shade);
    var flLight = new THREE.PointLight(0xffc98a, 4, 6, 1.9);
    flLight.position.set(0, 2.6, 0.2); fl.add(flLight);
    scene.add(fl);
  }

  function buildWindow() {
    var g = new THREE.Group();
    var cx = -3.35, cy = 3.18, w = 2.15, h = 3.25;
    var frameMat = woodMat(0x9c7a52, 0.72);
    var glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: windowTexture() }));
    glass.position.set(cx, cy, -1.56);
    glass.userData = { action: "rain", tip: T.window };
    g.add(glass); clickables.push(glass);
    // khung + thanh chia + rèm + bậu cửa
    g.add(box(w + 0.22, 0.13, 0.14, frameMat, cx, cy + h / 2 + 0.05, -1.5));
    g.add(box(w + 0.3, 0.13, 0.3, frameMat, cx, cy - h / 2 - 0.05, -1.42));
    g.add(box(0.13, h + 0.2, 0.14, frameMat, cx - w / 2 - 0.05, cy, -1.5));
    g.add(box(0.13, h + 0.2, 0.14, frameMat, cx + w / 2 + 0.05, cy, -1.5));
    g.add(box(0.07, h, 0.08, frameMat, cx, cy, -1.52));
    g.add(box(w, 0.07, 0.08, frameMat, cx, cy + 0.32, -1.52));
    [-1, 1].forEach(function (s) {
      var curtain = box(0.34, h + 0.24, 0.1, mat(0x7d4034, 0.95), cx + s * (w / 2 + 0.13), cy, -1.4);
      g.add(curtain);
      for (var i = 0; i < 3; i++) {
        g.add(box(0.05, h + 0.24, 0.13, mat(0x6b362a, 0.95),
          cx + s * (w / 2 + 0.13) + (i - 1) * 0.11, cy, -1.39));
      }
    });
    var plant = decorPlant(); plant.scale.setScalar(0.72);
    plant.position.set(cx - w / 2 + 0.28, cy - h / 2 + 0.02, -1.36); g.add(plant);
    // mưa: đoạn thẳng rơi trước kính
    var N = 340, rp = new Float32Array(N * 6), speeds = [];
    for (var j = 0; j < N; j++) {
      var rx = cx - w / 2 + Math.random() * w, ry = cy - h / 2 + Math.random() * h;
      rp.set([rx, ry, -1.46, rx - 0.035, ry - 0.17, -1.46], j * 6);
      speeds.push(1.6 + Math.random() * 1.8);
    }
    var rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rp, 3));
    rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({
      color: 0xaac8e8, transparent: true, opacity: 0.5 }));
    rain.userData = { speeds: speeds, cx: cx, cy: cy, w: w, h: h };
    g.add(rain);
    scene.add(g);
  }

  function buildShelf() {
    var g = new THREE.Group();
    var wood = woodMat(0x9c7a52, 0.7), woodDark = woodMat(0x74563a, 0.75);
    var w = SHELF.x1 - SHELF.x0, cx = (SHELF.x0 + SHELF.x1) / 2;
    var back = box(w, SHELF.top - 1.36, 0.08, mat(0x2b2f5e, 0.95), cx, (SHELF.top + 1.36) / 2, SHELF.z - 0.26);
    back.castShadow = false; g.add(back);
    g.add(box(0.17, SHELF.top - 1.34, 0.62, wood, SHELF.x0 - 0.04, (SHELF.top + 1.36) / 2, SHELF.z));
    g.add(box(0.17, SHELF.top - 1.34, 0.62, wood, SHELF.x1 + 0.04, (SHELF.top + 1.36) / 2, SHELF.z));
    g.add(box(w + 0.36, 0.18, 0.68, wood, cx, SHELF.top + 0.03, SHELF.z));
    g.add(box(w + 0.36, 0.14, 0.68, woodDark, cx, 1.38, SHELF.z));
    SHELF.planks.forEach(function (y) {
      g.add(box(w + 0.1, 0.09, 0.62, wood, cx, y - 0.045, SHELF.z));
      g.add(box(w + 0.1, 0.03, 0.66, woodMat(0xae8a5f, 0.68), cx, y + 0.008, SHELF.z));
    });
    // dây đèn trên đỉnh kệ
    var bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffd9a0, emissive: 0xffb45e, emissiveIntensity: 1.6 });
    var prev = null;
    for (var i = 0; i <= 21; i++) {
      var fx = SHELF.x0 + 0.15 + (w - 0.3) * i / 21;
      var fy = SHELF.top - 0.13 - Math.abs(Math.sin(i / 21 * Math.PI * 3)) * 0.09;
      var bulb = sph(0.032, bulbMat, fx, fy, SHELF.z + 0.42);
      bulb.castShadow = false; g.add(bulb);
      if (prev) {
        var len = Math.hypot(fx - prev[0], fy - prev[1]);
        var wire = cyl(0.006, 0.006, len, mat(0x2c2418), (fx + prev[0]) / 2, (fy + prev[1]) / 2, SHELF.z + 0.42, 6);
        wire.rotation.z = Math.atan2(fy - prev[1], fx - prev[0]) - Math.PI / 2;
        wire.castShadow = false; g.add(wire);
      }
      prev = [fx, fy];
    }
    scene.add(g);
  }

  function buildDesk() {
    var g = new THREE.Group();
    var wood = woodMat(0x8a6a48, 0.68), woodDark = woodMat(0x74563a, 0.75);
    var top = box(7.4, 0.13, 1.7, wood, 0.35, 0.975, 1.15);
    top.userData = { action: "drawer", tip: T.notebook };
    g.add(top); clickables.push(top);
    g.add(box(7.4, 0.04, 1.74, woodMat(0xa08059, 0.66), 0.35, 1.055, 1.15));
    [[-3.1, 0.45], [3.8, 0.45], [-3.1, 1.85], [3.8, 1.85]].forEach(function (p) {
      g.add(box(0.15, 0.92, 0.15, woodDark, p[0], 0.46, p[1]));
    });
    // hộc tủ 2 ngăn bên phải dưới bàn (demo)
    g.add(box(1.7, 0.78, 1.45, woodDark, 3.0, 0.52, 1.15));
    [0.72, 0.34].forEach(function (y) {
      g.add(box(1.54, 0.3, 0.05, wood, 3.0, y, 1.9));
      g.add(sph(0.045, mat(0xe8c87a, 0.35, 0.7), 3.0, y, 1.95));
    });

    // vở mở trên giá đỡ: đáy vở nằm trên gờ đỡ, không chìm vào mặt bàn.
    // Mặt bàn trên cùng y=1.075; vở 2.55x1.32 nghiêng 0.62rad,
    // tâm y = 1.075 + 0.07(gờ) + sin(0.62)*0.66 = 1.53, đáy z = 1.01+cos(0.62)*0.66 = 1.55.
    g.add(contactShadow(3.1, 1.5, -0.35, 1.082, 1.12, 0.34));
    // đế giá đỡ: ván đế + gờ chặn trước + 2 chân chống sau
    var standBase = rbox(2.62, 0.95, 0.055, 0.025, woodDark, -0.35, 1.105, 1.14);
    standBase.rotation.x = Math.PI / 2; g.add(standBase);
    var lip = rbox(2.62, 0.11, 0.09, 0.035, wood, -0.35, 1.16, 1.58);
    g.add(lip);
    [-1.32, 0.62].forEach(function (x) {
      var leg = rbox(0.09, 0.52, 0.05, 0.02, woodDark, x, 1.3, 0.6);
      leg.rotation.x = -0.3; g.add(leg);
    });
    var nb = new THREE.Group();
    nb.position.set(-0.35, 1.53, 1.01); nb.rotation.set(0.62, 0.035, 0); // yaw nhỏ bù góc camera: gáy thẳng đứng trong khung, không roll
    var cover = rbox(2.58, 1.35, 0.055, 0.03, mat(0x7e3b2c, 0.75), 0, 0, 0);
    cover.rotation.x = Math.PI / 2;
    cover.userData = { action: "drawer", tip: T.notebook };
    nb.add(cover); clickables.push(cover);
    // chồng giấy dưới trang mở (độ dày thật)
    var pageStack = rbox(2.46, 1.26, 0.05, 0.02, mat(0xe9dcc0, 0.95), 0, 0.035, 0);
    pageStack.rotation.x = Math.PI / 2; nb.add(pageStack);
    notebookTex = notebookTexture("", "");
    var pageR = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.22),
      new THREE.MeshStandardMaterial({ map: notebookTex, roughness: 0.92 }));
    pageR.rotation.x = -Math.PI / 2; pageR.rotation.z = 0;
    pageR.position.set(0.615, 0.068, 0);
    pageR.userData = { action: "drawer", tip: T.notebook };
    nb.add(pageR); clickables.push(pageR);
    notebookLeftTex = notebookTexture(T.today, "");
    var pageL = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.22),
      new THREE.MeshStandardMaterial({ map: notebookLeftTex, roughness: 0.92 }));
    pageL.rotation.x = -Math.PI / 2; pageL.rotation.z = 0;
    pageL.position.set(-0.615, 0.068, 0);
    pageL.userData = { action: "drawer", tip: T.notebook };
    nb.add(pageL); clickables.push(pageL);
    // rãnh gáy giữa + vòng xoắn
    nb.add(box(0.035, 0.02, 1.24, mat(0xd8c8a4, 0.9), 0, 0.062, 0));
    for (var i = 0; i < 9; i++) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.01, 8, 18), mat(0x8a6238, 0.4, 0.6));
      ring.position.set(0, 0.07, -0.54 + i * 0.135); ring.rotation.y = Math.PI / 2;
      nb.add(ring);
    }
    g.add(nb);
    // đồ trên bàn: cốc, hộp bút, chồng sách trái; sticky, bút, cây nhỏ phải
    var mug = cyl(0.11, 0.095, 0.2, mat(0x5b8ec4), -2.02, 1.17, 1.66); g.add(mug);
    g.add(cyl(0.1, 0.1, 0.02, mat(0x3a2415, 0.35), -2.02, 1.26, 1.66));
    var mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 10, 22, Math.PI), mat(0xc65a2e));
    mugHandle.position.set(-1.9, 1.17, 1.66); mugHandle.rotation.z = -Math.PI / 2; g.add(mugHandle);
    var pencilCup = cyl(0.1, 0.085, 0.24, mat(0x73568c), -2.48, 1.19, 1.42); g.add(pencilCup);
    [0xe06a35, 0xd9a441, 0x3f74a8].forEach(function (c, i) {
      var pencil = cyl(0.016, 0.016, 0.42, mat(c), -2.51 + i * 0.05, 1.42, 1.42);
      pencil.rotation.z = (i - 1) * 0.22; g.add(pencil);
    });
    var stackDesk = decorStack(); stackDesk.position.set(-2.95, 1.07, 0.92);
    stackDesk.rotation.y = 0.05; g.add(stackDesk);
    var sticky = box(0.34, 0.015, 0.34, mat(0xffdf6b, 0.9), 1.42, 1.09, 1.5);
    sticky.rotation.y = 0.08; g.add(sticky);
    var pen = cyl(0.022, 0.022, 0.62, mat(0xb44a1f, 0.5), 1.2, 1.1, 1.72);
    pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.5; g.add(pen);
    var deskPlant = decorPlant(); deskPlant.scale.setScalar(0.8);
    deskPlant.position.set(1.92, 1.07, 1.5); g.add(deskPlant);

    // đèn bàn trái
    var lamp = new THREE.Group(); lamp.position.set(-2.3, 1.07, 0.85);
    lamp.add(cyl(0.2, 0.24, 0.06, mat(0x6b4a2a), 0, 0.03, 0));
    var stem = cyl(0.028, 0.028, 0.78, mat(0x6b4a2a), 0.08, 0.42, 0);
    stem.rotation.z = -0.18; lamp.add(stem);
    lampShade = cyl(0.17, 0.27, 0.34, new THREE.MeshStandardMaterial({
      color: 0xe9a26b, emissive: 0xff9a55, emissiveIntensity: 0.55, roughness: 0.65,
      side: THREE.DoubleSide }), 0.16, 0.86, 0);
    lampShade.rotation.z = 0.32;
    lampShade.userData = { action: "lamp", tip: T.lampTip };
    lamp.add(lampShade); clickables.push(lampShade);
    var bulbGlow = sph(0.07, new THREE.MeshStandardMaterial({
      color: 0xffe9c4, emissive: 0xffcf7a, emissiveIntensity: 3 }), 0.2, 0.78, 0);
    bulbGlow.castShadow = false; lamp.add(bulbGlow);
    lamp.userData.glow = bulbGlow;
    g.add(lamp);
    buildDesk.lampGroup = lamp;

    buildBoombox(g);
    scene.add(g);
  }

  function buildBoombox(parent) {
    var g = new THREE.Group();
    g.position.set(3.02, 1.075, 1.18); g.rotation.y = -0.1;
    parent.add(contactShadow(2.0, 0.95, 3.02, 1.082, 1.22, 0.36));
    var cream = mat(0xf3e3c2, 0.52), creamLight = mat(0xf8ecd2, 0.5),
      creamDark = mat(0xdcc49c, 0.58), dark = mat(0x4a3421, 0.62),
      accent = mat(0xc65a2e, 0.5), navy = mat(0x2b2f5e, 0.45);
    // chân đế nhỏ nâng thân khỏi mặt bàn
    [-0.62, 0.62].forEach(function (x) {
      g.add(cyl(0.07, 0.085, 0.05, dark, x, 0.025, 0.1));
      g.add(cyl(0.07, 0.085, 0.05, dark, x, 0.025, -0.12));
    });
    // thân bo tròn mọi cạnh + mặt trước nổi lớp
    var body = rbox(1.62, 0.92, 0.46, 0.1, cream, 0, 0.52, 0);
    body.userData = { action: "music", tip: T.music };
    g.add(body); clickables.push(body);
    var face = rbox(1.48, 0.79, 0.07, 0.07, creamLight, 0, 0.52, 0.215);
    face.userData = { action: "music", tip: T.music };
    g.add(face); clickables.push(face);
    // nắp trên bo tròn, hơi thò ra như máy thật
    g.add(rbox(1.56, 0.1, 0.44, 0.045, creamDark, 0, 1.0, 0));
    // tuner lõm: khung navy + vạch tần số + kim cam phát sáng
    g.add(rbox(1.34, 0.2, 0.05, 0.035, navy, 0, 0.82, 0.245));
    for (var ti = 0; ti < 9; ti++) {
      g.add(box(0.012, ti % 4 === 0 ? 0.07 : 0.04, 0.012, mat(0xd8c8a4, 0.6),
        -0.56 + ti * 0.14, 0.79, 0.272));
    }
    g.add(rbox(0.035, 0.14, 0.03, 0.012, new THREE.MeshStandardMaterial({
      color: 0xff8a3c, emissive: 0xff8a3c, emissiveIntensity: 1.5 }), 0.18, 0.83, 0.27));
    // loa lõm: vành gỗ nổi, lòng loa hình phễu chìm, nắp bụi cam ở giữa
    speakers = [];
    [-0.52, 0.52].forEach(function (x) {
      var sp = new THREE.Group(); sp.position.set(x, 0.44, 0.25);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.032, 12, 40), mat(0xa87a48, 0.5));
      rim.castShadow = true; sp.add(rim);
      var dish = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.085, 0.1, 36, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x5a4230, roughness: 0.78, side: THREE.DoubleSide }));
      dish.rotation.x = Math.PI / 2; dish.position.z = -0.035; sp.add(dish);
      var dishBack = cyl(0.215, 0.215, 0.02, mat(0x2e2015, 0.8), 0, 0, -0.075, 36);
      dishBack.rotation.x = Math.PI / 2; sp.add(dishBack);
      var surround = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.02, 10, 36), dark);
      surround.position.z = -0.012; sp.add(surround);
      var cap = sph(0.098, mat(0xb8552f, 0.55), 0, 0, -0.04); cap.scale.z = 0.55; sp.add(cap);
      var hit = cyl(0.24, 0.24, 0.04, new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0.01, 24);
      hit.rotation.x = Math.PI / 2;
      hit.userData = { action: "music", tip: T.music };
      sp.add(hit); clickables.push(hit);
      g.add(sp); speakers.push(sp);
    });
    // cassette có chiều sâu: khung nổi, cửa kính lõm, 2 reel có nan
    var cas = rbox(0.58, 0.42, 0.07, 0.045, navy, 0, 0.46, 0.24);
    cas.userData = { action: "music", tip: T.music };
    g.add(cas); clickables.push(cas);
    g.add(rbox(0.47, 0.2, 0.04, 0.03, mat(0x171a38, 0.35), 0, 0.44, 0.265));
    g.add(rbox(0.47, 0.09, 0.045, 0.02, mat(0xf3e3c2, 0.6), 0, 0.6, 0.262));
    g.add(box(0.4, 0.018, 0.05, accent, 0, 0.585, 0.264));
    reels = [];
    [-0.115, 0.115].forEach(function (x) {
      var reel = new THREE.Group(); reel.position.set(x, 0.44, 0.288);
      var hub = cyl(0.058, 0.058, 0.03, mat(0xf7eed9, 0.5), 0, 0, 0, 20);
      hub.rotation.x = Math.PI / 2; reel.add(hub);
      for (var k = 0; k < 3; k++) {
        var spoke = box(0.018, 0.1, 0.034, mat(0x8a6238, 0.5), 0, 0, 0.002);
        spoke.rotation.z = k * Math.PI / 3; reel.add(spoke);
      }
      g.add(reel); reels.push(reel);
    });
    // hàng phím bo tròn nổi + núm volume có vạch chỉ
    for (var i = 0; i < 5; i++) {
      var keyBtn = rbox(0.125, 0.085, 0.07, 0.028,
        mat(i === 2 ? 0xc65a2e : 0xfff6e0, 0.48), -0.36 + i * 0.175, 0.145, 0.245);
      keyBtn.rotation.x = -0.12; g.add(keyBtn);
    }
    var knob = cyl(0.07, 0.075, 0.075, accent, 0.64, 0.16, 0.25, 28);
    knob.rotation.x = Math.PI / 2; g.add(knob);
    var knobRing = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 10, 32), creamDark);
    knobRing.position.set(0.64, 0.16, 0.285); g.add(knobRing);
    g.add(box(0.016, 0.05, 0.02, mat(0xfff6e0, 0.5), 0.64, 0.195, 0.29));
    var knob2 = cyl(0.05, 0.055, 0.065, creamDark, -0.64, 0.16, 0.245, 24);
    knob2.rotation.x = Math.PI / 2; g.add(knob2);
    // quai xách mềm: ống cong + 2 khớp tròn
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 1.04, 0), new THREE.Vector3(-0.4, 1.24, 0),
      new THREE.Vector3(0, 1.31, 0), new THREE.Vector3(0.4, 1.24, 0),
      new THREE.Vector3(0.42, 1.04, 0)]);
    var handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 24, 0.032, 10),
      mat(0xa87a48, 0.5));
    handle.castShadow = true; g.add(handle);
    [-0.42, 0.42].forEach(function (x) {
      var mount = sph(0.055, creamDark, x, 1.04, 0); mount.scale.y = 0.75; g.add(mount);
    });
    // ăng-ten: đế tròn, thân thon, đầu bi
    g.add(sph(0.05, creamDark, 0.68, 1.03, -0.08));
    var antenna = cyl(0.008, 0.014, 1.0, mat(0xc3ccd4, 0.3, 0.8), 0.92, 1.45, -0.08, 10);
    antenna.rotation.z = -0.48; g.add(antenna);
    g.add(sph(0.03, mat(0xe8eef2, 0.3, 0.7), 1.15, 1.89, -0.08));
    parent.add(g);
  }

  /* ---------- sách môn thật ---------- */
  function rebuildBooks() {
    // gỡ sách cũ khỏi clickables + scene
    clickables = clickables.filter(function (o) { return !o.userData.isBook; });
    while (bookGroup.children.length) {
      var child = bookGroup.children.pop();
      child.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
          if (m.map) m.map.dispose(); m.dispose();
        });
      });
      bookGroup.remove(child);
    }
    flames = [];
    var allItems = data.books.map(function (b, i) { return { name: b.name, selected: b.selected, idx: i }; });
    allItems.push({ name: T.newBook, isNew: true, idx: -1 });
    // Kệ chứa 21 slot/trang (7 sách x 3 tầng, gồm sách Môn mới ở cuối).
    // Vượt 20 môn: chuyển trang kệ bằng nút ‹ ›, không môn nào bị mất.
    var PAGE = 21;
    shelfPages = Math.max(1, Math.ceil(allItems.length / PAGE));
    var selIdx = allItems.findIndex(function (it) { return it.selected; });
    if (selIdx !== shelfLastSel) { shelfManual = false; shelfLastSel = selIdx; }
    if (!shelfManual && selIdx >= 0) shelfPage = Math.floor(selIdx / PAGE);
    shelfPage = Math.min(Math.max(0, shelfPage), shelfPages - 1);
    var items = allItems.slice(shelfPage * PAGE, shelfPage * PAGE + PAGE);
    if (ui.shelfPager) {
      ui.shelfPager.style.display = shelfPages > 1 ? "flex" : "none";
      ui.shelfLabel.textContent = T.shelf + " " + (shelfPage + 1) + "/" + shelfPages;
      ui.shelfPrev.disabled = shelfPage <= 0;
      ui.shelfNext.disabled = shelfPage >= shelfPages - 1;
    }
    var perRow = Math.max(1, Math.ceil(items.length / 3));
    // Sách môn ưu tiên không gian: bề dày co dần khi đông, decor lùi lại.
    var bookW = perRow <= 4 ? 0.4 : perRow === 5 ? 0.38 : perRow === 6 ? 0.36 : 0.34;
    var bookStep = bookW + (perRow <= 4 ? 0.13 : 0.1);
    var rows = [[], [], []];
    items.forEach(function (it, i) { rows[Math.min(2, Math.floor(i / perRow))].push(it); });
    rows.forEach(function (rowItems, r) {
      var plankY = SHELF.planks[2 - r]; // hàng đầu tiên ở tầng trên cùng
      var x = SHELF.x0 + 0.28 + bookW / 2;
      rowItems.forEach(function (it) {
        var color = it.isNew ? 0xf3e6c8 : PALETTE[it.idx % PALETTE.length];
        var hex = "#" + color.toString(16).padStart(6, "0");
        var hgt = it.isNew ? 1.02 : 0.98 + ((it.idx * 37) % 5) * 0.024;
        var spine = new THREE.MeshStandardMaterial({
          map: spineTexture(it.isNew ? "+ Môn mới" : it.name, hex),
          roughness: 0.72,
          emissive: it.selected ? 0xcc7722 : 0x000000,
          emissiveIntensity: it.selected ? 0.16 : 0
        });
        var side = mat(new THREE.Color(color).multiplyScalar(0.82).getHex(), 0.8);
        var pages = mat(0xf6ead2, 0.95);
        var book = new THREE.Mesh(new THREE.BoxGeometry(bookW, hgt, 0.5),
          [side, side, pages, side, spine, side]);
        book.position.set(x, plankY + hgt / 2 + 0.015, SHELF.z + (it.selected ? 0.3 : 0));
        book.rotation.z = it.selected || it.isNew ? 0 : (((it.idx * 53) % 5) - 2) * 0.006;
        book.castShadow = true; book.receiveShadow = true;
        book.userData = {
          isBook: true, action: it.isNew ? "new" : "book", idx: it.idx,
          tip: it.isNew ? T.newBook : it.name + (it.selected
            ? (lang === "en" ? " — click again to open notebook" : " — bấm nữa để mở vở") : "")
        };
        bookGroup.add(book); clickables.push(book);
        if (it.selected) {
          var glow = box(bookW + 0.05, 0.035, 0.56, new THREE.MeshStandardMaterial({
            color: 0xffb35c, emissive: 0xff9a4a, emissiveIntensity: 1.6 }),
            x, plankY + 0.02, SHELF.z + 0.3);
          glow.castShadow = false; bookGroup.add(glow);
        }
        x += bookStep;
      });
      // decor + sách nhỏ lấp đầy mọi ô kệ như demo (không ô trống)
      var decorX = Math.max(x + 0.42, -0.3);
      var makers = ROW_DECOR[r];
      for (var i = 0; i < makers.length && decorX < SHELF.x1 - 0.95; i++) {
        var d = makers[i]();
        d.scale.setScalar(perRow >= 6 ? 0.95 : 1.12);
        d.position.set(decorX, plankY + 0.015, SHELF.z);
        bookGroup.add(d);
        if (d.userData.flame) flames.push(d.userData.flame);
        decorX += perRow >= 6 ? 0.78 : 0.88;
      }
      // cụm sách nhỏ màu trầm cố định lấp cuối tầng
      var fillerCols = [0x4a7396, 0x9c4636, 0x4a7d5c, 0xc79a45, 0x77618f, 0xc96a42];
      var fx2 = Math.max(decorX + 0.05, SHELF.x1 - 1.05);
      for (var f = 0; f < 6 && fx2 < SHELF.x1 - 0.12; f++) {
        var fh = 0.78 + ((f * 29 + r * 13) % 4) * 0.05;
        var fb = box(0.13, fh, 0.42, mat(fillerCols[(f + r * 2) % 6], 0.8),
          fx2, plankY + fh / 2 + 0.015, SHELF.z);
        fb.rotation.z = f === 5 ? -0.04 : 0;
        bookGroup.add(fb);
        fx2 += 0.155;
      }
    });
    // vở trên bàn theo môn đang chọn
    var selName = data.title || (data.books.filter(function (b) { return b.selected; })[0] || {}).name || "";
    if (selName !== notebookName) {
      notebookName = selName;
      var fresh = notebookTexture(selName, data.stats);
      notebookTex.image = fresh.image; notebookTex.needsUpdate = true;
    }
    var todaySig = (data.today || []).join("|");
    if (notebookLeftTex && todaySig !== notebookTodaySig) {
      notebookTodaySig = todaySig;
      var lines = (data.today || []).slice(0, 5).map(function (t) { return "☐ " + t; }).join("\n");
      var freshL = notebookTexture(T.today, lines);
      notebookLeftTex.image = freshL.image; notebookLeftTex.needsUpdate = true;
    }
  }

  /* ---------- overlay UI ---------- */
  function greeting() {
    var h = +new Intl.DateTimeFormat("en-GB",
      { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Bangkok" }).format(new Date());
    if (lang === "en") return h < 11 ? "Good morning" : h < 14 ? "Good noon" : h < 18 ? "Good afternoon" : "Good evening";
    return h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
  }
  function buildUI() {
    var uiRoot = el("div", "h3d-ui");
    var tl = el("div", "h3d-top-left");
    var greet = el("div", "h3d-greet",
      '<div class="hi">' + esc(greeting()) + ', <b>Khoi</b></div><div class="when"></div>');
    tl.appendChild(greet);
    var subj = el("div", "h3d-subject");
    ui.subjectName = el("span", "h3d-subject-name", "");
    var openBtn = el("button", "h3d-chip h3d-open", "📖 " + T.open); openBtn.type = "button";
    openBtn.addEventListener("click", function () { toggleDrawer(true); });
    subj.appendChild(ui.subjectName); subj.appendChild(openBtn);
    tl.appendChild(subj);
    uiRoot.appendChild(tl);
    ui.when = greet.querySelector(".when");

    var tr = el("div", "h3d-top-right");
    var searchBtn = el("button", "h3d-chip", "⌕ " + T.search); searchBtn.type = "button";
    searchBtn.addEventListener("click", function () {
      ui.search.classList.toggle("open");
      if (ui.search.classList.contains("open")) ui.searchInput.focus();
    });
    var aiBtn = el("button", "h3d-chip", "✦ " + T.ai); aiBtn.type = "button";
    aiBtn.addEventListener("click", function () { clickTopAction(/AI/i); });
    var newBtn = el("button", "h3d-chip", T.newCourse); newBtn.type = "button";
    newBtn.addEventListener("click", function () { if (data && data.newBook) data.newBook.click(); });
    uiRoot.appendChild(tr);

    ui.search = el("div", "h3d-search");
    ui.searchInput = el("input"); ui.searchInput.placeholder = T.searchPh;
    ui.searchInput.setAttribute("aria-label", T.searchPh);
    ui.searchResults = el("div", "h3d-search-results");
    ui.search.appendChild(ui.searchInput); ui.search.appendChild(ui.searchResults);
    ui.searchInput.addEventListener("input", proxySearch);
    uiRoot.appendChild(ui.search);

    var bl = el("div", "h3d-bottom-left");
    ui.rainBtn = el("button", "h3d-chip", "🌧 " + T.rain); ui.rainBtn.type = "button";
    ui.rainBtn.setAttribute("aria-pressed", "true");
    ui.rainBtn.addEventListener("click", function () { setRain(!rainOn); });
    ui.lampBtn = el("button", "h3d-chip", "💡 " + T.lamp); ui.lampBtn.type = "button";
    ui.lampBtn.setAttribute("aria-pressed", "true");
    ui.lampBtn.addEventListener("click", function () { setLamp(!lampOn); });
    var viewBtn = el("button", "h3d-chip", "◎ " + T.view); viewBtn.type = "button";
    viewBtn.addEventListener("click", function () {
      targetYaw = 0; targetPitch = 0; targetRadius = defaultRadius();
    });
    tr.appendChild(ui.rainBtn); tr.appendChild(ui.lampBtn); tr.appendChild(viewBtn);
    [searchBtn, aiBtn, newBtn].forEach(function (b) { b.classList.add("h3d-chip-sm"); });
    bl.appendChild(searchBtn); bl.appendChild(aiBtn); bl.appendChild(newBtn);
    uiRoot.appendChild(bl);
    uiRoot.appendChild(el("div", "h3d-hint", esc(T.hint)));
    ui.shelfPager = el("div", "h3d-shelf-pager");
    ui.shelfPrev = el("button", "h3d-chip h3d-chip-sm", "‹"); ui.shelfPrev.type = "button";
    ui.shelfPrev.setAttribute("aria-label", T.shelf + " -");
    ui.shelfLabel = el("span", "h3d-shelf-label", "");
    ui.shelfNext = el("button", "h3d-chip h3d-chip-sm", "›"); ui.shelfNext.type = "button";
    ui.shelfNext.setAttribute("aria-label", T.shelf + " +");
    ui.shelfPrev.addEventListener("click", function () {
      if (shelfPage > 0) { shelfPage--; shelfManual = true; rebuildBooks(); }
    });
    ui.shelfNext.addEventListener("click", function () {
      if (shelfPage < shelfPages - 1) { shelfPage++; shelfManual = true; rebuildBooks(); }
    });
    ui.shelfPager.appendChild(ui.shelfPrev);
    ui.shelfPager.appendChild(ui.shelfLabel);
    ui.shelfPager.appendChild(ui.shelfNext);
    ui.shelfPager.style.display = "none";
    uiRoot.appendChild(ui.shelfPager);
    ui.tooltip = el("div", "h3d-tooltip");
    uiRoot.appendChild(ui.tooltip);

    ui.scrim = el("div", "h3d-scrim");
    ui.scrim.addEventListener("click", function () { toggleDrawer(false); });
    uiRoot.appendChild(ui.scrim);
    ui.drawer = el("div", "h3d-drawer");
    ui.drawer.setAttribute("aria-label", T.open);
    uiRoot.appendChild(ui.drawer);
    root.appendChild(uiRoot);
  }
  function clickTopAction(re) {
    var btns = document.querySelectorAll(".cozy-home .cozy-top-actions button");
    for (var i = 0; i < btns.length; i++) {
      if (re.test(btns[i].textContent)) { btns[i].click(); return; }
    }
  }
  function proxySearch() {
    var orig = document.querySelector(".cozy-home .cozy-search input");
    if (!orig) return;
    var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    if (orig._valueTracker) orig._valueTracker.setValue("");
    setter.call(orig, ui.searchInput.value);
    orig.dispatchEvent(new Event("input", { bubbles: true }));
    var query = ui.searchInput.value, attempt = 0;
    (function collect() {
      if (ui.searchInput.value !== query) return;
      var box = document.querySelector(".cozy-home .cozy-search-results");
      var btns = box ? box.querySelectorAll("button") : [];
      var settled = btns.length || (box && box.querySelector("p"));
      if (!settled && query.trim() && attempt++ < 16) {
        setTimeout(collect, 500); return;
      }
      ui.searchResults.innerHTML = "";
      if (!query.trim()) return;
      if (!btns.length) {
        ui.searchResults.appendChild(el("p", null, esc(T.noResult)));
        return;
      }
      Array.prototype.forEach.call(btns, function (b) {
        var clone = el("button", null, esc(b.textContent.trim()));
        clone.type = "button";
        clone.addEventListener("click", function () {
          ui.search.classList.remove("open"); b.click();
        });
        ui.searchResults.appendChild(clone);
      });
    })();
  }
  function toggleDrawer(open) {
    if (!ui.drawer) return;
    ui.drawer.classList.toggle("open", open);
    ui.scrim.classList.toggle("show", open);
  }
  function refreshUI() {
    var sel = data.books.filter(function (b) { return b.selected; })[0];
    var name = data.title || (sel && sel.name) || (lang === "en" ? "No course yet" : "Chưa có môn học");
    ui.subjectName.innerHTML = esc(name) +
      (data.stats ? "<small>" + esc(data.stats) + "</small>" : "");
    var d = new Date();
    ui.when.textContent = d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN",
      { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Bangkok" }) + " · " +
      d.toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN",
        { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });
    // drawer
    ui.drawer.innerHTML = "";
    var close = el("button", "h3d-drawer-close", "✕"); close.type = "button";
    close.title = T.close; close.setAttribute("aria-label", T.close);
    close.addEventListener("click", function () { toggleDrawer(false); });
    ui.drawer.appendChild(close);
    ui.drawer.appendChild(el("h2", null, esc(name)));
    if (data.stats) ui.drawer.appendChild(el("p", "h3d-stats", esc(data.stats)));
    if (data.today.length) {
      ui.drawer.appendChild(el("div", "h3d-today",
        "<b>" + esc(T.today) + "</b>" + data.today.map(esc).join("<br>")));
    }
    var mods = el("div", "h3d-modules");
    data.pills.forEach(function (p) {
      var isOpen = /mở môn|open course/i.test(p.label);
      var b = el("button", isOpen ? "primary" : null, esc(p.label));
      b.type = "button";
      b.addEventListener("click", function () { toggleDrawer(false); p.node.click(); });
      mods.appendChild(b);
    });
    if (!data.books.length) {
      var nb = el("button", "primary", esc(T.newCourse)); nb.type = "button";
      nb.addEventListener("click", function () {
        toggleDrawer(false); if (data.newBook) data.newBook.click();
      });
      mods.appendChild(nb);
    }
    ui.drawer.appendChild(mods);
  }

  function setRain(on) {
    rainOn = on;
    if (rain) rain.visible = on;
    if (ui.rainBtn) ui.rainBtn.setAttribute("aria-pressed", String(on));
  }
  function setLamp(on) {
    lampOn = on;
    if (lampLight) lampLight.visible = on;
    if (lampShade) lampShade.material.emissiveIntensity = on ? 0.75 : 0.04;
    if (buildDesk.lampGroup) buildDesk.lampGroup.userData.glow.visible = on;
    if (fairyLight) fairyLight.intensity = on ? 8 : 4;
    if (ui.lampBtn) ui.lampBtn.setAttribute("aria-pressed", String(on));
  }

  /* ---------- tương tác canvas ---------- */
  function pick(ev) {
    var r = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    scene.updateMatrixWorld(); // máy chậm: sách mới dựng chưa qua frame render
    var hits = raycaster.intersectObjects(clickables, false);
    return hits.length ? hits[0].object : null;
  }
  function openMusicPopup() {
    var box = document.getElementById("music-box");
    if (!box) return;
    if (!box.classList.contains("open")) {
      var lid = box.querySelector(".mb-lid");
      if (lid) lid.click(); else box.classList.add("open");
    }
  }
  function onPick(obj) {
    if (!obj || !data) return;
    var u = obj.userData;
    if (u.action === "book") {
      var book = data.books[u.idx];
      if (!book) return;
      if (book.selected) toggleDrawer(true);
      else book.node.click();
    } else if (u.action === "new") {
      if (data.newBook) data.newBook.click();
    } else if (u.action === "music") openMusicPopup();
    else if (u.action === "drawer") toggleDrawer(true);
    else if (u.action === "rain") setRain(!rainOn);
    else if (u.action === "lamp") setLamp(!lampOn);
  }
  function bindCanvas() {
    canvas.addEventListener("pointerdown", function (ev) {
      dragging = true; dragMoved = 0;
      downX = lastX = ev.clientX; downY = lastY = ev.clientY;
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    canvas.addEventListener("pointermove", function (ev) {
      if (dragging) {
        var dx = ev.clientX - lastX, dy = ev.clientY - lastY;
        lastX = ev.clientX; lastY = ev.clientY;
        dragMoved = Math.max(dragMoved, Math.hypot(ev.clientX - downX, ev.clientY - downY));
        if (dragMoved > 4) {
          targetYaw = THREE.MathUtils.clamp(targetYaw - dx * 0.0022, -0.42, 0.42);
          targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0016, -0.1, 0.24);
          idleAt = performance.now();
          ui.tooltip.classList.remove("show");
        }
        return;
      }
      var hit = pick(ev);
      if (hit && hit.userData.tip) {
        var r = root.getBoundingClientRect();
        ui.tooltip.textContent = hit.userData.tip;
        ui.tooltip.style.left = (ev.clientX - r.left) + "px";
        ui.tooltip.style.top = (ev.clientY - r.top) + "px";
        ui.tooltip.classList.add("show");
        canvas.style.cursor = "pointer";
      } else {
        ui.tooltip.classList.remove("show");
        canvas.style.cursor = "grab";
      }
    });
    canvas.addEventListener("pointerup", function (ev) {
      var wasDrag = dragMoved > 6;
      dragging = false;
      if (!wasDrag) onPick(pick(ev));
    });
    canvas.addEventListener("pointerleave", function () {
      dragging = false; ui.tooltip.classList.remove("show");
    });
    canvas.addEventListener("wheel", function (ev) {
      ev.preventDefault();
      targetRadius = THREE.MathUtils.clamp(
        targetRadius + Math.sign(ev.deltaY) * 0.45, defaultRadius() * 0.55, defaultRadius() * 1.25);
      idleAt = performance.now();
    }, { passive: false });
  }

  /* ---------- vòng render ---------- */
  function defaultRadius() {
    var a = innerWidth / Math.max(1, innerHeight);
    return Math.max(9.15, 13.8 / a);
  }
  function resize() {
    if (!renderer || !root) return;
    var w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect > 1.05 ? 42 : 50;
    camera.updateProjectionMatrix();
  }
  var clock = new THREE.Clock();
  function frame() {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    var dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    // camera orbit mượt + đung đưa nhẹ khi để yên
    var idle = !reduced && performance.now() - idleAt > 5000 && !dragging;
    var swayYaw = idle ? Math.sin(t * 0.16) * 0.045 : 0;
    var swayPitch = idle ? Math.sin(t * 0.11) * 0.014 : 0;
    yaw += (targetYaw + swayYaw - yaw) * 0.055;
    pitch += (targetPitch + swayPitch - pitch) * 0.055;
    radius += (targetRadius - radius) * 0.07;
    // hướng demo normalize(0.10,0.16,1): lệch phải + cao, nhìn chéo nhẹ
    var elev = 0.158 + pitch, azim = 0.062 + yaw;
    var target = new THREE.Vector3(0.05, 2.38, -0.7);
    camera.position.set(
      target.x + Math.sin(azim) * Math.cos(elev) * radius,
      target.y + Math.sin(elev) * radius,
      target.z + Math.cos(azim) * Math.cos(elev) * radius);
    camera.lookAt(target);
    // mưa rơi
    if (rain && rainOn && !reduced) {
      var pos = rain.geometry.attributes.position, u = rain.userData;
      for (var i = 0; i < u.speeds.length; i++) {
        var y = pos.getY(i * 2) - u.speeds[i] * dt;
        if (y < u.cy - u.h / 2) y = u.cy + u.h / 2;
        pos.setY(i * 2, y); pos.setY(i * 2 + 1, y - 0.17);
      }
      pos.needsUpdate = true;
    }
    if (dust && !reduced) dust.rotation.y = t * 0.008;
    if (fairyLight && lampOn && !reduced) {
      fairyLight.intensity = 8 + Math.sin(t * 7.3) * 0.6 + Math.sin(t * 13.7) * 0.4;
    }
    flames.forEach(function (f, i) {
      var s = 1 + Math.sin(t * 9 + i * 2.1) * 0.16;
      f.scale.set(0.75 * s, 1.5 * (2 - s) * 0.92, 0.75 * s);
    });
    var box = document.getElementById("music-box");
    var playing = box && box.classList.contains("playing");
    if (playing && !reduced) {
      reels.forEach(function (r, i) { r.rotation.z -= dt * (i ? 5.2 : 3.4); });
      speakers.forEach(function (s, i) {
        var k = 1 + Math.sin(t * 10 + i) * 0.035;
        s.scale.set(k, k, 1);
      });
    }
    renderer.render(scene, camera);
  }

  /* ---------- bật/tắt theo trang ---------- */
  function ensureBackdrop() {
    var bd = document.getElementById("home3d-backdrop");
    if (!bd) {
      bd = el("div"); bd.id = "home3d-backdrop";
      document.body.appendChild(bd);
    }
    return bd;
  }
  function syncBackdrop() {
    var box = document.getElementById("music-box");
    var show = active && box && box.classList.contains("open");
    ensureBackdrop().classList.toggle("show", !!show);
  }
  function init() {
    root = el("div"); root.id = "home3d";
    root.setAttribute("aria-label", lang === "en" ? "3D study room" : "Phòng học 3D");
    document.body.appendChild(root);
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch (e) {
      failed = true; root.remove(); root = null;
      return false;
    }
    if (!renderer.getContext()) { failed = true; root.remove(); root = null; return false; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    canvas = renderer.domElement;
    root.appendChild(canvas);
    buildScene();
    buildUI();
    bindCanvas();
    targetRadius = radius = defaultRadius();
    resize();
    addEventListener("resize", resize);
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        toggleDrawer(false);
        if (ui.search) ui.search.classList.remove("open");
      }
    });
    // backdrop popup nhạc theo class open của music-box
    var watchBox = function () {
      var box = document.getElementById("music-box");
      if (box && !box.dataset.h3dWatched) {
        box.dataset.h3dWatched = "1";
        new MutationObserver(syncBackdrop).observe(box,
          { attributes: true, attributeFilter: ["class"] });
      }
      syncBackdrop();
    };
    watchBox();
    setInterval(watchBox, 1500);
    return true;
  }
  var emptySince = 0;
  function activate(d) {
    // React có khoảnh khắc render rỗng khi tải lại state: đừng xóa sách 3D
    // theo trạng thái thoáng qua đó, chỉ chấp nhận rỗng nếu kéo dài >3.5s
    // (xóa môn cuối cùng thật) — interval 4s sẽ kiểm tra lại.
    if (!d.books.length && data && data.books.length) {
      if (!emptySince) emptySince = performance.now();
      if (performance.now() - emptySince < 3500) {
        var tr0 = document.querySelector("#music-box .mb-transport");
        var ct0 = document.querySelector("#music-box .mb-controls");
        if (tr0 && ct0 && tr0.parentNode !== ct0) ct0.appendChild(tr0);
        return;
      }
    } else emptySince = 0;
    data = d;
    if (!root && !init()) return;
    if (!active) {
      active = true;
      root.style.display = "block";
      document.body.classList.add("sa-home3d");
      // máy phát gọn nằm ở body, không bị ẩn theo .cozy-home
      var box = document.getElementById("music-box");
      if (box && box.parentNode !== document.body) document.body.appendChild(box);
      resize();
      clock.getDelta();
      cancelAnimationFrame(raf);
      frame();
    }
    // nút transport nằm trong mặt boombox 2D (ẩn ở 3D): chuyển vào player kem
    // (kiểm tra mỗi lần activate vì music-box có thể render sau scene)
    var boxEl = document.getElementById("music-box");
    if (boxEl && boxEl.parentNode !== document.body) document.body.appendChild(boxEl);
    var transport = document.querySelector("#music-box .mb-transport");
    var controls = document.querySelector("#music-box .mb-controls");
    if (transport && controls && transport.parentNode !== controls) {
      controls.appendChild(transport);
      // ép repaint layer player sau khi thêm hàng nút (tránh khung hình cũ)
      if (boxEl) {
        boxEl.style.visibility = "hidden";
        void boxEl.offsetHeight;
        requestAnimationFrame(function () { boxEl.style.visibility = ""; });
      }
    }
    var sig = signature(d);
    if (sig !== lastSig) {
      lastSig = sig;
      rebuildBooks();
      refreshUI();
    }
    syncBackdrop();
  }
  function deactivate() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    if (root) root.style.display = "none";
    document.body.classList.remove("sa-home3d");
    document.body.classList.remove("sa-h3d-dialog");
    var transport = document.querySelector("#music-box .mb-controls .mb-transport");
    var keyrow = document.querySelector("#music-box .mb-keyrow");
    if (transport && keyrow) {
      var vol = keyrow.querySelector(".home-volwrap");
      if (vol) keyrow.insertBefore(transport, vol); else keyrow.appendChild(transport);
    }
    toggleDrawer(false);
    if (ui.search) ui.search.classList.remove("open");
    syncBackdrop();
  }
  var scheduled = false;
  function check() {
    if (failed) return;
    // modal trong .cozy-home nằm dưới scene do stacking context của app:
    // hạ z-index scene khi modal mở để form hiện trên 3D
    document.body.classList.toggle("sa-h3d-dialog",
      !!document.querySelector('.cozy-home [role="dialog"]'));
    var d = readHome();
    if (d) activate(d); else deactivate();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      try { check(); } catch (e) {
        // lỗi 3D bất ngờ: quay lại 2D, không chặn app
        failed = true; deactivate();
        if (root) { root.remove(); root = null; }
        document.body.classList.remove("sa-home3d");
        document.body.classList.remove("sa-h3d-dialog");
      }
    }, 0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule);
  else schedule();
  new MutationObserver(schedule).observe(document.body,
    { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ["class"] });
  setInterval(schedule, 4000);
})();
