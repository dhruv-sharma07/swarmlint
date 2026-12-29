import React, { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";

interface UploadDropzoneProps {
  onLoadJson: (raw: unknown, fileName: string) => void;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({ onLoadJson }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      onLoadJson(parsed, file.name.replace(/\.json$/i, ""));
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not parse JSON: ${err.message}`
          : "Invalid JSON file."
      );
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f) handleFile(f);
      }}
      onClick={() => inputRef.current?.click()}
      className={`cursor-pointer rounded-xl border border-dashed px-4 py-3 flex items-center gap-3 transition-colors ${
        dragging
          ? "border-cyan-400 bg-cyan-500/10"
          : "border-slate-700/80 hover:border-cyan-400/60 bg-slate-900/40"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = "";
        }}
      />
      <UploadCloud className="w-4 h-4 text-cyan-400 shrink-0" />
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-200 truncate">
          Load custom blackboard JSON (client-side only)
        </div>
        {error ? (
          <div className="text-[11px] text-rose-400">{error}</div>
        ) : (
          <div className="text-[11px] text-slate-500">
            Supports @iqidis/blackboard-mcp &amp; irys-stateful-swarms
          </div>
        )}
      </div>
    </div>
  );
};
