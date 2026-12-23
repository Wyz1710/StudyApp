# Quy trình phát hành

## Nguyên tắc

- Tiêu đề bản phát hành có định dạng `StudyApp vX.Y.Z`.
- Ghi chú phát hành viết ngắn gọn, dùng thuật ngữ kỹ thuật chuẩn và chỉ mô tả
  thay đổi người dùng có thể nhận biết.
- Không nhắc tới môi trường phát triển nội bộ hoặc quy trình tạo nội dung.
- Chỉ phát hành sau khi hoàn thành kiểm tra hồi quy toàn hệ thống và xử lý các
  lỗi phát hiện trong quá trình kiểm tra.
- Nêu rõ giới hạn chưa được kiểm chứng, đặc biệt đối với trình cài đặt và hành
  vi phụ thuộc hệ điều hành.

## Danh sách kiểm tra

1. Cập nhật phiên bản trong `package.json` và `desktop/package.json`.
2. Cập nhật `CHANGELOG.md`.
3. Chạy kiểm tra hồi quy và kiểm tra cập nhật tự động.
4. Đóng gói trình cài đặt, bản portable và tệp ZIP.
5. Tính SHA-256 cho từng tệp phát hành.
6. Đẩy mã nguồn lên nhánh `main` bằng commit theo Conventional Commits.
7. Tạo thẻ `vX.Y.Z` và bản phát hành trên GitHub.
8. Tải lên đủ ba tệp Windows và xác minh lại trên trang phát hành.

## Mẫu ghi chú phát hành

```markdown
## Điểm mới

- ...

## Cải tiến

- ...

## Sửa lỗi

- ...

## Lưu ý

- ...
```

Chỉ giữ lại các mục có nội dung. Không sử dụng ngôn ngữ quảng cáo, biểu tượng
cảm xúc hoặc mô tả quá trình phát triển trong ghi chú phát hành.
