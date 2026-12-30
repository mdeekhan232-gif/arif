import { Check, Copy, Download, FileCode2, FolderTree } from "lucide-react";
import React, { useEffect, useState } from "react";
import { UpgradeFile } from "../types";

export const UpgradeExplorer: React.FC = () => {
  const [files, setFiles] = useState<UpgradeFile[]>([]);
  const [tree, setTree] = useState<string[]>([]);
  const [totalFiles, setTotalFiles] = useState(0);
  const [zipSize, setZipSize] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string>("ALL_INSTALLATION_REQUIREMENTS.bat");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch("/api/upgrade/files")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!alive) return;
        const list: UpgradeFile[] = Array.isArray(data?.files) ? data.files : [];
        setFiles(list);
        setTree(Array.isArray(data?.tree) ? data.tree : []);
        setTotalFiles(Number(data?.totalFiles || 0));
        setZipSize(Number(data?.zipSize || 0));
        if (list.length > 0 && !list.some((f) => f.path === selectedPath)) {
          setSelectedPath(list[0].path);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err?.message || "Could not load JARVIS2-OS repository files.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 pt-8 pb-20 space-y-8">
      {/* Header summary */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-[28px] font-semibold text-slate-100 tracking-tight">
            Corrected JARVIS2-OS Repository (Exact GitHub Structure)
          </h1>
          <p className="font-bn text-[14.5px] text-slate-300 mt-1.5 max-w-2xl leading-relaxed">
            আসল GitHub স্ট্রাকচার হুবহু রেখে ({totalFiles || 208} টি ফাইল) শুধু existing ফাইলগুলো সরাসরি আপগ্রেড করা হয়েছে —
            শুধু <span className="font-mono text-teal-300">ALL_INSTALLATION_REQUIREMENTS.bat</span> নতুন যোগ হয়েছে।
            পুরোনো floating window ও উপরের JARVIS লেবেল hide করে নতুন black Notch HUD, Hide/Show Menu বাটন,
            মাইক্রোফোন বাগ ফিক্স, বাংলা ভয়েস, এবং DPAPI persistent API key storage (`%APPDATA%\JARVIS2-OS\config.json`) যুক্ত করা হয়েছে।
          </p>
        </div>
        <a
          href="/api/upgrade/download"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-400 text-slate-950 px-5 py-2.5 text-[13.5px] font-semibold hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Download className="w-4 h-4" />
          Download JARVIS2-OS.zip{zipSize > 0 ? ` (${(zipSize / (1024 * 1024)).toFixed(2)} MB)` : ""}
        </a>
      </div>

      {/* Exact GitHub run instructions */}
      <div className="rounded-xl bg-[#0f121a] border border-slate-800/80 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[13.5px] font-semibold text-slate-100">
            How to install &amp; run on Windows
          </div>
          <p className="text-[13px] text-slate-400">
            1) Double-click <span className="font-mono text-slate-200">ALL_INSTALLATION_REQUIREMENTS.bat</span> once,
            then 2) double-click <span className="font-mono text-slate-200">run_jarvis.bat</span> (or{" "}
            <span className="font-mono text-slate-200">python main.py</span>).
          </p>
        </div>
        <pre className="rounded-lg bg-[#090b10] border border-slate-800 px-4 py-2.5 font-mono text-[12px] text-teal-200 overflow-x-auto shrink-0">
          ALL_INSTALLATION_REQUIREMENTS.bat &amp;&amp; run_jarvis.bat
        </pre>
      </div>

      {/* File explorer + viewer */}
      {loading ? (
        <div className="py-16 text-center text-[14px] text-slate-400">Loading JARVIS2-OS repository files…</div>
      ) : error ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[13.5px] text-rose-200">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
          {/* Key modified/new files list */}
          <div className="rounded-xl bg-[#0f121a] border border-slate-800/80 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/80 text-[12px] font-medium text-slate-400">
              Key upgraded files ({files.length})
            </div>
            <div className="divide-y divide-slate-800/50">
              {files.map((file) => {
                const selected = file.path === activeFile?.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full text-left px-4 py-3 flex items-center gap-2.5 transition-colors ${
                      selected
                        ? "bg-[#1a2030] text-teal-200"
                        : "text-slate-300 hover:bg-white/[0.03]"
                    }`}
                  >
                    <FileCode2 className="w-4 h-4 shrink-0 opacity-75" />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[12px] truncate">{file.path}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                        {(file.size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code preview */}
          <div className="rounded-xl bg-[#0f121a] border border-slate-800/80 overflow-hidden min-w-0">
            <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-3">
              <div className="font-mono text-[12.5px] text-slate-200 truncate">
                JARVIS2-OS/{activeFile?.path}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-teal-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="p-5 overflow-x-auto max-h-[520px] text-[12.5px] leading-relaxed font-mono text-slate-200">
              <code>{activeFile?.content}</code>
            </pre>
          </div>
        </div>
      )}

      {/* Full repo directory tree */}
      {tree.length > 0 && (
        <div className="rounded-xl bg-[#0f121a] border border-slate-800/80 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800/80 flex items-center gap-2 text-[13px] font-medium text-slate-200">
            <FolderTree className="w-4 h-4 text-teal-300" />
            Complete repository layout inside JARVIS2-OS.zip ({totalFiles} files)
          </div>
          <div className="p-5 max-h-[280px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 font-mono text-[11.5px] text-slate-400">
            {tree.map((p) => (
              <div key={p} className="truncate">
                {p}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
