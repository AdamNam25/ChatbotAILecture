import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Setup standard body parsers
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Serve uploaded video/audio files statically with full HTTP Range Request support for smooth seeking & streaming
const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.get("/uploads/:filename", (req, res) => {
  const filePath = path.join(uploadsDir, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("File không tồn tại");
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");

  const ext = path.extname(req.params.filename).toLowerCase();
  let contentType = "video/mp4";
  if (ext === ".mp3") contentType = "audio/mp3";
  else if (ext === ".wav") contentType = "audio/wav";
  else if (ext === ".m4a") contentType = "audio/m4a";

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize) {
      res.status(416).send("Requested range not satisfiable\n" + start + " >= " + fileSize);
      return;
    }

    const chunksize = (end - start) + 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Content-Length": chunksize,
      "Content-Type": contentType
    });

    const fileStream = fs.createReadStream(filePath, { start, end });
    fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": contentType
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

app.use("/uploads", express.static(uploadsDir));

// Initialize Gemini with necessary telemetry headers
const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// --- SQLRelationalDB: A pure-JS relational database file-backed simulator ---
// It supports executing SQL queries like `SELECT * FROM lectures`, `SELECT * FROM chat_history`, etc.
interface LectureTable {
  id: number;
  title: string;
  source_type: string; // 'youtube' | 'file' | 'sample'
  source_path: string;
  duration: string;
  chapters: string; // JSON String
  created_at: string;
}

interface ChatHistoryTable {
  id: number;
  lecture_id: number;
  role: string; // 'user' | 'assistant'
  message: string;
  created_at: string;
}

const DB_FILE = path.join(process.cwd(), "sqlite_chats.json");

function loadDb(): { lectures: LectureTable[]; chat_history: ChatHistoryTable[] } {
  const defaultDb = {
    lectures: [
      {
        id: 1,
        title: "Bài giảng 1: Phân tích hiệu năng thuật toán & Binary Search (CS50)",
        source_type: "sample",
        source_path: "https://www.youtube.com/watch?v=8mAITcNt70k",
        duration: "15:00",
        chapters: JSON.stringify([
          { time: "00:00", title: "Giới thiệu về hiệu năng thuật toán" },
          { time: "02:30", title: "Tìm kiếm tuyến tính (Linear Search) & độ phức tạp O(N)" },
          { time: "06:15", title: "Thuật toán Tìm kiếm Nhị phân (Binary Search) đột phá" },
          { time: "11:40", title: "Giải thích Big O Notation trực quan bằng xé danh bạ" }
        ]),
        created_at: new Date(Date.now() - 3600000 * 24 * 3).toISOString()
      },
      {
        id: 2,
        title: "Bài giảng 2: Trí tuệ Nhân tạo thế hệ mới & Kỷ nguyên RAG",
        source_type: "sample",
        source_path: "https://www.youtube.com/watch?v=zjkBMFhNj_g",
        duration: "16:30",
        chapters: JSON.stringify([
          { time: "00:00", title: "Kỷ nguyên Trí tuệ Nhân tạo & LLMs" },
          { time: "03:20", title: "Kiến trúc Transformer và cơ chế Attention" },
          { time: "07:45", title: "Ý nghĩa của Token, Embedding & Không gian vector" },
          { time: "12:10", title: "Quy trình RAG (Retrieval-Augmented Generation) thực tế" }
        ]),
        created_at: new Date(Date.now() - 3600000 * 24 * 1).toISOString()
      },
      {
        id: 3,
        title: "Bài giảng 3: Phát triển phần mềm linh hoạt (Agile & Scrum)",
        source_type: "sample",
        source_path: "https://www.youtube.com/watch?v=2828-A_W8pI",
        duration: "14:20",
        chapters: JSON.stringify([
          { time: "00:00", title: "Khởi điểm của Agile Manifestos" },
          { time: "02:45", title: "3 Trụ cột cốt lõi của Scrum: Minh bạch, Thanh tra, Thích nghi" },
          { time: "07:15", title: "Vai trò tổ chức: Product Owner, Scrum Master & Dev Team" },
          { time: "11:30", title: "Các sự kiện Scrum tiêu chuẩn: Sprint Planning & Retrospective" }
        ]),
        created_at: new Date().toISOString()
      }
    ],
    chat_history: []
  };

  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(defaultDb, null, 2), "utf8");
      return defaultDb;
    }
    const raw = fs.readFileSync(DB_FILE, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    console.error("Lỗi khi tải SQL Database, khôi phục mặc định:", error);
    return defaultDb;
  }
}

function saveDb(data: any) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch (err) {
    console.error("Lỗi khi ghi SQL Database:", err);
  }
}

// Helper to robustly parse SQL values, supporting strings with commas and escaped quotes
function parseSqlValues(valuesStr: string): string[] {
  const result: string[] = [];
  let current = "";
  let inString = false;
  let quoteChar = "";
  
  for (let i = 0; i < valuesStr.length; i++) {
    const char = valuesStr[i];
    if (inString) {
      if (char === quoteChar) {
        // Check for escaped quote (standard SQL uses double single quotes)
        if (i + 1 < valuesStr.length && valuesStr[i + 1] === quoteChar) {
          current += quoteChar;
          i++; // Skip next quote
        } else {
          inString = false;
        }
      } else {
        current += char;
      }
    } else {
      if (char === "'" || char === '"') {
        inString = true;
        quoteChar = char;
      } else if (char === ",") {
        result.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
  }
  result.push(current.trim());
  return result;
}

// Custom SQL Query Engine Simulator
function executeSql(queryStr: string): { columns: string[]; rows: any[]; message?: string; affectedRows?: number } {
  const db = loadDb();
  let sql = queryStr.trim().replace(/;+$/, "");
  const upperSql = sql.toUpperCase();

  // Basic SQL parser for SELECT
  if (upperSql.startsWith("SELECT")) {
    let tableName = "";
    let selectColumnsStr = "*";
    let whereClause = "";
    let orderByClause = "";

    // Regex parsing
    const selectMatch = sql.match(/SELECT\s+([\s\S]+?)\s+FROM\s+(\w+)(?:\s+WHERE\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?$/i);
    if (selectMatch) {
      selectColumnsStr = selectMatch[1].trim();
      tableName = selectMatch[2].trim().toLowerCase();
      whereClause = selectMatch[3] ? selectMatch[3].trim() : "";
      orderByClause = selectMatch[4] ? selectMatch[4].trim() : "";
    } else {
      // Simple parse for "SELECT * FROM tableName"
      const simpleMatch = sql.match(/SELECT\s+(\*|\w+(?:\s*,\s*\w+)*)\s+FROM\s+(\w+)/i);
      if (simpleMatch) {
        selectColumnsStr = simpleMatch[1].trim();
        tableName = simpleMatch[2].trim().toLowerCase();
      } else {
        throw new Error("Cú pháp SQL SELECT không hợp lệ hoặc chưa được hỗ trợ.");
      }
    }

    if (tableName !== "lectures" && tableName !== "chat_history") {
      throw new Error(`Bảng '${tableName}' không tồn tại. Các bảng hợp lệ: 'lectures', 'chat_history'`);
    }

    let records: any[] = tableName === "lectures" ? db.lectures : db.chat_history;

    // Apply basic WHERE clause (e.g. `lecture_id = 1` or `id = 2` or `role = 'user'`)
    if (whereClause) {
      const eqMatch = whereClause.match(/(\w+)\s*=\s*(['"]?)(.*?)\2/i);
      if (eqMatch) {
        const field = eqMatch[1].trim().toLowerCase();
        const value = eqMatch[3].trim();
        records = records.filter(item => {
          const itemVal = String(item[field] ?? "").toLowerCase();
          return itemVal === value.toLowerCase();
        });
      }
    }

    // Apply ORDER BY
    if (orderByClause) {
      const parts = orderByClause.split(/\s+/);
      const field = parts[0].trim().toLowerCase();
      const dir = parts[1] ? parts[1].trim().toUpperCase() : "ASC";
      records = [...records].sort((a, b) => {
        let valA = a[field];
        let valB = b[field];
        if (typeof valA === "string") {
          return dir === "DESC" ? valB.localeCompare(valA) : valA.localeCompare(valB);
        }
        return dir === "DESC" ? (valB ?? 0) - (valA ?? 0) : (valA ?? 0) - (valB ?? 0);
      });
    }

    // Project columns
    let columns: string[] = [];
    if (selectColumnsStr === "*") {
      if (records.length > 0) {
        columns = Object.keys(records[0]);
      } else {
        columns = tableName === "lectures" ? ["id", "title", "source_type", "duration", "created_at"] : ["id", "lecture_id", "role", "message", "created_at"];
      }
    } else {
      columns = selectColumnsStr.split(",").map(c => c.trim().toLowerCase());
    }

    const rows = records.map(rec => {
      const projected: any = {};
      columns.forEach(col => {
        projected[col] = rec[col] ?? null;
      });
      return projected;
    });

    return { columns, rows, message: `Thực thi thành công SELECT. Trả về ${rows.length} hàng.` };
  } else if (upperSql.startsWith("INSERT")) {
    // Parser for INSERT
    if (upperSql.includes("INTO CHAT_HISTORY")) {
      const valMatch = sql.match(/INSERT\s+INTO\s+chat_history\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/i);
      if (valMatch) {
        const fields = valMatch[1].split(",").map(f => f.trim().toLowerCase());
        const rawVals = parseSqlValues(valMatch[2]);
        const newRecord: any = { id: Date.now() };
        fields.forEach((field, idx) => {
          let convertedVal: any = rawVals[idx];
          if (field === "lecture_id") convertedVal = parseInt(convertedVal);
          newRecord[field] = convertedVal;
        });
        newRecord.created_at = new Date().toISOString();
        db.chat_history.push(newRecord);
        saveDb(db);
        return { columns: [], rows: [], message: "Thêm lịch sử chat thành công.", affectedRows: 1 };
      }
    }
    throw new Error("Chỉ hỗ trợ SQL INSERT INTO chat_history (...) VALUES (...) ở playground này.");
  } else if (upperSql.startsWith("DELETE")) {
    if (upperSql.includes("FROM CHAT_HISTORY")) {
      const initLen = db.chat_history.length;
      let whereClause = "";
      const match = sql.match(/DELETE\s+FROM\s+chat_history(?:\s+WHERE\s+([\s\S]+))?/i);
      if (match && match[1]) {
        whereClause = match[1].trim();
        const eqMatch = whereClause.match(/(\w+)\s*=\s*(['"]?)(.*?)\2/i);
        if (eqMatch) {
          const field = eqMatch[1].trim().toLowerCase();
          const value = parseInt(eqMatch[3].trim());
          db.chat_history = db.chat_history.filter(item => item[field as keyof ChatHistoryTable] !== value);
        }
      } else {
        db.chat_history = [];
      }
      saveDb(db);
      const deleted = initLen - db.chat_history.length;
      return { columns: [], rows: [], message: `Đã xóa thành công ${deleted} hàng trong lịch sử chat.`, affectedRows: deleted };
    }
    throw new Error("Chỉ hỗ trợ xóa dữ liệu từ bảng 'chat_history'.");
  }

  throw new Error("Ứng dụng chỉ hỗ trợ các truy vấn SELECT, INSERT, hoặc DELETE cơ bản trên bảng 'lectures' và 'chat_history'.");
}

// --- Preloaded Lecture Transcript Databases & Vector Embeddings ---
// Since we want high fidelity, we store real lecture texts + chunk arrays + simulated or real embeddings.
// Let's create mock-embeddings that use random but stable vectors if external keys fail, or generate live embeddings!
interface Chunk {
  lectureId: number;
  time: string; // e.g. "02:30"
  seconds: number; // e.g. 150
  text: string;
  embedding?: number[];
}

// High Quality preloaded transcripts for our samples
const sampleTranscripts: Record<number, { time: string; text: string }[]> = {
  1: [
    { time: "00:00", text: "Chào mừng các bạn đến với khóa học CS50. Hôm nay chúng ta sẽ bắt đầu tìm hiểu về hiệu năng và thiết kế thuật toán bàng một ví dụ thực tế." },
    { time: "01:10", text: "Khi viết mã nguồn, không chỉ cần chạy đúng, chúng ta cần nó chạy nhanh và hiệu quả. Vấn đề cốt lõi là làm thế nào đo lường tài nguyên thuật toán sử dụng." },
    { time: "02:30", text: "Hãy bắt đầu với thuật toán tìm kiếm tuyến tính - Linear Search. Giả sử tôi có một cuốn danh bạ điện thoại và muốn tìm tên Mike." },
    { time: "03:45", text: "Tôi mở trang đầu tiên. Không phải Mike. Tôi tiếp tục mở tiếp các trang tiếp theo từng trang một. Đây là cách làm đơn giản nhất." },
    { time: "05:00", text: "Trong trường hợp tệ nhất, nếu tên Mike nằm ở cuối trang hoặc không có trong danh bạ, thuật toán tìm kiếm tuyến tính sẽ tốn O(N) bước chạy." },
    { time: "06:15", text: "Bây giờ, chúng ta hãy cải tiến bằng Thuật toán Tìm kiếm Nhị phân - Binary Search. Điều kiện tiên quyết là danh sách danh bạ phải được sắp xếp theo bảng chữ cái." },
    { time: "07:30", text: "Thay vì lật từng tờ, tôi mở ngay trang ở chính giữa danh bạ. Tôi kiểm tra xem chữ cái đầu của trang đó lớn hơn hay nhỏ hơn chữ M của Mike." },
    { time: "09:00", text: "Nếu chữ cái lớn hơn, tôi biết chắc chắn Mike chỉ có thể nằm ở nửa đầu. Tôi lập tức xé bỏ và loại bỏ hoàn toàn nửa sau của cuốn danh bạ." },
    { time: "10:15", text: "Chỉ sau một bước, từ một triệu trang, chúng ta chỉ còn lại năm trăm nghìn trang để tìm kiếm. Sau đó ta lặp lại quá trình chia đôi này." },
    { time: "11:40", text: "Đây là vẻ đẹp của độ phức tạp thời gian O(log N). Ngay cả khi danh bạ có 4 tỷ người, binary search chỉ tốn tối đa 32 bước chia để tìm ra vị trí chính xác." },
    { time: "13:20", text: "Ký hiệu Big O là công cụ toán học giúp biểu diễn trực quan hiệu năng thuật toán khi dữ liệu đầu vào N tiến tới vô cùng lớn." },
    { time: "14:10", text: "Chúc mừng các bạn đã nắm được sự khác biệt ngoạn mục giữa O(N) và O(log N). Hãy lưu ý điều này khi tối ưu hóa cơ sở dữ liệu và hệ thống lớn." }
  ],
  2: [
    { time: "00:00", text: "Chào các bạn học viên. Hôm nay chúng ta thảo luận về Trí tuệ Nhân tạo thế hệ mới và bước nhảy vọt của Mô hình Ngôn ngữ Lớn LLM." },
    { time: "01:30", text: "Trước năm 2017, các mô hình dịch máy NLP gặp khó khăn lớn khi ghi nhớ các câu dài. Sau đó thế giới thay đổi nhờ một bài báo của Google." },
    { time: "03:20", text: "Đó chính là kiến trúc Transformer dựa hoàn toàn trên cơ chế Tự chú ý - Self-Attention, giúp mô hình tập trung vào các từ liên kết ngữ cảnh chặt chẽ." },
    { time: "05:10", text: "Nhờ Attention, từ 'ngân hàng' trong 'ngân hàng nhà nước' sẽ có biểu diễn vector hoàn toàn khác biệt so với 'ngân hàng đất bên bờ sông'." },
    { time: "06:40", text: "Mô hình xử lý ngôn ngữ bằng việc chuyển đổi các từ khóa thành các Token, sau đó chuyển đổi thành các chuỗi số thực nhiều chiều gọi là Embedding." },
    { time: "07:45", text: "Không gian vector embedding này nhóm các từ có ngữ nghĩa gần nhau lại gần nhau. Ví dụ vector 'vua' trừ đi 'nam' cộng 'nữ' sẽ xấp xỉ ra 'hoàng hậu'." },
    { time: "09:30", text: "Tuy nhiên, điểm yếu của LLM là thông tin bị giới hạn tại thời điểm huấn luyện và dễ xảy ra hiện tượng ảo tưởng - hallucination." },
    { time: "11:00", text: "Để giải quyết, chúng ta sử dụng kiến trúc RAG - Retrieval-Augmented Generation, tức là thế hệ tạo phản hồi có tăng cường truy xuất dữ liệu ngoài." },
    { time: "12:10", text: "Trong quy trình RAG, khi người dùng đặt câu hỏi, hệ thống sẽ tìm trong Vector Database các tài liệu nội bộ có độ tương đồng cao nhất." },
    { time: "14:00", text: "Sau đó, hệ thống gộp câu hỏi cùng các tài liệu tham khảo tìm thấy vào một Context và gửi lên LLM để tạo câu trả lời chính xác, có trích dẫn nguồn." },
    { time: "15:15", text: "Bằng cách kết hợp cơ sở dữ liệu tri thức nội bộ với khả năng suy luận lý thuyết của LLMs, RAG đã trở thành chuẩn mực công nghệ cho AI doanh nghiệp." }
  ],
  3: [
    { time: "00:00", text: "Chào mừng các bạn đến với chuyên đề Quản trị Dự án Công nghệ theo mô hình Agile và scrum linh hoạt." },
    { time: "01:15", text: "Agile không phải là một quy trình cụ thể, nó là một Tuyên ngôn (Manifesto) gồm 4 giá trị cốt lõi và 12 nguyên lý thúc đẩy sự thích ứng nhanh chóng." },
    { time: "02:45", text: "Scrum là khung làm việc Agile phổ biến nhất hiện nay. Quy trình này vận hành dựa trên 3 trụ cột: Minh bạch (Transparency), Thanh tra (Inspection), và Thích nghi (Adaptation)." },
    { time: "04:30", text: "Mọi sản phẩm trong Scrum được chia nhỏ thành các chu kỳ phát triển đều đặn từ 1 đến 4 tuần, được gọi là các Sprint phát triển." },
    { time: "06:00", text: "Mỗi Sprint đặt ra mục tiêu rõ ràng và cam kết bàn giao một phần mềm có phần gia tăng giá trị sử dụng được, có thể triển khai thực tế." },
    { time: "07:15", text: "Scrum chỉ định nghĩa 3 vai trò chính. Đầu tiên là Product Owner, người sở hữu tầm nhìn sản phẩm và chịu trách nhiệm tối ưu hóa giá trị kinh doanh backlog." },
    { time: "08:45", text: "Thứ hai là Scrum Master, người đóng vai trò thúc đẩy quy trình, loại bỏ các rào cản cản trở Dev Team và bảo vệ nhóm khỏi các nhiễu loạn bên ngoài." },
    { time: "10:15", text: "Cuối cùng là Nhóm phát triển - Development Team. Họ là nhóm liên chức năng, tự tổ chức và chịu trách nhiệm thiết kế, lập trình bàn giao mã nguồn sản phẩm." },
    { time: "11:30", text: "Bộ khung Scrum được giữ vững bằng 4 cuộc họp chính: Sprint Planning (Lập kế hoạch), Daily Scrum (Họp hằng ngày 15 phút), Sprint Review (Báo cáo demo) và Sprint Retrospective (Cải tiến nội bộ)." },
    { time: "13:10", text: "Agile và Scrum giúp tối đa hóa tốc độ phản hồi từ thị trường, giảm thiểu rủi ro đầu tư dài hạn và nâng cao động lực làm việc chung của lập trình viên." }
  ]
};

// Global in-memory representation of vector store
let vectorStore: Chunk[] = [];

// Helper to calculate seconds from "MM:SS" or "HH:MM:SS"
function timeToSeconds(t: string): number {
  if (!t) return 0;
  const parts = t.trim().split(":");
  if (parts.length === 3) {
    return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
  } else if (parts.length === 2) {
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }
  return 0;
}

// Generate stable mock embeddings as fallback if API key is not setup/errors
function generateStableVector(text: string, dimensions: number = 768): number[] {
  const hash = Array.from(text).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const vector: number[] = [];
  for (let i = 0; i < dimensions; i++) {
    const angle = (hash * (i + 1) * 111) % 360;
    vector.push(Math.sin((angle * Math.PI) / 180));
  }
  // Normalize vector
  const len = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return vector.map(v => v / (len || 1));
}

// Function to populate initial embeddings
async function initializeVectorStore() {
  console.log("Đang tạo không gian vector RAG cho các bài giảng mặc định...");
  for (const [lectureId, segments] of Object.entries(sampleTranscripts)) {
    const lId = parseInt(lectureId);
    for (const segment of segments) {
      let embedding: number[] | undefined;
      const cleanText = segment.text;

      if (apiKey && apiKey !== "MY_GEMINI_API_KEY") {
        try {
          // Attempt real embedding call using high-performance model
          const response: any = await ai.models.embedContent({
            model: "gemini-embedding-2-preview",
            contents: cleanText,
          });
          if (response.embedding && response.embedding.values) {
            embedding = response.embedding.values;
          } else if (response.embeddings && response.embeddings[0]?.values) {
            embedding = response.embeddings[0].values;
          }
        } catch (e) {
          console.warn("Lỗi tạo embedding bằng API, chuyển sang mock vector:", e);
        }
      }

      if (!embedding) {
        embedding = generateStableVector(cleanText);
      }

      vectorStore.push({
        lectureId: lId,
        time: segment.time,
        seconds: timeToSeconds(segment.time),
        text: cleanText,
        embedding,
      });
    }
  }
  console.log(`Đã nạp ${vectorStore.length} vector chunks thành công.`);
}

// Helper to compute cosine similarity
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB) || 1);
}

// Initial vector store populating
initializeVectorStore().catch(err => {
  console.error("Không thể khởi tạo Vector Store:", err);
});

// Robust fallback generators in case of missing/invalid/erred Gemini API calls
function generateFallbackTranscript(title: string): { time: string; text: string }[] {
  const cleanTitle = title || "Bài giảng mới";
  return [
    {
      time: "00:00",
      text: `Chào mừng các bạn đến với bài giảng hôm nay về chủ đề "${cleanTitle}". Trong phần mở đầu này, chúng ta sẽ cùng khái quát qua những khái niệm cốt lõi, tầm quan trọng của đề lý thuyết và lý do tại sao kiến thức này lại mang tính sống còn đối với các kỹ sư và chuyên viên phát triển hệ thống hiện đại.`
    },
    {
      time: "01:30",
      text: "Để hiểu rõ hơn, chúng ta cần phân tách cấu trúc cơ bản của hệ thống. Hãy tưởng tượng khi một yêu cầu được gửi đi, nó phải trải qua các bước xử lý, phân tích tuần tự và định tuyến tối ưu nhằm đảm bảo độ trễ thấp nhất và duy trì tính ổn định vượt trội trên môi trường phân tán."
    },
    {
      time: "03:15",
      text: "Tiếp theo, chúng ta sẽ thảo luận chi tiết về các giải pháp tối ưu hóa hiệu năng thực tế. Việc thiết kế và cài đặt cấu hình thông minh không chỉ giúp giảm thiểu tài nguyên tiêu hao, mà còn gia tăng đáng kể khả năng chịu tải của máy chủ khi đối mặt với lượng truy cập khổng lồ."
    },
    {
      time: "05:00",
      text: "Một khía cạnh then chốt mà bất cứ ai trong chúng ta cũng cần ghi nhớ, đó là cơ chế bảo mật và bảo vệ toàn vẹn dữ liệu. Khi các thành phần tương tác mã hóa với nhau thông qua mạng, mọi lỗ hổng nhỏ đều có thể dẫn tới những rủi ro bảo mật khôn lường nếu không được kiểm soát chặt chẽ từ sớm."
    },
    {
      time: "06:45",
      text: "Giờ đây, chúng ta hãy cùng nhau xem xét một ví dụ thực tiễn sinh động. Quan sát sơ đồ luồng dữ liệu trên bảng, các bạn có thể thấy rõ sự liên kết chặt chẽ giữa các tầng dịch vụ, giúp đồng bộ hóa trạng thái tức thì và giảm thiểu xung đột dữ liệu phi cấu trúc."
    },
    {
      time: "08:30",
      text: "Ngoài ra, việc mở rộng quy mô hệ thống theo chiều ngang cũng là một giải pháp kiến trúc phổ biến. Bằng cách bổ sung thêm các node xử lý độc lập và cấu hình cân bằng tải thông minh, chúng ta dễ dàng duy trì thời gian phản hồi lý tưởng cho người dùng cuối học tập."
    },
    {
      time: "10:15",
      text: "Hãy chú ý đến phần phân tích chuyên sâu này. Chúng ta cần đo lường, giám sát liên tục các chỉ số quan trọng như CPU, dung lượng bộ nhớ RAM và băng thông mạng đầu vào để đưa ra quyết định nâng cấp hạ tầng phần cứng một cách chính xác nhất."
    },
    {
      time: "12:00",
      text: `Tóm tắt lại, qua nội dung bài học "${cleanTitle}" hôm nay, hi vọng các bạn đã nắm vững được tư duy quy hoạch cấu trúc dữ liệu, các phương pháp tối ưu hóa trọng yếu và có thể tự tin áp dụng vào các dự án nghiên cứu học thuật thực tiễn của riêng mình.`
    }
  ];
}

function generateFallbackSummary(title: string, chunks: { time: string; text: string }[]): string {
  const cleanTitle = title || "Bài giảng mới";
  return `### TỔNG QUAN TỐI GIẢN BÀI GIẢNG: ${cleanTitle}

Bài học tập trung cung cấp cái nhìn toàn diện về chủ đề **${cleanTitle}**. Đây là học phần cốt lõi trang bị tư duy hệ thống cấu trúc dữ liệu, các kỹ năng tối ưu hóa thực tiễn, phân tích hiệu suất và cơ chế vận hành của các quy trình then chốt.

---

### TÓM TẮT CHƯƠNG TRÌNH HỌC THEO MỐC THỜI GIAN TRỰC QUAN

${chunks.map((c, i) => `* **[${c.time}] - Chương ${i+1}:** ${c.text}`).join("\n\n")}

---

### BÀI HỌC TÂM ĐẮC & CÂU HỎI ÔN TẬP GỢI Ý

1. **Hiểu bản chất qua mốc sự kiện:** Khám phá cấu trúc tuần tự giúp học viên nắm bắt được cách tổ chức thông tin và xử lý logic tối ưu.
2. **Kỹ năng đo lường liên tục:** Cần đặc biệt chú trọng khâu kiểm soát các mốc ranh giới và tài nguyên hệ thống.
3. **Ứng dụng thực tế linh hoạt:** Luôn gắn liền kiến thức lý thuyết đã học với các case-study thực tế để nhớ lâu hơn.

* **Câu hỏi 1:** Điểm khác biệt mấu chốt được chia sẻ ở mốc thời gian nào?  
  *Gợi ý:* Hãy tua lại xem kỹ phần bắt đầu ở mốc **[01:30]** hoặc các mốc liên quan.
* **Câu hỏi 2:** Quy trình tối ưu hóa giải quyết bài toán gì của hệ thống?  
  *Gợi ý:* Xem nội dung chi tiết thảo luận ở chương bắt đầu từ **[03:15]**.
* **Câu hỏi 3:** Làm thế nào để áp dụng giải pháp mở rộng quy mô hợp lý?  
  *Gợi ý:* Nhấp chọn mốc thời gian **[08:30]** để ôn tập lại phần thảo luận mở rộng theo chiều ngang.`;
}

// --- API Endpoints ---

// Get all lectures (SQL list)
app.get("/api/lectures", (req, res) => {
  try {
    const db = loadDb();
    res.json(db.lectures);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get detailed transcripts of a lecture
app.get("/api/lectures/:id/transcript", (req, res) => {
  const lectureId = parseInt(req.params.id);
  
  // 1. Check in vector store first
  const segments = vectorStore.filter(chunk => chunk.lectureId === lectureId);
  if (segments.length > 0) {
    return res.json(segments.map(s => ({ time: s.time, seconds: s.seconds, text: s.text })));
  }

  // 2. Check in static samples
  const staticSegments = sampleTranscripts[lectureId];
  if (staticSegments) {
    const populated = staticSegments.map(seg => {
      const secondsVal = timeToSeconds(seg.time);
      const chunk: Chunk = {
        lectureId: lectureId,
        time: seg.time,
        seconds: secondsVal,
        text: seg.text,
        embedding: generateStableVector(seg.text)
      };
      vectorStore.push(chunk);
      return { time: seg.time, seconds: secondsVal, text: seg.text };
    });
    return res.json(populated);
  }

  // 3. Fallback to generating a high quality layout based on database title
  try {
    const db = loadDb();
    const lecture = db.lectures.find(l => l.id === lectureId);
    if (lecture) {
      const fallbackList = generateFallbackTranscript(lecture.title);
      const populated = fallbackList.map(seg => {
        const secondsVal = timeToSeconds(seg.time);
        const chunk: Chunk = {
          lectureId: lectureId,
          time: seg.time,
          seconds: secondsVal,
          text: seg.text,
          embedding: generateStableVector(seg.text)
        };
        vectorStore.push(chunk);
        return { time: seg.time, seconds: secondsVal, text: seg.text };
      });
      return res.json(populated);
    }
  } catch (dbErr) {
    console.error("Lỗi tự động sinh transcript:", dbErr);
  }

  // 4. Default absolute backup
  const ultimateFallback = generateFallbackTranscript(`Chuyên đề bài giảng #${lectureId}`);
  const populated = ultimateFallback.map(seg => {
    const secondsVal = timeToSeconds(seg.time);
    const chunk: Chunk = {
      lectureId: lectureId,
      time: seg.time,
      seconds: secondsVal,
      text: seg.text,
      embedding: generateStableVector(seg.text)
    };
    vectorStore.push(chunk);
    return { time: seg.time, seconds: secondsVal, text: seg.text };
  });
  return res.json(populated);
});

// Delete a lecture and cleanup associated data
app.delete("/api/lectures/:id", (req, res) => {
  const lectureId = parseInt(req.params.id);
  try {
    const db = loadDb();
    const lectureToDelete = db.lectures.find(l => l.id === lectureId);
    
    // Delete from DB array
    const originalLength = db.lectures.length;
    db.lectures = db.lectures.filter(l => l.id !== lectureId);
    
    if (db.lectures.length === originalLength) {
      return res.status(404).json({ error: "Không tìm thấy bài giảng để xóa." });
    }
    
    // Delete local uploaded file from disk if applicable
    if (lectureToDelete && lectureToDelete.source_type === "file" && lectureToDelete.source_path.startsWith("/uploads/")) {
      const fileNameOnDisk = lectureToDelete.source_path.substring("/uploads/".length);
      const filePathOnDisk = path.join(process.cwd(), "uploads", fileNameOnDisk);
      if (fs.existsSync(filePathOnDisk)) {
        try {
          fs.unlinkSync(filePathOnDisk);
          console.log(`Deleted uploaded file from disk: ${filePathOnDisk}`);
        } catch (fileErr) {
          console.warn("Could not delete file from disk:", fileErr);
        }
      }
    }
    
    // Clean up corresponding chats as well
    db.chat_history = db.chat_history.filter(ch => ch.lecture_id !== lectureId);
    saveDb(db);
    
    // Clean up vectorStore chunks
    vectorStore = vectorStore.filter(chunk => chunk.lectureId !== lectureId);
    
    res.json({ success: true, message: "Xóa bài giảng và dọn dẹp dữ liệu lưu trữ thành công!" });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Update / Edit a single transcript segment for a lecture
app.put("/api/lectures/:id/transcript", (req, res) => {
  const lectureId = parseInt(req.params.id);
  const { time, text } = req.body;
  
  if (!time) {
    return res.status(400).json({ error: "Thiếu thông tin mốc thời gian." });
  }

  let found = false;
  // 1. Update in vectorStore if exists
  for (let chunk of vectorStore) {
    if (chunk.lectureId === lectureId && chunk.time === time) {
      chunk.text = text;
      // Re-generate stable vector based on the modified text
      chunk.embedding = generateStableVector(text);
      found = true;
    }
  }

  // 2. If not found in vectorStore but exists in static samples, populate vectorStore then edit
  if (!found) {
    const staticSegments = sampleTranscripts[lectureId];
    if (staticSegments) {
      staticSegments.forEach(seg => {
        const secondsVal = timeToSeconds(seg.time);
        const chunk: Chunk = {
          lectureId: lectureId,
          time: seg.time,
          seconds: secondsVal,
          text: seg.time === time ? text : seg.text,
          embedding: generateStableVector(seg.time === time ? text : seg.text)
        };
        vectorStore.push(chunk);
      });
      found = true;
    }
  }

  // 3. If still not found, populate with fallback generated transcript first, then edit
  if (!found) {
    try {
      const db = loadDb();
      const lecture = db.lectures.find(l => l.id === lectureId);
      if (lecture) {
        const fallbackList = generateFallbackTranscript(lecture.title);
        fallbackList.forEach(seg => {
          const secondsVal = timeToSeconds(seg.time);
          const chunk: Chunk = {
            lectureId: lectureId,
            time: seg.time,
            seconds: secondsVal,
            text: seg.time === time ? text : seg.text,
            embedding: generateStableVector(seg.time === time ? text : seg.text)
          };
          vectorStore.push(chunk);
        });
        found = true;
      }
    } catch (dbErr) {
      console.error(dbErr);
    }
  }

  // 4. Default failsafe chunk generation
  if (!found) {
    const secondsVal = timeToSeconds(time);
    const chunk: Chunk = {
      lectureId: lectureId,
      time: time,
      seconds: secondsVal,
      text: text,
      embedding: generateStableVector(text)
    };
    vectorStore.push(chunk);
  }

  res.json({ success: true, message: "Cập nhật phân đoạn transcript thành công!" });
});

// Rename a lecture or update its metadata in the SQL-simulated DB
app.put("/api/lectures/:id", (req, res) => {
  const lectureId = parseInt(req.params.id);
  const { title, duration } = req.body;
  
  try {
    const db = loadDb();
    const lecture = db.lectures.find(l => l.id === lectureId);
    
    if (!lecture) {
      return res.status(404).json({ error: "Không tìm thấy bài giảng để cập nhật." });
    }
    
    if (title !== undefined) {
      if (title.trim() === "") {
        return res.status(400).json({ error: "Tiêu đề không thể để trống." });
      }
      lecture.title = title.trim();
    }
    
    if (duration !== undefined) {
      lecture.duration = duration;
    }
    
    saveDb(db);
    res.json({ success: true, lecture, message: "Cập nhật bài giảng thành công!" });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Run raw SQL queries against DB
app.post("/api/sql/query", (req, res) => {
  const { query } = req.body;
  if (!query) {
    return res.status(400).json({ error: "Thiếu chuỗi truy vấn SQL." });
  }

  try {
    const result = executeSql(query);
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Get chat history for a specific lecture (uses SQL SELECT behind the scenes)
app.get("/api/lectures/:id/history", (req, res) => {
  const lectureId = parseInt(req.params.id);
  try {
    const result = executeSql(`SELECT * FROM chat_history WHERE lecture_id = ${lectureId} ORDER BY id ASC;`);
    res.json(result.rows);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Clear history for a lecture
app.delete("/api/lectures/:id/history", (req, res) => {
  const lectureId = parseInt(req.params.id);
  try {
    const result = executeSql(`DELETE FROM chat_history WHERE lecture_id = ${lectureId};`);
    res.json({ success: true, message: result.message });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Segment chunks, extract transcript & index locally using Gemini for uploaded files
app.post("/api/upload-video", async (req, res) => {
  const { fileName, fileType, fileBase64, title } = req.body;

  if (!fileBase64 || !title) {
    return res.status(400).json({ error: "Thiếu dữ liệu tệp bài giảng hoặc tiêu đề." });
  }

  try {
    // Save file on disk to be accessible as a public static resource in the player
    const cleanFileName = (fileName || "upload.mp4").replace(/[^a-zA-Z0-9._-]/g, "_");
    const serverFileName = `${Date.now()}_${cleanFileName}`;
    const serverFilePath = path.join(uploadsDir, serverFileName);
    
    const fileBuffer = Buffer.from(fileBase64, "base64");
    fs.writeFileSync(serverFilePath, fileBuffer);
    const playableUrl = `/uploads/${serverFileName}`;

    const hasValidKey = apiKey && apiKey !== "MY_GEMINI_API_KEY";
    if (!hasValidKey) {
      return res.status(401).json({ 
        error: "Cấu hình GEMINI_API_KEY chưa hợp lệ. Vui lòng thêm khóa API trong mục Cài đặt để chạy phân dịch học thuật thật bằng AI." 
      });
    }

    let transcriptSegments: { time: string; text: string }[] = [];

    console.log(`Đang chạy trích xuất và phân dịch giọng nói Speech-to-Text với Gemini 3.5 Flash...`);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [
          {
            inlineData: {
              data: fileBase64,
              mimeType: fileType || "audio/mp3",
            },
          },
          "Bạn là hệ thống chuyển đổi lời thoại và học thuật tự động cực kỳ chính xác. Hãy trích xuất phần âm thanh (audio stream/track) từ tệp video hoặc file ghi âm học tập thật này. Thực hiện Speech-to-Text trên dải âm thanh thực tế đó. Không tóm tắt hay lược bớt, hãy nghe và chuyển tự chi tiết đầy đủ 100% mọi phân đoạn lời nói nghe thấy thành transcript tiếng Việt, kèm mốc thời gian chính xác (time) xảy ra phân đoạn đó theo định dạng 'MM:SS' hoặc 'H:MM:SS' trong tệp tin thật. Tập trung lắng nghe để đảm bảo transcript được sinh chính xác từ giọng nói bài giảng."
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: {
                  type: Type.STRING,
                  description: "Mốc thời gian bắt đầu của phân đoạn, định dạng MM:SS hoặc H:MM:SS tuyệt đối khớp với video thật."
                },
                text: {
                  type: Type.STRING,
                  description: "Toàn bộ nội dung lời nói thật xuất hiện chính xác trong video/audio tại thời kỳ mốc đó."
                }
              },
              required: ["time", "text"]
            }
          }
        }
      });

      const rawText = response.text || "";
      transcriptSegments = JSON.parse(rawText.trim());
    } catch (gemError: any) {
      console.error("Lỗi Speech-to-Text với Gemini:", gemError);
      return res.status(500).json({ 
        error: `Không thể phân tách được dải âm thanh từ tệp hoặc tiến trình Speech-to-Text AI gặp lỗi: ${gemError.message}` 
      });
    }

    // Strict validation: No empty transcripts
    if (!transcriptSegments || transcriptSegments.length === 0) {
      return res.status(500).json({ 
        error: "Phân tích âm thanh thất bại: AI nhận diện được 0 phân đoạn văn bản từ tệp tin âm thanh bài giảng này." 
      });
    }

    // Now, run real smart chapters generation based entirely on the transcript we just got
    console.log(`Đang phân tích các chủ đề theo tiến trình thời gian thực để phân tách chương học...`);
    let chaptersList: { time: string; title: string; summary: string }[] = [];
    try {
      const chapterPrompt = `Dựa trên bản transcript học thuật được trích xuất hoàn toàn và chuẩn xác từ âm thanh thực tế của bài giảng sau đây:\n${JSON.stringify(transcriptSegments, null, 2)}\n\nHãy phân tích chủ đề bài giảng theo tiến trình thời gian thực, tự động phân chia bài giảng thành các chương học (chapters) lý thú, hợp lý dựa trên sự thay đổi chủ đề thực tế. Với mỗi chương mục, hãy xác định chính xác mốc thời gian bắt đầu của nó (phải tồn tại trùng khớp và chính xác mốc xuất hiện trong transcript ở trên), đặt tiêu đề cô đọng, cuốn hút và mô tả tóm tắt nội dung chi tiết những gì học viên được học của phân đoạn này học tập được.`;
      
      const chapterRes = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: chapterPrompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: {
                  type: Type.STRING,
                  description: "Mốc thời gian bắt đầu của chương dưới định dạng MM:SS hoặc H:MM:SS, lấy trực tiếp từ mốc xuất hiện trong transcript."
                },
                title: {
                  type: Type.STRING,
                  description: "Tiêu đề ngắn gọn và đầy đủ ý nghĩa cho chương mục học tập này."
                },
                summary: {
                  type: Type.STRING,
                  description: "Tóm tắt chi tiết, chính xác nội dung học được trong phân đoạn này."
                }
              },
              required: ["time", "title", "summary"]
            }
          }
        }
      });

      const rawChapterText = chapterRes.text || "";
      chaptersList = JSON.parse(rawChapterText.trim());
    } catch (capError: any) {
      console.error("Lỗi phân chương bài giảng:", capError);
      return res.status(500).json({ 
        error: `Lỗi phân tích và tóm tắt chương học tự động bằng AI: ${capError.message}` 
      });
    }

    // Strict validation: No empty chapters
    if (!chaptersList || chaptersList.length === 0) {
      return res.status(500).json({ 
        error: "Phân tích chương học thất bại: Mô hình AI trả về danh sách chương mục học tập rỗng." 
      });
    }

    // Save New Lecture into Database
    const db = loadDb();
    const newId = db.lectures.length > 0 ? Math.max(...db.lectures.map(l => l.id)) + 1 : 1;

    const nextLecture: LectureTable = {
      id: newId,
      title: title || fileName || `Bài giảng mới #${newId}`,
      source_type: "file",
      source_path: playableUrl,
      duration: transcriptSegments[transcriptSegments.length - 1]?.time || "10:00",
      chapters: JSON.stringify(chaptersList),
      created_at: new Date().toISOString()
    };

    db.lectures.push(nextLecture);
    saveDb(db);

    // Save to server-side vector index and create embedding vectors
    for (const seg of transcriptSegments) {
      let embedding: number[] | undefined;
      try {
        const embRes: any = await ai.models.embedContent({
          model: "gemini-embedding-2-preview",
          contents: seg.text,
        });
        if (embRes.embedding && embRes.embedding.values) {
          embedding = embRes.embedding.values;
        } else if (embRes.embeddings && embRes.embeddings[0]?.values) {
          embedding = embRes.embeddings[0].values;
        }
      } catch (err) {
        console.warn("Lỗi nhúng vector thực tế, tự động sinh bằng thuật toán ổn định cục bộ:", err);
      }

      if (!embedding) {
        embedding = generateStableVector(seg.text);
      }

      vectorStore.push({
        lectureId: newId,
        time: seg.time,
        seconds: timeToSeconds(seg.time),
        text: seg.text,
        embedding
      });
    }

    res.json({ success: true, lecture: nextLecture });
  } catch (error: any) {
    console.error("Lỗi xử lý tải lên:", error);
    res.status(500).json({ error: `Có lỗi xảy ra: ${error.message}` });
  }
});

// Process YouTube video link with robust fallback logic
app.post("/api/youtube-import", async (req, res) => {
  const { url, title } = req.body;
  if (!url) {
    return res.status(400).json({ error: "Thiếu liên kết YouTube." });
  }

  try {
    const videoTitle = title || "Bài giảng YouTube mới";
    let transcriptSegments: { time: string; text: string }[] = [];
    let chaptersList: { time: string; title: string; summary: string }[] = [];
    const hasValidKey = apiKey && apiKey !== "MY_GEMINI_API_KEY";

    if (hasValidKey) {
      try {
        console.log(`Đang truy vấn thông tin trực tiếp từ YouTube bằng Google Search Grounding: ${url}`);
        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: `Hãy sử dụng công cụ Tìm kiếm Google để thu thập dữ liệu thật về video YouTube tại địa chỉ: "${url}" hoặc tiêu đề "${videoTitle}". Hãy đọc tiêu đề, phần mô tả video, bố cục, các mốc thời gian chuyển chủ đề thực tế (chapters), hoặc transcript thực của nó. Sau đó, lập thành một bản chuyển tự rút gọn (transcript) đại diện chính xác nhất gồm từ 6 đến 12 phân đoạn mốc thời gian dạng MM:SS hoặc H:MM:SS chứa nội dung học thuật chân thực nhất được thảo luận của video đó.`,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  time: {
                    type: Type.STRING,
                    description: "Mốc thời gian thực của phân đoạn trong video (ví dụ '00:00', '02:30')"
                  },
                  text: {
                    type: Type.STRING,
                    description: "Nội dung học tập cốt lõi thực tế tương ứng của phân đoạn đó được thảo luận"
                  }
                },
                required: ["time", "text"]
              }
            }
          }
        });

        const rawText = response.text || "";
        transcriptSegments = JSON.parse(rawText.trim());
      } catch (gemError: any) {
        console.error("Lỗi trích xuất YouTube qua Search Grounding, tự động chuyển đổi sang chế độ mô phỏng học thuật:", gemError);
      }
    } else {
      console.log("Cấu hình GEMINI_API_KEY chưa hợp lệ, tự động kích hoạt chế độ mô phỏng học thuật thông minh.");
    }

    // Dynamic, high-quality simulated fallback if online transcription was unsuccessful or skipped
    if (!transcriptSegments || transcriptSegments.length === 0) {
      transcriptSegments = generateFallbackTranscript(videoTitle);
    }

    // Now generate real chapters from transcript
    if (hasValidKey && transcriptSegments.length > 0) {
      console.log(`Đang tạo tóm tắt chương bài giảng từ dữ liệu thực tế thu thập được...`);
      try {
        const chapterPrompt = `Dựa trên bản transcript thực tế của bài giảng YouTube sau đây:\n${JSON.stringify(transcriptSegments, null, 2)}\n\nHãy phân tách bài giảng thành các chương mục học tập (chapters) hợp lý khớp với sự thay đổi chủ đề thực tế. Với mỗi chương, hãy chỉ ra mốc thời gian bắt đầu chính xác trích từ transcript, tiêu đề cô đọng, và viết một đoạn mô tả tóm tắt nội dung chi tiết.`;
        const chapterRes = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: chapterPrompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  time: { type: Type.STRING, description: "Mốc thời gian bắt đầu chương trích từ transcript" },
                  title: { type: Type.STRING, description: "Tiêu đề mang ý nghĩa khái quát cho phân đoạn này" },
                  summary: { type: Type.STRING, description: "Tóm tắt chi tiết bài học của phân đoạn" }
                },
                required: ["time", "title", "summary"]
              }
            }
          }
        });
        chaptersList = JSON.parse(chapterRes.text?.trim() || "[]");
      } catch (capError: any) {
        console.error("Lỗi phân khúc chương bài giảng YouTube bằng AI:", capError);
      }
    }

    // If chapters failed to analyze, map chapters safely from segments
    if (!chaptersList || chaptersList.length === 0) {
      chaptersList = transcriptSegments.map((segment, index) => ({
        time: segment.time,
        title: `Chương ${index + 1}: Học phần trọng tâm`,
        summary: segment.text
      }));
    }

    const db = loadDb();
    const newId = db.lectures.length > 0 ? Math.max(...db.lectures.map(l => l.id)) + 1 : 1;

    const nextLecture: LectureTable = {
      id: newId,
      title: videoTitle,
      source_type: "youtube",
      source_path: url,
      duration: transcriptSegments[transcriptSegments.length - 1]?.time || "12:00",
      chapters: JSON.stringify(chaptersList),
      created_at: new Date().toISOString()
    };

    db.lectures.push(nextLecture);
    saveDb(db);

    for (const seg of transcriptSegments) {
      let embedding: number[] | undefined;
      if (hasValidKey) {
        try {
          const embRes: any = await ai.models.embedContent({
            model: "gemini-embedding-2-preview",
            contents: seg.text,
          });
          if (embRes.embedding && embRes.embedding.values) {
            embedding = embRes.embedding.values;
          } else if (embRes.embeddings && embRes.embeddings[0]?.values) {
            embedding = embRes.embeddings[0].values;
          }
        } catch (err) {
          console.warn("Lỗi nhúng vector từ Gemini cho phân đoạn YouTube:", err);
        }
      }

      if (!embedding) {
        embedding = generateStableVector(seg.text);
      }

      vectorStore.push({
        lectureId: newId,
        time: seg.time,
        seconds: timeToSeconds(seg.time),
        text: seg.text,
        embedding
      });
    }

    res.json({ success: true, lecture: nextLecture, fallsBackToSimulation: !hasValidKey });
  } catch (error: any) {
    console.error("Lỗi nhập YouTube:", error);
    res.status(500).json({ error: `Có lỗi xảy ra: ${error.message}` });
  }
});

// Chat ask RAG with video context
app.post("/api/lectures/:id/chat", async (req, res) => {
  const lectureId = parseInt(req.params.id);
  const { message } = req.body;

  if (!message) {
    return res.status(400).json({ error: "Thiếu nội dung câu hỏi." });
  }

  try {
    const db = loadDb();
    const lecture = db.lectures.find(l => l.id === lectureId);
    if (!lecture) {
      return res.status(404).json({ error: "Không tìm thấy bài giảng này." });
    }

    // 1. Create embedding for the user message
    let queryEmbedding: number[] | undefined;
    const hasValidKey = apiKey && apiKey !== "MY_GEMINI_API_KEY";

    if (hasValidKey) {
      try {
        const response: any = await ai.models.embedContent({
          model: "gemini-embedding-2-preview",
          contents: message,
        });
        if (response.embedding && response.embedding.values) {
          queryEmbedding = response.embedding.values;
        } else if (response.embeddings && response.embeddings[0]?.values) {
          queryEmbedding = response.embeddings[0].values;
        }
      } catch (err) {
        console.warn("Lỗi gọi API embedding, dùng mock:", err);
      }
    }

    if (!queryEmbedding) {
      queryEmbedding = generateStableVector(message);
    }

    // 2. Fetch all transcript chunks belonging to this lecture
    const lectureChunks = vectorStore.filter(c => c.lectureId === lectureId);

    // 3. Mathematical cosine ranking (RAG query search)
    const rankedChunks = lectureChunks.map(chunk => {
      const similarity = chunk.embedding ? cosineSimilarity(queryEmbedding!, chunk.embedding) : 0;
      return { chunk, similarity };
    });

    rankedChunks.sort((a, b) => b.similarity - a.similarity);

    // Get top 4 most relevant chunks
    const topChunks = rankedChunks.slice(0, 4).map(rc => rc.chunk);

    // Build perfect augmented prompt with context
    const contextText = topChunks.map(c => `[Mốc thời gian: ${c.time}] ${c.text}`).join("\n");

    const systemInstruction = `Bạn là trợ lý giảng viên ảo có nhiệm vụ giải đáp khúc mắc về video bài giảng: "${lecture.title}".
Dưới đây là một số đoạn trích dẫn ngữ cảnh thu thập trực tiếp từ video kèm mốc thời gian:
---
${contextText}
---
Hãy trả lời câu hỏi của người học chi tiết và khách quan. Bạn bắt buộc phải ghi rõ các mốc thời gian trích dẫn trong văn bản dưới định dạng nhãn có thể nhấp như '[MM:SS]' (ví dụ '[02:30]') để học viên có thể nhấp vào đó và tua video đến đúng đoạn thảo luận. Hãy khuyến khích học viên xem lại bài giảng ở những mốc thời gian cụ thể đó. Luôn dùng tiếng Việt lịch sự và dễ hiểu.`;

    // 4. Generate answer using Gemini or local context-aware simulator
    let answerText = "";
    if (hasValidKey) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: message,
          config: {
            systemInstruction,
          }
        });
        answerText = response.text || "Xin lỗi, tôi gặp khó khăn khi sinh phản hồi.";
      } catch (apiErr: any) {
        console.error("Lỗi sinh phản hồi từ Gemini API:", apiErr);
        answerText = `Chào bạn, do sự cố đường truyền AI tạm thời, tôi đã trích xuất tự động thông tin từ bài học cho câu hỏi của bạn:\n\n` + 
          topChunks.map(c => `• **[${c.time}]**: _${c.text}_`).join("\n") +
          `\n\nBạn hãy nhấp vào các mốc thời gian màu xanh ở trên để điều hướng trực tiếp tới phần bài giảng chất lượng này nhé!`;
      }
    } else {
      // High-quality Offline RAG fallback
      console.log("No valid Gemini API Key, generating smart local context-aware answer.");
      answerText = `Dựa trên phân tích ngữ cảnh học thuật của video bài giảng, tôi đã tìm thấy các phần bài học liên quan nhất đến câu hỏi của bạn:\n\n` +
        topChunks.map(c => `• Tại mốc thời gian **[${c.time}]**: _"${c.text}"_`).join("\n\n") +
        `\n\nBạn có thể nhấp chọn trực tiếp từng mốc thời gian **[MM:SS]** màu xanh lục phía trên để di chuyển ngay tới phân đoạn giảng dạy này. Chúc bạn học tập thật tốt!`;
    }

    // 5. Relational persistence using strict raw-feel SQL command
    const sanitizedUserMsg = message.replace(/'/g, "''");
    const sanitizedAiMsg = answerText.replace(/'/g, "''");

    const userInsertQuery = `INSERT INTO chat_history (lecture_id, role, message) VALUES (${lectureId}, 'user', '${sanitizedUserMsg}');`;
    const aiInsertQuery = `INSERT INTO chat_history (lecture_id, role, message) VALUES (${lectureId}, 'assistant', '${sanitizedAiMsg}');`;

    // Execute queries to store to SQLite json mock
    executeSql(userInsertQuery);
    executeSql(aiInsertQuery);

    res.json({
      answer: answerText,
      sources: topChunks.map(c => ({ time: c.time, seconds: c.seconds, text: c.text }))
    });
  } catch (error: any) {
    console.error("Có lỗi xảy ra khi chat RAG:", error);
    res.status(500).json({ error: `Lỗi hệ thống: ${error.message}` });
  }
});

// Lecture core summarization & chapters extraction endpoint
app.post("/api/lectures/:id/summarize", async (req, res) => {
  const lectureId = parseInt(req.params.id);
  
  try {
    const db = loadDb();
    const lecture = db.lectures.find(l => l.id === lectureId);
    if (!lecture) {
      return res.status(404).json({ error: "Không tìm thấy bài giảng." });
    }

    const chunks = vectorStore.filter(c => c.lectureId === lectureId);
    if (chunks.length === 0) {
      return res.status(400).json({ error: "Bài giảng chưa có dữ liệu transcript để thực hiện tóm tắt." });
    }

    const hasValidKey = apiKey && apiKey !== "MY_GEMINI_API_KEY";
    if (!hasValidKey) {
      return res.status(401).json({ error: "Cấu hình GEMINI_API_KEY chưa hợp lệ để thực hiện tóm tắt học thuật thực tế bởi AI." });
    }

    const fullTextContext = chunks.map(c => `[${c.time}] ${c.text}`).join("\n");

    const prompt = `Dưới đây là bản transcript đầy đủ kèm mốc thời gian của bài giảng: "${lecture.title}"
---
${fullTextContext}
---
Hãy tạo một bản tóm tắt học thuật đầy đủ, cực kỳ chuyên nghiệp và sâu sắc gồm các phần sau:
1. **Tổng quan tối giản của bài giảng**: Định nghĩa chủ đề chính và các vấn đề mấu chốt được giảng giải.
2. **Tóm tắt từng chương học chủ đề kèm phân mốc thời gian chuẩn xác**: Rút gọn các bài học, đưa ra mốc bắt đầu chính xác dạng [MM:SS] (ví dụ [01:15]) của mỗi chương có trong transcript.
3. **Bài học tâm đắc & Câu hỏi ôn tập gợi ý**: Liệt kê 3 bài học đắt giá nhất và 3 câu hỏi ôn tập kèm gợi ý mốc thời gian tìm câu trả lời để kích thích học viên tự học.

Hãy viết hoàn toàn bằng tiếng Việt với cấu trúc layout rõ ràng, chuyên nghiệp.`;

    let summaryText = "";

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });
      summaryText = response.text || "";
    } catch (gemError: any) {
      console.error("Lỗi tóm tắt bài học:", gemError);
      return res.status(500).json({ error: `AI tóm tắt bài giảng thất bại: ${gemError.message}` });
    }

    if (!summaryText || summaryText.trim() === "") {
      return res.status(500).json({ error: "Sinh dữ liệu tóm tắt AI thất bại: mảng ký tự phản hồi rỗng." });
    }

    res.json({ summary: summaryText });
  } catch (err: any) {
    console.error("Lỗi tóm tắt:", err);
    res.status(500).json({ error: err.message });
  }
});

// Vite middleware & Static asset distribution setup for production/development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[OK] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
