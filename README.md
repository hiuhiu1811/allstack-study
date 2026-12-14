# AllStack

Website hỗ trợ học tập và công việc: lịch cá nhân, nhập lịch bằng chat (không dùng AI), biên bản họp, ghi chú.
Có đăng nhập Google, hồ sơ/vai trò, nhắc việc qua email và Telegram, bot Telegram.
Công cụ Word: trình bày tiểu luận, khóa luận (không cần đăng nhập).
Nhóm: tạo nhóm, mời bằng link/email, phân công việc có nhắc hạn, vote giờ họp. Phần 5B thêm Drive nhóm và thống kê Đóng góp. Văn bản hành chính sẽ làm ở giai đoạn sau.
Khóa học: thư viện khóa học (khách xem được), đánh giá, bình luận, đề xuất, kiểm duyệt. Các phần Nhóm, Lộ trình học, Văn bản hành chính sẽ làm ở các giai đoạn sau.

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

## Nền tảng: đăng nhập Google, nhắc việc, bot Telegram
File SQL: `supabase/02-nen-tang.sql` (chạy một lần, chạy lại không sao). Tạo bảng `profiles` (hồ sơ + vai trò member/moderator/admin), `reminder_log`, `telegram_link_codes`, `telegram_drafts`, `ai_usage`, `app_config`, hàm `is_admin()` dùng chung và lịch gọi nhắc việc mỗi 5 phút bằng pg_cron + pg_net.

Biến môi trường mới (ghi chú cách lấy trong `.env.example`): `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_TELEGRAM_BOT_NAME`. Tùy chọn: `GEMINI_API_KEY` (AI dự phòng, mặc định tắt), `SITE_URL`.

- **/cai-dat**: kênh nhắc (email, Telegram), email tóm tắt buổi sáng, kết nối/ngắt Telegram, tải dữ liệu JSON, xóa tài khoản (xác nhận 2 lần).
- **/api/cron/nhac** (cần `Authorization: Bearer <CRON_SECRET>`): nhắc sự kiện có "Nhắc trước" đến giờ, mỗi sự kiện đúng một lần (ghi `reminder_log`); gửi email tóm tắt lịch hôm nay khi đến giờ đã chọn (chỉ gửi nếu hôm đó có lịch; lỡ lượt quét thì gửi bù trong 2 tiếng). `lib/notify.ts` có hàm `sendReminder(userId, text)` để phần Nhóm dùng lại.
- **Bot Telegram** (`/api/telegram`): nhắn câu tự nhiên → tóm tắt + nút Lưu / Sửa trên web / Bỏ (báo trùng giờ); gửi file .docx → lưu biên bản và chọn mốc đưa vào lịch; lệnh `/homnay`, `/tuan` (7 ngày tới), `/viec`. Kết nối bằng nút ở /cai-dat (mã dùng một lần, hết hạn 10 phút). Đăng ký webhook: quản trị viên bấm nút ở /cai-dat, hoặc mở `/api/telegram/dang-ky?khoa=<TELEGRAM_WEBHOOK_SECRET>` một lần.
- Giờ nhắc và giờ trong bot tính theo múi giờ trong hồ sơ (mặc định Asia/Ho_Chi_Minh), không phụ thuộc giờ máy chủ.
- Cấp quyền admin cho mình: `update public.profiles set role = 'admin' where email = 'email-cua-ban@gmail.com';`
- Chạy lại bước hẹn giờ/đổi khóa: `insert into public.app_config (key, value) values ('cron_url','https://<web>/api/cron/nhac'), ('cron_secret','<CRON_SECRET>') on conflict (key) do update set value = excluded.value;`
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

## Nhóm: phân công việc, vote giờ họp (/nhom)
File SQL: `supabase/06-nhom.sql` (chạy một lần, chạy lại không sao; cần chạy `schema.sql` và `02-nen-tang.sql` trước).
Tạo bảng `groups`, `group_members` (leader/member), `group_invites`, `group_tasks`, `meeting_polls`, `poll_votes`, thêm cột `events.poll_id`,
các hàm `join_group`, `invite_info`, `my_invites`, `group_busy`, `finalize_poll`, và tự bật Realtime cho `poll_votes`.

- **Quyền (RLS)**: chỉ thành viên đọc dữ liệu nhóm; chỉ trưởng nhóm sửa/xóa nhóm, cử/bỏ trưởng nhóm, xóa thành viên, sửa/xóa cuộc vote và Chốt. Thành viên nào cũng thêm/sửa/xóa việc, tạo link mời, tạo cuộc vote.
- **Mời**: link `/nhom/tham-gia/<mã>` (dùng được 14 ngày) hoặc mời bằng email (chỉ đúng email đó dùng được, một lần; nếu đã cấu hình Gmail thì web gửi thư kèm link, người được mời cũng thấy lời mời ở trang Nhóm của tôi). Mở link khi chưa đăng nhập thì sau khi đăng nhập tự quay lại link.
- **Phân công** (`/nhom/<id>/phan-cong`): bảng 6 cột, bấm ô nào sửa ô đó, rời ô tự lưu; "+ Thêm việc" tạo dòng ở đầu bảng, Enter để lưu. Xóa có Hoàn tác 10 giây. Lọc "Việc của tôi".
- **Nhắc hạn**: route `/api/cron/nhac` có sẵn quét thêm `group_tasks`, gửi lúc **7h sáng** (giờ của người nhận) theo kiểu nhắc từng việc; lỡ lượt quét thì gửi bù trong ngày. Quá hạn chưa Xong: từ 7h sáng hôm sau báo một lần cho người làm và trưởng nhóm. Chống gửi trùng bằng `reminder_log` (kind `task`, `task_late`, `poll`). Đổi hạn thì được nhắc lại theo hạn mới.
- **Lịch / Hôm nay**: việc được giao cho mình hiện là 📌 trong Lịch (theo ngày hạn) và trong thẻ "Việc nhóm được giao cho bạn" ở Hôm nay. Đọc thẳng từ `group_tasks`, không chép sang `events`. Bot Telegram: `/viec`.
- **Vote giờ họp** (`/nhom/<id>/lich-hop`): lưới tuần 7 cột × ô 1 tiếng (mặc định 7h–22h). Bút Rảnh / Có thể / Tẩy, nhấn giữ kéo chuột để quét; điện thoại chạm từng ô. Ô trùng lịch cá nhân hiện "Bận (lịch)" xám sọc (hàm `group_busy` chỉ trả giờ bận, không trả tiêu đề). Bảng "Khung giờ hợp nhất" xếp theo số người Rảnh rồi Có thể, kèm tên người còn bận và chưa vote, tự cập nhật qua Realtime. "Xem cả nhóm" tô đậm nhạt theo số người rảnh. Trưởng nhóm bấm **Chốt**: buổi họp (loại Họp, nhắc trước 1 tiếng) vào Lịch của mọi thành viên, mọi người nhận email/Telegram; chốt lại thì thay buổi cũ.
- Lựa chọn nhỏ đã tự quyết: giờ nhắc 7h sáng; người chưa vote nhưng lịch bận ở khung đó được tính là "còn bận"; buổi họp dài hơn 1 tiếng cần rảnh tất cả các ô liền nhau trong cùng ngày.
- Chế độ thử: dùng được nhóm một người (tạo nhóm, phân công, vote, chốt vào lịch trong trình duyệt); chưa mời được người khác.
- Mã: `lib/groups.ts` (hàm thuần: trễ hạn, lịch nhắc, xếp hạng khung giờ), `lib/group-store.ts` (lưu dữ liệu), `app/nhom/`, `app/api/nhom/thong-bao` (email mời, báo chốt họp), test `tests/groups.test.ts`.
## Drive nhóm và Đóng góp (/nhom/<id>/drive, /nhom/<id>/dong-gop)
File SQL: `supabase/07-drive.sql` (chạy sau `06-nhom.sql`, chạy lại không sao). Tạo bảng `drive_tokens` (refresh token, chỉ máy chủ đọc), `group_drive` (thư mục nhóm),
`group_drive_perms` (quyền đã cấp, chỉ máy chủ), `group_files` (danh sách file), `group_contrib_cache` (số liệu đã lấy từ Google), thêm cột `group_tasks.done_at` (trigger tự ghi lúc bấm Xong).

- **Quyền Google**: chỉ xin `https://www.googleapis.com/auth/drive.file` (file do web tạo hoặc người dùng tự chọn qua Picker), nên không phải qua bước đánh giá bảo mật có phí. Không dùng thư viện Google: gọi REST bằng `fetch`.
- **Kết nối Drive**: `/api/drive/ket-noi` tạo link đồng ý của Google (`access_type=offline`, `prompt=consent`), mã `state` ký HMAC + mã ngẫu nhiên trong cookie để chống giả mạo; Google quay về `/api/drive/callback`, refresh token lưu vào `drive_tokens`.
- **Tạo thư mục Drive** (trưởng nhóm): thư mục “AllStack - <tên nhóm>” trong Drive của trưởng nhóm, 4 thư mục con: Tài liệu tham khảo, Bản nháp, Bản nộp, Biên bản họp. Thành viên được cấp quyền **chỉnh sửa** theo email đăng nhập AllStack (`permissions.create`, không gửi thư). Vào nhóm (link mời) hoặc rời/bị xóa khỏi nhóm thì web gọi `sync` để cấp/thu hồi; route cron `/api/cron/nhac` còn đồng bộ lại mỗi giờ một lần (chỉ gọi Google khi có khác biệt).
- **Tạo tài liệu mới**: Docs/Sheets/Slides trong thư mục con đã chọn (tạo bằng Drive của chủ thư mục, nên ai trong nhóm cũng tạo được). **Thêm file từ Drive**: Google Picker (cần người bấm đã kết nối Drive của mình); file chọn giữ nguyên quyền chia sẻ cũ.
- **Tổng quan nhóm** có thẻ “File sửa gần đây”. Trang Drive nhóm hiện ai đã / chưa có quyền sửa thư mục (✓ / ✗).
- **Đóng góp**: bảng theo thành viên: file đã thêm, số lần sửa file (`revisions.list`, chỉ file trong `group_files`; file do web tạo thì bỏ phiên bản đầu là lúc tạo file trống), việc xong đúng hạn / xong trễ / đang trễ, hoạt động gần nhất. Người sửa được nhận theo email (kể cả email Google khác email AllStack của người đã kết nối Drive), rồi theo tên. Số liệu lưu ở `group_contrib_cache`: tự lấy lại khi mở trang nếu đã cũ hơn 1 ngày, nút Làm mới tối đa 5 phút một lần. Trang ghi rõ “chỉ để tham khảo”.
- Lựa chọn nhỏ đã tự quyết: trang mới “Drive nhóm” trong menu nhóm; chủ thư mục là người bấm Tạo thư mục (đổi trưởng nhóm sau đó thì thư mục vẫn nằm trong Drive người cũ); việc đã Xong từ trước khi có cột `done_at` được tính là đúng hạn; bỏ file khỏi danh sách nhóm không xóa file trong Drive.
- Chế độ thử: không có Drive; trang Đóng góp vẫn đếm việc đúng hạn / trễ hạn.
- Biến môi trường: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_API_KEY` (xem `.env.example`).
- **Cài đặt một lần** (trang Drive nhóm cũng tự hiện hướng dẫn này khi máy chủ còn thiếu biến):
  1. Google Cloud Console (đúng dự án dùng cho đăng nhập Google) > APIs & Services > Library: **Enable** Google Drive API và Google Picker API.
  2. Credentials > OAuth 2.0 Client ID loại Web: thêm Authorized redirect URI `https://allstack-study.vercel.app/api/drive/callback`, Save; chép Client ID và Client secret.
  3. Credentials > Create credentials > API key (nên giới hạn Websites = `https://allstack-study.vercel.app/*`, API = Google Picker API).
  4. Màn hình đồng ý (Data access): thêm scope `.../auth/drive.file`; Audience: thêm Test users, hoặc Publish app (ở chế độ Testing, kết nối Drive hết hạn sau 7 ngày).
  5. Vercel > Settings > Environment Variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_API_KEY` (và `SUPABASE_SERVICE_ROLE_KEY` nếu chưa có), rồi Deployments > Redeploy.
  6. Supabase > SQL Editor: chạy `supabase/07-drive.sql`.
- Mã: `lib/drive.ts` (hàm thuần: đếm sửa, so quyền, bảng đóng góp), `lib/drive-server.ts` (gọi Google, chỉ máy chủ), `lib/drive-client.ts` (gọi `/api/drive`, mở Picker), `app/api/drive/`, `app/nhom/[id]/drive`, `app/nhom/[id]/dong-gop`, test `tests/drive.test.ts`.

## Khóa học: thư viện, đánh giá, đề xuất, kiểm duyệt (/khoa-hoc)
File SQL: chạy `supabase/05-khoa-hoc.sql` rồi `supabase/05b-khoa-hoc-mau.sql` (cần chạy `02-nen-tang.sql` trước). Chạy lại nhiều lần không sao.
- **/khoa-hoc** (khách xem được): thẻ khóa học, lọc theo chủ đề/trình độ/chi phí/ngôn ngữ, tìm kiếm không cần gõ dấu, sắp xếp theo điểm/mới nhất/thời lượng.
  Nút "Đến khóa học" mở link gốc ở tab mới; "Học khóa này" sang `/khoa-hoc/lo-trinh/moi?course=<id>` (phần 4B sẽ làm, hiện là trang chờ).
  Web chỉ lưu thông tin và link, không lưu nội dung khóa học.
- **Đánh giá**: 1–5 sao, mỗi người một đánh giá mỗi khóa, sửa/xóa được. Quy tắc nằm trong SQL (trigger/RLS) nên không lách được từ trình duyệt:
  bình luận có từ cấm (bảng `banned_words`, khớp nguyên từ) hoặc có link thì chờ duyệt; bị 3 người báo cáo thì tự ẩn; tối đa 10 bình luận/giờ/người.
  Điểm trung bình không tính đánh giá đang bị ẩn.
- **/khoa-hoc/de-xuat**: dán link → `/api/link-preview` đọc `og:title`, `og:image`, mô tả (không AI, tối đa 5 giây, chặn địa chỉ mạng nội bộ) → điền sẵn form;
  báo nếu link đã có (so sánh bỏ `https://`, `www.`, dấu `/` cuối). Đề xuất lưu ở trạng thái chờ duyệt, tối đa 20 khóa/ngày/người.
- **/quan-tri/duyet** (quản trị viên và kiểm duyệt viên): tab Khóa học chờ duyệt (có nút "Duyệt tất cả"), Bình luận chờ duyệt, Bị báo cáo; nút Duyệt / Ẩn / Xóa.
- **/quan-tri/nguoi-dung** (chỉ quản trị viên): nhập email để cấp quyền Quản trị viên hoặc Kiểm duyệt viên, thu hồi quyền; thêm/xóa từ cấm.
  Không tự thu hồi quyền quản trị của chính mình được (tránh khóa mình ở ngoài).
- Menu ảnh đại diện tự hiện "Kiểm duyệt nội dung" và "Người dùng và từ cấm" theo vai trò. Vai trò lấy từ hàm SQL `my_role()`; `is_moderator()` = kiểm duyệt viên hoặc quản trị viên.
- Mã: `lib/courses.ts` (lọc, sắp xếp, chuẩn hóa link, kiểm tra bình luận: hàm thuần, giống quy tắc trong SQL), `lib/course-store.ts` (đọc/ghi),
  `lib/link-preview.ts`, `components/CourseReviews.tsx`, `app/khoa-hoc/`, `app/quan-tri/`, test `tests/khoa-hoc.test.ts`.
- Khóa mẫu: 33 khóa có thật trong `lib/course-seed.ts` (chế độ thử cũng hiện danh sách này). Sửa danh sách xong thì sinh lại file SQL:
  `node --experimental-strip-types scripts/tao-khoa-hoc-mau.ts > supabase/05b-khoa-hoc-mau.sql`. Thời lượng là ước lượng; sửa trong Supabase > Table Editor > courses.
- Chế độ thử: xem và lọc thư viện mẫu được; đánh giá, đề xuất, kiểm duyệt cần Supabase.
