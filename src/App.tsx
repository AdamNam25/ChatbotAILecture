import React, { useState, useEffect, useRef } from "react";
import { 
  Play, Pause, Upload, Youtube, BookOpen, MessageSquare, Database, Sparkles, 
  Search, FileText, Download, HelpCircle, FastForward, Clock, Trash2, Mic, Check, AlertTriangle, Send, Pencil 
} from "lucide-react";
import jsPDF from "jspdf";
import HelpModal from "./components/HelpModal";
import SQLPlayground from "./components/SQLPlayground";
import { Lecture, ChatMessage, TranscriptSegment, Chapter } from "./types";

// Helper to extract robustly 11-char video ID from any YouTube URL format (including short links)
function getYouTubeId(url: string): string {
  if (!url) return "";
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=|\&amp;v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : "";
}

function isAudioFile(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.endsWith(".mp3") ||
    lower.endsWith(".wav") ||
    lower.endsWith(".m4a") ||
    lower.endsWith(".aac") ||
    lower.endsWith(".flac") ||
    lower.endsWith(".ogg") ||
    lower.includes("audio")
  );
}

export default function App() {
  // Application states
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [activeTab, setActiveTab] = useState<'summary' | 'sql'>('summary');
  const [activeLectureTab, setActiveLectureTab] = useState<'chapters' | 'transcript'>('chapters');

  // Interactive controls state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [chatPrompt, setChatPrompt] = useState<string>("");
  const [isSummarizing, setIsSummarizing] = useState<boolean>(false);
  const [aiSummary, setAiSummary] = useState<string>("");
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [editingLectureId, setEditingLectureId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>("");
  const [deletingLectureId, setDeletingLectureId] = useState<number | null>(null);
  const [editingTranscriptTime, setEditingTranscriptTime] = useState<string | null>(null);
  const [editingTranscriptText, setEditingTranscriptText] = useState<string>("");
  const [isConfirmingClear, setIsConfirmingClear] = useState<boolean>(false);

  // Import fields (Upload & YouTube)
  const [ytUrl, setYtUrl] = useState<string>("");
  const [lectureTitle, setLectureTitle] = useState<string>("");
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string>("");

  // UI status alerts
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refs
  const videoPlayerRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const transcriptScrollContainerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<any>(null);
  const youtubeIframeRef = useRef<HTMLIFrameElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const lastSeekTimestampRef = useRef<number>(0);

  // Fetch initial lectures
  const fetchLectures = async (forceSelectFirst: boolean = false) => {
    try {
      const response = await fetch("/api/lectures");
      const data = await response.json();
      if (Array.isArray(data)) {
        setLectures(data);
        const exists = data.some(l => l.id === selectedLecture?.id);
        if (data.length > 0 && (forceSelectFirst || !selectedLecture || !exists)) {
          handleSelectLecture(data[0]);
        }
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách bài giảng:", err);
      showToast("Không thể kết nối máy chủ để tải bài giảng.");
    }
  };

  // Rename lecture API call
  const handleSaveRename = async (lectureId: number) => {
    if (!editingTitle.trim()) {
      showToast("Tên bài giảng không được phép để trống!");
      return;
    }
    try {
      const response = await fetch(`/api/lectures/${lectureId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editingTitle })
      });
      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error || "Gặp lỗi khi đổi tên.");
      }
      showToast("✓ Đổi tên bài giảng thành công!");
      setEditingLectureId(null);
      setEditingTitle("");
      
      // Update in local state to keep instantaneous feel
      if (selectedLecture?.id === lectureId) {
        setSelectedLecture(prev => prev ? { ...prev, title: resData.lecture.title } : null);
      }
      
      // Reload lists
      fetchLectures();
    } catch (err: any) {
      showToast("Lỗi: " + err.message);
    }
  };

  // Delete lecture API call
  const handleDeleteLecture = async (lectureId: number) => {
    try {
      const response = await fetch(`/api/lectures/${lectureId}`, {
        method: "DELETE"
      });
      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error || "Lỗi khi xóa bài giảng.");
      }
      showToast("✓ Xóa bài giảng thành công!");
      
      // If deleted active was current selection, select another
      const wasCurrent = selectedLecture?.id === lectureId;
      if (wasCurrent) {
        setSelectedLecture(null);
        setTranscript([]);
        setAiSummary("");
        setChatHistory([]);
      }

      // Reload lists
      fetchLectures(wasCurrent);
    } catch (err: any) {
      showToast("Lỗi: " + err.message);
    }
  };

  // Save modified transcript segment API call
  const handleSaveTranscriptEdit = async (segmentTime: string) => {
    if (!selectedLecture) return;
    if (!editingTranscriptText.trim()) {
      showToast("Nội dung transcript không được để trống!");
      return;
    }
    try {
      const response = await fetch(`/api/lectures/${selectedLecture.id}/transcript`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time: segmentTime, text: editingTranscriptText })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Có lỗi khi lưu bản ghi.");
      }
      // Update local state in-place to feel instant
      setTranscript(prev => prev.map(s => s.time === segmentTime ? { ...s, text: editingTranscriptText } : s));
      setEditingTranscriptTime(null);
      setEditingTranscriptText("");
      showToast("✓ Đã cập nhật transcript thời gian thực!");
    } catch (err: any) {
      showToast("Lỗi: " + err.message);
    }
  };

  useEffect(() => {
    fetchLectures();
  }, []);

  // Sync Lecture Selection
  const handleSelectLecture = async (lecture: Lecture) => {
    setSelectedLecture(lecture);
    setAiSummary("");
    setTranscript([]);
    setChatHistory([]);
    setCurrentTime(0);
    setIsPlaying(false);
    setSearchQuery("");
    setEditingTranscriptTime(null);
    setEditingTranscriptText("");
    setDeletingLectureId(null);
    setIsConfirmingClear(false);

    // Load static or server chunks
    try {
      const response = await fetch(`/api/lectures/${lecture.id}/transcript`);
      if (response.ok) {
        const trData = await response.json();
        setTranscript(trData);
      }
    } catch (err) {
      console.error("Lỗi tải transcript:", err);
    }

    // Load Chat history (from database using SQLite SELECT query)
    try {
      const chatResponse = await fetch(`/api/lectures/${lecture.id}/history`);
      if (chatResponse.ok) {
        const chats = await chatResponse.json();
        setChatHistory(chats);
      }
    } catch (err) {
      console.error("Lỗi tải lịch sử chat:", err);
    }
  };

  // Keyboard Shortcuts Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Alt + H => Toggle Help Modal
      if (e.altKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        setIsHelpOpen(prev => !prev);
      }
      // Alt + Q => Clear ChatGPT Input Field
      if (e.altKey && e.key.toLowerCase() === "q") {
        e.preventDefault();
        setChatPrompt("");
      }
      // Alt + S => Scroll to dynamic active transcription chunk
      if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        scrollToActiveTranscript();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [transcript, currentTime]);

  // Audio simulator timer
  useEffect(() => {
    if (isPlaying && selectedLecture) {
      // If it's a YouTube source or local file, we rely on core player feedback/events instead of this simulated clock
      if (selectedLecture.source_type === "youtube" || selectedLecture.source_type === "file") {
        return;
      }
      const maxSeconds = parseTimeToSeconds(selectedLecture.duration);
      timerRef.current = setInterval(() => {
        setCurrentTime(prev => {
          if (prev >= maxSeconds) {
            setIsPlaying(false);
            clearInterval(timerRef.current);
            return maxSeconds;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlaying, selectedLecture]);

  // Synchronize play/pause state for local files direct playback
  useEffect(() => {
    const video = localVideoRef.current;
    if (video && selectedLecture?.source_type === "file") {
      if (isPlaying) {
        video.play().catch(err => {
          console.warn("Lỗi phát video/audio cục bộ:", err);
          setIsPlaying(false);
        });
      } else {
        video.pause();
      }
    }
  }, [isPlaying, selectedLecture]);

  // Toast alert flash helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  // Scroll to active transcript segment container
  const scrollToActiveTranscript = () => {
    if (!transcriptScrollContainerRef.current) return;
    const activeEl = transcriptScrollContainerRef.current.querySelector(".active-segment");
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // Synchronize playing states and time updates from the real YouTube Iframe
  useEffect(() => {
    const handleYouTubeMessage = (event: MessageEvent) => {
      if (!event.origin.includes("youtube.com")) return;
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data.event === "infoDelivery" && data.info) {
          if (typeof data.info.currentTime === "number") {
            // Ignore updates if we recently seeked (within 1.5 seconds) to avoid fighting state
            if (Date.now() - lastSeekTimestampRef.current > 1500) {
              const ytTime = Math.round(data.info.currentTime);
              setCurrentTime(ytTime);
            }
          }
          if (typeof data.info.playerState === "number") {
            // Player states: 1 = playing, 2 = paused
            if (data.info.playerState === 1) {
              setIsPlaying(true);
            } else if (data.info.playerState === 2) {
              setIsPlaying(false);
            }
          }
        }
      } catch (err) {
        // Safe fallback for syntax or non-JSON payloads
      }
    };
    window.addEventListener("message", handleYouTubeMessage);
    return () => window.removeEventListener("message", handleYouTubeMessage);
  }, []);

  // Conversions
  const formatSecondsToTime = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const parseTimeToSeconds = (tStr: string): number => {
    if (!tStr) return 0;
    const parts = tStr.trim().split(":");
    if (parts.length === 3) {
      return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
    } else if (parts.length === 2) {
      return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    }
    return 0;
  };

  // Synchronized seek helper to notify local state as well as remote iframes
  const changeTimeAndSync = (newTime: number) => {
    lastSeekTimestampRef.current = Date.now();
    setCurrentTime(newTime);
    const iframe = youtubeIframeRef.current;
    if (iframe && iframe.contentWindow && selectedLecture?.source_type === "youtube") {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "seekTo", args: [newTime, true] }),
        "*"
      );
    }
    const video = localVideoRef.current;
    if (video && selectedLecture?.source_type === "file") {
      video.currentTime = newTime;
    }
  };

  // Handles skipping to exact time bookmark
  const handleSeek = (timeStr: string) => {
    const seconds = parseTimeToSeconds(timeStr);
    changeTimeAndSync(seconds);
    setIsPlaying(true);

    const iframe = youtubeIframeRef.current;
    if (iframe && iframe.contentWindow && selectedLecture?.source_type === "youtube") {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "*"
      );
    }
    const video = localVideoRef.current;
    if (video && selectedLecture?.source_type === "file") {
      video.play().catch(() => {});
    }
    showToast(`Đã di chuyển phát tới: ${timeStr}`);
  };

  // HTML5 Media Player Event Handlers for native local uploads
  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement, Event>) => {
    const video = e.currentTarget;
    if (video && selectedLecture?.source_type === "file") {
      if (Date.now() - lastSeekTimestampRef.current > 300) {
        setCurrentTime(Math.round(video.currentTime));
      }
    }
  };

  const handleLocalPlay = () => {
    setIsPlaying(true);
  };

  const handleLocalPause = () => {
    if (Date.now() - lastSeekTimestampRef.current < 300) {
      return;
    }
    setIsPlaying(false);
  };

  const handleLoadedMetadata = async (e: React.SyntheticEvent<HTMLVideoElement, Event>) => {
    const video = e.currentTarget;
    if (video && selectedLecture) {
      const durSecs = Math.round(video.duration);
      if (durSecs > 0) {
        const formatted = formatSecondsToTime(durSecs);
        if (selectedLecture.duration !== formatted) {
          const updatedLec = { ...selectedLecture, duration: formatted };
          setSelectedLecture(updatedLec);
          setLectures(prev => prev.map(l => l.id === selectedLecture.id ? { ...l, duration: formatted } : l));
          
          // Persist the actual verified video duration key onto the server
          try {
            await fetch(`/api/lectures/${selectedLecture.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ duration: formatted })
            });
          } catch (apiErr) {
            console.warn("Lỗi lưu trữ mốc thời lượng thực lên server:", apiErr);
          }
        }
      }
    }
  };

  // Process dragging upload
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFileToUpload(e.target.files[0]);
      if (!lectureTitle) {
        setLectureTitle(e.target.files[0].name.replace(/\.[^/.]+$/, ""));
      }
    }
  };

  // Submit Video file transcription creation to server
  const handleUploadLecture = async () => {
    if (!fileToUpload || !lectureTitle) {
      return showToast("Vui lòng ghi tiêu đề cuốn học và chọn 1 tệp video/audio thực.");
    }

    setIsImporting(true);
    setUploadProgress("Đang mã hóa tệp dưới dạng Base64...");

    try {
      const reader = new FileReader();
      reader.readAsDataURL(fileToUpload);
      reader.onload = async () => {
        try {
          const rawBase64 = reader.result as string;
          const cleanBase64 = rawBase64.split(",")[1];
          
          setUploadProgress("Gửi tệp dữ liệu lên Gemini AI để phân tích transcript & đánh chỉ mục...");
          const response = await fetch("/api/upload-video", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileName: fileToUpload.name,
              fileType: fileToUpload.type,
              fileBase64: cleanBase64,
              title: lectureTitle
            })
          });

          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error || "Gặp sự cố khi tải lên.");
          }

          showToast("✓ Đã tải lên và tạo bản đồ dữ liệu vector bài giảng thành công!");
          setFileToUpload(null);
          setLectureTitle("");
          await fetchLectures(true); // Auto-select the newly uploaded lecture so it loads and plays instantly
        } catch (error: any) {
          console.error(error);
          showToast(`Lỗi xử lý file bài giảng: ${error.message}`);
        } finally {
          setIsImporting(false);
          setUploadProgress("");
        }
      };
    } catch (error: any) {
      console.error(error);
      showToast(`Lỗi chuẩn bị tệp: ${error.message}`);
      setIsImporting(false);
      setUploadProgress("");
    }
  };

  // Submit YouTube transcript creation to server
  const handleYouTubeImport = async () => {
    if (!ytUrl || !lectureTitle) {
      return showToast("Vui lòng điền đúng tiêu đề bài giảng và đường dẫn liên kết danh bạ YouTube.");
    }

    setIsImporting(true);
    setUploadProgress("Đang kết nối API để thu thập dữ liệu cấu trúc chương trình...");

    try {
      const response = await fetch("/api/youtube-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: ytUrl,
          title: lectureTitle
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Gặp lỗi biên dịch từ YouTube.");
      }

      showToast("✓ Đã nạp thành công bài giảng từ YouTube!");
      setYtUrl("");
      setLectureTitle("");
      await fetchLectures();
    } catch (error: any) {
      console.error(error);
      showToast(`Sự cố nhập clip YouTube: ${error.message}`);
    } finally {
      setIsImporting(false);
      setUploadProgress("");
    }
  };

  // Chat RAG request
  const handleSendChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedLecture || !chatPrompt.trim() || chatLoading) return;

    const userMessage = chatPrompt.trim();
    setChatPrompt("");
    setChatLoading(true);

    // Optimistically update locally
    const placeholderUserMsg: ChatMessage = {
      id: Date.now(),
      lecture_id: selectedLecture.id,
      role: 'user',
      message: userMessage,
      created_at: new Date().toISOString()
    };
    setChatHistory(prev => [...prev, placeholderUserMsg]);

    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);

    try {
      const response = await fetch(`/api/lectures/${selectedLecture.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userMessage })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Có vấn đề phát sinh.");
      }

      // Add actual response containing citation links
      const placeholderAssistantMsg: ChatMessage = {
        id: Date.now() + 1,
        lecture_id: selectedLecture.id,
        role: 'assistant',
        message: data.answer,
        created_at: new Date().toISOString()
      };
      setChatHistory(prev => [...prev, placeholderAssistantMsg]);

      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } catch (err: any) {
      console.error(err);
      showToast(`Không thể phản hồi: ${err.message}`);
    } finally {
      setChatLoading(false);
    }
  };

  // Summarize whole lecture
  const handleSummarize = async () => {
    if (!selectedLecture) return;
    setIsSummarizing(true);
    setAiSummary("");
    setActiveTab("summary");
    try {
      const response = await fetch(`/api/lectures/${selectedLecture.id}/summarize`, {
        method: "POST"
      });
      const data = await response.json();
      if (response.ok) {
        setAiSummary(data.summary);
      } else {
        throw new Error(data.error);
      }
    } catch (error: any) {
      showToast(`Lỗi tạo tóm tắt học thuật: ${error.message}`);
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleClearHistory = async () => {
    if (!selectedLecture) return;
    if (!isConfirmingClear) {
      setIsConfirmingClear(true);
      showToast("Nhấn thêm một lần nữa để xác nhận xóa lịch sử trò chuyện.");
      setTimeout(() => setIsConfirmingClear(false), 4000);
      return;
    }
    
    setIsConfirmingClear(false);
    try {
      const response = await fetch(`/api/lectures/${selectedLecture.id}/history`, {
        method: "DELETE"
      });
      if (response.ok) {
        setChatHistory([]);
        showToast("✓ Đã dọn dẹp sạch sẽ lịch sử trò chuyện trên SQL Server.");
      }
    } catch (err) {
      showToast("Lỗi khi xóa lịch sử trò chuyện.");
    }
  };

  // --- Document Exporters (PDF & DOCX) ---

  // Export full detailed data to PDF (preserves encoding safely)
  const handleExportPDF = () => {
    if (!selectedLecture) return;
    
    try {
      const doc = new jsPDF();
      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.text("LECTURE VIDEO AI DETAILED REPORT", 14, 20);
      
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.text(`Bai giang: ${selectedLecture.title.normalize('NFD').replace(/[\u0300-\u036f]/g, "")}`, 14, 30);
      doc.text(`Nguon tai: ${selectedLecture.source_path}`, 14, 38);
      doc.text(`Thoi luong: ${selectedLecture.duration} | Ngay lap: ${new Date(selectedLecture.created_at).toLocaleDateString()}`, 14, 46);

      doc.setLineWidth(0.5);
      doc.line(14, 52, 196, 52);

      let textY = 60;
      doc.setFont("helvetica", "bold");
      doc.text("1. NOI DUNG TOM TAT NHOAI:", 14, textY);
      textY += 10;

      doc.setFont("helvetica", "normal");
      const summaryText = aiSummary 
        ? aiSummary.normalize('NFD').replace(/[\u0300-\u036f]/g, "")
        : "Chua tao ban tom tat tu Gemini model.";
      
      const splitSummary = doc.splitTextToSize(summaryText, 180);
      splitSummary.forEach((line: string) => {
        if (textY > 270) {
          doc.addPage();
          textY = 20;
        }
        doc.text(line, 14, textY);
        textY += 6;
      });

      textY += 10;
      if (textY > 250) { doc.addPage(); textY = 20; }

      doc.setFont("helvetica", "bold");
      doc.text("2. LICH SU TRO CHUYEN RAG CHATBOT:", 14, textY);
      textY += 10;

      doc.setFont("helvetica", "normal");
      if (chatHistory.length === 0) {
        doc.text("Khong co du lieu lich su chat.", 14, textY);
      } else {
        chatHistory.forEach((cht) => {
          const roleName = cht.role === "user" ? "Hoc vien" : "Tro ly AI";
          const normalizedMsg = cht.message.normalize('NFD').replace(/[\u0300-\u036f]/g, "");
          const formattedLine = `[${roleName}]: ${normalizedMsg}`;
          
          const splitMsg = doc.splitTextToSize(formattedLine, 180);
          splitMsg.forEach((line: string) => {
            if (textY > 270) {
              doc.addPage();
              textY = 20;
            }
            doc.text(line, 14, textY);
            textY += 6;
          });
          textY += 4;
        });
      }

      doc.save(`Lecture-RAG-Report-${selectedLecture.id}.pdf`);
      showToast("✓ Đã hoàn tất xuất báo cáo PDF chuẩn quốc tế!");
    } catch (err: any) {
      console.error(err);
      showToast("Gặp lỗi khi ghi PDF: " + err.message);
    }
  };

  // Export full detailed data to Microsoft Word Doc (safely supporting Vietnamese accents perfectly!)
  const handleExportDoc = () => {
    if (!selectedLecture) return;

    try {
      const summaryFormatted = aiSummary 
        ? `<div style="background:#f1f5f9; padding:15px; border-radius:8px; margin:15px 0;">
            <p style="white-space:pre-wrap; line-height:1.6;">${aiSummary.replace(/\n/g, '<br/>')}</p>
           </div>`
        : "<p>Chưa khởi tạo tổng hợp chương trình bằng Gemini AI.</p>";

      const chatFormatted = chatHistory.length > 0 
        ? chatHistory.map(cht => `
            <div style="margin-bottom:12px; border-bottom:1px solid #e2e8f0; padding-bottom:10px;">
              <strong style="color:${cht.role === 'user' ? '#0f766e' : '#0369a1'}">
                ${cht.role === 'user' ? 'Học viên:' : 'Trợ lý AI Trí tuệ Nhân tạo:'}
              </strong>
              <p style="margin:5px 0; line-height:1.5;">${cht.message.replace(/\n/g, '<br/>')}</p>
              <small style="color:#64748b;">${new Date(cht.created_at).toLocaleString()}</small>
            </div>
          `).join("")
        : "<p>Không có lịch sử trò chuyện để xuất tập tin.</p>";

      const docHtml = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <title>${selectedLecture.title}</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 40px; color: #334155; }
            h1 { color: #0f172a; border-bottom: 2px solid #0d9488; padding-bottom: 10px; font-size: 24px; }
            h2 { color: #0f766e; font-size: 18px; margin-top: 30px; }
            p, li { font-size: 14px; color: #475569; }
          </style>
        </head>
        <body>
          <h1>Báo Cáo Tổng Hợp Bài Giảng: ${selectedLecture.title}</h1>
          <p><strong>Nguồn bài giảng:</strong> ${selectedLecture.source_path} (${selectedLecture.source_type.toUpperCase()})</p>
          <p><strong>Thời lượng:</strong> ${selectedLecture.duration} phút</p>
          <p><strong>Ngày đồng bộ:</strong> ${new Date(selectedLecture.created_at).toLocaleDateString()}</p>
          
          <h2>1. Nội dung tóm tắt học thuật &amp; Phân chương bài giảng</h2>
          ${summaryFormatted}

          <h2>2. Nhật ký trao đổi chatbot tương tác RAG</h2>
          <div style="margin-top:15px;">
            ${chatFormatted}
          </div>

          <p style="text-align:center; color:#94a3b8; font-size:11px; margin-top:50px;">
            Báo cáo được khởi tạo tự động bởi Lecture Video RAG Chatbot sử dụng công nghệ Google Gemini 3.5.
          </p>
        </body>
        </html>
      `;

      const blob = new Blob(['\ufeff' + docHtml], { type: "application/msword;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Lecture-RAG-Summary-${selectedLecture.id}.doc`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      showToast("✓ Đã tổng hợp và tải tệp DOC thành công!");
    } catch (err: any) {
      showToast("Lỗi khi xuất tệp Word: " + err.message);
    }
  };

  // Find transcript match segments using state
  const filteredTranscript = searchQuery.trim() === "" 
    ? transcript 
    : transcript.filter(s => s.text.toLowerCase().includes(searchQuery.toLowerCase()));

  // Find current active segment for auto-scroll and highlight
  const activeSegment = transcript.find((segment, idx) => {
    const nextSeconds = transcript[idx + 1]?.seconds ?? segment.seconds + 120;
    return currentTime >= segment.seconds && currentTime < nextSeconds;
  });

  // Auto-scroll to active transcript when it changes
  useEffect(() => {
    if (activeSegment) {
      scrollToActiveTranscript();
    }
  }, [activeSegment?.time]);

  // Active chapter computing
  const parsedChapters: Chapter[] = selectedLecture 
    ? JSON.parse(selectedLecture.chapters || "[]") 
    : [];

  const getActiveChapterIndex = (): number => {
    if (parsedChapters.length === 0) return -1;
    let foundIdx = 0;
    const currentSecs = currentTime;
    for (let i = 0; i < parsedChapters.length; i++) {
      const chSecs = parseTimeToSeconds(parsedChapters[i].time);
      if (currentSecs >= chSecs) {
        foundIdx = i;
      }
    }
    return foundIdx;
  };

  const activeChapterIndex = getActiveChapterIndex();

  // Helper inside chatbot text rendering to convert time string '[01:10]' into clickable span badges
  const renderMessageContent = (text: string) => {
    const timeRegex = /\[(\d{2}:\d{2})\]/g;
    const parts = text.split(timeRegex);
    if (parts.length <= 1) return text;

    return parts.map((part, i) => {
      // Odd indices represent matched capture group e.g. "02:30"
      if (i % 2 === 1) {
        return (
          <button
            key={i}
            onClick={() => handleSeek(part)}
            className="inline-flex items-center gap-1 bg-slate-800 border border-emerald-500/30 hover:border-emerald-400 text-emerald-400 hover:text-emerald-300 font-mono text-xs px-1.5 py-0.5 rounded transition-all cursor-pointer mx-0.5 focus:outline-none"
          >
            <Clock className="w-3 h-3 text-emerald-500" />
            {part}
          </button>
        );
      }
      return part;
    });
  };

  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 flex flex-col font-sans relative overflow-x-hidden antialiased">
      {/* Background radial soft light gradient */}
      <div className="absolute top-0 left-1/4 w-[700px] h-[700px] bg-emerald-500/5 rounded-full blur-[120px] pointer-events-none" />

      {/* Header bar */}
      <header className="border-b border-slate-850 bg-[#0c121e]/90 backdrop-blur-md sticky top-0 z-40 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 bg-emerald-500/10 rounded-xl border border-emerald-500/20 flex items-center justify-center shadow-lg shadow-emerald-500/5">
            <Sparkles className="w-4.5 h-4.5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-50">Lecture Video RAG Chatbot</h1>
            <p className="text-[10px] text-slate-400">Trợ Lý Phân Tích &amp; Truy Vấn Bài Giảng</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Help Button */}
          <button 
            type="button"
            id="btn_help_open"
            onClick={() => setIsHelpOpen(true)}
            className="flex items-center gap-1 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-750 px-3.5 py-2 rounded-xl text-xs font-semibold hover:text-emerald-400 transition-all cursor-pointer shadow-sm"
          >
            <HelpCircle className="w-4 h-4 text-emerald-400" />
            <span>Hướng dẫn &amp; Shortcuts</span>
          </button>

          {/* Quick status indicator */}
          <div className="hidden sm:flex items-center bg-emerald-950/40 border border-emerald-550/20 px-3.5 py-2 rounded-xl text-xs text-emerald-400 font-semibold shadow-sm">
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full mr-2 animate-ping"></span>
            Gemini 3.5 Flash Connected
          </div>
        </div>
      </header>

      {/* Main Grid Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT COLUMN: Lecture selector & Source importer (cols: 4) */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Lectures SQL Database List Card */}
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl p-4.5 shadow-xl">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                Cơ sở bài giảng ({lectures.length})
              </h3>
              <span className="text-[10px] bg-slate-800 border border-slate-700 font-mono text-slate-400 px-2 py-0.5 rounded-md">
                Table: lectures
              </span>
            </div>

            {lectures.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-950 rounded-xl border border-slate-850">
                Chưa có dữ liệu bài giảng nào trên hệ server.
              </div>
            ) : (
              <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                {lectures.map((lec) => {
                  const isCur = selectedLecture?.id === lec.id;
                  const isEditing = editingLectureId === lec.id;
                  const isDeleting = deletingLectureId === lec.id;

                  if (isEditing) {
                    return (
                      <div
                        key={lec.id}
                        className="w-full p-3 rounded-xl border bg-slate-800 border-slate-700 flex flex-col gap-2"
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          className="w-full text-xs bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                          placeholder="Nhập tên bài giảng mới..."
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleSaveRename(lec.id);
                            } else if (e.key === "Escape") {
                              setEditingLectureId(null);
                            }
                          }}
                        />
                        <div className="flex items-center justify-end gap-1.5 self-end">
                          <button
                            onClick={() => {
                              setEditingLectureId(null);
                              setEditingTitle("");
                            }}
                            className="px-2 py-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            onClick={() => handleSaveRename(lec.id)}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white rounded px-2.5 py-1 text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            Lưu
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (isDeleting) {
                    return (
                      <div
                        key={lec.id}
                        className="w-full p-3 rounded-xl border border-rose-500/40 bg-rose-950/20 flex flex-col gap-2"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <h5 className="text-xs font-bold text-rose-300">Xác nhận xóa bài giảng?</h5>
                            <p className="text-[10px] text-slate-400 leading-normal mt-0.5">
                              Tất cả dữ liệu video, transcript, RAG của bài này sẽ bị xóa vĩnh viễn khỏi Database.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 self-end mt-1">
                          <button
                            onClick={() => setDeletingLectureId(null)}
                            className="px-2.5 py-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            onClick={() => {
                              handleDeleteLecture(lec.id);
                              setDeletingLectureId(null);
                            }}
                            className="bg-rose-600 hover:bg-rose-500 text-white rounded px-2.5 py-1 text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            Xác nhận xóa
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={lec.id}
                      onClick={() => handleSelectLecture(lec)}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer relative group flex items-start gap-2.5 ${
                        isCur 
                          ? "bg-slate-800/70 border-emerald-500/50 shadow shadow-emerald-500/5" 
                          : "bg-slate-900/40 hover:bg-slate-800/30 border-slate-800/80 hover:border-slate-750"
                      }`}
                    >
                      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${isCur ? "bg-emerald-400 shadow-md shadow-emerald-400/40" : "bg-slate-600"}`} />
                      <div className="min-w-0 flex-1 pr-12">
                        <h4 className={`text-xs font-semibold leading-relaxed truncate ${isCur ? "text-emerald-300" : "text-slate-300 group-hover:text-slate-100"}`}>
                          {lec.title}
                        </h4>
                        <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400">
                          {lec.source_type === "youtube" ? (
                            <span className="text-red-400 font-bold flex items-center gap-0.5">
                              <Youtube className="w-3 h-3" /> YouTube
                            </span>
                          ) : lec.source_type === "sample" ? (
                            <span className="text-purple-400 font-bold">★ Mẫu sẵn</span>
                          ) : (
                            <span className="text-emerald-400 font-bold">📁 File</span>
                          )}
                          <span>•</span>
                          <span className="font-mono">{lec.duration} phút</span>
                        </div>
                      </div>

                      {/* Floating actions for renaming & deletion, stopping propagation */}
                      <div className="absolute right-2 top-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all bg-slate-950 p-1.5 rounded-lg border border-slate-850 shadow-md">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingLectureId(lec.id);
                            setEditingTitle(lec.title);
                          }}
                          className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                          title="Đổi tên video"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingLectureId(lec.id);
                          }}
                          className="p-1 hover:bg-slate-850 rounded text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                          title="Xóa video"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* New Lecture Importer Module */}
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-200">Bổ sung bài giảng mới</h3>
              <p className="text-[11px] text-slate-400 mt-1">
                Tự lấy transcript, sinh tóm tắt phân chương và lưu trữ SQL/vector.
              </p>
            </div>

            {/* Title text input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Tiêu đề khóa học:</label>
              <input
                type="text"
                value={lectureTitle}
                onChange={(e) => setLectureTitle(e.target.value)}
                placeholder="Ví dụ: Giới thiệu về thuật toán, Agile..."
                className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-slate-200 focus:outline-none focus:ring-1.5 focus:ring-emerald-500/50"
              />
            </div>

            {/* Segment Tab Selection for Upload Types */}
            <div className="grid grid-cols-2 p-1 bg-slate-950 rounded-xl border border-slate-850">
              <button
                type="button"
                onClick={() => { setFileToUpload(null); setYtUrl(""); }}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${!fileToUpload && !ytUrl ? "bg-slate-800 text-slate-200" : "text-slate-400 hover:text-slate-200"}`}
              >
                Tải tệp nhỏ
              </button>
              <button
                type="button"
                className="py-1.5 text-xs font-bold rounded-lg text-slate-400 cursor-not-allowed opacity-50"
                title="Sử dụng tab điền"
              >
                YouTube API
              </button>
            </div>

            {/* Type A: YouTube Link Input */}
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Nhập đường dẫn YouTube:</label>
                <div className="relative">
                  <Youtube className="absolute left-3 top-3 w-4 h-4 text-rose-500" />
                  <input
                    type="text"
                    value={ytUrl}
                    onChange={(e) => setYtUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-slate-200 focus:outline-none focus:ring-1.5 focus:ring-emerald-500/50"
                  />
                </div>
              </div>

              <button
                onClick={handleYouTubeImport}
                disabled={isImporting || !ytUrl}
                className="w-full bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-md shadow-rose-900/10 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Youtube className="w-3.5 h-3.5" />
                Nhập từ YouTube
              </button>
            </div>

            <div className="relative flex py-2 items-center">
              <div className="flex-grow border-t border-slate-800"></div>
              <span className="flex-shrink mx-3 text-[10px] text-slate-500 font-semibold uppercase tracking-widest">HOẶC</span>
              <div className="flex-grow border-t border-slate-800"></div>
            </div>

            {/* Type B: File Drag/Select upload zone */}
            <div className="space-y-3">
              <div className="border border-dashed border-slate-800 bg-slate-950/40 rounded-xl p-4.5 text-center transition-all hover:bg-slate-950/70 hover:border-slate-700/60 relative group">
                <input
                  type="file"
                  accept="video/*,audio/*"
                  onChange={handleFileChange}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                
                {fileToUpload ? (
                  <div className="space-y-1">
                    <span className="inline-block px-2 py-0.5 bg-emerald-500/10 text-emerald-400 font-bold font-mono text-[9px] rounded uppercase">Tệp Đã Chọn</span>
                    <p className="text-xs font-semibold text-slate-300 truncate max-w-[200px] mx-auto">
                      {fileToUpload.name}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {(fileToUpload.size / (1024 * 1024)).toFixed(2)} MB • Nhấp chuột để đổi tệp
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="w-8 h-8 bg-slate-900 rounded-lg flex items-center justify-center mx-auto border border-slate-800 group-hover:scale-105 transition-transform">
                      <Upload className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-300">Kéo thả Video hoặc Audio</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">MP4, MP3, WAV (Nên dùng tệp &lt; 20MB)</p>
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={handleUploadLecture}
                disabled={isImporting || !fileToUpload}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-md shadow-emerald-900/10 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Tải lên và xử lý tệp
              </button>
            </div>

            {/* Importing Progress state logs */}
            {isImporting && (
              <div className="bg-emerald-950/30 border border-emerald-900/40 p-3.5 rounded-xl text-[11px] text-emerald-400 leading-relaxed space-y-1.5 animate-pulse">
                <span className="font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping"></span>
                  AI Engine đang xử lý...
                </span>
                <p className="italic text-slate-300">{uploadProgress}</p>
              </div>
            )}
          </div>
        </div>

        {/* MIDDLE COLUMN: Video Interactive Player & Advanced Summaries (cols: 5) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Active Interactive Player screen */}
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
            
            {/* Player Frame Area */}
            <div className="bg-black aspect-video relative group flex items-center justify-center border-b border-slate-900">
              
              {selectedLecture && (selectedLecture.source_type === "youtube" || selectedLecture.source_type === "sample") ? (
                // Real YouTube Iframe sync player embed
                <iframe
                  key={selectedLecture.id}
                  ref={youtubeIframeRef}
                  title="YouTube Player Core"
                  width="100%"
                  height="100%"
                  src={`https://www.youtube.com/embed/${getYouTubeId(selectedLecture.source_path)}?enablejsapi=1`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0 absolute inset-0"
                />
              ) : selectedLecture ? (
                // Real local file video/audio player elements
                <div className="absolute inset-0 w-full h-full bg-[#0a0d14] flex items-center justify-center">
                  <video
                    ref={localVideoRef}
                    key={selectedLecture.id}
                    className="w-full h-full object-contain absolute inset-0"
                    src={selectedLecture.source_path}
                    onTimeUpdate={handleTimeUpdate}
                    onPlay={handleLocalPlay}
                    onPause={handleLocalPause}
                    onLoadedMetadata={handleLoadedMetadata}
                    onSeeked={(e) => {
                      const video = e.currentTarget;
                      if (video && isPlaying && selectedLecture?.source_type === "file") {
                        video.play().catch(() => {});
                      }
                    }}
                  />
                  {/* Overlay for audio-only files so they look incredibly cool and visual with the wave animation */}
                  {isAudioFile(selectedLecture.source_path) && (
                    <div className="absolute inset-0 bg-gradient-to-br from-slate-950 to-slate-900 flex flex-col justify-between p-4 font-mono text-[10px] pointer-events-none">
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                          Local Audio Engine
                        </span>
                        <span>MP3 Audio Stream</span>
                      </div>
                      
                      <div className="flex-1 flex items-center justify-center gap-1.5 px-4 pointer-events-auto">
                        {Array.from({ length: 28 }).map((_, i) => {
                          const height = isPlaying 
                            ? (Math.sin(currentTime + i) * 20 + 35) + "%" 
                            : "8%";
                          return (
                            <div 
                              key={i}
                              style={{ height }}
                              className={`w-1 rounded-full transition-all duration-300 ${isPlaying ? "bg-emerald-500/80" : "bg-slate-700"}`} 
                            />
                          );
                        })}
                      </div>

                      <div className="flex justify-between items-end text-[11px] text-slate-300">
                        <div className="min-w-0 flex-1">
                          <span className="text-[9px] uppercase tracking-wider text-slate-500 block font-bold">Chương mục hiện hoạt:</span>
                          <p className="truncate text-emerald-400 font-semibold leading-relaxed">
                            {activeChapterIndex !== -1 && parsedChapters[activeChapterIndex] 
                              ? parsedChapters[activeChapterIndex].title 
                              : "Giới thiệu ban đầu..."}
                          </p>
                        </div>
                        <span className="text-slate-400 shrink-0 font-bold ml-2">
                          {formatSecondsToTime(currentTime)} / {selectedLecture?.duration || "00:00"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-slate-950 to-slate-900 flex flex-col items-center justify-center p-6 text-center text-slate-400 font-sans">
                  <Play className="w-12 h-12 text-emerald-500/30 mb-3 animate-pulse" />
                  <p className="text-sm font-semibold text-slate-300">Chưa có bài giảng nào được tải lên hoặc chọn</p>
                </div>
              )}
            </div>

            {/* Custom Control Bar */}
            <div className="bg-slate-950 px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const nextPlaying = !isPlaying;
                    setIsPlaying(nextPlaying);
                    
                    if (selectedLecture?.source_type === "youtube") {
                      const iframe = youtubeIframeRef.current;
                      if (iframe && iframe.contentWindow) {
                        if (nextPlaying) {
                          iframe.contentWindow.postMessage(
                            JSON.stringify({ event: "command", func: "playVideo", args: [] }),
                            "*"
                          );
                        } else {
                          iframe.contentWindow.postMessage(
                            JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
                            "*"
                          );
                        }
                      }
                    } else if (selectedLecture?.source_type === "file") {
                      const video = localVideoRef.current;
                      if (video) {
                        if (nextPlaying) {
                          video.play().catch(() => {});
                        } else {
                          video.pause();
                        }
                      }
                    }
                  }}
                  disabled={!selectedLecture}
                  className="w-8.5 h-8.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center justify-center transition-colors shadow-md disabled:opacity-50 cursor-pointer"
                  title="Play / Pause"
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                </button>
                <button
                  onClick={() => {
                    const nextSecs = Math.max(0, currentTime - 5);
                    changeTimeAndSync(nextSecs);
                  }}
                  disabled={!selectedLecture}
                  className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                  title="Back 5s"
                >
                  -5s
                </button>
                <button
                  onClick={() => {
                    if (!selectedLecture) return;
                    const maxSecs = parseTimeToSeconds(selectedLecture.duration);
                    const nextSecs = Math.min(maxSecs, currentTime + 5);
                    changeTimeAndSync(nextSecs);
                  }}
                  disabled={!selectedLecture}
                  className="w-8.5 h-8 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                  title="Forward 5s"
                >
                  +5s
                </button>
              </div>

              {/* Slider Scrub Area */}
              <div className="flex-1 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max={selectedLecture ? parseTimeToSeconds(selectedLecture.duration) : "100"}
                  value={currentTime}
                  onChange={(e) => {
                    const secs = parseInt(e.target.value);
                    changeTimeAndSync(secs);
                    setIsPlaying(true);
                    
                    const iframe = youtubeIframeRef.current;
                    if (iframe && iframe.contentWindow && selectedLecture?.source_type === "youtube") {
                      iframe.contentWindow.postMessage(
                        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
                        "*"
                      );
                    }
                  }}
                  disabled={!selectedLecture}
                  className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                {selectedLecture && (
                  <span id="player-time-display" className="text-xs font-mono text-slate-400 shrink-0 select-none">
                    {formatSecondsToTime(currentTime)} / {selectedLecture.duration || "00:00"}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Chapters and Subtitle Sync Panel Tabs */}
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="flex bg-slate-950 border-b border-slate-800 p-1">
              <button
                onClick={() => setActiveLectureTab('chapters')}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activeLectureTab === 'chapters' 
                    ? "bg-[#1e293b] text-emerald-400" 
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Chương mục tóm lược ({parsedChapters.length})
              </button>
              <button
                onClick={() => setActiveLectureTab('transcript')}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activeLectureTab === 'transcript' 
                    ? "bg-[#1e293b] text-emerald-400" 
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Transcript thời gian thực
              </button>
            </div>

            <div className="p-4 min-h-[220px] max-h-[350px] overflow-y-auto">
              {activeLectureTab === 'chapters' ? (
                // CHAPTER LIST
                parsedChapters.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">Chưa có phân chương.</div>
                ) : (
                  <div className="space-y-2">
                    {parsedChapters.map((ch, idx) => {
                      const isActive = activeChapterIndex === idx;
                      return (
                        <button
                          key={idx}
                          onClick={() => handleSeek(ch.time)}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs transition-all cursor-pointer ${
                            isActive 
                              ? "bg-slate-800/60 border-emerald-500/40 text-emerald-300" 
                              : "bg-slate-900/30 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-850/50"
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="font-bold text-[10px] bg-slate-950 px-1.5 py-0.5 rounded text-slate-500">#{idx + 1}</span>
                            <span className="font-semibold truncate">{ch.title}</span>
                          </div>
                          <span className="font-mono text-[11px] text-emerald-500 font-bold shrink-0">{ch.time}</span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                // TRANSCRIPT & WORD SEARCH MATCHING PANEL
                <div className="space-y-4">
                  {/* Search bar inside transcripts */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-3.5 text-slate-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm kiếm từ khóa trong transcript giảng dạng..."
                      className="w-full text-xs bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-3 text-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                    />
                  </div>

                  <div 
                    ref={transcriptScrollContainerRef}
                    className="space-y-2 max-h-[220px] overflow-y-auto pr-1"
                  >
                    {filteredTranscript.map((segment) => {
                      const segmentSeconds = segment.seconds;
                      const originalIdx = transcript.findIndex(s => s.time === segment.time);
                      const nextSeconds = originalIdx !== -1 && transcript[originalIdx + 1]
                        ? transcript[originalIdx + 1].seconds
                        : segmentSeconds + 120;
                      const isCurrent = currentTime >= segmentSeconds && currentTime < nextSeconds;
                      const isEditingThis = editingTranscriptTime === segment.time;

                      return (
                        <div
                          key={segment.time + "-" + originalIdx}
                          className={`p-2 rounded-xl transition-all relative group text-xs flex gap-3 items-start ${
                            isCurrent 
                              ? "active-segment bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" 
                              : "hover:bg-slate-800/20 text-slate-400 hover:text-slate-300"
                          }`}
                        >
                          <span 
                            onClick={() => !isEditingThis && handleSeek(segment.time)}
                            className={`font-mono text-[10px] shrink-0 font-bold mt-0.5 cursor-pointer hover:underline ${isCurrent ? "text-emerald-400" : "text-slate-500"}`}
                          >
                            {segment.time}
                          </span>
                          
                          {isEditingThis ? (
                            <div className="flex-1 flex flex-col gap-1.5 min-w-0" onClick={(e) => e.stopPropagation()}>
                              <textarea
                                value={editingTranscriptText}
                                onChange={(e) => setEditingTranscriptText(e.target.value)}
                                className="w-full text-xs bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 min-h-[50px] resize-y"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSaveTranscriptEdit(segment.time);
                                  } else if (e.key === "Escape") {
                                    setEditingTranscriptTime(null);
                                    setEditingTranscriptText("");
                                  }
                                }}
                              />
                              <div className="flex justify-end gap-1.5 self-end">
                                <button
                                  onClick={() => {
                                    setEditingTranscriptTime(null);
                                    setEditingTranscriptText("");
                                  }}
                                  className="px-2 py-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                                >
                                  Hủy
                                </button>
                                <button
                                  onClick={() => handleSaveTranscriptEdit(segment.time)}
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white rounded px-2.5 py-0.5 text-[10px] font-bold cursor-pointer transition-colors"
                                >
                                  Lưu
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p 
                              onClick={() => handleSeek(segment.time)}
                              className="leading-relaxed flex-1 cursor-pointer pr-8"
                            >
                              {segment.text}
                            </p>
                          )}

                          {/* Hover edit button */}
                          {!isEditingThis && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTranscriptTime(segment.time);
                                setEditingTranscriptText(segment.text);
                              }}
                              className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-emerald-400 transition-all cursor-pointer"
                              title="Chỉnh sửa lời thoại"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {filteredTranscript.length === 0 && (
                      <div className="p-8 text-center text-xs text-slate-500">
                        Không tìm thấy phân đoạn khớp từ khóa.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: RAG AI Assistant Conversation Terminal Panel (cols: 3 inside lg:col-span-3 or col-span-12) */}
        <div className="lg:col-span-3 space-y-6 flex flex-col h-full lg:max-h-[82vh]">
          
          {/* Chatbot Window Layout */}
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col flex-1 min-h-[500px]">
            
            {/* Window title bar */}
            <div className="bg-slate-950 border-b border-slate-800 px-4.5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4.5 h-4.5 text-emerald-400" />
                <div>
                  <h3 className="text-xs font-bold text-slate-200 leading-tight">AI Trợ Giảng Bài Học</h3>
                  <span className="text-[9px] text-emerald-400 font-semibold uppercase leading-none">RAG Pipeline Active</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleClearHistory}
                  disabled={chatHistory.length === 0}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold ${
                    isConfirmingClear 
                      ? "bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/45" 
                      : "text-slate-500 hover:text-slate-300 hover:bg-slate-850"
                  }`}
                  title={isConfirmingClear ? "Ấn lại để xác nhận xóa" : "Dọn dẹp lịch sử lịch trình"}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isConfirmingClear && <span className="text-[10px] font-bold text-rose-300">Nhấn lại để xóa?</span>}
                </button>
              </div>
            </div>

            {/* Chat list viewport */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-[300px]">
              {chatHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3.5 my-auto">
                  <div className="w-10 h-10 bg-slate-950 rounded-full border border-slate-800 flex items-center justify-center">
                    <Mic className="w-4.5 h-4.5 text-slate-500" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-300">Hỏi đáp thông minh với video</h4>
                    <p className="text-[10px] text-slate-500 leading-relaxed mt-1.5 px-3">
                      Nhập câu hỏi bất kỳ, AI sẽ lùng sục dữ liệu vector để trích dẫn mốc thời gian chính xác trong bài học giúp bạn!
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs font-semibold">
                  {chatHistory.map((chat) => {
                    const isUser = chat.role === "user";
                    return (
                      <div 
                        key={chat.id}
                        className={`flex flex-col max-w-[85%] ${isUser ? "ml-auto items-end" : "mr-auto items-start"}`}
                      >
                        <div className={`p-3 rounded-2xl leading-relaxed text-xs leading-relaxed ${
                          isUser 
                            ? "bg-emerald-600 font-bold text-white rounded-br-none" 
                            : "bg-slate-950 text-slate-300 border border-slate-850 rounded-bl-none text-left"
                        }`}>
                          {isUser ? chat.message : renderMessageContent(chat.message)}
                        </div>
                        <span className="text-[9px] text-slate-500 mt-1 font-mono">
                          {new Date(chat.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>
              )}

              {chatLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-950 p-3 rounded-xl border border-slate-850">
                  <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping shrink-0" />
                  <span>Trí tuệ nhân tạo đang tìm kiếm &amp; tổng hợp thông tin...</span>
                </div>
              )}
            </div>

            {/* Document Export Option bars */}
            <div className="bg-slate-950/60 border-t border-slate-800/80 px-4 py-3 flex items-center justify-between">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
                <FileText className="w-3 h-3 text-emerald-400" />
                Xuất tổng hợp:
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportDoc}
                  disabled={!selectedLecture}
                  className="flex items-center gap-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-850 hover:text-teal-400 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                  title="Tải tệp Docx chi tiết"
                >
                  <Download className="w-3 h-3 text-teal-400" />
                  <span>DOC (Word)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  disabled={!selectedLecture}
                  className="flex items-center gap-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-850 hover:text-emerald-400 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                  title="Xuất file PDF"
                >
                  <Download className="w-3 h-3 text-emerald-400" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* Prompt input bar */}
            <form onSubmit={handleSendChat} className="bg-slate-950 border-t border-slate-850 p-2.5 flex items-center gap-2">
              <input
                type="text"
                value={chatPrompt}
                onChange={(e) => setChatPrompt(e.target.value)}
                placeholder="Đặt câu hỏi về bài giảng..."
                disabled={chatLoading || !selectedLecture}
                className="flex-1 bg-[#0f172a] border border-slate-800 rounded-xl px-3.5 py-3 text-xs text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatPrompt.trim() || !selectedLecture}
                className="w-10 h-10 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800/80 disabled:text-slate-600 text-white rounded-xl flex items-center justify-center transition-colors shadow-lg cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4 fill-current" />
              </button>
            </form>
          </div>
        </div>
      </main>

      {/* FULL WIDTH BOTTOM VIEW AREA: Document summary & SQL Terminals Dashboard (cols: 12) */}
      <section className="max-w-7xl w-full mx-auto p-4 lg:p-6 space-y-6">
        
        {/* Dashboard Section Headers */}
        <div className="flex border-b border-slate-850">
          <button
            onClick={() => setActiveTab('summary')}
            className={`px-5 py-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'summary' 
                ? "border-emerald-500 text-emerald-400 font-extrabold" 
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Tóm tắt học thuật &amp; Ôn luyện (Gemini AI)
          </button>
          <button
            onClick={() => setActiveTab('sql')}
            className={`px-5 py-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'sql' 
                ? "border-emerald-500 text-emerald-400 font-extrabold" 
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Bảng truy vấn SQL Lịch sử Database
          </button>
        </div>

        {activeTab === 'summary' ? (
          // DETAILED SUMMARY PANEL
          <div className="bg-[#0f172a] border border-slate-800 rounded-2xl p-5 md:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-200 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-400" />
                  Tổng hợp học thuật tổng quan &amp; Đề mục ôn thi
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Được đồng bộ hóa trực tiếp từ bản mốc thời gian bài học bằng máy học Google Gemini 3.5.
                </p>
              </div>

              <button
                onClick={handleSummarize}
                disabled={isSummarizing || !selectedLecture}
                className="bg-slate-900 hover:bg-slate-800 text-emerald-400 border border-slate-800 px-4 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-40 flex items-center gap-1.5 cursor-pointer shadow"
              >
                {isSummarizing ? (
                  <>
                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping mr-1"></span>
                    Đang tóm tắt...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Bắt đầu thu hoạch tóm tắt
                  </>
                )}
              </button>
            </div>

            {isSummarizing && (
              <div className="p-12 text-center text-xs text-slate-400 bg-slate-950 rounded-xl border border-slate-850 flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin"></div>
                <span>Hệ thống AI đang đọc toàn bộ transcript, xếp mốc thời gian và tổng kết chi tiết bài giảng, vui lòng đợi...</span>
              </div>
            )}

            {!isSummarizing && !aiSummary && (
              <div className="p-8 text-center text-xs text-slate-400 bg-slate-950/40 rounded-xl border border-slate-850">
                Hãy click button <strong className="text-emerald-400">"Bắt đầu thu hoạch tóm tắt"</strong> bên trên để gọi mô hình Gemini phân tích chi tiết.
              </div>
            )}

            {!isSummarizing && aiSummary && (
              <div className="bg-slate-950/70 border border-slate-850 p-5 rounded-xl text-xs text-slate-300 leading-relaxed font-sans whitespace-pre-wrap select-text selection:bg-emerald-500/20">
                {renderMessageContent(aiSummary)}
              </div>
            )}
          </div>
        ) : (
          // INTERACTIVE DB SQL PANEL
          <SQLPlayground currentLectureId={selectedLecture?.id} />
        )}
      </section>

      {/* Floating toast widget */}
      {toastMessage && (
        <div className="fixed bottom-6 left-6 z-50 bg-[#0f172a] border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-slate-200 shadow-2xl flex items-center gap-2.5 animate-slide-up select-none">
          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping"></span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Help Modal Dialog overlay */}
      <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </div>
  );
}
