import React, { useRef, useState } from "react";
import { Upload } from "lucide-react";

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
      className={`cursor-pointer border border-dashed px-3.5 py-2 flex items-center gap-2.5 transition-colors text-[12px] ${
        dragging
          ? "border-[#7a2335] bg-[#faf1f3]"
          : "border-[#a8a293] hover:border-[#1d2024] bg-white"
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
      <Upload className="w-3.5 h-3.5 text-[#7a2335] shrink-0" />
      <span className="truncate font-medium text-[#1d2024]">
        {error ? error : "Upload custom blackboard .json"}
      </span>
    </div>
  );
};
