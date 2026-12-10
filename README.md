# AllStack

Website hỗ trợ học tập và công việc: lịch cá nhân, nhập lịch bằng chat (không dùng AI), biên bản họp, ghi chú.
Công cụ Word: trình bày tiểu luận, khóa luận (không cần đăng nhập). Các phần Nhóm, Khóa học, Văn bản hành chính sẽ làm ở các giai đoạn sau.

Web chạy tại: https://allstack-study.vercel.app

## Công nghệ
- Next.js (giao diện + máy chủ), chạy trên Vercel
- Supabase (cơ sở dữ liệu + đăng nhập Google/email)

## Chạy thử trên máy
```bash
npm install
npm run dev     # mở http://localhost:3000
npm test        # chạy bộ câu thử của bộ đọc lịch
```
Chưa điền biến môi trường thì web chạy ở **chế độ thử**: dữ liệu lưu trong trình duyệt.

## Nối Supabase
1. Tạo dự án trên supabase.com.
2. SQL Editor > dán toàn bộ `supabase/schema.sql` > Run.
3. Lấy `Project URL` và `anon public key` (Project Settings > API), điền vào Vercel > Settings > Environment Variables:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Rồi Redeploy.
4. Authentication > URL Configuration: Site URL = địa chỉ .vercel.app của web.

## Thư mục chính
- `lib/parser.ts`: bộ đọc lịch theo mẫu (giờ, ngày, loại việc, địa điểm, lặp, nhắc)
- `lib/events.ts`: thêm/sửa/hủy/xóa sự kiện, sự kiện lặp
- `lib/store.ts`: lưu dữ liệu (Supabase hoặc trình duyệt)
- `app/lich`, `app/nhap-lich`, `app/ghi-chu`: các trang

## Pomodoro và thống kê học (/pomodoro)
- Đồng hồ đếm theo mốc giờ thật, chuông Web Audio, tiếng ồn trắng/hồng/nâu tạo bằng code, chế độ toàn màn hình (⛶), thống kê 7 ngày, theo môn, chuỗi ngày.
- Sau phiên học, phiên nghỉ tự chạy; hết nghỉ thì chờ bấm Bắt đầu. Chỉ phiên học được ghi (bảng `study_sessions`); bỏ giữa chừng vẫn ghi nếu đã học từ 1 phút.
- Cần chạy `supabase/03-pomodoro.sql` (Supabase > SQL Editor). Chế độ thử vẫn dùng được, phiên học lưu trong trình duyệt; thư viện âm thanh/ảnh chỉ có khi nối Supabase.

## Quản trị âm thanh và ảnh nền (/quan-tri/am-thanh)
Chỉ quản trị viên. Tự thêm mình: đăng nhập web một lần, rồi trong Supabase > SQL Editor chạy
(thay email bằng email đăng nhập của bạn):

    insert into public.admins (user_id) select id from auth.users where email = 'email-cua-ban@gmail.com' on conflict do nothing;

Mỗi file phải có Tên, Nguồn, Giấy phép (CC0 hoặc Pixabay License). Gợi ý nơi lấy file: Pixabay, Freesound (lọc CC0), Wikimedia Commons, Free Music Archive (lọc CC0).

## Công cụ Word: trình bày tiểu luận, khóa luận (/cong-cu/tieu-luan)
- Không cần đăng nhập, không dùng AI. File .docx (tối đa 20 MB) được xử lý **ngay trong trình duyệt** bằng JSZip: web không gửi file lên máy chủ và không lưu file.
- Các bước: chọn quy định (Mặc định / Mẫu trường / Tự nhập) → tải file → xem báo cáo → tải về file mới `...-da-trinh-bay.docx`.
- Mặc định: A4; lề trái/phải/trên/dưới 3/2/2/2 cm; Times New Roman 13; giãn dòng 1,5; thụt đầu dòng 1 cm; căn đều;
  Chương 14 in hoa đậm, Mục 13 đậm, Tiểu mục 13 đậm nghiêng; tên bảng ở trên, tên hình ở dưới, dạng "Bảng 2.1: …"; số trang giữa, cuối trang.
- Chia 3 phần bằng ngắt phần (section break): bìa (không số) / phần đầu từ "LỜI CẢM ƠN", "LỜI CAM ĐOAN", "MỤC LỤC"… (i, ii, iii) / nội dung từ "CHƯƠNG 1" (1, 2, 3…).
  Không có tiêu đề phần đầu thì lấy ngắt trang đầu tiên làm hết trang bìa. "MỞ ĐẦU" được tính vào phần đầu.
- Nhận chương/mục theo style Heading 1–3 hoặc theo chữ ("CHƯƠNG 1", "1.1 Tên", "1.1.1 Tên"); dòng "CHƯƠNG 1" và dòng tên chương ngay sau được gộp làm một tiêu đề.
  Tiêu đề được gán style Heading để Word tạo Mục lục tự động.
- Trang bìa giữ nguyên (chỉ đổi khổ giấy, lề). Đoạn trong bảng: font theo quy định, giãn dòng 1, bảng rộng 100%, hàng đầu lặp lại khi sang trang.
- Tên bảng/hình: nhận tên có sẵn, chuyển về đúng chỗ, đánh số lại theo chương; tên còn thiếu được tự đặt (tiêu đề mục chứa nó + hàng tiêu đề bảng) và **tô vàng** để kiểm tra.
- Mã: `lib/docx/` (hàm thuần: `spec.ts` quy định, `detect.ts` nhận diện, `format.ts` xử lý), test `tests/docx.test.ts`,
  file mẫu `tests/fixtures/` (tạo lại bằng `python3 tests/fixtures/tao-file-mau.py`).
- Mẫu trường: bảng `word_templates` (ai cũng đọc, chỉ quản trị viên thêm/sửa). Chạy `supabase/04-cong-cu.sql`. Thêm mẫu trường mới trong Supabase > Table Editor > word_templates > Insert row:
  `name` = tên trường, `spec` = chép JSON của mẫu "Mặc định" rồi sửa số. Thông số thiếu/sai tự lấy mặc định.
