import React from "react";

interface DiffHighlightProps {
  text: string;
  highlight?: string;
}

export const DiffHighlight: React.FC<DiffHighlightProps> = ({ text, highlight }) => {
  if (!highlight || !highlight.trim()) {
    return <span>{text}</span>;
  }
  const idx = text.toLowerCase().indexOf(highlight.toLowerCase());
  if (idx === -1) {
    return <span>{text}</span>;
  }
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + highlight.length);
  const after = text.slice(idx + highlight.length);
  return (
    <span>
      {before}
      <mark className="bg-cyan-500/20 text-cyan-200 border border-cyan-400/30 rounded px-1 py-0.5 font-medium">
        {match}
      </mark>
      {after}
    </span>
  );
};
