// Phím tắt học nhanh: Ctrl+K tìm kiếm · Flashcard Space lật, 1-4 chấm · Quiz 1-4 chọn đáp án.
(function () {
  function typing(e) {
    var t = e.target;
    return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
  }
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      var s = document.querySelector('input[placeholder*="Tìm"], input[aria-label="Tìm kiếm"], input[aria-label="Tìm flashcard"]');
      if (s) { e.preventDefault(); s.focus(); s.select && s.select(); }
      return;
    }
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    var main = document.querySelector("main[data-module]");
    if (!main) return;
    var mod = main.getAttribute("data-module");
    if (mod === "flashcards") {
      if (e.code === "Space") {
        var flip = [...main.querySelectorAll("button")].find(function (b) {
          return b.textContent.trim() === "Hiện đáp án" || b.getAttribute("aria-label") === "Lật thẻ xem đáp án";
        });
        if (flip) { e.preventDefault(); flip.click(); }
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        var grades = main.querySelectorAll(".grid.grid-cols-4 button");
        if (grades.length === 4) { e.preventDefault(); grades[Number(e.key) - 1].click(); }
      }
    } else if ((mod === "quiz" || mod === "exam") && ["1", "2", "3", "4"].includes(e.key)) {
      var opts = [...main.querySelectorAll("button:not([disabled])")].filter(function (b) {
        return /^[ABCD]\./.test(b.textContent.trim());
      });
      var target = opts[Number(e.key) - 1];
      if (target) { e.preventDefault(); target.click(); }
    }
  });
})();
