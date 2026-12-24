// Hộp nhạc: import yt-dlp/ffmpeg + phát nền khi học. Nằm ngoài React root
// nên chuyển module/môn không làm dừng nhạc.
(function () {
  var lang = "vi";
  try { lang = localStorage.getItem("studyapp-lang") === "en" ? "en" : "vi"; } catch (e) {}
  var T = lang === "en" ? {
    box: "Retro music box", empty: "No tracks yet — open the lid and import some music.",
    import: "Import music", url: "Paste Spotify / SoundCloud / YouTube link…",
    preview: "Preview", importing: "Importing…", choose: "Choose tracks to import",
    importSel: "Import selected", local: "Add audio file", library: "Library",
    note: "Only import content you may use · stored on this machine",
    tools: "Download music tools", cancel: "Cancel", del: "Delete track",
    shuffle: "Shuffle", repeat: "Repeat", queue: "Up next", close: "Collapse", closePanel: "Collapse music panel (Esc) — player stays visible, music keeps playing",
  } : {
    box: "Hộp nhạc retro", empty: "Chưa có bài nào — mở nắp hộp để nhập nhạc.",
    import: "Nhập nhạc", url: "Dán link Spotify / SoundCloud / YouTube…",
    preview: "Xem trước", importing: "Đang nhập…", choose: "Chọn bài để nhập",
    importSel: "Nhập bài đã chọn", local: "Thêm file audio", library: "Thư viện nhạc",
    note: "Chỉ nhập nội dung bạn có quyền dùng · lưu trên máy này",
    tools: "Tải công cụ nhạc", cancel: "Hủy", del: "Xóa bài",
    shuffle: "Phát ngẫu nhiên", repeat: "Lặp lại", queue: "Hàng đợi", close: "Thu gọn", closePanel: "Thu gọn panel nhạc (Esc) — máy vẫn hiện, nhạc vẫn phát",
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(sec) {
    if (!isFinite(sec) || sec == null) return "--:--";
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  function api(action, args) {
    return fetch("/actions", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: action, args: args || {} }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) throw new Error(d.message || "Lỗi máy chủ local.");
        return d.data;
      });
  }

  var tracks = [], queue = [], currentId = null, playlists = [], history = [], filter = "all";
  var shuffle = false, repeat = 0; // 0 tắt, 1 lặp danh sách, 2 lặp một bài
  var previewItems = [], previewTitle = "";
  var audio = new Audio();
  audio.preload = "metadata";
  try { audio.volume = Number(localStorage.getItem("studyapp-music-vol") || 0.8); } catch (e) { audio.volume = 0.8; }

  var box = el("section"); box.id = "music-box"; box.setAttribute("aria-label", T.box);
  var lid = el("button", "mb-lid"); lid.type = "button";
  lid.setAttribute("aria-expanded", "false");
  lid.appendChild(el("span", null, "📻 " + T.box));
  var crank = el("span", "mb-crank", "◉ ◉"); crank.setAttribute("aria-hidden", "true");
  lid.appendChild(crank);
  var body = el("div", "mb-body");
  var stage = el("div", "mb-stage");
  var vinyl = el("div", "mb-vinyl"); vinyl.setAttribute("aria-hidden", "true");
  var now = el("div", "mb-now");
  var titleEl = el("div", "mb-title", T.empty);
  var artistEl = el("div", "mb-artist", "");
  now.appendChild(titleEl); now.appendChild(artistEl);
  stage.appendChild(vinyl); stage.appendChild(now);

  var controls = el("div", "mb-controls");
  var prevBtn = el("button", "mb-btn", "⏮"); prevBtn.type = "button"; prevBtn.title = "Bài trước";
  var playBtn = el("button", "mb-btn main", "▶"); playBtn.type = "button"; playBtn.title = "Phát / tạm dừng";
  var nextBtn = el("button", "mb-btn", "⏭"); nextBtn.type = "button"; nextBtn.title = "Bài tiếp";
  var seek = el("input", "mb-seek"); seek.type = "range"; seek.min = "0"; seek.max = "1000"; seek.value = "0";
  seek.setAttribute("aria-label", "Tua nhạc");
  var timeEl = el("span", "mb-time", "0:00 / --:--");
  var transport = el("span", "mb-transport");
  transport.appendChild(prevBtn); transport.appendChild(playBtn); transport.appendChild(nextBtn);
  controls.appendChild(transport);

  var panel = el("div", "mb-panel");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", T.box);
  // Thanh tiêu đề dính trên cùng panel: nút đóng luôn nhìn thấy kể cả khi cuộn.
  var panelHead = el("div", "mb-panel-head");
  panelHead.appendChild(el("span", "mb-panel-title", "♪ " + T.box));
  var closeBtn = el("button", "mb-close", "✕ " + T.close);
  closeBtn.type = "button"; closeBtn.title = T.closePanel;
  closeBtn.setAttribute("aria-label", T.closePanel);
  panelHead.appendChild(closeBtn);
  panel.appendChild(panelHead);
  // Tua bài nằm trong panel (trang chủ tua bằng cách kéo kim tuner trên mặt máy).
  var seekRow = el("div", "mb-row mb-seekrow");
  seekRow.appendChild(el("span", "mb-seeklabel", lang === "en" ? "Seek" : "Tua bài"));
  seekRow.appendChild(seek); seekRow.appendChild(timeEl);
  panel.appendChild(seekRow);
  panel.appendChild(el("h3", null, T.import));
  var urlRow = el("div", "mb-row");
  var urlInput = el("input", "mb-input"); urlInput.placeholder = T.url;
  urlInput.setAttribute("aria-label", T.url);
  var previewBtn = el("button", "mb-action", T.preview); previewBtn.type = "button";
  urlRow.appendChild(urlInput); urlRow.appendChild(previewBtn);
  panel.appendChild(urlRow);
  var saveRow = el("div", "mb-row"); saveRow.style.marginTop = "8px";
  var saveBtn = el("button", "mb-action", lang==="en" ? "▶ Play now" : "▶ Phát ngay"); saveBtn.type="button";
  saveBtn.title = lang==="en" ? "Single video plays instantly as stream; a real playlist asks how many tracks" : "Video đơn phát stream ngay; playlist thật sẽ hỏi chọn số bài";
  var savePl = el("select", "mb-select"); savePl.setAttribute("aria-label","Playlist lưu vào");
  var bgLabel = el("label", "mb-bgdl");
  var bgCheck = el("input"); bgCheck.type = "checkbox"; bgCheck.checked = false; // mặc định KHÔNG tải file, chỉ stream
  bgLabel.appendChild(bgCheck);
  bgLabel.appendChild(document.createTextNode(lang==="en" ? " Download to library (optional)" : " Tải về thư viện (tùy chọn)"));
  bgLabel.title = lang==="en" ? "Off by default: streaming does not download any file. Turn on to also save files to your library." : "Mặc định tắt: nghe stream không tải file nào. Bật lên mới lưu file về thư viện.";
  var importPlBtn = el("button", "mb-action", lang==="en" ? "Import playlist" : "Import playlist"); importPlBtn.type="button";
  importPlBtn.title = lang==="en" ? "Paste a YouTube/Spotify playlist link, preview and choose tracks" : "Dán link playlist YouTube/Spotify, xem trước rồi chọn bài import";
  saveRow.appendChild(saveBtn); saveRow.appendChild(importPlBtn); saveRow.appendChild(savePl); saveRow.appendChild(bgLabel); panel.appendChild(saveRow);
  panel.appendChild(el("p", "mb-note", lang==="en"
    ? "A single video link plays instantly as a stream (list/mix/radio ignored) and does NOT download any file. Files are saved only if you turn on \"Download to library\" or tap ⬇ on a track. Spotify links are matched to YouTube and play instantly, no Spotify sign-in needed."
    : "Link video đơn phát stream ngay (bỏ list/mix/radio), KHÔNG tự tải file. Chỉ khi bật \"Tải về thư viện\" hoặc bấm ⬇ ở từng bài mới tải. Playlist thật mới hỏi chọn số bài. Link Spotify tự khớp sang YouTube để phát ngay, không cần đăng nhập Spotify."));
  var embedPlaying=false, lastAdvanceAt=0;
  function advance(auto){
    var now=Date.now(); if(now-lastAdvanceAt<1200)return; lastAdvanceAt=now;
    if(auto&&repeat===2){var t=currentTrack();if(t&&t.source==="spotify"){playTrack(t.id,true);}else if(t&&t.url){audio.currentTime=0;audio.play().catch(function(){});}return;}
    var pool=visibleTracks().length?visibleTracks():tracks;
    pool=pool.filter(function(x){return x.url||x.source==="spotify";});
    var idx=pool.findIndex(function(x){return x.id===currentId;});
    if(auto&&!shuffle&&repeat===0&&idx>=pool.length-1){renderNow();return;}
    step(1);
  }
  function stopEmbed(){ embedPlaying=false; }
  var status = el("div", "mb-status", "");
  var progress = el("div", "mb-progress"); var progressBar = el("i");
  progress.appendChild(progressBar);
  panel.appendChild(status); panel.appendChild(progress);
  var retryBtn = el("button", "mb-action", lang==="en" ? "↻ Retry failed" : "↻ Thử lại bài lỗi");
  retryBtn.type="button"; retryBtn.style.display="none"; retryBtn.style.marginTop="8px";
  retryBtn.addEventListener("click", function(){
    retryBtn.disabled=true; setStatus(lang==="en"?"Retrying…":"Đang thử lại…",0);
    api("musicRetryImport",{}).then(function(r){ setStatus(r.message,0); if(r.started)pollImport(true); })
      .catch(function(e){setStatus(e.message);}).finally(function(){retryBtn.disabled=false;});
  });
  panel.appendChild(retryBtn);

  var previewBox = el("div");
  panel.appendChild(previewBox);

  var localRow = el("div", "mb-row"); localRow.style.marginTop = "10px";
  var fileInput = el("input"); fileInput.type = "file";
  fileInput.accept = "audio/*,.mp3,.m4a,.ogg,.opus,.wav,.flac,.webm";
  fileInput.multiple = true; fileInput.style.display = "none";
  var localBtn = el("button", "mb-action ghost", "📁 " + T.local); localBtn.type = "button";
  var toolsBtn = el("button", "mb-action ghost", T.tools); toolsBtn.type = "button";
  localRow.appendChild(localBtn); localRow.appendChild(toolsBtn); localRow.appendChild(fileInput);
  panel.appendChild(localRow);
  panel.appendChild(el("p", "mb-note", T.note));

  var libHead = el("div", "mb-row"); libHead.style.marginTop = "14px";
  libHead.appendChild(el("h3", null, T.library));
  var shuffleBtn = el("button", "mb-btn", "🔀"); shuffleBtn.type = "button"; shuffleBtn.title = T.shuffle;
  shuffleBtn.style.color = "#6b4d22"; shuffleBtn.style.background = "#f0dfba";
  var repeatBtn = el("button", "mb-btn", "🔁"); repeatBtn.type = "button"; repeatBtn.title = T.repeat;
  repeatBtn.style.color = "#6b4d22"; repeatBtn.style.background = "#f0dfba";
  var vol = el("input", "mb-vol"); vol.type = "range"; vol.min = "0"; vol.max = "1"; vol.step = "0.01";
  vol.value = String(audio.volume); vol.setAttribute("aria-label", "Âm lượng");
  libHead.appendChild(shuffleBtn); libHead.appendChild(repeatBtn); libHead.appendChild(vol);
  panel.appendChild(libHead);
  var filters = el("div", "mb-filters"); panel.appendChild(filters);
  var list = el("div", "mb-list");
  panel.appendChild(list);

  // Mặt boombox thật (trang chủ): loa/cassette/nút đều bấm được, không phải ảnh.
  var face = el("div", "mb-face");
  face.innerHTML =
    '<span class="mb-handle" aria-hidden="true"></span>' +
    '<span class="mb-antenna" aria-hidden="true"></span>' +
    '<div class="mb-tuner" role="slider" tabindex="0" aria-label="Tua bài" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<span class="mb-ticks" aria-hidden="true"></span><i class="mb-needle" aria-hidden="true"></i>' +
      '<span class="mb-lcd"><b class="mb-led" aria-hidden="true"></b>' +
      '<span class="mb-lcd-name"></span><span class="mb-lcd-time">0:00 / --:--</span></span></div>' +
    '<button type="button" class="mb-speaker left" aria-label="Tắt / mở tiếng"><i></i></button>' +
    '<button type="button" class="mb-cassette" aria-label="Mở thư viện nhạc">' +
      '<span class="mb-tape-label">lofi tape</span>' +
      '<span class="mb-tape-window"><span class="mb-roll left"></span><span class="mb-roll right"></span>' +
      '<span class="mb-reel left"></span><span class="mb-reel right"></span></span>' +
      '<span class="mb-screws" aria-hidden="true"><i></i><i></i><i></i></span></button>' +
    '<button type="button" class="mb-speaker right" aria-label="Tắt / mở tiếng"><i></i></button>';
  body.appendChild(stage); body.appendChild(controls); body.appendChild(panel);
  box.appendChild(lid); box.appendChild(face); box.appendChild(body);
  document.body.appendChild(box);

  // Thu gọn panel chỉ ẩn giao diện nhập/thư viện; máy phát/dock vẫn hiện
  // điều khiển phát và audio vẫn phát nền. Không ẩn hẳn hộp nhạc.
  function closePanel() {
    if (!box.classList.contains("open")) return;
    box.classList.remove("open");
    lid.setAttribute("aria-expanded", "false");
  }
  function syncExpanded() {
    lid.setAttribute("aria-expanded", box.classList.contains("open") ? "true" : "false");
  }
  new MutationObserver(syncExpanded).observe(box, { attributes: true, attributeFilter: ["class"] });
  closeBtn.addEventListener("click", function (e) { e.stopPropagation(); closePanel(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && box.classList.contains("open")) { e.preventDefault(); closePanel(); }
  });
  document.addEventListener("pointerdown", function (e) {
    if (!box.classList.contains("open")) return;
    if (box.contains(e.target)) return;
    if (e.target && e.target.id === "music-show") return;
    closePanel();
  });
  lid.addEventListener("click", function () {
    var open = box.classList.toggle("open");
    lid.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) refresh();
  });
  face.querySelector(".mb-cassette").addEventListener("click", function () { lid.click(); });
  face.querySelectorAll(".mb-speaker").forEach(function (sp) {
    sp.addEventListener("click", function () { togglePlay(); });
  });

  function setStatus(text, percent) {
    status.textContent = text || "";
    if (percent == null) { progress.style.display = "none"; }
    else { progress.style.display = "block"; progressBar.style.width = percent + "%"; }
  }
  function currentTrack() { return tracks.find(function (t) { return t.id === currentId; }) || null; }
  function renderNow() {
    var t = currentTrack();
    titleEl.textContent = t ? t.title : (tracks.length ? (lang==="en"?"Pick a track":"Chọn bài để phát") : T.empty);
    artistEl.textContent = t ? [t.artist, t.playlist].filter(Boolean).join(" · ") : "";
    playBtn.textContent = (!audio.paused) ? "⏸" : "▶";
    box.classList.toggle("playing", (!audio.paused) && !!t);
    if (t && t.thumbnail) {
      vinyl.style.backgroundImage = "url(" + JSON.stringify(t.thumbnail) + ")";
      vinyl.style.backgroundSize = "cover";
    } else { vinyl.style.backgroundImage = ""; }
  }
  function applyState(r){ if(r.tracks)tracks=r.tracks; if(r.playlists)playlists=r.playlists; if(r.history)history=r.history; renderFilters(); renderList(); renderNow(); }
  function visibleTracks(){
    if(filter==="fav") return tracks.filter(function(t){return t.favorite;});
    if(filter==="history") return history.map(function(h){return tracks.find(function(t){return t.id===h.trackId;});}).filter(Boolean);
    var pl=playlists.find(function(x){return x.id===filter;});
    if(pl) return pl.trackIds.map(function(id){return tracks.find(function(t){return t.id===id;});}).filter(Boolean);
    return tracks;
  }
  function renderFilters(){
    filters.textContent="";
    var chips=[["all",lang==="en"?"All":"Tất cả"],["fav","♥ "+(lang==="en"?"Favorites":"Yêu thích")],["history",lang==="en"?"History":"Lịch sử"]];
    playlists.forEach(function(pl){chips.push([pl.id,"♫ "+pl.name+" ("+pl.trackIds.length+")"]);});
    chips.forEach(function(c){
      var b=el("button","mb-chip"+(filter===c[0]?" on":""),c[1]); b.type="button";
      b.addEventListener("click",function(){filter=c[0];renderFilters();renderList();});
      filters.appendChild(b);
    });
    var add=el("button","mb-chip","+ Playlist"); add.type="button";
    add.addEventListener("click",function(){
      var name=prompt(lang==="en"?"Playlist name":"Tên playlist mới"); if(!name)return;
      api("musicCreatePlaylist",{name:name}).then(function(r){applyState(r);filter=r.playlist.id;renderFilters();renderList();setStatus(r.message);}).catch(function(e){setStatus(e.message);});
    });
    filters.appendChild(add);
    var pl=playlists.find(function(x){return x.id===filter;});
    if(pl){
      var ren=el("button","mb-chip","✎"); ren.type="button"; ren.title="Đổi tên playlist";
      ren.addEventListener("click",function(){var n=prompt("Tên mới",pl.name);if(!n)return;
        api("musicRenamePlaylist",{id:pl.id,name:n}).then(function(r){applyState(r);setStatus(r.message);}).catch(function(e){setStatus(e.message);});});
      var delp=el("button","mb-chip","🗑"); delp.type="button"; delp.title="Xóa playlist";
      delp.addEventListener("click",function(){if(!confirm("Xóa playlist \""+pl.name+"\"? Bài vẫn còn trong thư viện."))return;
        api("musicDeletePlaylist",{id:pl.id}).then(function(r){filter="all";applyState(r);setStatus(r.message);}).catch(function(e){setStatus(e.message);});});
      filters.appendChild(ren); filters.appendChild(delp);
    }
    savePl.textContent="";
    var o0=el("option",null,lang==="en"?"Library only":"Chỉ thư viện"); o0.value=""; savePl.appendChild(o0);
    playlists.forEach(function(x){var o=el("option",null,"♫ "+x.name);o.value=x.id;savePl.appendChild(o);});
  }
  function renderList() {
    list.textContent = "";
    var vis = visibleTracks();
    if (!vis.length) { list.appendChild(el("p", "mb-note", tracks.length ? (lang==="en"?"Nothing here yet.":"Chưa có bài ở mục này.") : T.empty)); return; }
    vis.forEach(function (t) {
      var item = el("div", "mb-item" + (t.id === currentId ? " current" : ""));
      var thumb;
      if (t.thumbnail) { thumb = el("img", "mb-thumb"); thumb.src = t.thumbnail; thumb.alt = ""; }
      else thumb = el("span", "mb-thumb", "🎶");
      var grow = el("div", "grow");
      grow.appendChild(el("div", "t", t.title));
      grow.appendChild(el("div", "s",
        [t.artist, t.source, t.linkType, fmt(t.duration)].filter(Boolean).join(" · ")));
      var play = el("button", "mb-icon", t.id === currentId && (!audio.paused) ? "⏸" : "▶");
      play.type = "button"; play.title = "Phát bài này";
      play.addEventListener("click", function () {
        if (t.id === currentId) togglePlay(); else playTrack(t.id, true);
      });
      var del = el("button", "mb-icon", "🗑"); del.type = "button"; del.title = T.del;
      del.addEventListener("click", function () {
        api("musicDelete", { id: t.id }).then(function (r) {
          if (currentId === t.id) { audio.pause(); currentId = null; stopEmbed(); }
          applyState(r);
        }).catch(function (e) { setStatus(e.message); });
      });
      var fav = el("button", "mb-icon", t.favorite ? "♥" : "♡"); fav.type="button"; fav.title="Yêu thích";
      fav.addEventListener("click", function(){ api("musicToggleFavorite",{id:t.id}).then(applyState).catch(function(e){setStatus(e.message);}); });
      var addPl = el("button", "mb-icon", "＋♫"); addPl.type="button"; addPl.title="Thêm vào playlist";
      addPl.addEventListener("click", function(){
        if(!playlists.length){ setStatus(lang==="en"?"Create a playlist first (+ Playlist).":"Tạo playlist trước bằng nút + Playlist."); return; }
        var names=playlists.map(function(x,i){return (i+1)+". "+x.name;}).join("\n");
        var pick=prompt("Thêm vào playlist nào?\n"+names+"\nNhập số:", "1"); if(!pick)return;
        var pl=playlists[Number(pick)-1]; if(!pl){setStatus("Số playlist không đúng.");return;}
        api("musicAddToPlaylist",{playlistId:pl.id,trackId:t.id}).then(function(r){applyState(r);setStatus(r.message);}).catch(function(e){setStatus(e.message);});
      });
      var dl = null;
      if (!t.file && t.sourceUrl && t.source !== "spotify") {
        dl = el("button", "mb-icon", t.downloading ? "…" : "⬇"); dl.type = "button";
        dl.title = lang==="en" ? "Download this track to library" : "Tải bài này về thư viện";
        dl.disabled = !!t.downloading;
        dl.addEventListener("click", function () {
          dl.disabled = true;
          api("musicDownloadTrack", { id: t.id }).then(function (r) {
            applyState(r); setStatus(r.message, r.background ? 0 : null);
            if (r.background) pollImport(false);
          }).catch(function (e) { setStatus(e.message); dl.disabled = false; });
        });
      }
      item.appendChild(thumb); item.appendChild(grow); item.appendChild(play);
      if (dl) item.appendChild(dl);
      item.appendChild(fav); item.appendChild(addPl); item.appendChild(del);
      list.appendChild(item);
    });
  }
  function refresh() {
    return api("musicState").then(function (r) {
      applyState(r); return r;
    }).catch(function () { /* server chưa sẵn sàng */ });
  }
  function playTrack(id, autoplay) {
    var t = tracks.find(function (x) { return x.id === id; });
    if (!t) return;
    if (!t.url) {
      if (t.source === "spotify" && t.sourceUrl) { setStatus(lang==="en"?"Matching Spotify track to YouTube…":"Đang khớp bài Spotify sang YouTube…",0); importUrlFlow(t.sourceUrl); return; }
      if (t.sourceUrl) { importUrlFlow(t.sourceUrl); return; }
      setStatus(lang==="en"?"This track has no local file yet.":"Bài này chưa có file local."); return;
    }
    currentId = id;
    api("musicPlayed",{id:id}).then(function(r){history=r.history||history;}).catch(function(){});
    if (audio.dataset.trackId !== id) { audio.src = t.url; audio.dataset.trackId = id; }
    if (autoplay) audio.play().catch(function(){ setStatus(lang==="en"?"Could not play this file.":"Không phát được file này."); });
    renderList(); renderNow();
  }
  function togglePlay() {
    if (!currentId) {
      if (tracks.length) playTrack(tracks[0].id, true);
      else { box.classList.add("open"); lid.setAttribute("aria-expanded", "true"); }
      return;
    }
    var ct=currentTrack();
    if (ct && ct.source==="spotify") { playTrack(ct.id,true); return; }
    if (ct && !ct.url) { playTrack(ct.id,true); return; }
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }
  function step(dir) {
    var pool = (visibleTracks().length ? visibleTracks() : tracks).filter(function(t){return t.url||t.source==="spotify";});
    if (!pool.length) return;
    var idx = pool.findIndex(function (t) { return t.id === currentId; });
    var next;
    if (shuffle && pool.length > 1) {
      do { next = Math.floor(Math.random() * pool.length); } while (next === idx);
    } else {
      next = idx < 0 ? 0 : (idx + dir + pool.length) % pool.length;
    }
    playTrack(pool[next].id, true);
  }
  playBtn.addEventListener("click", togglePlay);
  prevBtn.addEventListener("click", function () { step(-1); });
  nextBtn.addEventListener("click", function () { step(1); });
  shuffleBtn.addEventListener("click", function () {
    shuffle = !shuffle; shuffleBtn.classList.toggle("on", shuffle);
  });
  repeatBtn.addEventListener("click", function () {
    repeat = (repeat + 1) % 3;
    repeatBtn.classList.toggle("on", repeat > 0);
    repeatBtn.textContent = repeat === 2 ? "🔂" : "🔁";
  });
  vol.addEventListener("input", function () {
    audio.volume = Number(vol.value);
    try { localStorage.setItem("studyapp-music-vol", vol.value); } catch (e) {}
  });
  seek.addEventListener("input", function () {
    if (isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
    }
  });
  audio.addEventListener("timeupdate", function () {
    if (isFinite(audio.duration) && audio.duration > 0) {
      seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
    }
    timeEl.textContent = fmt(audio.currentTime) + " / " + fmt(audio.duration);
  });
  audio.addEventListener("play", renderNow);
  audio.addEventListener("pause", function () { renderNow(); renderList(); });
  audio.addEventListener("ended", function () { advance(true); });
  var streamRetriedFor = null;
  audio.addEventListener("error", function () {
    var t = currentTrack();
    if (!t || !t.url || t.url.indexOf("/music/stream/") !== 0) return;
    if (streamRetriedFor !== t.id) {
      streamRetriedFor = t.id;
      setStatus(lang==="en" ? "Stream expired — resolving again…" : "Stream hết hạn — đang lấy lại…");
      audio.src = t.url + "?fresh=1"; audio.load();
      audio.play().catch(function(){});
    } else {
      setStatus(lang==="en"
        ? "Could not stream this track. Try again, a SoundCloud link, or a local file."
        : "Không stream được bài này. Thử lại, dán link SoundCloud, hoặc thêm file local.");
    }
  });

  function renderPreview() {
    previewBox.textContent = "";
    if (!previewItems.length) return;
    previewBox.appendChild(el("p", "mb-note",
      T.choose + " (" + previewItems.length + ")" + (previewTitle ? " — " + previewTitle : "")));
    var plNameRow=el("div","mb-row"); plNameRow.style.marginTop="8px";
    var plName=el("input","mb-input"); plName.value=previewTitle||""; plName.placeholder=lang==="en"?"Playlist name in library":"Tên playlist trong thư viện";
    plName.setAttribute("aria-label",plName.placeholder);
    var selAll=el("button","mb-action ghost",lang==="en"?"Select all":"Chọn tất cả"); selAll.type="button";
    var selNone=el("button","mb-action ghost",lang==="en"?"Select none":"Bỏ chọn"); selNone.type="button";
    plNameRow.appendChild(plName); plNameRow.appendChild(selAll); plNameRow.appendChild(selNone);
    previewBox.appendChild(plNameRow);
    var checks = [];
    var listEl = el("div", "mb-list");
    previewItems.forEach(function (item, i) {
      var row = el("label", "mb-item");
      var check = el("input", "mb-check"); check.type = "checkbox"; check.checked = i < 50;
      checks.push(check);
      var thumb;
      if (item.thumbnail) { thumb = el("img", "mb-thumb"); thumb.src = item.thumbnail; thumb.alt = ""; }
      else thumb = el("span", "mb-thumb", "🎶");
      var grow = el("div", "grow");
      grow.appendChild(el("div", "t", item.title));
      grow.appendChild(el("div", "s", [item.artist, fmt(item.duration)].filter(Boolean).join(" · ")));
      row.appendChild(check); row.appendChild(thumb); row.appendChild(grow);
      listEl.appendChild(row);
    });
    previewBox.appendChild(listEl);
    var row = el("div", "mb-row"); row.style.marginTop = "9px";
    var format = el("select", "mb-select");
    format.setAttribute("aria-label", "Định dạng audio");
    ["mp3", "m4a"].forEach(function (f) {
      var o = el("option", null, f.toUpperCase()); o.value = f; format.appendChild(o);
    });
    var importBtn = el("button", "mb-action", ""); importBtn.type = "button";
    function syncImportLabel(){var n=checks.filter(function(c){return c.checked;}).length;
      importBtn.textContent=(lang==="en"?"Import playlist":"Import playlist")+" ("+n+")"; importBtn.disabled=!n;}
    checks.forEach(function(c){c.addEventListener("change",syncImportLabel);});
    selAll.addEventListener("click",function(){checks.forEach(function(c){c.checked=true;});syncImportLabel();});
    selNone.addEventListener("click",function(){checks.forEach(function(c){c.checked=false;});syncImportLabel();});
    syncImportLabel();
    importBtn.addEventListener("click", function () {
      var chosen = previewItems.filter(function (_, i) { return checks[i].checked; });
      if (!chosen.length) { setStatus(T.choose); return; }
      importBtn.disabled = true;
      setStatus(lang==="en"?"Importing playlist — first track plays right away…":"Đang import playlist — bài đầu phát ngay…",0);
      api("musicImportPlaylist", { items: chosen, title: plName.value.trim()||previewTitle,
        playlistId: savePl.value||null, downloadBackground: bgCheck.checked, format: format.value })
        .then(function (r) {
          applyState(r); setStatus(r.message, r.background?0:null);
          previewItems=[]; previewTitle=""; renderPreview(); urlInput.value="";
          if(r.playlist){filter=r.playlist.id;renderFilters();renderList();}
          if(r.track) playTrack(r.track.id,true);
          if(r.background) pollImport(false);
        })
        .catch(function (e) { setStatus(e.message); syncImportLabel(); });
    });
    row.appendChild(format); row.appendChild(importBtn);
    previewBox.appendChild(row);
  }

  var pollTimer = null;
  var pendingPlayFirst=false;
  function pollImport(playFirst) {
    if(playFirst)pendingPlayFirst=true;
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      api("musicImportStatus").then(function (r) {
        var job = r.importJob || {};
        applyState(r);
        setStatus(job.message + (job.errors && job.errors.length
          ? "\n" + job.errors.join("\n") : ""),
          job.state === "running" ? job.percent : null);
        retryBtn.style.display = (job.failedItems && job.failedItems.length && job.state!=="running") ? "" : "none";
        if (job.state !== "running") {
          clearInterval(pollTimer); pollTimer = null;
          refresh().then(function(){
            if(pendingPlayFirst && job.importedIds && job.importedIds.length){
              pendingPlayFirst=false; playTrack(job.importedIds[0],true);
            }
          });
        }
      }).catch(function () {});
    }, 900);
  }
  function pollTools(done) {
    var timer = setInterval(function () {
      api("musicToolsStatus").then(function (r) {
        var job = r.job || {};
        setStatus(job.message, job.state === "downloading" ? job.percent : null);
        if (job.state !== "downloading") { clearInterval(timer); if (done) done(); }
      }).catch(function () { clearInterval(timer); if (done) done(); });
    }, 900);
  }

  function importUrlFlow(url) {
    saveBtn.disabled = true;
    var isSpotify=/open\.spotify\.com\/|spotify:(track|playlist|album):/.test(url);
    setStatus(isSpotify ? (lang==="en"?"Matching Spotify to YouTube…":"Đang khớp Spotify sang YouTube…")
      : (lang==="en"?"Resolving stream — playing in a moment…":"Đang lấy stream — phát ngay đây…"), 0);
    api("musicImportUrl", { url: url, playlistId: savePl.value || null,
      downloadBackground: bgCheck.checked }).then(function (r) {
      applyState(r); setStatus(r.message, r.background ? 0 : null);
      if (r.needsChoice) {
        // Playlist thật: hiện danh sách chọn số bài, chưa tải gì cả.
        previewItems = r.items || []; previewTitle = r.title || "";
        renderPreview(); box.classList.add("open");
      } else if (r.track && r.track.url) {
        urlInput.value=""; previewItems=[]; renderPreview();
        playTrack(r.track.id, true); // phát stream ngay, không chờ tải nền
        if (r.background) pollImport(false);
      } else if (r.started) { urlInput.value=""; pollImport(true); }
      else if (r.needTools) { pollTools(function(){ importUrlFlow(url); }); }
      else if (r.spotify) { urlInput.value=""; if(r.track) playTrack(r.track.id,true); if(r.background) pollImport(false); }
    }).catch(function (e) { setStatus(e.message); })
      .finally(function () { saveBtn.disabled = false; });
  }
  saveBtn.addEventListener("click", function () {
    var url = urlInput.value.trim();
    if (!url) { setStatus(T.url); return; }
    importUrlFlow(url);
  });
  function doPreview(playlistOnly) {
    var url = urlInput.value.trim();
    if (!url) { setStatus(lang==="en"?"Paste a YouTube/Spotify playlist link first.":"Dán link playlist YouTube/Spotify trước đã."); urlInput.focus(); return; }
    if (playlistOnly && !/(open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album)\/|spotify:(playlist|album):|youtube\.com\/playlist|music\.youtube\.com\/playlist|[?&]list=|soundcloud\.com\/[^/]+\/sets\/)/.test(url)) {
      setStatus(lang==="en"?"That is not a playlist link. Use Play now for a single track.":"Link này không phải playlist. Bài đơn thì bấm Phát ngay."); return;
    }
    previewBtn.disabled = true; importPlBtn.disabled = true;
    setStatus(lang === "en" ? "Reading playlist…" : "Đang đọc playlist…", 0);
    api("musicPreview", { url: url }).then(function (r) {
      previewItems = r.items || [];
      previewTitle = r.kind === "playlist" ? r.title : "";
      setStatus(r.kind === "playlist"
        ? (lang === "en" ? "Playlist: " : "Playlist: ") + r.title + " (" + r.total + (lang==="en"?" tracks) — choose tracks, then Import playlist.":" bài) — chọn bài rồi bấm Import playlist.")
        : r.title);
      box.classList.add("open"); renderPreview();
    }).catch(function (e) { setStatus(e.message); })
      .finally(function () { previewBtn.disabled = false; importPlBtn.disabled = false; });
  }
  previewBtn.addEventListener("click", function(){ doPreview(false); });
  importPlBtn.addEventListener("click", function(){ doPreview(true); });
  urlInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") saveBtn.click();
  });

  localBtn.addEventListener("click", function () { fileInput.click(); });
  fileInput.addEventListener("change", function () {
    var files = Array.from(fileInput.files || []);
    fileInput.value = "";
    if (!files.length) return;
    setStatus((lang === "en" ? "Adding " : "Đang thêm ") + files.length + " file…", 0);
    var chain = Promise.resolve();
    files.forEach(function (file, i) {
      chain = chain.then(function () {
        setStatus(file.name, Math.round((i / files.length) * 100));
        return fetch("/music/upload", { method: "POST",
          headers: { "x-file-name": encodeURIComponent(file.name) }, body: file })
          .then(function (r) { return r.json(); })
          .then(function (d) { if (!d.ok) throw new Error(d.message); });
      });
    });
    chain.then(function () { setStatus(""); return refresh(); })
      .catch(function (e) { setStatus(e.message); refresh(); });
  });

  toolsBtn.addEventListener("click", function () {
    toolsBtn.disabled = true;
    api("musicEnsureTools").then(function (r) {
      setStatus(r.message, r.job && r.job.state === "downloading" ? r.job.percent : null);
      if (r.job && r.job.state === "downloading") {
        pollTools(function () { toolsBtn.disabled = false; });
      } else toolsBtn.disabled = false;
    }).catch(function (e) { setStatus(e.message); toolsBtn.disabled = false; });
  });

  refresh();
})();

document.addEventListener("visibilitychange",function(){document.body.classList.toggle("app-hidden",document.hidden);});
