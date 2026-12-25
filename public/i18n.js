// Chuyển ngôn ngữ giao diện VI | EN. Lựa chọn lưu localStorage, mặc định VI.
// Dịch text node + placeholder/title/aria-label bằng từ điển cụm từ; nội dung
// người dùng/tài liệu (đoạn dài) không bị đụng vào. Generate/Q&A/Feynman đọc
// cùng khóa localStorage này để sinh nội dung theo ngôn ngữ đang chọn.
(function () {
  var KEY = "studyapp-lang";
  var lang = "vi";
  try { lang = localStorage.getItem(KEY) === "en" ? "en" : "vi"; } catch (e) {}
  document.documentElement.lang = lang === "en" ? "en" : "vi";
  if (lang === "en") document.title = "Study App";

  var PAIRS = [
    // điều hướng / module
    ["Tổng quan","Overview"],["Tài liệu","Materials"],["Tóm tắt","Summary"],["Bản đồ khái niệm nối các tuần","Concept map across weeks"],
    ["Bản đồ khái niệm","Concept map"],["Flashcard","Flashcards"],["Bài tập","Exercises"],["Ghi chú","Notes"],
    ["Hỏi đáp","Q&A"],["Hỏi – đáp","Q&A"],["Luyện thi","Exam practice"],["Cài đặt AI","AI settings"],["Cài đặt","Settings"],
    ["Môn học","Subjects"],["Môn","Subject"],["Tuần/chương","Week/chapter"],["Tuần / chương","Week / chapter"],
    ["Chưa phân tuần","No week"],["Không gắn tuần","No week"],["Tuần đích khi upload","Target week for uploads"],
    ["Chức năng của môn","Subject features"],["Quay lại","Back"],["Tìm kiếm","Search"],
    // generate bar
    ["Phạm vi tài liệu","Material scope"],["Phạm vi","Scope"],["Cả môn","Whole subject"],["Một tuần/chương","One week/chapter"],
    ["Một file","One file"],["Chọn tuần","Choose week"],["Chọn file","Choose file"],["Số lượng","Quantity"],
    ["Số thẻ","Cards"],["Số câu","Questions"],["Số bài","Exercises"],["Nhánh chính","Main branches"],
    ["Chủ đề chính","Main topics"],["Độ dài tóm tắt","Summary length"],["Độ dài","Length"],["Ngắn","Short"],
    ["Vừa","Medium"],["Chi tiết","Detailed"],["Độ khó","Difficulty"],["Dễ","Easy"],["Trung bình","Medium"],
    ["Khó (như thi)","Hard (exam-like)"],["Khó","Hard"],["Tạo lại từ đầu","Regenerate from scratch"],
    ["Tạo tóm tắt từ tài liệu","Create summary from materials"],["Tạo mindmap từ tài liệu","Create mindmap from materials"],
    ["Tạo bản đồ khái niệm từ tài liệu","Create concept map from materials"],
    ["Tạo flashcard từ tài liệu","Create flashcards from materials"],["Tạo quiz từ tài liệu","Create quiz from materials"],
    ["Tạo bài tập từ tài liệu","Create exercises from materials"],["Tạo đề luyện thi từ tài liệu","Create exam from materials"],
    ["Tạo cheat sheet từ tài liệu","Create cheat sheet from materials"],["Đang tạo…","Creating…"],
    ["Nội dung mới tạo theo ngôn ngữ VI/EN đang chọn; nội dung cũ giữ nguyên ngôn ngữ lúc tạo — bấm tạo lại để đổi.","New content is generated in the selected VI/EN language; existing content keeps its original language — regenerate to change it."],
    ["Đang đọc tài liệu bằng","Reading materials with"],["chờ khoảng 10–60 giây…","please wait about 10–60 seconds…"],
    // trang chủ / môn
    ["Chưa có môn nào","No subjects yet"],
    ["Tạo môn đầu tiên, upload tài liệu, rồi tạo tóm tắt, flashcard, bài tập từ tài liệu đó.","Create your first subject, upload materials, then generate summaries, flashcards and exercises from them."],
    ["Upload tài liệu vào từng môn, tạo nội dung học ngay trong môn đó.","Upload materials into each subject and generate study content inside it."],
    ["Tạo môn học","Create subject"],["Tạo môn","Create subject"],["Tên môn *","Subject name *"],["Tên môn","Subject name"],
    ["Mã môn","Subject code"],["Giảng viên","Lecturer"],["Mục tiêu môn học","Subject goal"],
    ["Ngôn ngữ code chính","Main coding language"],["Ngôn ngữ code","Coding language"],["Ngôn ngữ lập trình","Programming language"],
    ["Dạng thi","Exam format"],["Hỗn hợp","Mixed"],["Trắc nghiệm","Multiple choice"],["Tự luận","Essay"],
    ["Độ sâu giải thích khi tạo nội dung","Explanation depth when generating"],["Độ sâu giải thích","Explanation depth"],
    ["Bám sát tài liệu để thi","Stick to the materials for the exam"],["Mở rộng cho hiểu sâu","Expand for deeper understanding"],
    ["Cả hai: bám tài liệu + giải thích thêm (tách rõ)","Both: stick to materials + extra explanation (clearly separated)"],
    ["Ví dụ: Data Structures and Algorithms","e.g. Data Structures and Algorithms"],
    ["Ví dụ: Nắm vững cấu trúc dữ liệu, đạt A, chuẩn bị phỏng vấn…","e.g. Master data structures, get an A, prepare for interviews…"],
    ["Tìm môn, tài liệu, khái niệm…","Search subjects, materials, concepts…"],["Học tiếp","Continue studying"],["Làm quiz kiểm tra nhanh","Take a quick quiz"],
    ["Thẻ đến hạn","Cards due"],["Bắt đầu ôn","Start reviewing"],["Kết quả gần đây","Recent results"],
    ["Khái niệm hay sai","Often-missed concepts"],["Chưa có dữ liệu — làm quiz hoặc ôn flashcard trước.","No data yet — take a quiz or review flashcards first."],
    ["Bài chưa xong","Unfinished exercises"],["Chưa có gợi ý. Upload tài liệu để bắt đầu.","No suggestions yet. Upload materials to get started."],
    ["Upload tài liệu đầu tiên của môn","Upload this subject's first material"],["Thêm tuần/chương","Add week/chapter"],
    ["Tên tuần/chương","Week/chapter name"],["Tên tuần","Week name"],["Đổi tên tuần/chương","Rename week/chapter"],
    ["Xóa môn học này","Delete this subject"],["Xóa toàn bộ tài liệu, nội dung, flashcard và ghi chú của môn.","Delete all materials, content, flashcards and notes of this subject."],
    // tài liệu
    ["Kéo thả hoặc bấm để chọn file tài liệu","Drag and drop or click to choose material files"],
    ["Thả file vào đây hoặc bấm để chọn","Drop files here or click to choose"],
    ["PDF · DOCX · PPT/PPTX · ảnh · text · code — tối đa 12MB/file","PDF · DOCX · PPT/PPTX · images · text · code — max 12MB/file"],
    ["Chọn file tài liệu","Choose material files"],["Dán text làm tài liệu","Paste text as material"],
    ["Tên tài liệu text","Text material name"],["Tên tài liệu","Material name"],["Nội dung text tài liệu","Material text content"],
    ["Nội dung text","Text content"],["Thêm tài liệu","Add material"],["File gốc","Original file"],
    ["Không có file gốc.","No original file."],["Text trích xuất","Extracted text"],["Text tài liệu","Material text"],
    ["Chưa có text trích xuất. Sang tab “Sửa/dán text” để dán thủ công.","No extracted text yet. Go to the “Edit/paste text” tab to paste it manually."],
    ["Chưa có text","No text yet"],["Sửa/dán text","Edit/paste text"],["Xem trước","Preview"],["Trang trước","Previous page"],
    ["Trang trắng — 00","Blank page — 00"],["Chế độ xem tài liệu","Material view mode"],["Đang tải PDF…","Loading PDF…"],
    ["Đang tải tài liệu…","Loading material…"],["Không tải được PDF","Could not load PDF"],
    ["Không hiển thị được trang này","Cannot display this page"],["Đang đọc file","Reading file"],
    ["Đang gửi + trích xuất text","Uploading + extracting text"],["Đang ghép file + trích xuất text","Assembling file + extracting text"],
    ["Text này là nguồn để tạo nội dung — sửa nếu trích xuất sai.","This text is the source for generated content — fix it if extraction went wrong."],
    ["Lưu text","Save text"],["Đoạn đã highlight","Highlighted passage"],["Xóa highlight","Delete highlight"],
    ["Tạo flashcard","Create flashcard"],["Tạo ghi chú","Create note"],["Trích từ","From"],
    // tóm tắt / mindmap
    ["01 — Bản 5 phút","01 — 5-minute version"],["02 — Chi tiết theo khái niệm","02 — Details by concept"],
    ["## Chi tiết theo khái niệm","## Details by concept"],["03 — Thuật ngữ Anh – Việt","03 — English–Vietnamese glossary"],
    ["## Thuật ngữ Anh – Việt","## English–Vietnamese glossary"],["Xuất Markdown","Export Markdown"],
    ["Từ tài liệu:","From the materials:"],["**Từ tài liệu:**","**From the materials:**"],
    ["Giải thích thêm:","Extra explanation:"],["Ví dụ:","Example:"],["Lỗi thường gặp:","Common pitfalls:"],
    ["Nguồn:","Source:"],["*Nguồn:","*Source:"],["Loại sơ đồ","Diagram type"],["Chưa chọn mindmap","No mindmap selected"],
    ["Bấm node để xem giải thích.","Click a node to see its explanation."],["Giải thích node","Node explanation"],
    ["Sửa node","Edit node"],["Tên node","Node name"],["Lưu node","Save node"],["Mở hết nhánh","Expand all branches"],
    ["Phóng to","Zoom in"],["Thu nhỏ","Zoom out"],["Đặt lại góc nhìn","Reset view"],["Xuất ảnh PNG","Export PNG image"],
    ["Khái niệm liên quan","Related concepts"],["Khái niệm","Concept"],
    // flashcard
    ["Chế độ flashcard","Flashcard mode"],["Danh sách thẻ","Card list"],["Tìm flashcard","Search flashcards"],
    ["Tìm theo mặt trước, khái niệm…","Search by front, concept…"],["Thêm flashcard","Add flashcard"],["Thêm thẻ tay","Add card manually"],
    ["Xuất CSV (Anki)","Export CSV (Anki)"],["0 thẻ","0 cards"],["thẻ ·","cards ·"],
    ["Chưa có flashcard nào — bấm nút tạo phía trên.","No flashcards yet — click the create button above."],
    ["Chưa có tóm tắt nào — bấm nút tạo phía trên.","No summary yet — click the create button above."],
    ["Chưa có mindmap nào — bấm nút tạo phía trên.","No mindmap yet — click the create button above."],
    ["Chưa có bản đồ khái niệm nào — bấm nút tạo phía trên.","No concept map yet — click the create button above."],
    ["nào — bấm nút tạo phía trên.","yet — click the create button above."],
    ["Sửa flashcard","Edit flashcard"],["Sửa thẻ","Edit card"],["Lưu thẻ","Save card"],
    ["Mặt trước (câu hỏi)","Front (question)"],["Mặt sau (đáp án)","Back (answer)"],["Mặt trước","Front"],["Mặt sau","Back"],
    ["Lật thẻ xem đáp án","Flip card to see the answer"],["bấm để lật →","click to flip →"],
    ["Quên","Forgot"],["Nhớ","Good"],["Đã hiểu","Got it"],["Chưa đạt","Not yet"],["Đạt","Pass"],
    ["Ôn tập","Review"],["Tự tạo","Manual"],["Định nghĩa","Definition"],["Điền chỗ trống","Fill in the blank"],
    ["Đoán output","Guess the output"],["Sửa bug","Fix the bug"],["Viết code","Write code"],
    // quiz / bài tập / luyện thi
    ["Hiện đáp án","Show answer"],["Ẩn lời giải","Hide solution"],["Xem lời giải","View solution"],["Lời giải","Solution"],
    ["Giải thích","Explanation"],["Đúng / Sai","True / False"],["Đúng/Sai","True/False"],["Điền ngắn","Short answer"],
    ["Nhập đáp án ngắn…","Type a short answer…"],["Nộp bài và chấm điểm","Submit and grade"],["Nộp bài","Submit"],
    ["Thời gian làm bài phút","Time limit (minutes)"],["10 phút","10 minutes"],["Phần cần ôn bù (theo điểm mất)","Review next (by points lost)"],
    ["Đáp án mẫu / rubric:","Sample answer / rubric:"],["Đáp án mẫu:","Sample answer:"],
    ["Viết bài làm tại đây…","Write your answer here…"],["Code của bạn","Your code"],["Compiler tự do","Free compiler"],
    ["Mở compiler tự do","Open free compiler"],["Ẩn compiler tự do","Hide free compiler"],
    ["Chạy trên Wandbox, ~20 giây/lần.","Runs on Wandbox, ~20 seconds per run."],
    ["Dữ liệu nhập cho chương trình, mỗi giá trị một dòng…","Program input, one value per line…"],
    ["Ví dụ test:","Example test:"],["(không có output)","(no output)"],["(trống)","(empty)"],
    ["Sửa tiếp","Keep fixing"],["Chưa hỗ trợ","Not supported yet"],["Đúng","Correct"],["Sửa","Edit"],
    // ghi chú / hỏi đáp / feynman
    ["Chưa có ghi chú nào.","No notes yet."],["Tìm ghi chú…","Search notes…"],["Tìm ghi chú","Search notes"],
    ["Ghi chú không tiêu đề","Untitled note"],["Tiêu đề ghi chú","Note title"],["Tiêu đề","Title"],
    ["Nội dung ghi chú Markdown","Note content (Markdown)"],["Khái niệm ghi chú","Note concept"],
    ["Tuần của ghi chú","Note week"],["Lưu ghi chú","Save note"],["Sửa ghi chú","Edit note"],["Xóa ghi chú","Delete note"],
    ["Hỏi theo tài liệu của môn","Ask about this subject's materials"],["Câu hỏi","Question"],["Hỏi","Ask"],
    ["Trả lời kèm trích nguồn từ tài liệu.","Answers cite sources from the materials."],
    ["Đang tìm trong tài liệu…","Searching the materials…"],["Chưa có câu hỏi nào.","No questions yet."],
    ["Feynman — tự giảng lại","Feynman — teach it back"],["Chủ đề Feynman","Feynman topic"],["Chủ đề","Topic"],
    ["Giảng lại bằng lời của mình, app đối chiếu với tài liệu và chỉ ra chỗ thiếu/sai.","Explain it in your own words; the app checks it against the materials and points out gaps/mistakes."],
    ["Bài giảng Feynman","Feynman explanation"],["Bài giảng của bạn","Your explanation"],
    ["Giảng lại từ đầu, không nhìn tài liệu…","Explain from scratch, without looking at the materials…"],
    ["Đối chiếu với tài liệu","Check against materials"],["Nhận xét:","Verdict:"],["Đối chiếu bằng","Checked by"],
    ["Đã nói đúng và đủ","Covered correctly"],["Còn thiếu","Missing"],["Chỗ sai / mơ hồ","Wrong / unclear"],
    ["Ví dụ: Hash table và xử lý collision","e.g. Hash table and collision handling"],
    // cài đặt AI / provider
    ["Chọn AI","Choose AI"],["AI tạo nội dung","Content-generating AI"],
    ["Chọn Ollama chạy trên máy, Gemini API hoặc nhà cung cấp dự phòng cho mọi môn.","Choose local Ollama, Gemini API, or a fallback provider for all subjects."],
    ["Generate · Hỏi đáp · Feynman · OCR","Generate · Q&A · Feynman · OCR"],
    ["Gemini lỗi thì dùng AI dự phòng","Use fallback AI if Gemini fails"],["Ưu tiên tốc độ","Prioritize speed"],
    ["Thêm provider free để dự phòng khi Gemini hết quota. Key lưu riêng trên máy này, hiện dạng che, không nằm trong backup.","Add free providers as fallback when Gemini runs out of quota. Keys are stored only on this machine, shown masked, and never in backups."],
    ["App tự chuyển xuống provider tiếp theo đã cấu hình và ghi rõ provider/model thực tế đã tạo nội dung.","The app automatically moves to the next configured provider and labels the actual provider/model that generated the content."],
    ["Dán API key của bạn vào đây","Paste your API key here"],["Dán API key của bạn","Paste your API key"],
    ["Dán key mới để thay key đã lưu (để trống = giữ nguyên)","Paste a new key to replace the saved one (leave empty to keep it)"],
    ["Tên model","Model name"],["Kiểm tra kết nối","Test connection"],["Lưu & kiểm tra","Save & test"],
    ["Đang lưu và kiểm tra kết nối…","Saving and testing connection…"],["Xóa key","Delete key"],
    ["Đang là provider chính","Current primary provider"],["Đặt làm provider chính","Set as primary provider"],
    ["Đang dùng","In use"],["Sẵn sàng","Ready"],["Tùy chọn","Optional"],["Khác","Other"],
    ["Không tải được cài đặt AI. Tải lại trang rồi thử lại.","Could not load AI settings. Reload the page and try again."],
    ["AI chính:","Primary AI:"],["Mở Cài đặt AI để đổi.","Open AI settings to change."],
    ["Gemini đang xử lý","Gemini is working"],["Đang xử lý","Processing"],["đang xử lý","processing"],
    ["đang chờ Gemini bắt đầu trả dữ liệu","waiting for Gemini to start responding"],
    ["đang chờ Gemini phản hồi","waiting for Gemini to respond"],["đang chờ dữ liệu","waiting for data"],
    ["đang chờ phản hồi","waiting for a response"],["đang nhận dữ liệu từ Gemini","receiving data from Gemini"],
    ["đang nhận dữ liệu","receiving data"],["Ẩn thông báo tiến trình","Hide progress notice"],
    ["ký tự","characters"],
    // cập nhật
    ["Kiểm tra cập nhật","Check for updates"],["Đang kiểm tra cập nhật…","Checking for updates…"],
    ["Cập nhật StudyApp","Update StudyApp"],["Cập nhật ngay","Update now"],["Để sau","Later"],
    ["BẢN MỚI","NEW VERSION"],["Cập nhật chưa thành công","Update did not finish"],
    ["Chạy lại bộ cài","Run installer again"],["Đang mở lại bộ cài…","Reopening the installer…"],
    ["Đang tải bản mới…","Downloading the new version…"],["Đang tải…","Downloading…"],
    ["Kiểm tra bản mới trên GitHub Releases","Check for a new version on GitHub Releases"],
    ["Dữ liệu học của bạn giữ nguyên khi cập nhật.","Your study data is kept when updating."],
    // chung
    ["Lưu","Save"],["Hủy","Cancel"],["Xóa","Delete"],["Đóng","Close"],["Xác nhận","Confirm"],["Lỗi","Error"],
    ["Đang tải…","Loading…"],["Thay toàn bộ dữ liệu","Replace all data"],["Chọn file backup","Choose backup file"],
    ["Nhập backup sẽ thay toàn bộ dữ liệu hiện tại. Tiếp tục?","Importing a backup replaces all current data. Continue?"],
    ["Đã xuất backup JSON.","Backup JSON exported."],["Tiếng Việt","Vietnamese"],["MỤC LỤC","INDEX"],["Xuất JSON","Export JSON"],["Nhập JSON","Import JSON"],
    ["1 tài liệu","1 material"],["03 MÔN","03 SUBJECTS"],["02 MÔN","02 SUBJECTS"],["01 MÔN","01 SUBJECT"],["MÔN","SUBJECTS"],
    ["Ví dụ: Lecture notes week 3 (dán từ slide)","e.g. Lecture notes week 3 (pasted from slides)"],
    ["Ví dụ: Tuần 3 · Hash Tables","e.g. Week 3 · Hash Tables"],
    ["Ví dụ: Why does binary search require a sorted array? / Phân biệt stack và queue trong tài liệu…","e.g. Why does binary search require a sorted array?"],
    ["Chưa có","None yet"],["thất bại","failed"],["đang chờ","waiting"],["lần thử","attempt"],
    ["tài liệu","materials"],["môn học","subject"],["câu hỏi","questions"],
    ["bài tập","exercises"],["tóm tắt","summary"],["bản đồ khái niệm","concept map"],["đề luyện thi","exam"],
    ["đến hạn ôn","due for review"],["đến hạn","due"],
    
    ["sớm hơn","earlier"],["muộn hơn","later"],["đúng lịch","on schedule"],["CHƯA XONG","NOT DONE"],
    ["Đã lưu","Saved"],["Đã tạo","Created"],["Đã thêm","Added"],["Đã xóa","Deleted"],["Đã nhập","Imported"],
    ["Không tìm thấy","Not found"],["Không có","None"],["Hãy thử lại","Please try again"],["thử lại…","retrying…"],
    ["Đang dùng","In use"],["Đã lưu key — chưa chọn","Key saved — not selected"],["Chưa có key","No key yet"],
    ["KEY LỖI","KEY ERROR"],["đã lưu trên máy này","saved on this machine"],["Kiểm tra gần nhất","Last check"],
    ["Kết nối thành công","Connection successful"],["hết quota","out of quota"],["đã chuyển","switched to"],
    ["dùng bản cache, không gọi AI lại","using the cached version, AI not called again"],
    ["tick 'Tạo lại từ đầu' nếu muốn sinh lại","tick 'Regenerate from scratch' to generate again"],
    ["tạo song song","generated in parallel"],["phần, phủ 100% tài liệu","parts, covering 100% of the materials"],
    ["phủ 100% tài liệu","covering 100% of the materials"],["đã xong","finished"],
    
  ];
  PAIRS.sort(function (a, b) { return b[0].length - a[0].length; });

  function translate(text) {
    var out = text;
    for (var i = 0; i < PAIRS.length; i++) {
      if (out.indexOf(PAIRS[i][0]) !== -1) out = out.split(PAIRS[i][0]).join(PAIRS[i][1]);
    }
    return out;
  }
  var translatedOnce = new WeakMap();
  function translateNode(node) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      if (translatedOnce.get(node) === t) return;
      if (t && t.trim() && t.length <= 240 && /[^\x00-\x7F]/.test(t)) {
        var tr = translate(t);
        if (tr !== t) { node.nodeValue = tr; translatedOnce.set(node, tr); }
      }
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA") return;
    ["placeholder", "title", "aria-label"].forEach(function (attr) {
      var v = node.getAttribute && node.getAttribute(attr);
      if (v && /[^\x00-\x7F]/.test(v)) node.setAttribute(attr, translate(v));
    });
    for (var c = node.firstChild; c; c = c.nextSibling) translateNode(c);
  }

  function buildToggle() {
    var wrap = document.createElement("div");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Language / Ngôn ngữ");
    wrap.style.cssText = "position:fixed;top:10px;right:12px;z-index:9999;display:flex;border:1.5px solid #1a1917;border-radius:999px;overflow:hidden;background:#f7f5ef;font:700 12px ui-monospace,monospace;box-shadow:0 2px 8px rgba(0,0,0,.18)";
    ["vi", "en"].forEach(function (code) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = code.toUpperCase();
      b.setAttribute("aria-pressed", String(lang === code));
      b.style.cssText = "padding:5px 12px;border:0;cursor:pointer;background:" +
        (lang === code ? "#1a1917" : "transparent") + ";color:" + (lang === code ? "#fff" : "#1a1917");
      b.onclick = function () {
        if (lang === code) return;
        try { localStorage.setItem(KEY, code); } catch (e) {}
        location.reload();
      };
      wrap.appendChild(b);
    });
    document.body.appendChild(wrap);
  }

  function init() {
    buildToggle();
    if (lang !== "en") return;
    translateNode(document.body);
    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; translateNode(document.body); });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
