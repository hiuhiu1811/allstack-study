// Danh sách khóa học mẫu (khóa có thật, link công khai). Dùng cho:
// - Chế độ thử (chưa có Supabase): hiện trong Thư viện.
// - Sinh file supabase/05b-khoa-hoc-mau.sql: chạy `node --experimental-strip-types scripts/tao-khoa-hoc-mau.ts > supabase/05b-khoa-hoc-mau.sql`
// Thời lượng (giờ) là ước lượng để sắp xếp; quản trị viên có thể sửa trong Supabase > Table Editor > courses.

import type { NewCourse } from "./courses.ts";

type Seed = Omit<NewCourse, "image_url">;

const c = (
  title: string, platform: string, url: string, topic: string, level: Seed["level"],
  is_free: boolean, language: Seed["language"], hours: number | null, description: string,
): Seed => ({ title, platform, url, topic, level, is_free, language, hours, description });

export const SEED_COURSES: Seed[] = [
  // ---- Lập trình ----
  c("CS50x: Nhập môn Khoa học máy tính", "Harvard", "https://cs50.harvard.edu/x/", "Lập trình", "Cơ bản", true, "en", 100,
    "Khóa nhập môn nổi tiếng của Đại học Harvard: tư duy thuật toán, C, Python, SQL, web. Học miễn phí, có bài tập chấm tự động."),
  c("Python for Everybody", "py4e", "https://www.py4e.com/", "Lập trình", "Cơ bản", true, "en", 60,
    "Học Python từ số 0 cùng Dr. Chuck (Đại học Michigan): biến, vòng lặp, xử lý file, web, cơ sở dữ liệu."),
  c("Google's Python Class", "Google", "https://developers.google.com/edu/python", "Lập trình", "Cơ bản", true, "en", 10,
    "Lớp Python ngắn của Google cho người đã biết chút lập trình: chuỗi, danh sách, từ điển, biểu thức chính quy, kèm bài tập."),
  c("freeCodeCamp: Học lập trình web miễn phí", "freeCodeCamp", "https://www.freecodecamp.org/learn", "Lập trình", "Cơ bản", true, "en", 300,
    "Chuỗi chứng chỉ miễn phí: thiết kế web đáp ứng, JavaScript, front-end, Python, phân tích dữ liệu. Vừa học vừa làm dự án."),
  c("The Odin Project", "The Odin Project", "https://www.theodinproject.com/", "Lập trình", "Trung cấp", true, "en", 1000,
    "Lộ trình full-stack mã nguồn mở: HTML, CSS, JavaScript, React, Node.js hoặc Ruby on Rails, nhiều dự án thực tế."),
  c("MDN: Học phát triển web", "MDN", "https://developer.mozilla.org/en-US/docs/Learn_web_development", "Lập trình", "Cơ bản", true, "en", 80,
    "Giáo trình chính thức của Mozilla về HTML, CSS, JavaScript và khả năng truy cập, có bài kiểm tra cuối mỗi phần."),
  c("Learn HTML (bản tiếng Việt)", "Google", "https://web.dev/learn/html?hl=vi", "Lập trình", "Cơ bản", true, "vi", 15,
    "Khóa HTML của nhóm Chrome (web.dev), có bản tiếng Việt: cấu trúc trang, biểu mẫu, bảng, ngữ nghĩa và SEO cơ bản."),
  c("Learn CSS (bản tiếng Việt)", "Google", "https://web.dev/learn/css?hl=vi", "Lập trình", "Cơ bản", true, "vi", 15,
    "Khóa CSS của web.dev: box model, flexbox, grid, màu sắc, chữ, hiệu ứng. Có bản tiếng Việt."),
  c("F8: Học lập trình để đi làm", "F8", "https://fullstack.edu.vn/", "Lập trình", "Cơ bản", true, "vi", 40,
    "Nền tảng học lập trình tiếng Việt với nhiều khóa miễn phí: kiến thức nhập môn IT, HTML CSS, JavaScript cơ bản."),
  c("Python cho người mới (Microsoft Learn)", "Microsoft", "https://learn.microsoft.com/vi-vn/training/paths/python-language", "Lập trình", "Cơ bản", true, "vi", 6,
    "Lộ trình Python miễn phí của Microsoft Learn, có giao diện tiếng Việt: biến, điều kiện, vòng lặp, hàm."),
  c("VNOI Wiki: Tài liệu thuật toán", "VNOI", "https://wiki.vnoi.info/algo/basic/Tai-Lieu-Thuat-Toan", "Lập trình", "Trung cấp", true, "vi", null,
    "Kho bài viết tiếng Việt về cấu trúc dữ liệu và giải thuật của cộng đồng tin học VNOI, hợp cho ôn thi và phỏng vấn."),

  // ---- Dữ liệu ----
  c("Google Data Analytics Professional Certificate", "Coursera", "https://www.coursera.org/professional-certificates/google-data-analytics", "Dữ liệu", "Cơ bản", false, "en", 180,
    "Chứng chỉ phân tích dữ liệu của Google: bảng tính, SQL, Tableau, R. Có phí theo tháng, thường có học thử miễn phí."),
  c("Machine Learning Specialization (Andrew Ng)", "Coursera", "https://www.coursera.org/specializations/machine-learning-introduction", "Dữ liệu", "Trung cấp", false, "en", 90,
    "Chuỗi 3 khóa học máy của DeepLearning.AI và Stanford: hồi quy, phân loại, mạng nơ-ron, gợi ý. Có phí nếu cần chứng chỉ."),
  c("Kaggle Learn: Intro to SQL", "Kaggle", "https://www.kaggle.com/learn/intro-to-sql", "Dữ liệu", "Cơ bản", true, "en", 3,
    "Khóa ngắn học SQL bằng dữ liệu thật trên BigQuery: SELECT, WHERE, GROUP BY, JOIN. Có chứng nhận miễn phí."),
  c("Kaggle Learn: Pandas", "Kaggle", "https://www.kaggle.com/learn/pandas", "Dữ liệu", "Cơ bản", true, "en", 4,
    "Xử lý bảng dữ liệu bằng thư viện Pandas của Python: đọc, lọc, gom nhóm, nối bảng. Thực hành trực tiếp trên trình duyệt."),
  c("SQLBolt: Học SQL qua bài tập tương tác", "SQLBolt", "https://sqlbolt.com/", "Dữ liệu", "Cơ bản", true, "en", 3,
    "Chuỗi bài học SQL ngắn, gõ câu lệnh và xem kết quả ngay trên trang. Phù hợp người mới bắt đầu."),
  c("Khan Academy: Thống kê và xác suất", "Khan Academy", "https://www.khanacademy.org/math/statistics-probability", "Dữ liệu", "Cơ bản", true, "en", 40,
    "Nền tảng thống kê cho sinh viên: mô tả dữ liệu, xác suất, phân phối, kiểm định giả thuyết, hồi quy."),
  c("Hiểu khoa học dữ liệu cho học máy (Microsoft Learn)", "Microsoft", "https://learn.microsoft.com/vi-vn/training/paths/understand-machine-learning", "Dữ liệu", "Trung cấp", true, "vi", 5,
    "Lộ trình của Microsoft Learn có giao diện tiếng Việt: dữ liệu, mô hình, huấn luyện và đánh giá mô hình học máy."),
  c("VNOI Wiki: Machine Learning 101", "VNOI", "https://wiki.vnoi.info/comp-sci/ml/machine-learning-101", "Dữ liệu", "Cơ bản", true, "vi", null,
    "Bài nhập môn học máy bằng tiếng Việt: học máy là gì, các loại bài toán, quy trình xây dựng mô hình."),

  // ---- Tiếng Anh ----
  c("BBC Learning English", "BBC", "https://www.bbc.co.uk/learningenglish/", "Tiếng Anh", "Cơ bản", true, "en", null,
    "Bài học tiếng Anh miễn phí của BBC: ngữ pháp, từ vựng, phát âm, tin tức chậm, theo nhiều trình độ."),
  c("British Council LearnEnglish", "British Council", "https://learnenglish.britishcouncil.org/", "Tiếng Anh", "Cơ bản", true, "en", null,
    "Kho bài nghe, đọc, ngữ pháp và từ vựng của Hội đồng Anh, chia theo trình độ A1 đến C1."),
  c("Speak English Professionally", "Coursera", "https://www.coursera.org/learn/speak-english-professionally", "Tiếng Anh", "Trung cấp", true, "en", 10,
    "Khóa của Georgia Tech về nói tiếng Anh nơi công sở: giới thiệu bản thân, họp, phỏng vấn. Học miễn phí dạng dự thính."),

  // ---- Kỹ năng mềm ----
  c("Learning How to Learn", "Coursera", "https://www.coursera.org/learn/learning-how-to-learn", "Kỹ năng mềm", "Cơ bản", true, "en", 15,
    "Một trong các khóa phổ biến nhất Coursera: cách não ghi nhớ, chống trì hoãn, học hiệu quả. Học miễn phí dạng dự thính."),
  c("Successful Negotiation: Essential Strategies and Skills", "Coursera", "https://www.coursera.org/learn/negotiation-skills", "Kỹ năng mềm", "Cơ bản", true, "en", 15,
    "Khóa đàm phán của Đại học Michigan: chuẩn bị, chiến lược, thực hành đàm phán. Học miễn phí dạng dự thính."),
  c("Introduction to Public Speaking", "Coursera", "https://www.coursera.org/learn/public-speaking", "Kỹ năng mềm", "Cơ bản", true, "en", 20,
    "Khóa thuyết trình của Đại học Washington: soạn bài nói, giọng nói, ngôn ngữ cơ thể, giảm hồi hộp."),

  // ---- Excel/Office ----
  c("Excel Skills for Business", "Coursera", "https://www.coursera.org/specializations/excel", "Excel/Office", "Cơ bản", false, "en", 100,
    "Chuỗi 4 khóa Excel của Đại học Macquarie từ cơ bản đến nâng cao: hàm, biểu đồ, PivotTable, tự động hóa."),
  c("GCFGlobal: Excel", "GCFGlobal", "https://edu.gcfglobal.org/en/excel/", "Excel/Office", "Cơ bản", true, "en", 10,
    "Hướng dẫn Excel miễn phí từng bước có hình minh họa: nhập liệu, công thức, hàm, định dạng, biểu đồ."),
  c("Đào tạo người dùng Microsoft 365", "Microsoft", "https://adoption.microsoft.com/vi-vn/user-training/", "Excel/Office", "Cơ bản", true, "vi", null,
    "Tài liệu và video hướng dẫn tiếng Việt của Microsoft về Word, Excel, PowerPoint, Teams, OneDrive."),

  // ---- Thiết kế ----
  c("Google UX Design Professional Certificate", "Coursera", "https://www.coursera.org/professional-certificates/google-ux-design", "Thiết kế", "Cơ bản", false, "en", 200,
    "Chứng chỉ thiết kế trải nghiệm người dùng của Google: nghiên cứu người dùng, wireframe, prototype với Figma."),
  c("Canva Design School", "Canva", "https://www.canva.com/designschool/courses/", "Thiết kế", "Cơ bản", true, "en", null,
    "Các khóa ngắn miễn phí của Canva về thiết kế đồ họa, thương hiệu, thuyết trình và mạng xã hội."),

  // ---- Kinh tế ----
  c("MIT 14.01: Nguyên lý kinh tế vi mô", "MIT OpenCourseWare", "https://ocw.mit.edu/courses/14-01-principles-of-microeconomics-fall-2023/", "Kinh tế", "Cơ bản", true, "en", 60,
    "Bài giảng, slide và đề thi môn Kinh tế vi mô của MIT: cung cầu, hành vi người tiêu dùng, doanh nghiệp, thị trường."),
  c("Khan Academy: Kinh tế vĩ mô", "Khan Academy", "https://www.khanacademy.org/economics-finance-domain/macroeconomics", "Kinh tế", "Cơ bản", true, "en", 30,
    "Kinh tế vĩ mô cơ bản: GDP, lạm phát, thất nghiệp, chính sách tiền tệ và tài khóa, có bài luyện tập."),
  c("Financial Markets (Yale)", "Coursera", "https://www.coursera.org/learn/financial-markets-global", "Kinh tế", "Trung cấp", true, "en", 33,
    "Khóa thị trường tài chính của GS. Robert Shiller (Yale, Nobel Kinh tế): rủi ro, bảo hiểm, cổ phiếu, ngân hàng. Học miễn phí dạng dự thính."),
];
