# StudyApp Desktop (Electron)

App desktop Windows bọc server StudyApp hiện có: main process khởi động
`server.mjs` nội bộ bằng chính Electron binary (chế độ Node), mở cửa sổ app
tải `127.0.0.1` cổng trống — không mở trình duyệt ngoài, máy người dùng
không cần cài Node.js.

## Người dùng cuối

Tải ở mục Releases của repo:

- `StudyApp-v1.2.0-win-portable.exe` — app 1 file, bấm chạy luôn, không cài.
- `StudyApp-v1.2.0-win-x64.zip` — bản thư mục, giải nén chạy `StudyApp.exe`.

App chưa ký số: SmartScreen cảnh báo lần đầu thì **More info → Run anyway**.
Dữ liệu lưu tại `%APPDATA%\StudyApp\data` (môn, tài liệu, flashcard, cài đặt
AI + Gemini API key nhập trong **Cài đặt AI** của app), giữ nguyên khi cập
nhật/cài đè bản mới. Gỡ cài đặt không tự xóa thư mục dữ liệu này.

## Chạy dev từ source

```bash
cd StudyApp
npm install --omit=dev     # thư viện server: unpdf, fflate
cd desktop
npm install                # electron + electron-builder
npm start                  # mở app (server lấy từ thư mục cha)
```

## Đóng gói Windows

```bash
cd desktop
npm run dist:win           # portable + NSIS setup, x64 -> desktop/dist/
                           # (NSIS setup cần Windows hoặc Linux có Wine)
```

- `server.mjs`, `public/` và `node_modules/{fflate,unpdf}` được đưa vào
  `resources/server/` (extraResources, ngoài asar) để tiến trình server con
  đọc được; `main.cjs` + icon nằm trong asar.
- `signAndEditExecutable: false`: build trên Linux không cần Wine và không
  ký số. Muốn icon nhúng vào .exe + ký số thật thì build trên Windows
  (hoặc Linux có Wine) và bỏ tùy chọn đó.
- Icon: `assets/icon.png` / `assets/icon.ico`, vẽ bằng `make-icon.py`
  (concept sổ tay kỹ sư: giấy kẻ ô, mực đen, tick đỏ).

## Hành vi app

- Một bản duy nhất (single-instance): mở lần 2 đưa cửa sổ cũ lên trước.
- Nhớ kích thước/vị trí/trạng thái phóng to cửa sổ (`window-state.json`
  trong userData).
- Đóng app tắt server nội bộ sạch; link ngoài mở bằng trình duyệt hệ thống.
- Tự cập nhật: server kiểm tra GitHub Releases (repo Wyz1710/StudyApp) khi
  mở app + nút kiểm tra thủ công trong giao diện; bản portable tải .exe mới
  vào `userData/updates/`, verify sha256 theo digest GitHub API, ghi
  `userData/update-install.json`; main process hẹn chạy bản mới sau 2 giây
  rồi đóng bản cũ (tránh single-instance lock). Bản zip thư mục/dev chỉ
  hướng dẫn tải thủ công từ trang Releases. Không tự cài ngầm.
- Server chỉ nghe `127.0.0.1`, cổng trống ngẫu nhiên mỗi lần mở.
