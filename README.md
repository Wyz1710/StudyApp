<div align="center">

# StudyApp

**Upload tài liệu. Bấm một nút. Học từ chính tài liệu của bạn.**

Ứng dụng học tập cá nhân cho sinh viên Computer Science — tạo môn, nạp slide
theo tuần, rồi sinh tóm tắt, mindmap, flashcard, quiz, bài tập code và đề
luyện thi ngay trong app, kèm trích nguồn tới từng trang tài liệu.

[![Release](https://img.shields.io/github/v/release/Wyz1710/StudyApp?style=flat-square&label=version)](https://github.com/Wyz1710/StudyApp/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#cài-đặt)
[![Data](https://img.shields.io/badge/data-100%25%20local-success?style=flat-square)](#dữ-liệu--riêng-tư)

[**⬇ Tải bản mới nhất**](https://github.com/Wyz1710/StudyApp/releases/latest) ·
[Tính năng](#tính-năng) ·
[AI provider](#ai-provider) ·
[Cài đặt](#cài-đặt) ·
[English](#english)

</div>

---

## Cách học với StudyApp

```
Tạo môn  →  Upload tài liệu theo tuần  →  Bấm "Tạo … từ tài liệu"  →  Ôn & luyện
```

1. **Tạo môn học** — trang chủ chỉ có môn học, không lớp kỳ học thừa.
2. **Upload tài liệu** — PDF, DOCX, PPTX, ảnh (OCR), text, code; tối đa
   12 MB/file, nhóm theo tuần/chương.
3. **Sinh nội dung trong app** — mỗi module có nút tạo riêng, chọn phạm vi
   (1 file / 1 tuần / cả môn), số lượng và độ khó.
4. **Học thật** — ôn flashcard theo lịch lặp lại ngắt quãng, viết code được
   chấm test case, hỏi đáp bám tài liệu, luyện thi tính giờ cuối kỳ.

## Tính năng

| Module | Làm được gì |
| --- | --- |
| **Tóm tắt** | Bản ngắn/vừa/chi tiết, tách phần bám tài liệu (kèm nguồn trang) và phần giải thích thêm, kèm thuật ngữ Anh–Việt |
| **Mindmap** | Sơ đồ tương tác theo số nhánh chính bạn chọn, thêm bản đồ khái niệm |
| **Flashcard** | Định nghĩa, điền khuyết, hỏi–đáp, đoán output; ôn SRS (Quên / Khó / Nhớ / Dễ), xuất CSV cho Anki |
| **Quiz** | Chấm ngay, giải thích từng câu, kèm nguồn |
| **Bài tập** | Viết code, sửa bug, đoán output, điền chỗ trống; gợi ý 3 tầng, lời giải, **compiler thật** cho Python, JavaScript, C/C++, Java, SQL với stdin và chấm test case |
| **Ghi chú** | Markdown, bôi đen tài liệu để tạo flashcard/ghi chú |
| **Hỏi đáp** | Trả lời từ chính tài liệu của bạn, trích nguồn; không có trong tài liệu thì nói rõ |
| **Luyện thi** | Đề tính giờ cả môn, chấm tự động trắc nghiệm/code, rubric tự luận, phân tích điểm yếu, cheat sheet 1 trang |
| **Feynman** | Bạn giải thích lại, app chỉ ra chỗ hổng |
| **Dashboard** | Gợi ý buổi học 1–2 giờ từ thẻ đến hạn, khái niệm hay sai, bài tập dở dang — không nhắc nhở, không gamification |

Thêm: giao diện **VI / EN** (nội dung sinh ra đổi theo ngôn ngữ đang chọn),
tìm kiếm xuyên môn, sao lưu/khôi phục toàn bộ dữ liệu bằng JSON, tự cập nhật
từ GitHub Releases.

> Nội dung sinh ra được giữ **gọn, không thừa**: hậu kiểm tự khử trùng, bỏ
> mục lan man/lộ đáp án. Tài liệu lớn được chia phần chạy song song phủ
> **100% nội dung** — không cắt bỏ đoạn nào để lấy tốc độ.

## AI provider

Chọn trong **Cài đặt AI**, dán key của bạn (lưu trên máy, chỉ hiện dạng che),
app hiển thị rõ provider nào đang **ACTIVE** và nội dung được sinh bằng
provider/model nào. Hết quota hay lỗi mạng, app tự chuyển provider dự phòng
theo thứ tự bạn sắp xếp.

| Provider | Ghi chú |
| --- | --- |
| **Gemini API** | Mặc định; Flash-Lite cho tốc độ + quota rộng, Flash/Pro khi cần chất lượng |
| **Groq** | Free tier, rất nhanh |
| **OpenRouter** | Model `:free`, giới hạn theo ngày |
| **Cloudflare Workers AI** | Free theo Neurons/ngày, cần Account ID + token |
| **Cerebras** | Dùng thử $5/30 ngày, cần thẻ — không free vĩnh viễn |
| **Claude (Anthropic API)** | Trả phí theo usage, key riêng |
| **Custom** | Bất kỳ endpoint OpenAI-compatible nào |
| **Ollama** | Chạy local trên máy bạn, không gửi dữ liệu ra ngoài; cần máy đủ mạnh và tải model vài GB |

Kết quả generate được **cache**: bấm lại cùng tham số không gọi AI lại, nên
hết quota giữa buổi học vẫn ôn tiếp được với nội dung đã tạo.

## Cài đặt

### Windows — app desktop (khuyên dùng)

1. Vào [**Releases**](https://github.com/Wyz1710/StudyApp/releases/latest),
   tải `StudyApp-Setup-*.exe`.
2. Cài như phần mềm bình thường — không cần quyền admin, không cần Node.js,
   không mở trình duyệt. Có shortcut Start Menu/Desktop và hiện trong
   Control Panel / Settings > Apps.
3. Mở app, vào **Cài đặt AI**, dán API key của bạn.

Cài bản mới đè lên bản cũ thoải mái: dữ liệu học và API key giữ nguyên.
App tự kiểm tra bản mới mỗi lần mở và chỉ cập nhật khi bạn bấm
**Cập nhật ngay** (tải kèm tiến trình, kiểm tra sha256, không cài ngầm).

Ngoài bản Setup còn có bản `portable` (1 file bấm chạy, không cài) và bản
`win-x64.zip` (thư mục) trong cùng release.

> App chưa ký số nên Windows SmartScreen có thể cảnh báo lần đầu chạy:
> bấm **More info → Run anyway**. Đây là cảnh báo mặc định với phần mềm
> chưa ký số.

### macOS / Linux / chạy từ source

Yêu cầu **Node.js 20+**:

```bash
git clone https://github.com/Wyz1710/StudyApp.git
cd StudyApp
npm install --omit=dev   # chỉ lần đầu
node server.mjs
```

Mở <http://127.0.0.1:4173>. Trên Windows có thể bấm đúp `start.bat` thay cho
các lệnh trên. Đổi cổng bằng biến `PORT`.

## Dữ liệu & riêng tư

- **Dữ liệu nằm trên máy bạn**: app desktop tại `%APPDATA%\StudyApp\data`,
  bản local web tại thư mục `data/` cạnh app. Không tài khoản, không đồng bộ
  đám mây — mỗi máy một dữ liệu riêng.
- **API key** lưu trong thư mục dữ liệu đó, chỉ hiện dạng che trong app,
  không nằm trong file backup xuất ra hay bản phát hành.
- Text tài liệu chỉ được gửi tới **provider AI bạn chọn** khi generate /
  hỏi đáp / OCR. Dùng Ollama thì phần này chạy hoàn toàn trên máy.
- Code bài tập được gửi tới sandbox **Wandbox** (dự phòng Codapi) để chạy và
  chấm — đừng chạy code chứa bí mật.
- Server chỉ nghe tại `127.0.0.1`, không mở ra mạng LAN/internet.
- Sao lưu: copy cả thư mục dữ liệu, hoặc dùng **Xuất JSON / Nhập JSON**
  trong app.

## Giới hạn cần biết

- Cần internet để gọi AI provider và chạy compiler (trừ generate bằng
  Ollama local).
- PDF scan không có lớp text: app báo rõ để bạn dán text hoặc upload ảnh
  từng trang cho OCR.
- Nội dung AI sinh có kèm nguồn nhưng vẫn có thể sai — đối chiếu trước khi
  tin, nhất là test case bài tập.

## Cấu trúc thư mục

```
StudyApp/
├── desktop/        App desktop Electron + bộ cài NSIS cho Windows
├── server.mjs      Server Node: API, trích xuất tài liệu, AI, compiler
├── public/         Giao diện đã đóng gói
├── src/            Mã nguồn giao diện (React + TypeScript)
├── start.bat/.sh   Chạy bản local web một chạm
└── package.json    Node 20+, thư viện: unpdf, fflate
```

Đóng gói app desktop từ source: xem [`desktop/README.md`](desktop/README.md).

---

## English

**StudyApp** is a personal study app for Computer Science students. Create a
subject, upload your weekly materials (PDF, DOCX, PPTX, images, code), and
generate summaries, mindmaps, SRS flashcards, quizzes, coding exercises with
a real compiler, and timed exam practice — all inside the app, with page-level
sources. Bring your own AI key (Gemini, Groq, OpenRouter, Cloudflare,
Cerebras, Claude, any OpenAI-compatible endpoint, or local Ollama); providers
fail over automatically when one runs out of quota. UI and generated content
switch between Vietnamese and English. All data stays on your machine.

Download the Windows installer from
[Releases](https://github.com/Wyz1710/StudyApp/releases/latest), or run from
source with Node.js 20+ (`npm install --omit=dev && node server.mjs`).


## Hộp nhạc retro (v1.5.0)

Phòng học cozy lofi: môn là sách thật trên kệ gỗ (kéo thả đổi chỗ), học trên
cuốn vở giấy kem, góc bàn có máy cassette retro mint/cam/kem — bấm mở
playlist, đóng lại nhạc vẫn phát nền.

- Dán link **YouTube / SoundCloud** (track hoặc playlist) rồi bấm
  **Tải về & phát**: app tự tải bằng **yt-dlp**, chuyển MP3/M4A bằng
  **ffmpeg**, lưu file + thư viện/playlist trên máy và phát local — không
  dùng player nhúng nên không bị chặn autoplay/nhúng. Có tiến trình %,
  lỗi rõ + nút thử lại bài lỗi, chuyển bài/hết bài tự phát tiếp, shuffle,
  repeat, tua, âm lượng. Xem trước vẫn có để chọn tối đa 50 bài.
- **Spotify có DRM**: app chỉ lưu link vào thư viện/playlist và mở/đăng
  nhập Spotify để nghe; không tải file, không vòng DRM.
- **yt-dlp 2026.12.12** (~23MB, nguồn github.com/yt-dlp/yt-dlp) và
  **ffmpeg 9.1 essentials** (gyan.dev, ~119MB) app tự tải lần đầu vào thư
  mục dữ liệu khi nhập nhạc, verify sha256 (`4ecf269c…c76b6` /
  `b9bbbb3a…58fd`) rồi mới dùng — bộ cài vì thế nhẹ hơn nhiều.
- Nhạc lưu trên máy (`music/`), không vào backup JSON. Chỉ nhập nội dung
  bạn có quyền sử dụng.

## v1.5.1 — giao diện Muse Space + phát stream ngay

- Trang chủ desktop đồng bộ bản Muse Space: tường chàm, cửa sổ mưa neon
  rèm đỏ gạch, kệ gỗ dây đèn 14 bóng (sách flex-grow, decor từng tầng),
  bàn gỗ vở xoắn giấy kem + boombox mint element thật (loa mute, cassette
  LOFI TAPE mở playlist, phím prev/play/next, núm volume). Font Be Vietnam
  Pro / Caveat / JetBrains Mono đóng gói offline.
- Nhạc: dán link **video đơn** (kể cả kèm `list`/mix/radio) chỉ lấy đúng
  1 bài, **phát stream ngay** qua proxy local (resolve yt-dlp + cache TTL,
  forward Range để seek, hết hạn tự resolve lại, có file local thì ưu tiên
  local), file **tải nền tùy chọn** về thư viện. **Playlist thật** mới hỏi
  chọn số bài. Nguyên lý proxy/cache/fallback học từ kiến trúc riff
  (AGPL — chỉ học nguyên lý, không copy code).
