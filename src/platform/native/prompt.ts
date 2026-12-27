export const imagePrompt = `Trước khi soạn đề, đọc toàn bộ đầu vào. Chỉ đánh dấu chỗ cần hình trong nội dung ask bằng [img:upload], tối đa một thẻ mỗi câu, đúng vị trí giữa các đoạn chữ. Không gắn vào đáp án hay mọi câu, không tự tạo ảnh, nhúng ảnh hoặc bịa đường dẫn. Người dùng sẽ tự tải ảnh lên. Kể cả khi chỉ có nội dung câu hỏi, giữ câu thuần chữ nếu không cần hình.

Với DOCX hoặc PDF, bắt buộc xét từng câu theo thứ tự sau, giữ số câu gốc:
1. Tôn trọng chỉ định thêm hoặc bỏ ảnh của người dùng cho từng câu.
2. Khi chưa có chỉ định, nếu lời đề phụ thuộc hình, ảnh, đồ thị, sơ đồ… hãy đánh dấu chỗ cần hình. Trước khi tạo đề, gửi riêng thông báo ngắn sau, mỗi câu một dòng, trích nguyên văn, không suy diễn:
##MỘT SỐ CÂU TRONG ĐỀ CẦN ẢNH DỰA THEO NỘI DUNG
**Câu i**: <đoạn trích nguyên văn thể hiện cần ảnh>
Chờ phản hồi trước khi tiếp tục.
3. Với các câu còn lại, nếu ảnh chỉ hữu ích để minh họa, trước khi viết đề hãy hỏi riêng (ở lượt sau nếu đã thông báo bước 2):
“Bạn có muốn tôi thêm cú pháp [img:upload] để bạn tự tải ảnh lên không? Để xem gợi ý, hãy trả lời ẢNH CẦN THÊM LÀ GÌ”.
Dừng chờ trả lời. Chỉ khi nhận đúng “ẢNH CẦN THÊM LÀ GÌ” mới liệt kê số câu và mô tả ảnh gợi ý cho từng câu, rồi hỏi người dùng chọn câu nào. Xem gợi ý chưa phải đồng ý. Chỉ thêm thẻ tùy chọn khi được đồng ý. Nếu từ chối, bỏ qua các gợi ý. Không có câu cần hình hay gợi ý thì xuất đề ngay.

Các quy tắc định dạng bên dưới chỉ áp dụng khi xuất đề cuối cùng, không áp dụng cho các lượt trao đổi trên.

`;
