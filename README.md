# StudyApp — app học tập trên máy tính

Ứng dụng học Computer Science: tạo môn, upload tài liệu theo tuần/chương, rồi
bấm nút tạo **tóm tắt, mindmap, flashcard (ôn lặp lại ngắt quãng), quiz, bài
tập code có compiler chấm test case, đề luyện thi, cheat sheet** từ chính tài
liệu của bạn. Kèm ghi chú Markdown, hỏi đáp bám tài liệu kèm trích nguồn,
Feynman check và dashboard khái niệm hay sai.

## Cách 1 — App desktop Windows (khuyên dùng)

Vào mục **Releases** của repo này, tải **`StudyApp-Setup-v1.4.2.exe`** và
cài như phần mềm bình thường: cài vào `%LOCALAPPDATA%\Programs\StudyApp`
(không cần quyền admin), có shortcut **Start Menu** (gõ "StudyApp" trong
Windows Search là thấy), shortcut Desktop tùy chọn lúc cài, và hiện trong
**Control Panel / Settings > Apps** để gỡ cài đặt đàng hoàng. Gỡ cài đặt
mặc định **giữ lại dữ liệu học** (app hỏi trước khi xóa).

Ngoài ra còn `StudyApp-v1.4.2-win-portable.exe` (1 file bấm chạy, không
cài — bản này không có trong Start Menu/Control Panel) và
`StudyApp-v1.4.2-win-x64.zip` (bản thư mục) cho ai thích dạng đó.

App desktop **không cần cài Node.js**, không mở trình duyệt: cửa sổ app tự
chứa toàn bộ giao diện, server chạy ngầm bên trong app. Dữ liệu (môn học,
tài liệu, flashcard, cài đặt AI + API key) lưu tại
`%APPDATA%\StudyApp\data` trên máy bạn và **giữ nguyên khi cập nhật app**
(cài bản mới đè lên không mất dữ liệu).

> App chưa ký số (code signing) nên Windows SmartScreen có thể hiện cảnh báo
> "Windows protected your PC" lần đầu chạy: bấm **More info → Run anyway**.
> Đây là cảnh báo mặc định với phần mềm chưa ký số, không phải báo virus.

> **v1.4.0 — sửa lỗi Gemini timeout:** kiểm tra kết nối dùng thinking thấp +
> giới hạn đầu ra nhỏ, chờ tối đa 45 giây/lần và tự thử lại 1 lần (nút hiện
> số giây đang chờ). Tạo nội dung dùng streaming (nhận dữ liệu dần, hiện
> tiến trình), thinking thấp cho flashcard/quiz/tóm tắt, tự thử lại khi
> timeout/lỗi máy chủ (chuyển Flash-Lite cho lần thử lại và ghi rõ model đã
> sinh nội dung). Lỗi key/quota/model/mạng báo đúng nguyên nhân.
> Tài liệu lớn được chia phần chạy song song phủ đủ 100% nội dung rồi gộp/
> khử trùng (không cắt bỏ đoạn nào), kèm cache theo phần để tạo lại nhanh.
>
> **v1.4.1 — sửa lỗi tự cập nhật:** bản cũ bấm "Cập nhật ngay" có thể tắt
> app mà không cài được bản mới. Nay app mở trực tiếp bộ cài, xác nhận bộ
> cài đã chạy thật rồi mới đóng, ghi nhật ký tại `%APPDATA%\StudyApp\update.log`;
> nếu cập nhật chưa thành công, lần mở sau app báo rõ và có nút "Chạy lại
> bộ cài" (không phải tải lại). Nếu đang ở v1.3.0/v1.4.0 và tự cập nhật
> không ăn, hãy tải `StudyApp-Setup-v1.4.2.exe` ở Releases và cài đè một
> lần thủ công — dữ liệu học giữ nguyên, các lần sau tự cập nhật bình thường.

Cần mạng internet khi dùng Gemini API và khi chạy code (compiler chạy trên
sandbox Wandbox/Codapi). Nếu dùng Ollama local thì phần generate chạy
offline được, nhưng compiler vẫn cần mạng.

## Cách 2 — Bản local web (chạy bằng Node, mở trình duyệt)

Dành cho macOS/Linux hoặc ai muốn chạy từ source. Yêu cầu **Node.js 20+**
(<https://nodejs.org>).

- Windows: giải nén zip source, bấm đúp **`start.bat`** (lần đầu tự
  `npm install`), trình duyệt mở <http://127.0.0.1:4173>. Giữ cửa sổ đen
  (server) mở trong lúc học, `Ctrl+C` để dừng.
- Thủ công (mọi hệ điều hành):

  ```bash
  cd StudyApp
  npm install --omit=dev   # chỉ lần đầu
  node server.mjs
  ```

  Rồi mở <http://127.0.0.1:4173>. Đổi cổng bằng biến `PORT`, ví dụ
  PowerShell: `$env:PORT=8080; node server.mjs`. Dữ liệu bản này lưu trong
  thư mục `data/` cạnh app.

## Chọn AI: Gemini API hoặc Ollama

Bấm **Cài đặt AI** ở trang chủ, chọn 1 trong 2:

- **Gemini API** — dán API key của bạn (lấy tại Google AI Studio), bấm
  **Kiểm tra kết nối** rồi **Lưu cài đặt**. Chọn được model: Gemini 3.8 Flash
  (mặc định), 3.5 Flash-Lite (nhanh/rẻ hơn), 3.1 Pro preview (mạnh hơn).
  Text tài liệu sẽ được gửi tới Google khi generate/hỏi đáp/OCR.
- **Ollama (local)** — model chạy trên máy bạn, không gửi dữ liệu ra ngoài.
  Cài Ollama tại <https://ollama.com>, rồi tải một model, ví dụ
  `ollama pull llama3.1`. Đổi model/host bằng biến `OLLAMA_MODEL` /
  `OLLAMA_HOST` (xem `.env.example`). Chất lượng phụ thuộc model và máy;
  OCR ảnh cần model có vision.

> AI tích hợp của nền tảng Muse chỉ chạy trong Muse nên không có ở bản
> local này; Ollama là lựa chọn thay thế chạy thật trên máy bạn.

Công tắc **"Gemini lỗi thì dùng Ollama"** (và ngược lại) bật mặc định: hết
quota/lỗi mạng vẫn tạo được nội dung, app ghi rõ nội dung sinh bằng AI nào.
Kết quả generate được cache theo nội dung tài liệu + tham số: bấm lại cùng
tham số không gọi AI lại (tick **Tạo mới** nếu muốn sinh lại).

**API key lưu ở đâu?** Trong `settings.json` ở thư mục dữ liệu của app trên
máy bạn (app desktop: `%APPDATA%\StudyApp\data`; bản local web: `data/`
cạnh app), chỉ hiện 4 ký tự cuối trong app, không nằm trong file backup xuất
ra. Đừng chia sẻ thư mục dữ liệu cho người khác. Xóa key bất cứ lúc nào bằng nút **Xóa key** trong Cài đặt AI.
Cũng có thể đặt key bằng biến môi trường `GEMINI_API_KEY` hoặc file `.env`
(copy từ `.env.example`).

## Tự cập nhật

App tự kiểm tra bản mới trên GitHub Releases của repo này mỗi lần mở
(không chặn việc học; mất mạng thì bỏ qua lặng lẽ) và có nút
**Kiểm tra cập nhật** kèm số version ở góc dưới phải màn hình.

- Có bản mới, app hiện thông báo kèm tóm tắt thay đổi. Bấm
  **Cập nhật ngay**: app tải bộ cài `StudyApp-Setup` bản mới kèm tiến
  trình %, kiểm tra toàn vẹn bằng mã sha256 GitHub công bố. Bản đã cài
  đặt sẽ tự nâng cấp tại chỗ rồi mở lại app; bản portable sẽ mở trình cài
  đặt để chuyển thành bản cài đặt hẳn hoi. Dữ liệu học giữ nguyên. App
  **không** tự tải/cài ngầm — bạn bấm mới cập nhật. Bấm **Để sau** thì app
  không nhắc lại version đó nữa (vẫn kiểm tra thủ công được).
- Chỉ tải file từ đúng repo `Wyz1710/StudyApp` trên GitHub; file sai mã
  kiểm tra sẽ bị hủy và báo rõ, app hiện tại không bị ảnh hưởng.
- Bản zip thư mục và bản local web không tự thay file được: app hiện nút
  mở trang Releases để bạn tải bản mới thủ công.

## Dữ liệu, backup

- Toàn bộ dữ liệu nằm trong thư mục dữ liệu của app (desktop:
  `%APPDATA%\StudyApp\data`; local web: `data/` cạnh app): `db.json` (môn,
  tài liệu đã trích text, flashcard + lịch ôn, ghi chú…), `settings.json`
  (cài đặt AI + key), `files/` (file gốc đã upload). Sao lưu = copy cả thư
  mục dữ liệu đó.
- Trong app có **Xuất JSON / Nhập JSON** ở cuối trang chủ để chuyển dữ liệu
  giữa bản local và bản trên Muse (file gốc đính kèm không nằm trong JSON,
  text trích xuất vẫn còn; API key không nằm trong JSON).
- Xóa sạch để học lại từ đầu: đóng app/dừng server, xóa thư mục dữ liệu.

## Giới hạn cần biết

- Upload tối đa **12MB/file**. PDF/DOCX/PPTX/text/code trích text trực tiếp;
  ảnh OCR bằng AI đang chọn; PDF scan không có lớp text sẽ báo để bạn dán
  text thủ công hoặc upload ảnh từng trang.
- Nội dung AI sinh có kèm nguồn trang/file nhưng vẫn có thể sai — đối chiếu
  trước khi tin, nhất là test case bài tập.
- Code bạn viết được gửi tới sandbox **Wandbox** (dự phòng Codapi) để chạy
  và chấm; đừng chạy code chứa bí mật.
- Server chỉ nghe tại `127.0.0.1` (máy của bạn), không mở ra mạng LAN/internet.
- Xem PDF gốc: app desktop và trình duyệt đều dùng trình xem PDF tích hợp.

## Cấu trúc thư mục

```
StudyApp/
  desktop/               app desktop Electron (main.cjs, đóng gói Windows)
  start.bat / start.sh   chạy bản local web 1 chạm
  server.mjs             server Node (API + trích xuất + AI + compiler)
  public/                giao diện đã đóng gói (index.html, app.js, app.css, update.js/css)
  src/                   mã nguồn giao diện (React) để tham khảo/sửa
  data/                  dữ liệu bản local web (tự tạo, không commit Git)
  package.json           thư viện server: unpdf, fflate
```

Đóng gói app desktop từ source: xem `desktop/README.md`.


## Provider AI & tốc độ (v1.4.2)

- **Ưu tiên tốc độ** (mặc định bật trong Cài đặt AI): Gemini dùng Flash-Lite
  cho mọi việc vì quota Flash free rất thấp; provider khác dùng model nhanh
  cho việc nhẹ. Hết quota/429 tự chuyển Flash-Lite rồi provider dự phòng.
- Provider bổ sung: **Groq**, **OpenRouter (free)**, **Cloudflare Workers
  AI**, **Cerebras (dùng thử $5/30 ngày, cần thẻ — không free vĩnh viễn)**,
  **Claude (Anthropic API trả phí theo usage, key riêng; không phải gói
  Muse)** và **Custom OpenAI-compatible**. Mỗi provider có key riêng lưu
  trên máy, trạng thái active/lỗi, link lấy key và ghi chú giới hạn.
- Thứ tự dự phòng chỉnh được trong Cài đặt AI; kết quả ghi rõ provider/model
  thực tế. Nội dung generate được rút gọn, khử trùng và hậu kiểm tự động.
