<img width="1840" height="785" alt="image" src="https://github.com/user-attachments/assets/43de6c2d-1f2a-4905-8314-3e3ce19530c2" />
**Prerequisites:**  Node.js
1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

# 🎓 Lecture Video RAG Chatbot

**Lecture Video RAG Chatbot** là một ứng dụng trợ lý học tập đột phá tích hợp trí tuệ nhân tạo (AI), được thiết kế để cách mạng hóa cách học viên tiếp cận và tiếp thu kiến thức từ các video bài giảng và tệp tin âm thanh học thuật. 

Bằng cách áp dụng mô hình ngôn ngữ lớn tiên tiến nhất từ Google (**Gemini 1.5 Flash / 3.5 Flash**) kết hợp với kỹ thuật tạo lập ngữ cảnh thông minh **RAG (Retrieval-Augmented Generation)** và tìm kiếm vector (**Vector Search**), ứng dụng cho phép người dùng chuyển hóa bất kỳ video hay bản ghi âm bài giảng nào thành một trợ lý gia sư 1:1 am hiểu kiến thức và sẵn sàng hỗ trợ hỏi đáp 24/7.

---

## ✨ Các Tính Năng Vượt Trội

### 🎙️ 1. Chuyển Tự Động Giọng Nói Thành Văn Bản (Speech-to-Text)
*   **Trích xuất âm thanh chất lượng cao**: Tải lên trực tiếp các tệp bài giảng định dạng video/audio phổ biến (MP4, MP3, WAV, M4A).
*   **Nhận diện thông minh**: Sử dụng sức mạnh AI để tự động nghe bản phát âm thực tế và lập danh sách bản ghi văn bản (transcript) chi tiết từng phân đoạn giây kèm mốc thời gian khớp chính xác tuyệt đối (`MM:SS`).

### 📚 2. Tự Động Phân Chia Chương Học (Smart Chapters)
*   **Bố cục bài giảng trực quan**: AI tự động lắng nghe diễn biến nội dung, phát hiện sự thay đổi chủ đề thực tế đầu ra để phân tách bài giảng thành các chương học học thuật lý thú.
*   **Tóm tắt cốt lõi**: Mỗi chương học tương ứng đều đi kèm tiêu đề cô đọng, cùng tóm tắt bài học cụ thể giúp học viên dễ dàng nắm bắt cấu trúc toàn bài giảng trong một cái nhìn.

### 🔍 3. Nhập Video YouTube Thông Minh (Google Search Grounding)
*   **Tích hợp tìm kiếm thời gian thực**: Chỉ cần dán liên kết video YouTube, hệ thống sẽ sử dụng công cụ **Google Search Grounding** phối hợp với AI để tìm nạp nhanh dữ liệu gốc chân thực từ tiêu đề, mô tả và khung sườn phân khúc của video đó để lập bộ tài liệu học tập ngay lập tức.

### 💬 4. Trợ Lý Học Tập RAG Hỏi Đáp Đa Nhiệm (AI Assistant)
*   **Hệ thống tìm kiếm Vector nâng cao**: Khi bạn hỏi đáp về nội dung bài dạy, hệ thống tự động chạy nhúng vector (**Vector Embedding** bằng mô hình `gemini-embedding-2-preview`) cục bộ để truy vấn nhanh ra các phân đoạn bài viết chứa mốc thời gian liên can nhất.
*   **Trích dẫn nguồn tuyệt đối**: AI phản hồi câu hỏi dựa trên kiến thức gốc cực chuẩn kèm theo các liên kết mốc thời gian dạng click-to-seek, nhấp vào mốc thời gian để tự động nhảy đúng vị trí phát của video.
*   **Chế độ học offline / mô phỏng**: Hỗ trợ chuyển đổi mượt mà sang cơ chế mô phỏng học thuật thông minh khi thiếu cấu hình khóa API thật.

### 🎥 5. Trình Xem Video Đồng Bộ Hóa & Khung Chat Lịch Sử
*   **Đồng bộ hóa mốc phát**: Trình phát đa phương tiện tích hợp đầy đủ công nghệ **HTTP Range Requests** cho hiệu năng tua nhanh, chuyển cảnh cực kỳ mượt mà. 
*   **Lịch sử trò chuyện**: Hệ thống lưu trữ lịch sử kiểm tra và trò chuyện tương tác với từng bài giảng riêng biệt để bạn dễ dàng theo dõi lại lộ trình học tập của mình.

---

## 🛠️ Công Nghệ Sử Dụng

*   **Frontend**: React (TypeScript), Tailwind CSS, Lucide Icons, Framer Motion.
*   **Backend**: Express.js (Node.js) làm bộ máy xử lý luồng, quản lý tìm kiếm dữ liệu vector & lưu trữ phiên trò chuyện.
*   **AI Engine**: SDK thế hệ mới của Google (`@google/genai`) kết hợp mô hình:
    *   `gemini-3.5-flash` / `gemini-1.5-flash` (Cho tác vụ hỏi đáp và phân tích tiếng nói).
    *   `gemini-embedding-2-preview` (Cho xử lý tìm kiếm biểu diễn vector địa chỉ ngữ nghĩa).
    *   `Google Search Grounding` (Để thu thập nội dung bài giảng trực tuyến thực tế).

---

## 🚀 Hướng Dẫn Cài Đặt và Khởi Chạy (Dành Cho Máy Cá Nhân)

Sau khi bạn đã tải dự án từ Google AI Studio về máy tính cá nhân của mình, hãy thực hiện lần lượt các bước dưới đây để khởi động ứng dụng:

### Bước 1: Chuẩn bị môi trường
Hãy đảm bảo máy tính bạn đã cài đặt sẵn **Node.js** (Khuyên dùng phiên bản v18 trở lên).

### Bước 2: Cài đặt các gói thư viện
Mở Command Prompt (Windows) hoặc Terminal (macOS/Linux), di chuyển (`cd`) vào thư mục dự án vừa tải về và chạy lệnh:
```bash
npm install
### Bước 3: Cấu hình Khóa API (API Key)
Trong thư mục gốc của dự án, đổi tên tệp .env.example thành .env, hoặc tạo một tệp tin mới mang tên .env.
Sao chép và dán cấu hình sau vào tệp .env:
code
Env
GEMINI_API_KEY=YOUR_GEMINI_API_KEY_HERE
(Thay thế YOUR_GEMINI_API_KEY_HERE bằng khóa API của bạn đăng ký nhận từ Google AI Studio).
### Bước 4: Khởi chạy ứng dụng
Chạy lệnh khởi động máy chủ thử nghiệm cục bộ:
code
Bash
npm run dev
Sau khi chạy thành công, Terminal sẽ hiển thị đường link cục bộ. Bạn chỉ cần mở trình duyệt web lên và truy cập vào địa chỉ mặc định:
👉 http://localhost:3000
