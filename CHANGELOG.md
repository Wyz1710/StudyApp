# Nhật ký thay đổi

Định dạng dựa trên [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/).
Dự án áp dụng [Semantic Versioning](https://semver.org/lang/vi/).

## [1.6.4] - 2026-12-25

### Đã thay đổi

- Tab **File gốc** của PPT/PPTX nay hiển thị **ảnh slide gốc** đúng bố cục,
  màu sắc, phông chữ và hình ảnh của tệp, thay cho bản dựng lại từ nội dung
  trích xuất. Ứng dụng tự render từng slide thành ảnh bằng Microsoft
  PowerPoint (nếu máy có cài) hoặc LibreOffice, lưu bộ nhớ đệm theo nội
  dung tệp nên các lần mở sau hiển thị ngay; tệp đã tải lên từ phiên bản cũ
  cũng được render khi mở. Thumbnail là ảnh slide thật, có nút phóng to và
  chuyển slide bằng phím mũi tên; bấm nguồn trong chat mở đúng ảnh slide
  gốc.
- Nếu máy chưa cài PowerPoint hoặc LibreOffice, hoặc quá trình render thất
  bại, ứng dụng hiển thị bản dựng lại kèm ghi chú rõ ràng và nút thử render
  lại. Tệp không được gửi tới dịch vụ trực tuyến nào để render.

## [1.6.3] - 2026-12-25

### Đã thêm

- Chat hỏi–đáp ngay trong trình xem tài liệu: mở panel cạnh slide/trang
  đang xem, mặc định hỏi chính tài liệu đó và hiểu câu hỏi kiểu “slide
  này/trang này”, có thể mở rộng phạm vi sang tuần hoặc toàn môn; bấm
  nguồn để nhảy tới đúng trang/slide. Lịch sử được lưu theo tài liệu.
- Chat hỏi–đáp theo tài liệu đã tải lên trong từng môn học: nhiều cuộc trò
  chuyện được lưu cục bộ, hỏi tiếp nối theo ngữ cảnh, câu hỏi gợi ý, đổi
  tên và xóa cuộc trò chuyện.
- Chọn phạm vi trả lời theo toàn môn, tuần/chương hoặc một tài liệu.
  Câu trả lời trích nguồn theo tên tệp và trang/slide; bấm nguồn để mở
  đúng trang hoặc slide. Nội dung không có trong phạm vi đã chọn sẽ được
  thông báo rõ thay vì suy đoán. Tùy chọn mở rộng ngoài tài liệu tắt theo
  mặc định và phần bổ sung luôn được tách riêng.
- Lịch sử chat nằm trong dữ liệu sao lưu/xuất của ứng dụng và không chứa
  khóa API.

## [1.6.2] - 2026-12-25

### Đã thêm

- Xem slide PPT/PPTX trực tiếp trong tab **File gốc**: sân khấu tỉ lệ
  16:9 gồm tiêu đề, nội dung và ảnh của từng slide, nút chuyển slide
  trước/sau, dải thumbnail để chọn slide và phím mũi tên trái/phải.
  Tài liệu đã tải lên từ các phiên bản trước cũng xem được vì nội dung
  slide được trích lại từ tệp gốc đã lưu. Nút tải tệp gốc vẫn được giữ;
  ảnh quá lớn hoặc vượt giới hạn hiển thị sẽ được thông báo rõ ràng.

## [1.6.1] - 2026-12-25

### Đã thêm

- Hỗ trợ tải lên và trích xuất văn bản từ tệp PowerPoint cũ `.ppt`
  (PowerPoint 97–2003), tách nội dung theo từng slide để dùng cho các
  mô-đun tạo nội dung như các định dạng tài liệu khác. Tệp hỏng, tệp đặt
  mật khẩu hoặc slide không có văn bản sẽ hiển thị thông báo rõ ràng.

## [1.6.0] - 2026-12-24

### Đã thêm

- Trang chủ là phòng học 3D toàn màn hình (Three.js đóng gói cục bộ,
  không tải từ CDN): kệ gỗ với sách của từng môn học thật, bàn học với
  cuốn vở mở, hộp nhạc retro, cửa sổ mưa và đèn bàn. Camera xoay trong
  giới hạn; nút Mưa, Đèn và Góc nhìn điều chỉnh cảnh.
- Bấm sách trên kệ để đổi môn học; bấm cuốn vở, mặt bàn hoặc nút Mở vở để
  mở ngăn kéo mô-đun (Tài liệu, Tóm tắt, Mindmap, Flashcard, Quiz,
  Bài tập, Ghi chú, Hỏi đáp, Luyện thi). Tìm kiếm, Cài đặt AI và tạo môn
  mới vẫn dùng được ngay trên trang chủ.
- Bấm hộp nhạc 3D mở cửa sổ danh sách phát căn giữa màn hình; đóng bằng
  nút Thu gọn, phím Esc hoặc bấm ra ngoài. Máy phát gọn luôn hiện ở góc
  màn hình và nhạc không dừng khi đóng cửa sổ danh sách phát.

### Đã thay đổi

- Overlay trang chủ tối giản: môn đang chọn, nút Mở vở, ba nút điều khiển
  cảnh và máy phát nhạc gọn; không còn panel bên trái.
- Cảnh 3D dừng kết xuất khi vào màn hình học hoặc khi cửa sổ bị ẩn, giới
  hạn độ phân giải điểm ảnh để tiết kiệm tài nguyên; nếu WebGL không khả
  dụng, ứng dụng tự quay về trang chủ 2D.
- File tĩnh được gửi kèm `Cache-Control: no-cache` để bản cập nhật không
  bị giữ lại bởi bộ nhớ đệm của trình duyệt nhúng.

## [1.5.3] - 2026-12-23

### Đã thêm

- Panel nhạc có thanh tiêu đề với nút Thu gọn rõ ràng ở góc trên, luôn
  nhìn thấy khi cuộn; phím Esc hoặc bấm ra ngoài panel cũng thu gọn panel.
  Thu gọn chỉ ẩn panel nhập/thư viện: máy phát/dock vẫn hiện điều khiển
  phát và nhạc không dừng.
- Trang chủ co giãn vừa đúng chiều cao cửa sổ (không cuộn) ở 1440×900 và
  1920×1080; cửa sổ, kệ sách và bàn sát nhau hơn, bớt khoảng trống thưa.
- Phát nhạc chỉ phát trực tuyến, không tự tải file: tùy chọn tải về thư
  viện mặc định tắt và chỉ tải khi người dùng bật, hoặc bấm nút tải riêng
  ở từng bài. Import playlist cũng không tự tải trừ khi đã chọn tải.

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
