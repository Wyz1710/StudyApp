# Nhật ký thay đổi

Định dạng dựa trên [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/).
Dự án áp dụng [Semantic Versioning](https://semver.org/lang/vi/).

## [1.5.2] - 2026-12-23

### Đã thêm

- Nút Import playlist: xem trước danh sách phát YouTube/Spotify, chọn bài,
  nhập vào danh sách phát trong thư viện, phát trực tuyến ngay và tải nền
  tùy chọn.
- Liên kết Spotify công khai được khớp siêu dữ liệu sang YouTube bằng
  yt-dlp; không cần đăng nhập Spotify và không mở liên kết ra ngoài.

### Đã thay đổi

- Chuẩn hoá hệ thống thiết kế: 6 màu token, 2 font, thang khoảng cách 4/8,
  tương phản chữ tối thiểu 4.5:1, viền focus rõ và tôn trọng giảm chuyển động.
- Trang chủ giữ phòng học cozy làm điểm nhấn duy nhất; các màn hình học dùng
  panel giấy yên tĩnh, nhất quán, bỏ nhãn trang trí viết hoa.
- Trạng thái AI, phiên bản, ngôn ngữ VI/EN và nút hộp nhạc gom vào một hàng
  trạng thái ở đáy cửa sổ; thông báo tiến trình và hộp cập nhật không còn
  chồng lên nhau.
- Cài đặt AI nằm trên panel giấy dễ đọc; nhà cung cấp Anthropic hiển thị theo
  tên API.

### Đã sửa

- Hộp thoại xác nhận có nền mờ tối rõ, tách khỏi nội dung phía sau.

## [1.5.1] - 2026-12-23

### Đã thay đổi

- Hoàn thiện giao diện phòng học hai chiều trên ứng dụng desktop, bao gồm kệ
  sách, bàn học, sổ ghi chép và hộp nhạc.
- Chuẩn hóa kích thước sách, bố cục vật dụng trang trí và hiển thị thời gian
  theo múi giờ Asia/Bangkok.

### Đã sửa

- Liên kết video đơn chỉ nhập đúng một bản nhạc, kể cả khi URL chứa tham số
  danh sách phát hoặc radio.
- Nhạc YouTube và SoundCloud phát trực tuyến ngay; quá trình tải xuống thư
  viện cục bộ diễn ra trong nền.
- Tự động chuyển bài khi kết thúc và khi người dùng chọn bài tiếp theo.

## [1.5.0] - 2026-12-23

### Đã thêm

- Giao diện phòng học với kệ sách theo môn học và hộp nhạc tích hợp.
- Thư viện nhạc cục bộ, danh sách phát, mục yêu thích và lịch sử phát.
- Nhập nhạc từ YouTube và SoundCloud bằng yt-dlp và ffmpeg.
- Lưu liên kết Spotify và mở nội dung trong Spotify.

### Đã thay đổi

- yt-dlp và ffmpeg được tải xuống trong lần sử dụng đầu tiên để giảm dung
  lượng trình cài đặt.

## [1.4.4] - 2026-12-22

### Đã sửa

- Nội dung được tạo và xuất ra tuân theo chế độ ngôn ngữ tiếng Việt hoặc
  tiếng Anh đang chọn.
- Phân tách bộ nhớ đệm tạo nội dung theo ngôn ngữ.

## [1.4.3] - 2026-12-22

### Đã thêm

- Chế độ giao diện và nội dung tiếng Việt/tiếng Anh.

### Đã sửa

- Chuẩn hóa ý nghĩa và giới hạn trường số lượng theo từng mô-đun.

## [1.4.2] - 2026-12-22

### Đã thêm

- Các nhà cung cấp AI Groq, OpenRouter, Cloudflare Workers AI, Cerebras,
  Anthropic API và endpoint tùy chỉnh tương thích OpenAI.
- Chuyển đổi tự động sang nhà cung cấp dự phòng và chế độ ưu tiên tốc độ.

### Đã thay đổi

- Rút gọn nội dung được tạo và loại bỏ thông tin trùng lặp.

## [1.4.1] - 2026-12-22

### Đã sửa

- Khắc phục lỗi khởi chạy trình cài đặt trong quy trình cập nhật tự động.
- Bổ sung nhật ký cập nhật và cơ chế thử lại khi cập nhật chưa thành công.

## [1.4.0] - 2026-12-22

### Đã thêm

- Trạng thái hoạt động của khóa API và kiểm tra kết nối nhà cung cấp.

### Đã thay đổi

- Tăng tốc tạo nội dung bằng xử lý song song, phát kết quả theo luồng và bộ
  nhớ đệm, đồng thời duy trì phạm vi tài liệu đầu vào.

## [1.3.0] - 2026-12-22

### Đã thêm

- Trình cài đặt Windows, lối tắt Start Menu/Desktop và mục gỡ cài đặt trong
  Control Panel.

## [1.2.0] - 2026-12-22

### Đã thêm

- Kiểm tra và cài đặt bản cập nhật từ GitHub Releases sau khi người dùng xác
  nhận, kèm xác minh SHA-256.

## [1.1.0] - 2026-12-22

### Đã thêm

- Ứng dụng desktop Electron cho Windows.

## [1.0.0] - 2026-12-22

### Đã thêm

- Phiên bản đầu tiên chạy cục bộ bằng Node.js.
