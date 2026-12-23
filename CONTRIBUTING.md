# Hướng dẫn đóng góp

## Quy ước commit

Dự án áp dụng [Conventional Commits 1.0.0](https://www.conventionalcommits.org/vi/v1.0.0/).

```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

Ví dụ:

```text
feat(music): stream a single YouTube track before background download
fix(update): preserve installer when launch verification fails
docs(readme): clarify provider configuration
refactor(server): extract provider fallback handling
test(flashcards): cover spaced-repetition scheduling
chore(release): prepare version 1.5.2
```

Quy tắc:

- `type` thuộc một trong các giá trị: `feat`, `fix`, `docs`, `style`,
  `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- `scope` là tùy chọn, viết thường và phản ánh mô-đun bị ảnh hưởng.
- `description` viết ở thể mệnh lệnh, ngắn gọn, không kết thúc bằng dấu chấm.
- Thay đổi không tương thích được đánh dấu bằng `!` sau `type`/`scope` và mô tả
  trong footer `BREAKING CHANGE:`.
- Mỗi commit chỉ nên chứa một thay đổi logic độc lập.
- Không đưa khóa API, dữ liệu người dùng hoặc tệp nhị phân đóng gói vào commit.

## Kiểm tra trước khi gửi thay đổi

- Chạy kiểm tra hồi quy liên quan đến mô-đun đã sửa.
- Kiểm tra giao diện ở kích thước cửa sổ thực tế và xác nhận không tràn nội
  dung.
- Cập nhật `CHANGELOG.md` đối với thay đổi ảnh hưởng tới người dùng.
- Không tuyên bố đã kiểm chứng trên Windows nếu thay đổi chưa được chạy trên
  Windows.

## Phát hành

Quy trình và mẫu ghi chú phát hành được mô tả trong
[`docs/RELEASING.md`](docs/RELEASING.md).
