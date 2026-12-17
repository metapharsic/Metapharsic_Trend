"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
} from "lucide-react";

export interface DownloadFormatDropdownProps {
  buttonLabel: string;
  scopeNote: string;
  compact?: boolean;
  onExcel: () => Promise<void> | void;
  onCsv?: () => void;
  onHtml: () => void;
  onPdf: () => void;
  onJson: () => void;
}

export function DownloadFormatDropdown({
  buttonLabel,
  scopeNote,
  compact = false,
  onExcel,
  onCsv,
  onHtml,
  onPdf,
  onJson,
}: DownloadFormatDropdownProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleMouseDown);
    };
  }, [open]);

  const runAction = async (fn: () => Promise<void> | void) => {
    setOpen(false);
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const options: Array<{
    label: string;
    hint: string;
    icon: React.ReactNode;
    accent: string;
    action: () => void;
  }> = [
    {
      label: "Excel Workbook (.xlsx)",
      hint: "Live formulas, Stock & Profit sheets",
      icon: <FileSpreadsheet size={15} />,
      accent: "text-emerald-600 bg-emerald-50",
      action: () => void runAction(onExcel),
    },
    ...(onCsv
      ? [
          {
            label: "CSV Spreadsheet (.csv)",
            hint: "Flat UTF-8 table for Excel / Sheets",
            icon: <FileText size={15} />,
            accent: "text-indigo-600 bg-indigo-50",
            action: () => void runAction(onCsv),
          },
        ]
      : []),
    {
      label: "Styled HTML Report (.html)",
      hint: "Executive report openable in any browser",
      icon: <FileText size={15} />,
      accent: "text-sky-600 bg-sky-50",
      action: () => void runAction(onHtml),
    },
    {
      label: "Print / Save as PDF",
      hint: "Print-formatted A4 landscape summary",
      icon: <Printer size={15} />,
      accent: "text-amber-600 bg-amber-50",
      action: () => void runAction(onPdf),
    },
    {
      label: "JSON Audit Snapshot (.json)",
      hint: "Structured backup & clinical payload",
      icon: <FileJson size={15} />,
      accent: "text-slate-600 bg-slate-100",
      action: () => void runAction(onJson),
    },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-lg shadow-emerald-600/20 ${
          compact ? "px-3 py-1.5" : "px-3.5 py-2.5"
        }`}
        title={scopeNote}
      >
        <Download size={compact ? 13 : 15} />
        <span>{busy ? "Preparing..." : buttonLabel}</span>
        <ChevronDown size={compact ? 12 : 14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-72 bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200 py-2 z-50 overflow-hidden"
        >
          <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/80">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Export Format</p>
            <p className="text-[11px] font-medium text-slate-600 mt-0.5">{scopeNote}</p>
          </div>
          <div className="py-1">
            {options.map((opt) => (
              <button
                key={opt.label}
                type="button"
                role="menuitem"
                onClick={opt.action}
                className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer"
              >
                <span className={`p-1.5 rounded-lg shrink-0 ${opt.accent}`}>{opt.icon}</span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-slate-800 leading-tight">{opt.label}</span>
                  <span className="block text-[10px] text-slate-500 mt-0.5">{opt.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
