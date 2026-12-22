# StudyApp Desktop (Electron)

App desktop Windows bọc server StudyApp hiện có: main process khởi động
`server.mjs` nội bộ bằng chính Electron binary (chế độ Node), mở cửa sổ app
tải `127.0.0.1` cổng trống — không mở trình duyệt ngoài, máy người dùng
không cần cài Node.js.

## Người dùng cuối

Tải ở mục Releases của repo:

- `StudyApp-Setup-v1.4.4.exe` — **bản cài đặt khuyên dùng**: cài per-user
  vào `%LOCALAPPDATA%\Programs\StudyApp` (không cần admin), shortcut Start
  Menu (Windows Search tìm thấy "StudyApp") + Desktop tùy chọn, hiện trong
  Control Panel / Settings > Apps, gỡ cài đặt mặc định giữ dữ liệu học.
- `StudyApp-v1.4.4-win-portable.exe` — app 1 file, bấm chạy luôn, không cài
  (không có trong Start Menu/Control Panel).
- `StudyApp-v1.4.4-win-x64.zip` — bản thư mục, giải nén chạy `StudyApp.exe`.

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
npm run dist:win           # win-unpacked (dir) + portable, x64 -> desktop/dist/
node embed-icon.cjs dist/win-unpacked/StudyApp.exe assets/icon.ico 1.4.4
# Installer NSIS (makensis chạy được trên Linux, không cần Wine):
makensis -DVERSION=1.4.4 -DAPP_DIR=dist/win-unpacked \
  -DOUT_FILE=../../StudyApp-Setup-v1.4.4.exe \
  -DESTIMATED_SIZE_KB=$(du -sk dist/win-unpacked | cut -f1) installer.nsi
# Bản zip thư mục: nén dist/win-unpacked thành StudyApp-v1.4.4-win-x64.zip
```

- `server.mjs`, `public/` và `node_modules/{fflate,unpdf}` được đưa vào
  `resources/server/` (extraResources, ngoài asar) để tiến trình server con
  đọc được; `main.cjs` + icon nằm trong asar.
- `signAndEditExecutable: false`: electron-builder không sửa exe (không cần
  Wine); icon + version info được nhúng vào `StudyApp.exe` bằng
  `embed-icon.cjs` (resedit thuần JS). App vẫn chưa ký số.
- Icon: `assets/icon.png` / `assets/icon.ico`, vẽ bằng `make-icon.py`
  (concept sổ tay kỹ sư: giấy kẻ ô, mực đen, tick đỏ).

## Hành vi app

- Một bản duy nhất (single-instance): mở lần 2 đưa cửa sổ cũ lên trước.
- Nhớ kích thước/vị trí/trạng thái phóng to cửa sổ (`window-state.json`
  trong userData).
- Đóng app tắt server nội bộ sạch; link ngoài mở bằng trình duyệt hệ thống.
- Tự cập nhật: server kiểm tra GitHub Releases (repo Wyz1710/StudyApp) khi
  mở app + nút kiểm tra thủ công trong giao diện; ưu tiên asset
  `StudyApp-Setup-v*.exe`, tải vào `userData/updates/` (đã tải sẵn mà khớp
  sha256 thì dùng lại), verify sha256 theo digest GitHub API, ghi
  `userData/update-pending.json` (dấu vết) + `update-install.json` (yêu
  cầu chạy) kèm kind/mode/attempt. Main process spawn TRỰC TIẾP bộ cài
  (không qua cmd.exe), xác nhận tiến trình đã khởi động thật rồi mới đóng
  bản cũ; không khởi động được thì giữ app mở và báo lỗi. Mọi bước ghi
  `userData/update.log` (server, main, installer cùng ghi). Lần mở sau,
  pending được đối chiếu version thực tế: vẫn bản cũ thì giao diện hiện
  "Cập nhật chưa thành công" + nút "Chạy lại bộ cài" (giữ file đã tải) +
  link tải thủ công. Bản đã cài đặt (installer ghi `installed.json` cạnh
  exe) chạy Setup im lặng `/S` nâng cấp tại chỗ rồi mở lại app; installer
  chờ app thoát hẳn trước khi ghi đè. Bản portable mở giao diện Setup để
  chuyển thành bản cài đặt; portable -> portable thì bản mới chờ bản cũ
  thoát rồi mới xin single-instance lock. Bản zip thư mục/dev chỉ hướng
  dẫn tải thủ công.
  Không tự cài ngầm.
- Server chỉ nghe `127.0.0.1`, cổng trống ngẫu nhiên mỗi lần mở.
