# Chạy thử auth và deploy AnsAsk lên Cloudflare Free

Hướng dẫn triển khai bản Web của AnsAsk dùng một Worker Hono phục vụ `/api` và cùng origin với UI React (`dist-web`), kết hợp D1 lưu tài khoản, phiên và dữ liệu luyện đề. Bản desktop tiếp tục dùng Rust/Tauri độc lập. Auth của app là hàng rào truy cập duy nhất nên không yêu cầu Cloudflare Access.

## 1. Những điểm kỹ thuật chính của kiến trúc Web

| Hạng mục                                     | Cách AnsAsk xử lý                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Token chỉ qua cookie                          | Trả token qua `Set-Cookie` và nhận qua `Cookie` (`__Host-ansask_session=<token>; Path=/; Secure; HttpOnly; SameSite=Lax`, không đặt `Domain`). Không trả token trong JSON, URL hay log; không dùng `Authorization: Bearer`, `localStorage` hoặc `sessionStorage`. Kiểm tra `Origin` khớp `APP_ORIGIN` trên mọi thao tác ghi (gồm login, logout, đổi mật khẩu và mọi API desktop). [Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) · [OWASP CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)                                                                                                                                                                           |
| Phiên động và thu hồi phiên              | Token phiên ngẫu nhiên 32 byte lưu SHA-256 digest, hạn rảnh 30 phút và hạn cứng 8 giờ trong D1. Mỗi request được bảo vệ kiểm tra phiên, trạng thái `active` và vai trò hiện hành. Khi đổi mật khẩu (`POST /api/auth/change-password`) hoặc khôi phục mật khẩu, `session_version` tăng, phiên hiện tại được xoay vòng (khi tự đổi) và mọi phiên cũ trên thiết bị khác bị thu hồi ngay. [D1 read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/)                                                                                                                                                                                                                                                                     |
| Thư viện cá nhân & chia sẻ chỉ làm đề | Mỗi tài khoản sở hữu thư viện môn học (`web_subjects`), bộ đề (`web_quizzes`), thùng rác và lịch sử riêng (`owner_id`). Dữ liệu mặc định riêng tư — kể cả Admin cũng không tự động xem hay sửa môn/đề riêng của tài khoản khác (Admin chỉ quản lý tài khoản, vai trò, phiên và khôi phục mật khẩu). Chủ sở hữu có thể chia sẻ từng bộ đề hoặc cả môn học cho tài khoản cụ thể hoặc tất cả tài khoản đang hoạt động (`web_shares`), với chế độ **chỉ làm đề** (không sửa, xóa, xem trước đáp án hay xuất TXT/JSON) và tùy chọn **Cho xem đáp án sau khi nộp bài** (mặc định tắt, có hiệu lực ngay ở request tiếp theo).                                                      |
| Asset tĩnh & `run_worker_first`             | `wrangler.jsonc` đặt `not_found_handling: "single-page-application"` và `run_worker_first: ["/*", "!/assets/*", "!/logo.svg", "!/ungho.jpeg", "!/quicksand-variable.ttf", "!/OFL-Quicksand.txt"]`. Nhờ negative rules (`!...`), file tĩnh công khai được Asset Worker phục vụ trực tiếp mà không tốn invocation Worker Free; còn `/api/*` và các route HTML SPA vẫn đi qua Worker để kiểm tra phiên và chuyển hướng `/login?next=...` (giữ nguyên deep-link sau khi đăng nhập). Hono trả JSON `404` cho mọi path `/api/*` không tồn tại. [SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) · [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) |
| Cache dùng chung                              | Hono gắn `Cache-Control: no-store` cho mọi phản hồi `/api/*` và HTML shell. Khi đổi tài khoản hoặc logout, phiên client tải lại sạch để tránh lẫn query cache hay bản nháp cũ. [Workers cache](https://developers.cloudflare.com/workers/cache/)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| PBKDF2 trên Cloudflare Workers Free           | `web-worker/password.ts` dùng PBKDF2-HMAC-SHA256 với `100_000` vòng (mức trần được runtime Cloudflare Workers hosted hỗ trợ và nằm trong hạn mức 10 ms CPU của Workers Free), kèm so sánh hằng thời gian (`crypto.subtle.timingSafeEqual`) và bước derive giả khi tài khoản không tồn tại/hash không hợp lệ để tránh timing oracle. Kiểm tra CPU thực tế ở **Observability → Metrics** sau khi deploy staging; khi Cloudflare nâng trần PBKDF2 hoặc chuyển sang Workers Paid có thể cân nhắc tăng vòng lặp kèm cơ chế rehash khi đăng nhập. [workerd PR #7550](https://github.com/cloudflare/workerd/pull/7550) · [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)                    |
| Hạn mức Workers & D1 Free                    | Workers Free có 100.000 request/ngày và 10 ms CPU/request; D1 Free có 5 triệu hàng đọc và 100.000 hàng ghi/ngày. AnsAsk tối ưu bằng: bỏ qua Worker cho asset tĩnh, index cursor sargable trực tiếp trên `owner_id`/`created_at`/`submitted_at`, cột chuẩn hóa tìm kiếm tiếng Việt (`name_search`, `title_search`), autosave bản nháp mỗi 15 giây **chỉ khi dữ liệu thay đổi**, và giới hạn tần suất login theo IP trước khi chạy PBKDF2 (chỉ trừ hạn mức khi xác thực thất bại `401`, không phạt nhầm request `400` sai định dạng). [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)                                                  |
| Version URLs & Previews                        | Giữ `workers_dev: false`, `preview_urls: false` trong `wrangler.jsonc` và dùng Worker staging riêng + D1 staging riêng + secret riêng để tránh preview/version URL chạm dữ liệu thật. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) · [Previews](https://developers.cloudflare.com/workers/previews/get-started/)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Compatibility date                             | Cố định `compatibility_date: "2026-11-17"` đồng nhất giữa local, staging và production. Kiểm tra lại luồng lưu bài và dependencies nếu nâng ngày. [Workers changelog](https://developers.cloudflare.com/changelog/product/workers/)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## 2. Chạy thử local trước

1. Dùng Node.js 22/24 và `pnpm` theo `packageManager` của repo. Chạy các lệnh sau từ thư mục gốc repo. Lệnh `web:admin` chỉ tạo admin đầu tiên, tự sinh mật khẩu và in đúng một lần — hãy lưu ở nơi riêng.

   ```powershell
   pnpm install --frozen-lockfile
   pnpm web:migrate
   pnpm web:admin admin
   pnpm web:dev
   ```
2. Mở `https://localhost:8787/login`. Wrangler dùng chứng chỉ phát triển local. Dùng đúng hostname `localhost` để khớp `APP_ORIGIN`. `web:dev` build UI rồi chạy Worker, nên khởi động lại sau khi sửa frontend. Phiên hết hạn sau 30 phút không tương tác và có trần cứng 8 giờ tính từ lúc đăng nhập. [Local development](https://developers.cloudflare.com/workers/local-development/) · [D1 local](https://developers.cloudflare.com/d1/best-practices/local-development/) · [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
3. Kiểm thử bằng hai browser profile (một admin và một user, hoặc hai user thường), kiểm tra thuộc tính cookie và mã HTTP trong DevTools (không chép token ra log):

   | Thao tác                                                                                                      | Kết quả cần thấy                                                                                                                                                                                                                                                                                                                           |
   | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Mở thẳng URL sâu (ví dụ `/exams/...`) hoặc gọi API khi chưa đăng nhập                             | Trình duyệt chuyển về `/login?next=...` rồi quay lại đúng trang sau khi đăng nhập; API trả `401` JSON, không trả SPA HTML.                                                                                                                                                                                                   |
   | Login qua form rồi reload trang                                                                               | Cookie có `HttpOnly`, `Secure`, `SameSite=Lax`; frontend không đọc được qua `document.cookie`; reload giữ phiên.                                                                                                                                                                                                              |
   | Mở **Cài đặt → Tài khoản** (desktop dialog hoặc trang `/settings` mobile) và đổi mật khẩu | Nhập mật khẩu hiện tại sai trả `400` (không tự logout). Đổi mật khẩu thành công xoay vòng cookie phiên hiện tại và thu hồi phiên đang mở ở profile khác.                                                                                                                                                            |
   | User mở `/admin` hoặc gọi API tạo tài khoản, admin thao tác tương ứng                              | User nhận `403`. Admin mở được khu quản trị, chuyển đổi tab module không reload trang và tạo/cập nhật trạng thái, vai trò, email khôi phục tài khoản.                                                                                                                                                                  |
   | Tài khoản A tạo môn học/bộ đề riêng                                                                   | Tài khoản B (và cả Admin nếu không phải A) không nhìn thấy môn/đề này; gọi trực tiếp API `exam_list`, `exam_get`, `question_list_all`, `question_list_review`, sửa/xóa đều bị chặn `403`.                                                                                                                     |
   | Tài khoản A chia sẻ môn học hoặc bộ đề cho B (hoặc tất cả tài khoản)                             | Xuất hiện ngay ở tab **Đề bài → Được chia sẻ với tôi** của B kèm tên `@A`. B chỉ có thể làm đề (Trắc nghiệm / Flash card), không thấy nút sửa/xóa/xem đáp án/xuất file; gọi trực tiếp `question_list_review` hoặc API sửa/xóa trả `403`.                                                   |
   | Bật/tắt tùy chọn **Cho xem đáp án sau khi nộp bài** hoặc **Tắt chia sẻ**               | Khi tắt: sau khi nộp (`attempt_get`), `isCorrect` bị ẩn (`answersHidden: true`), B chỉ thấy điểm và câu mình chọn đúng/sai. Khi bật: B thấy đáp án đúng ở trang kết quả. Khi tắt chia sẻ: B lập tức bị chặn làm đề (`403`) nhưng vẫn xem được lịch sử bài đã nộp (với đáp án bị ẩn). |
   | Admin mở module Phiên đăng nhập và Khôi phục mật khẩu                                                | Hiển thị phiên/yêu cầu đang hoạt động; thu hồi từng phiên hoặc hủy mã đang chờ có hiệu lực ngay.                                                                                                                                                                                                                           |
   | Thao tác ghi từ origin khác                                                                                 | Request sai `Origin` bị từ chối với `403`.                                                                                                                                                                                                                                                                                             |
   | Login sai nhiều lần                                                                                          | Request sai định dạng trả `400` không trừ lượt IP; sai thông tin trả `401` và chạm ngưỡng 5 lần/60s hoặc 10 lần/24h sẽ trả `429` kèm `Retry-After` trước khi hash PBKDF2.                                                                                                                                        |

### Test quên mật khẩu và cron dọn dữ liệu

- Thêm `RESET_SECRET` ngẫu nhiên tối thiểu 32 ký tự vào `.dev.vars` ở gốc repo (ngoài Git) rồi khởi động lại Worker. Tạo secret nhanh bằng:
  ```powershell
  node -p "require('node:crypto').randomBytes(32).toString('hex')"
  ```
- Gán **Email khôi phục** trong **Quản trị → Tài khoản**, mở **Quên mật khẩu?** ở profile chưa đăng nhập, nhập username và xem mã OTP 6 chữ số trong file email mô phỏng Wrangler in ra terminal. [Test email locally](https://developers.cloudflare.com/email-service/observability/local-development/sending/)
- OTP có hạn 10 phút, dùng một lần, tối đa 5 lượt thử. Sau khi đặt lại mật khẩu, mã cũ, mật khẩu cũ và các phiên đang mở đều bị từ chối. [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- Cron Trigger chạy mỗi 5 phút để dọn phiên/OTP/log quá hạn. Chạy thử local bằng:
  ```powershell
  curl.exe -k "https://localhost:8787/cdn-cgi/local/scheduled?format=json"
  ```

  [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## 3. Deploy lên Cloudflare (Staging → Production)

Config mặc định trong `wrangler.jsonc` phục vụ phát triển local. Trước khi triển khai thật, thêm cấu hình environment `staging` và `production` riêng (Worker riêng, D1 riêng, `APP_ORIGIN` và secret riêng).

Để gửi OTP thật, bật **Email Service → Email Sending**, onboard domain gửi theo hướng dẫn DNS Cloudflare, cấu hình `EMAIL_FROM`, gắn binding `EMAIL` và đặt `RESET_SECRET` làm Worker Secret cho từng môi trường. Trên Workers Free, xác minh trước email người nhận trong tài khoản Cloudflare (hoặc nâng cấp Workers Paid để gửi tới địa chỉ bất kỳ). [Email Sending setup](https://developers.cloudflare.com/email-service/get-started/send-emails/)

### Kiểm thử luồng thư viện cá nhân & chia sẻ trên Web

Sau `pnpm web:migrate`, đăng nhập admin để tạo thêm tài khoản người dùng trong **Quản trị → Tài khoản**, rồi kiểm tra với hai tài khoản:

- Mỗi tài khoản tự tạo → sửa → xóa mềm → khôi phục → xóa vĩnh viễn môn và đề của mình; tìm kiếm tiếng Việt có dấu không phân biệt hoa/thường (`Đ`/`đ`, `Ă`/`ă`, `Ấ`/`ấ`).
- Chia sẻ bộ đề lẻ và chia sẻ cả môn học cho tài khoản cụ thể hoặc tất cả tài khoản; kiểm tra tab **Được chia sẻ với tôi**, chế độ làm đề Trắc nghiệm & Flash card, bản nháp/lịch sử tách biệt theo từng tài khoản, bật/tắt **Cho xem đáp án sau khi nộp bài**, và thu hồi chia sẻ có hiệu lực ngay.

### Trình tự triển khai

1. **Tạo D1 (ưu tiên vùng Châu Á `--location apac`).** Tạo bằng CLI `npx wrangler d1 create ansask-prod --location apac` (hoặc chọn khu vực APAC trong **D1 SQL Database → Create database**), gắn `database_id` thật vào `env.production` trong `wrangler.jsonc` (`env.production` đã bật sẵn `"placement": { "mode": "smart" }` và `"observability": { "enabled": true }`). [D1 getting started](https://developers.cloudflare.com/d1/get-started/)
2. **Tạo Worker và cấu hình biến môi trường.** Trong từng Worker vào **Settings → Variables and Secrets**, đặt `APP_ORIGIN` (đúng origin HTTPS của môi trường), `EMAIL_FROM`, `EMAIL_DELIVERY="email"`, và thêm `RESET_SECRET` dạng **Secret**. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
3. **Apply migrations, build web và deploy staging:**

   ```powershell
   pnpm web:build
   npx wrangler login
   npx wrangler d1 migrations list DB --env staging --remote
   npx wrangler d1 migrations apply DB --env staging --remote
   node web-worker/bootstrap-admin.mjs admin --remote --env staging
   npx wrangler deploy --env staging
   ```
   Lệnh `bootstrap-admin.mjs --remote` tạo tài khoản admin đầu tiên trực tiếp trên D1 remote, tự sinh mật khẩu ngẫu nhiên 1 lần và mặc định bật yêu cầu tự đổi mật khẩu ngay ở lần đăng nhập đầu. Sau khi deploy, chạy lại bảng kiểm thử mục 2 trên URL HTTPS thật và kiểm tra **Observability → Logs / Metrics** để đảm bảo không có lỗi `1102` khi login / đổi mật khẩu (nếu cần có thể đặt biến `PBKDF2_ITERATIONS=60000` ở Settings → Variables mà không ảnh hưởng các tài khoản đã tạo). [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
4. **Deploy production khi staging đạt.** Lặp lại `pnpm web:build`, `migrations list`, `migrations apply`, `node web-worker/bootstrap-admin.mjs admin --remote --env production` và `wrangler deploy --env production`. Luôn giữ tương thích ngược cho migration D1 vì rollback Worker không tự rollback schema D1.
5. **Chốt Custom Domain.** Vào **Settings → Domains & Routes → Add → Custom Domain**, cập nhật `APP_ORIGIN` khớp domain, giữ `workers_dev: false` và `preview_urls: false`, sau đó xác minh HTTPS + auth + đổi mật khẩu trước khi cấp tài khoản cho người dùng. [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## Bộ đề tối đa 500 câu và gửi tuần tự từng đợt

Bản Web gửi câu hỏi qua `exam_upload_begin` → `exam_upload_chunk` → `exam_upload_commit`.
Mỗi đợt tối đa 100 câu và 600.000 byte JSON UTF-8; trình duyệt chờ đợt trước lưu thành công mới gửi tiếp.
Nội dung câu hỏi của cả đề tối đa 1.400.000 byte để dành dung lượng cho ID và kết quả làm bài trong giới hạn hàng D1.
Các đợt được lưu tạm trong D1, không hiển thị trên thư viện trước khi hoàn tất. Commit chạy trong một giao dịch:
đề cũ được giữ nguyên khi gửi thiếu, mất mạng hoặc có người sửa đề trong lúc gửi.
API chấp nhận gửi lại cùng mã phiên/vị trí/nội dung và trả lại kết quả commit khi bị mất phản hồi.
Dữ liệu tạm và biên nhận hết hạn sau 1 giờ, được cron dọn tự động. Trình duyệt phải còn mở để tiếp tục gửi;
đây là hàng đợi tuần tự phía client, không sử dụng Cloudflare Queues hay secret mới.

Câu hỏi được tải lần lượt theo trang tối đa 100 câu. Các trang mang cùng revision để tránh ghép hai phiên bản đề.
Lưu nháp và nộp bài gửi ID thay vì lặp lại toàn bộ nội dung câu hỏi; server đối chiếu/chấm điểm từ dữ liệu D1.
Bản desktop giữ nguyên giao thức Tauri.

### Kết nối Worker hiện có với GitHub

- Worker production là `ansask`; kiểm tra `env.production` trỏ đúng D1 và origin hiện có trước khi deploy.
- Repo vẫn chứa Database ID mẫu: lấy tên/ID database thật từ binding `DB` của Worker hiện tại và điền vào
  `env.production.d1_databases`. Đây là thông tin cấu hình, không phải secret. Giữ nguyên database đang dùng.
- Production branch: `main`; root directory: `/`.
- Build command: `pnpm web:build`.
- **Deploy command: `pnpm web:deploy:production`**. Lệnh này chạy migration D1 remote trước khi deploy Worker,
  bao gồm migration `0010_exam_uploads.sql`. Không dùng riêng `wrangler deploy` cho lần nâng cấp cần bảng mới.
- Script dừng trước khi gọi Cloudflare nếu origin/Database ID còn là giá trị mẫu. Có thể kiểm tra riêng bằng
  `node web-worker/deploy-production.mjs --check` (không thay đổi dữ liệu hay deploy).
- Token của Workers Builds cần quyền D1 Edit trên tài khoản chứa database để apply migration, ngoài các quyền deploy Worker.
  Nếu token tự tạo chưa có quyền D1, chỉnh token trong Cloudflare, không đưa token vào mã nguồn.
- Runtime secret hiện có được giữ trên đúng Worker; không cần chép secret vào build variables hay GitHub.
- Giữ preview builds tắt nếu chưa cấu hình Worker/D1 staging riêng.

Chỉ push nhánh tính năng chưa cập nhật production. Sau khi kiểm tra, merge vào `main` để kích hoạt build/deploy.
