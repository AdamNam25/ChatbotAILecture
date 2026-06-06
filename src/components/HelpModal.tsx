import React, { useEffect, useRef } from "react";
import { X, Keyboard, Video, Sparkles, Database, FileDown } from "lucide-react";

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function HelpModal({ isOpen, onClose }: HelpModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Listen for Escape key to close
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
      <div 
        ref={modalRef}
        className="w-full max-w-2xl bg-[#0f172a] border border-slate-700 rounded-2xl overflow-hidden shadow-2xl flex flex-col text-slate-100 max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-700">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-bold text-slate-100">Hướng dẫn sử dụng &amp; Phím tắt</h3>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Step Guidance */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-3">Quy trình vận hành 4 bước:</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-6 h-6 bg-emerald-500/10 text-emerald-400 rounded text-xs font-bold">1</span>
                  <span className="font-medium text-slate-200">Tải bài giảng lên</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Chọn các bài giảng mẫu được chuẩn bị sẵn, hoặc kéo thả tệp âm thanh/video (MP4, MP3, WAV), hoặc dán đường dẫn YouTube để AI bắt đầu quét.
                </p>
              </div>

              <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-6 h-6 bg-emerald-500/10 text-emerald-400 rounded text-xs font-bold">2</span>
                  <span className="font-medium text-slate-200">AI lấy Transcript &amp; Chunk</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Hệ thống sử dụng **Gemini 3.5 Flash** để dịch tự động, chia nhỏ văn bản thành các phân đoạn có mốc thời gian (timestamp) siêu chính xác từ đa phương tiện.
                </p>
              </div>

              <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-6 h-6 bg-emerald-500/10 text-emerald-400 rounded text-xs font-bold">3</span>
                  <span className="font-medium text-slate-200">Hỏi đáp RAG thông minh</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Mỗi câu hỏi của bạn sẽ được chuyển đổi thành embedding đa chiều. Hệ thống tính khoảng cách cosine tìm ra các khối transcript khớp mốc thời gian để trả lời thông minh.
                </p>
              </div>

              <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-6 h-6 bg-emerald-500/10 text-emerald-400 rounded text-xs font-bold">4</span>
                  <span className="font-medium text-slate-200">Truy vấn Hệ cơ sở dữ liệu SQL</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Toàn bộ lịch sử đặt câu hỏi, bài giảng được đồng bộ hóa vào hệ thống SQL của server, cho phép bạn thực hiện các lệnh truy vấn dữ liệu trực tiếp trong mục Thống kê.
                </p>
              </div>
            </div>
          </div>

          {/* Shortcuts panel */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <Keyboard className="w-4 h-4 text-emerald-400" />
              Bàn phím &amp; Phím tắt hệ thống:
            </h4>
            <div className="border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800 bg-slate-900/30">
              <div className="flex justify-between items-center px-4 py-2.5 text-xs">
                <span className="text-slate-300">Mở / Đóng Hướng dẫn này</span>
                <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 text-slate-200 rounded font-semibold text-[10px] shadow">Alt + H</kbd>
              </div>
              <div className="flex justify-between items-center px-4 py-2.5 text-xs">
                <span className="text-slate-300">Tua nhanh / lùi lại video (5 giây)</span>
                <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 text-slate-200 rounded font-semibold text-[10px] shadow">← / → (Phím mũi tên)</kbd>
              </div>
              <div className="flex justify-between items-center px-4 py-2.5 text-xs">
                <span className="text-slate-300">Tự động xông thẳng cuộn transcript tới mốc hiện tại</span>
                <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 text-slate-200 rounded font-semibold text-[10px] shadow">Alt + S</kbd>
              </div>
              <div className="flex justify-between items-center px-4 py-2.5 text-xs">
                <span className="text-slate-300">Xóa trắng ô câu hỏi hiện tại</span>
                <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 text-slate-200 rounded font-semibold text-[10px] shadow">Alt + Q</kbd>
              </div>
              <div className="flex justify-between items-center px-4 py-2.5 text-xs">
                <span className="text-slate-300">Dừng/Chạy Video của bài giảng</span>
                <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 text-slate-200 rounded font-semibold text-[10px] shadow">Mũi tên lên / xuống</kbd>
              </div>
            </div>
          </div>

          {/* Detailed usage hints */}
          <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl text-xs text-amber-300 leading-relaxed space-y-1">
            <span className="font-bold flex items-center gap-1">📌 Mẹo nhỏ:</span>
            <p>
              Khi bạn xem kết quả câu trả lời của AI Chatbot, các chữ số có dạng như <strong className="text-emerald-400 bg-slate-800 px-1 py-0.5 rounded cursor-pointer">[05:12]</strong> là mốc trích dẫn thời gian chính xác trong video. Hãy nhấp trực tiếp vào đó, video sẽ ngay lập tức tự động tua đúng đến phân đoạn thảo luận tương ứng!
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-900 border-t border-slate-700 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-sm font-semibold transition-colors shadow-lg shadow-emerald-700/10"
          >
            Đã hiểu, sẵn sàng học!
          </button>
        </div>
      </div>
    </div>
  );
}
