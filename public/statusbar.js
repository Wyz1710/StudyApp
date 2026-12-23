// Một hàng trạng thái duy nhất ở đáy cửa sổ: trạng thái AI (trái),
// phiên bản/cập nhật và nút hiện hộp nhạc (phải). Toast tiến trình và
// hộp cập nhật xếp ngay trên hàng này (xem design.css), không chồng nhau.
(function () {
  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }
  ready(function () {
    var bar = document.createElement("div");
    bar.className = "sa-statusbar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-label", "Trạng thái ứng dụng");
    document.body.appendChild(bar);

    function adopt() {
      var badge = document.querySelector(".sa-ai-badge");
      if (badge && badge.parentNode !== bar) bar.insertBefore(badge, bar.firstChild);
      var version = document.querySelector(".sa-version-btn");
      if (version && version.parentNode !== bar) bar.appendChild(version);
      var lang = document.querySelector(".home-lang");
      if (lang && lang.parentNode !== bar) bar.appendChild(lang);
      var show = document.getElementById("music-show");
      if (show && show.parentNode !== bar) bar.appendChild(show);
    }
    adopt();
    new MutationObserver(adopt).observe(document.body, { childList: true, subtree: false });
  });
})();
