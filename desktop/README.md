# StudyApp Desktop

Ứng dụng desktop Electron cho Windows. Tiến trình chính khởi động máy chủ
StudyApp cục bộ và hiển thị giao diện trong cửa sổ ứng dụng; người dùng không
cần cài Node.js hoặc mở trình duyệt.

## Tệp phát hành

- `StudyApp-Setup-<phiên-bản>.exe`: trình cài đặt cho người dùng hiện tại,
  không yêu cầu quyền quản trị viên.
- `StudyApp-<phiên-bản>-win-portable.exe`: bản portable, chạy trực tiếp.
- `StudyApp-<phiên-bản>-win-x64.zip`: bản thư mục cho Windows x64.

Dữ liệu được lưu tại `%APPDATA%\StudyApp\data` và được giữ nguyên khi cập nhật
hoặc cài đặt phiên bản mới. Gỡ cài đặt không tự động xóa dữ liệu học tập.

Ứng dụng chưa được ký số; Windows SmartScreen có thể yêu cầu chọn
**More info → Run anyway** trong lần chạy đầu tiên.

## Chạy từ mã nguồn

```bash
cd StudyApp
npm install --omit=dev
cd desktop
npm install
npm start
```

## Đóng gói

```bash
cd desktop
npm run dist:win
```

Lệnh trên tạo bản thư mục và bản portable trong `desktop/dist/`. Trình cài đặt
NSIS được tạo từ `installer.nsi`; xem `docs/RELEASING.md` ở thư mục gốc để biết
quy trình phát hành đầy đủ.

## Hành vi hệ thống

- Chỉ một phiên bản ứng dụng chạy tại một thời điểm.
- Kích thước và vị trí cửa sổ được khôi phục khi mở lại.
- Máy chủ cục bộ chỉ lắng nghe trên `127.0.0.1` với cổng trống.
- Liên kết ngoài được mở bằng trình duyệt mặc định.
- Bản cập nhật chỉ được cài đặt sau khi người dùng xác nhận và tệp tải xuống
  đã được xác minh SHA-256.
