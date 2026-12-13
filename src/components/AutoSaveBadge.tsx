import React from 'react';
import { RefreshCw, CheckCircle2, AlertCircle, Cloud } from 'lucide-react';
import { AutoSaveStatus } from '../hooks/useDebouncedAutoSave';

interface AutoSaveBadgeProps {
  status: AutoSaveStatus;
  lastSaved?: Date | null;
  errorMessage?: string | null;
  onRetry?: () => void;
  compact?: boolean;
}

export const AutoSaveBadge: React.FC<AutoSaveBadgeProps> = ({
  status,
  lastSaved,
  errorMessage,
  onRetry,
  compact = false,
}) => {
  if (status === 'saving') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/70 text-amber-300 border border-amber-500/40 animate-pulse shadow-sm ${
          compact ? 'text-[10px] px-2 py-0.5' : ''
        }`}
        title="Sedang mengunggah perubahan ke database Supabase..."
      >
        <RefreshCw className="w-3 h-3 animate-spin text-amber-400" />
        <span>Menyimpan ke Cloud...</span>
      </div>
    );
  }

  if (status === 'saved') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 transition-all ${
          compact ? 'text-[10px] px-2 py-0.5' : ''
        }`}
        title={
          lastSaved
            ? `Tersimpan permanen di database Supabase pada ${lastSaved.toLocaleTimeString('id-ID')}`
            : 'Tersimpan permanen di database Supabase'
        }
      >
        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
        <span>Tersimpan di Supabase</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <button
        onClick={onRetry}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-950/80 text-rose-300 border border-rose-500/50 hover:bg-rose-900 cursor-pointer transition-all ${
          compact ? 'text-[10px] px-2 py-0.5' : ''
        }`}
        title={errorMessage || 'Terjadi kesalahan saat menyimpan ke cloud. Klik untuk mencoba lagi.'}
      >
        <AlertCircle className="w-3 h-3 text-rose-400" />
        <span>Gagal (Coba Lagi)</span>
      </button>
    );
  }

  // Idle state
  return (
    <div
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-stone-400 border border-stone-800 bg-stone-900/50`}
      title="Status sinkronisasi real-time cloud aktif"
    >
      <Cloud className="w-3 h-3 text-stone-500" />
      <span>Cloud Sync Aktif</span>
    </div>
  );
};
