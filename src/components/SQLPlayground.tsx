import React, { useState, useEffect } from "react";
import { Database, Play, AlertCircle, RefreshCw, Terminal, CheckCircle2, Copy } from "lucide-react";
import { SQLResult } from "../types";

interface SQLPlaygroundProps {
  currentLectureId?: number;
}

export default function SQLPlayground({ currentLectureId }: SQLPlaygroundProps) {
  const [query, setQuery] = useState<string>("SELECT * FROM chat_history ORDER BY id DESC;");
  const [result, setResult] = useState<SQLResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sampleQueries = [
    {
      title: "Xem toàn bộ lịch sử trò chuyện",
      sql: "SELECT * FROM chat_history ORDER BY id DESC;"
    },
    {
      title: "Xem tất cả bài giảng trong DB",
      sql: "SELECT id, title, source_type, duration FROM lectures;"
    },
    {
      title: "Lịch sử câu hỏi của bài giảng hiện tại",
      sql: currentLectureId 
        ? `SELECT id, role, message FROM chat_history WHERE lecture_id = ${currentLectureId} ORDER BY id ASC;`
        : "SELECT id, role, message FROM chat_history WHERE lecture_id = 1;"
    },
    {
      title: "Xóa toàn bộ lịch sử hội thoại",
      sql: "DELETE FROM chat_history;"
    }
  ];

  const handleRunQuery = async (sqlToRun: string = query) => {
    setLoading(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const response = await fetch("/api/sql/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: sqlToRun })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể thực thi câu lệnh SQL.");
      }
      setResult(data);
    } catch (err: any) {
      setErrorMsg(err.message || "Lỗi truy vấn SQL.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    handleRunQuery();
  }, [currentLectureId]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-xl">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-slate-100">Bảng điều khiển cơ sở dữ liệu SQL</h3>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>SQL Engine: SQLite (Active)</span>
        </div>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        Nhập lệnh SQL trực tiếp bên dưới để truy vấn cơ sở dữ liệu hệ thống. Toàn bộ lịch sử đặt câu hỏi, các bài giảng mới tạo đều được lưu giữ thực sự dưới dạng các bảng dữ liệu liên kết.
      </p>

      {/* Schema Helper */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs text-slate-300 font-mono">
        <div>
          <span className="text-emerald-400 font-semibold">📁 Bảng: lectures (Danh sách bài giảng)</span>
          <ul className="mt-1 space-y-1 list-disc list-inside text-slate-400 pl-1 text-[11px]">
            <li><code className="text-slate-300">id</code>: INTEGER (Primary Key)</li>
            <li><code className="text-slate-300">title</code>: VARCHAR(255)</li>
            <li><code className="text-slate-300">source_type</code>: VARCHAR(50)</li>
            <li><code className="text-slate-300">duration</code>: VARCHAR(10)</li>
            <li><code className="text-slate-300">created_at</code>: TIMESTAMP</li>
          </ul>
        </div>
        <div>
          <span className="text-emerald-400 font-semibold">💬 Bảng: chat_history (Lịch sử hội thoại)</span>
          <ul className="mt-1 space-y-1 list-disc list-inside text-slate-400 pl-1 text-[11px]">
            <li><code className="text-slate-300">id</code>: INTEGER (Primary Key)</li>
            <li><code className="text-slate-300">lecture_id</code>: INTEGER (Foreign Key)</li>
            <li><code className="text-slate-300">role</code>: VARCHAR(50) ('user' | 'assistant')</li>
            <li><code className="text-slate-300">message</code>: TEXT</li>
            <li><code className="text-slate-300">created_at</code>: TIMESTAMP</li>
          </ul>
        </div>
      </div>

      {/* Preset Queries */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-300">Mẫu truy vấn SQL nhanh:</label>
        <div className="flex flex-wrap gap-2">
          {sampleQueries.map((q, idx) => (
            <button
              key={idx}
              onClick={() => {
                setQuery(q.sql);
                handleRunQuery(q.sql);
              }}
              className="text-[11px] bg-slate-800 hover:bg-slate-700 hover:text-emerald-400 text-slate-300 px-2.5 py-1.5 rounded-lg border border-slate-700/60 transition-colors cursor-pointer"
            >
              {q.title}
            </button>
          ))}
        </div>
      </div>

      {/* SQL Input Console */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
          <span className="flex items-center gap-1.5 font-mono">
            <Terminal className="w-4 h-4 text-emerald-400" />
            Terminal Console
          </span>
          <span>Sử dụng phím tắt học thuật</span>
        </div>
        <div className="relative">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full text-sm font-mono bg-slate-950 border border-slate-700 rounded-xl p-4 text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 min-h-[100px] resize-y"
            placeholder="Type your SQL query here..."
          />
          <button
            onClick={() => handleRunQuery()}
            disabled={loading}
            className="absolute bottom-4 right-4 flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs px-3.5 py-2 rounded-lg transition-colors shadow-lg cursor-pointer"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            Chạy SQL
          </button>
        </div>
      </div>

      {/* SQL Result Table Panel */}
      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-400">Kết quả phản hồi hệ quản trị:</span>

        {loading && (
          <div className="flex items-center justify-center p-8 bg-slate-950 rounded-xl border border-slate-800 text-sm text-slate-400">
            <RefreshCw className="w-5 h-5 animate-spin mr-2 text-emerald-400" />
            Đang biên dịch và thực thi hệ thống...
          </div>
        )}

        {errorMsg && (
          <div className="flex gap-2.5 bg-red-500/10 border border-red-500/20 p-4 rounded-xl text-xs text-red-400 font-mono">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <div>
              <span className="font-bold">LỖI SQL: </span>
              {errorMsg}
            </div>
          </div>
        )}

        {!loading && !errorMsg && result && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden font-mono text-xs">
            {/* Message Bar */}
            <div className="flex items-center gap-1.5 bg-slate-900 px-4 py-2 text-[11px] text-emerald-400 border-b border-slate-800">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{result.message || "Truy vấn hoàn thành thành công."}</span>
            </div>

            {/* Table */}
            {result.rows && result.rows.length > 0 ? (
              <div className="overflow-x-auto max-h-[300px]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 border-b border-slate-800">
                      {result.columns.map((col, idx) => (
                        <th key={idx} className="px-4 py-2.5 font-bold text-slate-300 capitalize text-[11px] min-w-[80px]">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {result.rows.map((row, rowIdx) => (
                      <tr key={rowIdx} className="hover:bg-slate-900/40 text-slate-300">
                        {result.columns.map((col, colIdx) => {
                          const val = row[col];
                          let displayVal = String(val ?? "NULL");
                          if (displayVal.length > 100) displayVal = displayVal.substring(0, 100) + "...";
                          return (
                            <td key={colIdx} className="px-4 py-2.5 truncate max-w-[200px]">
                              {val === null ? <span className="text-slate-600 font-bold">NULL</span> : displayVal}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-center text-slate-500 font-mono text-xs">
                Không tìm thấy bản ghi dữ liệu phù hợp hoặc tập hợp kết quả trống.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
