import { useState, useRef, useEffect, useCallback } from 'react';

export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface UseDebouncedAutoSaveOptions<T> {
  saveFn: (data: T) => Promise<any> | void;
  debounceMs?: number;
  onSuccess?: (data: T) => void;
  onError?: (err: any) => void;
}

export function useDebouncedAutoSave<T>({
  saveFn,
  debounceMs = 750,
  onSuccess,
  onError,
}: UseDebouncedAutoSaveOptions<T>) {
  const [status, setStatus] = useState<AutoSaveStatus>('idle');
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingDataRef = useRef<T | null>(null);
  const isSavingRef = useRef(false);

  // Execute the save operation
  const executeSave = useCallback(
    async (data: T) => {
      if (isSavingRef.current) {
        // If already saving, queue the latest data
        pendingDataRef.current = data;
        return;
      }

      isSavingRef.current = true;
      setStatus('saving');
      setErrorMessage(null);

      try {
        await Promise.resolve(saveFn(data));
        setStatus('saved');
        setLastSaved(new Date());
        if (onSuccess) onSuccess(data);
      } catch (err: any) {
        console.warn('[AutoSave] Gagal menyimpan ke cloud:', err);
        setStatus('error');
        setErrorMessage(err?.message || 'Gagal menyimpan ke server');
        if (onError) onError(err);
      } finally {
        isSavingRef.current = false;

        // If another update arrived while saving, trigger another save
        if (pendingDataRef.current !== null) {
          const nextData = pendingDataRef.current;
          pendingDataRef.current = null;
          executeSave(nextData);
        }
      }
    },
    [saveFn, onSuccess, onError]
  );

  // Trigger auto-save with debounce
  const triggerAutoSave = useCallback(
    (newData: T) => {
      // Clear previous debounce timer
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      setStatus('saving');

      // Schedule new save after debounce delay
      timerRef.current = setTimeout(() => {
        executeSave(newData);
      }, debounceMs);
    },
    [debounceMs, executeSave]
  );

  // Force immediate save without waiting for debounce
  const saveImmediately = useCallback(
    (data: T) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return executeSave(data);
    },
    [executeSave]
  );

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {
    status,
    lastSaved,
    errorMessage,
    triggerAutoSave,
    saveImmediately,
  };
}
