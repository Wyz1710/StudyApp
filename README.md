# App học tập — bản chạy trên máy tính (local)

Ứng dụng học Computer Science: tạo môn, upload tài liệu theo tuần/chương, rồi
bấm nút tạo **tóm tắt, mindmap, flashcard (ôn lặp lại ngắt quãng), quiz, bài
tập code có compiler chấm test case, đề luyện thi, cheat sheet** từ chính tài
liệu của bạn. Kèm ghi chú Markdown, hỏi đáp bám tài liệu kèm trích nguồn,
Feynman check và dashboard khái niệm hay sai.

Bản này chạy hoàn toàn trên máy của bạn: server Node tại `localhost`, dữ liệu
lưu trong thư mục `data/` cạnh app. Không cần tài khoản.

## Yêu cầu

- **Node.js 20 trở lên** — tải tại <https://nodejs.org> (bản LTS).
- Mạng internet khi dùng Gemini API và khi chạy code (compiler chạy trên
  sandbox Wandbox/Codapi). Nếu dùng Ollama local thì phần generate chạy
  offline được, nhưng compiler vẫn cần mạng.

## Chạy trên Windows (1 chạm)

1. Giải nén file zip vào một thư mục, ví dụ `D:\StudyApp`.
2. Bấm đúp **`start.bat`**. Lần đầu script tự cài thư viện (`npm install`),
   sau đó mở trình duyệt tại <http://127.0.0.1:4173>.
3. Giữ cửa sổ đen (server) mở trong lúc học. Đóng cửa sổ hoặc nhấn `Ctrl+C`
   để dừng. Lần sau chỉ cần bấm đúp `start.bat` lại.

Nếu Windows SmartScreen hỏi, chọn **More info → Run anyway** (script chỉ chạy
`npm install` và `node server.mjs` trong thư mục app).

## Chạy thủ công (Windows / macOS / Linux)

```bash
cd StudyApp
npm install --omit=dev   # chỉ lần đầu
node server.mjs
```

Rồi mở <http://127.0.0.1:4173>. Đổi cổng bằng biến môi trường `PORT`, ví dụ
PowerShell: `$env:PORT=8080; node server.mjs`.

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

**API key lưu ở đâu?** Trong `data/settings.json` trên máy bạn, chỉ hiện 4 ký
tự cuối trong app, không nằm trong file backup xuất ra, và thư mục `data/` đã
được chặn commit Git bằng `.gitignore`. Đừng chia sẻ thư mục `data/` cho
người khác. Xóa key bất cứ lúc nào bằng nút **Xóa key** trong Cài đặt AI.
Cũng có thể đặt key bằng biến môi trường `GEMINI_API_KEY` hoặc file `.env`
(copy từ `.env.example`).

## Dữ liệu, backup

- Toàn bộ dữ liệu nằm trong **`data/`**: `db.json` (môn, tài liệu đã trích
  text, flashcard + lịch ôn, ghi chú…), `settings.json` (cài đặt AI + key),
  `files/` (file gốc đã upload). Sao lưu = copy cả thư mục `data/`.
- Trong app có **Xuất JSON / Nhập JSON** ở cuối trang chủ để chuyển dữ liệu
  giữa bản local và bản trên Muse (file gốc đính kèm không nằm trong JSON,
  text trích xuất vẫn còn; API key không nằm trong JSON).
- Xóa sạch để học lại từ đầu: dừng server, xóa thư mục `data/`.

## Giới hạn cần biết

- Upload tối đa **12MB/file**. PDF/DOCX/PPTX/text/code trích text trực tiếp;
  ảnh OCR bằng AI đang chọn; PDF scan không có lớp text sẽ báo để bạn dán
  text thủ công hoặc upload ảnh từng trang.
- Nội dung AI sinh có kèm nguồn trang/file nhưng vẫn có thể sai — đối chiếu
  trước khi tin, nhất là test case bài tập.
- Code bạn viết được gửi tới sandbox **Wandbox** (dự phòng Codapi) để chạy
  và chấm; đừng chạy code chứa bí mật.
- Server chỉ nghe tại `127.0.0.1` (máy của bạn), không mở ra mạng LAN/internet.
- Giao diện xem PDF gốc dùng trình xem PDF của trình duyệt.

## Cấu trúc thư mục

```
StudyApp/
  start.bat / start.sh   script chạy 1 chạm
  server.mjs             server Node (API + trích xuất + AI + compiler)
  public/                giao diện đã đóng gói (index.html, app.js, app.css)
  src/                   mã nguồn giao diện (React) để tham khảo/sửa
  data/                  dữ liệu của bạn (tự tạo khi chạy, không commit Git)
  package.json           thư viện cần cài: unpdf, fflate
```
