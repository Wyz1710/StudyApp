<div align="center">

# StudyApp

**Ứng dụng học tập cá nhân, tạo nội dung ôn luyện từ tài liệu của người dùng.**

[![Release](https://img.shields.io/github/v/release/Wyz1710/StudyApp?style=flat-square&label=version)](https://github.com/Wyz1710/StudyApp/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#cài-đặt)
[![Data](https://img.shields.io/badge/data-local-success?style=flat-square)](#dữ-liệu-và-quyền-riêng-tư)

[Tải bản mới nhất](https://github.com/Wyz1710/StudyApp/releases/latest) ·
[Tính năng](#tính-năng) ·
[Nhà cung cấp AI](#nhà-cung-cấp-ai) ·
[Cài đặt](#cài-đặt) ·
[English](#english)

</div>

## Tổng quan

StudyApp hỗ trợ sinh viên tổ chức tài liệu theo môn học và tuần học, sau đó
tạo nội dung ôn luyện trực tiếp trong ứng dụng. Nội dung được tạo từ tài liệu
đã tải lên và kèm trích dẫn nguồn theo tệp hoặc trang khi có thể.

Trang chủ là phòng học 3D toàn màn hình: mỗi môn học là một cuốn sách
trên kệ gỗ, bấm sách để đổi môn, bấm cuốn vở trên bàn để mở các mô-đun
học, và bấm hộp nhạc retro để mở danh sách phát căn giữa màn hình.
Các màn hình học giữ giao diện panel giấy yên tĩnh, tập trung vào nội dung.

Quy trình sử dụng:

1. Tạo môn học.
2. Tải tài liệu theo tuần hoặc chương (PDF, DOCX, PPT/PPTX, ảnh, text và mã nguồn).
   Tài liệu PPT/PPTX xem được ảnh slide gốc ngay trong ứng dụng (ứng dụng tự
   render bằng Microsoft PowerPoint hoặc LibreOffice trên máy, nếu có; nếu
   không sẽ hiển thị bản dựng lại kèm ghi chú), kèm panel chat hỏi về chính
   tài liệu/trang/slide đang xem.
3. Chọn phạm vi và tạo nội dung trong từng mô-đun.
4. Ôn tập, luyện bài và kiểm tra tiến độ.

## Tính năng

| Mô-đun | Chức năng |
| --- | --- |
| Tóm tắt | Tóm tắt theo độ dài, thuật ngữ Anh–Việt và trích dẫn nguồn |
| Sơ đồ tư duy | Sơ đồ tương tác và bản đồ khái niệm |
| Thẻ ghi nhớ | Nhiều dạng thẻ, ôn tập ngắt quãng (SRS), xuất CSV cho Anki |
| Trắc nghiệm | Chấm điểm tức thời, giải thích và trích dẫn nguồn |
| Bài tập | Bài tập lập trình, gợi ý, lời giải và trình biên dịch cho Python, JavaScript, C/C++, Java, SQL |
| Ghi chú | Soạn Markdown; tạo ghi chú hoặc thẻ ghi nhớ từ đoạn văn bản được chọn |
| Hỏi đáp | Chat nhiều lượt theo tài liệu đã tải lên; chọn phạm vi toàn môn, tuần/chương hoặc một tệp; trích nguồn theo trang/slide và mở đúng vị trí nguồn |
| Luyện thi | Đề thi có giới hạn thời gian, chấm điểm tự động, phân tích nội dung cần ôn và bản tóm tắt một trang |
| Feynman | Đánh giá phần trình bày của người dùng và xác định nội dung chưa rõ |
| Tổng quan học tập | Đề xuất nội dung ôn tập dựa trên thẻ đến hạn và bài tập chưa hoàn thành |
| Hộp nhạc | Phát trực tuyến hoặc tải nhạc YouTube/SoundCloud về thư viện cục bộ; quản lý danh sách phát |

Ứng dụng hỗ trợ giao diện tiếng Việt và tiếng Anh. Ngôn ngữ của nội dung được
tạo mới tuân theo ngôn ngữ giao diện đang chọn.

## Nhà cung cấp AI

Người dùng tự cung cấp khóa API trong **Cài đặt AI**. Khóa được lưu trên thiết
bị, hiển thị ở dạng che và không được đưa vào tệp sao lưu hoặc bản phát hành.
Ứng dụng hiển thị nhà cung cấp đang hoạt động và có thể tự động chuyển sang
nhà cung cấp dự phòng khi gặp giới hạn hạn mức hoặc lỗi mạng.

| Nhà cung cấp | Ghi chú |
| --- | --- |
| Gemini API | Lựa chọn mặc định |
| Groq | Gói miễn phí, giới hạn theo phút và theo ngày |
| OpenRouter | Một số mô hình miễn phí, giới hạn theo ngày |
| Cloudflare Workers AI | Cần Account ID và API token |
| Cerebras | Gói dùng thử có thời hạn |
| Anthropic API | Tính phí theo mức sử dụng |
| Tùy chỉnh | Endpoint tương thích OpenAI |
| Ollama | Chạy mô hình cục bộ, yêu cầu phần cứng và dung lượng phù hợp |

Kết quả tạo nội dung được lưu vào bộ nhớ đệm theo tham số đầu vào để tránh
gọi lại nhà cung cấp khi không cần thiết.

## Cài đặt

### Windows

1. Tải `StudyApp-Setup-<phiên-bản>.exe` từ
   [Releases](https://github.com/Wyz1710/StudyApp/releases/latest).
2. Chạy trình cài đặt. Ứng dụng được cài cho người dùng hiện tại, không yêu
   cầu quyền quản trị viên hoặc Node.js.
3. Mở StudyApp và cấu hình nhà cung cấp AI trong **Cài đặt AI**.

Cài đặt phiên bản mới lên phiên bản cũ sẽ giữ nguyên dữ liệu học tập và khóa
API. Ứng dụng kiểm tra bản cập nhật khi khởi động và chỉ cài đặt sau khi người
dùng xác nhận. Tệp cập nhật được kiểm tra bằng SHA-256.

Bản phát hành cũng cung cấp tệp portable và tệp ZIP cho Windows x64.

> Ứng dụng chưa được ký số. Windows SmartScreen có thể hiển thị cảnh báo trong
> lần chạy đầu tiên; chọn **More info → Run anyway** để tiếp tục.

### macOS, Linux hoặc chạy từ mã nguồn

Yêu cầu Node.js 20 trở lên.

```bash
git clone https://github.com/Wyz1710/StudyApp.git
cd StudyApp
npm install --omit=dev
node server.mjs
```

Truy cập <http://127.0.0.1:4173>. Có thể thay đổi cổng bằng biến môi trường
`PORT`.

## Hộp nhạc

- Liên kết video YouTube hoặc bản nhạc SoundCloud được phát trực tuyến ngay;
  tệp âm thanh có thể được tải xuống thư viện cục bộ trong nền.
- Nút **Import playlist**: dán liên kết danh sách phát YouTube hoặc Spotify,
  xem trước danh sách, chọn các bài cần nhập vào danh sách phát trong thư
  viện; bài đầu phát trực tuyến ngay, tải nền là tùy chọn.
- Liên kết bài hát, album hoặc danh sách phát Spotify công khai được đọc
  siêu dữ liệu (tên bài, nghệ sĩ, thời lượng) rồi khớp sang bản tương ứng
  trên YouTube bằng yt-dlp để phát ngay. Không cần đăng nhập Spotify và
  ứng dụng không tải nội dung DRM từ Spotify.
- Việc phân giải luồng phát sử dụng yt-dlp; chuyển đổi âm thanh sử dụng
  ffmpeg. Hai công cụ được tải xuống trong lần sử dụng đầu tiên và được kiểm
  tra SHA-256 trước khi chạy.
- Chỉ nhập nội dung mà người dùng có quyền sử dụng.

## Dữ liệu và quyền riêng tư

- Dữ liệu ứng dụng desktop được lưu tại `%APPDATA%\StudyApp\data`.
- Bản chạy từ mã nguồn lưu dữ liệu trong thư mục `data/`.
- Ứng dụng không yêu cầu tài khoản và không đồng bộ dữ liệu lên đám mây.
- Nội dung tài liệu chỉ được gửi tới nhà cung cấp AI đã chọn khi tạo nội dung,
  hỏi đáp hoặc nhận dạng ký tự quang học (OCR). Ollama xử lý hoàn toàn cục bộ.
- Mã nguồn bài tập được gửi tới môi trường thực thi Wandbox hoặc Codapi để
  biên dịch và chấm điểm.
- Máy chủ cục bộ chỉ lắng nghe trên `127.0.0.1`.

## Giới hạn

- Cần kết nối Internet để sử dụng nhà cung cấp AI trực tuyến, trình biên dịch
  và phát nhạc trực tuyến.
- PDF dạng ảnh quét không có lớp văn bản cần được nhập văn bản thủ công hoặc
  xử lý OCR theo trang.
- Nội dung do AI tạo có thể chứa sai sót và cần được đối chiếu với tài liệu gốc.

## Cấu trúc dự án

```text
StudyApp/
├── desktop/       Ứng dụng Electron và trình cài đặt Windows
├── docs/          Tài liệu phát triển và phát hành
├── public/        Tài nguyên giao diện đã đóng gói
├── src/           Mã nguồn giao diện
├── server.mjs     Máy chủ ứng dụng
├── music.mjs      Dịch vụ thư viện và phát nhạc
└── package.json   Cấu hình Node.js
```

Xem [CHANGELOG.md](CHANGELOG.md) để biết lịch sử phiên bản và
[CONTRIBUTING.md](CONTRIBUTING.md) để biết quy ước đóng góp.

## English

StudyApp is a local-first study application for organizing course materials
and generating summaries, mind maps, spaced-repetition flashcards, quizzes,
coding exercises, and timed exam practice from those materials. Users provide
their own AI provider credentials or run a local model with Ollama. Study data
remains on the user's device.

Download the Windows installer from
[Releases](https://github.com/Wyz1710/StudyApp/releases/latest), or run the
application from source with Node.js 20 or later.
