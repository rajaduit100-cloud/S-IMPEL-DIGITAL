import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

// Supabase Connection Credentials (Proyek: nzbaqerfaxjjrwhlaway)
// Project URL tanpa '/rest/v1/' untuk inisialisasi resmi @supabase/supabase-js
const rawUrl = import.meta.env?.VITE_SUPABASE_URL || 'https://nzbaqerfaxjjrwhlaway.supabase.co';
export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
export const SUPABASE_REST_API_URL = `${SUPABASE_URL}/rest/v1/`;

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_PNfF-71S-QTh2JK6Xua6og_k8GSQ4V5';

export const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im56YmFxZXJmYXhqanJ3aGxhd2F5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNjAwMzgsImV4cCI6MjExMjgzNjAzOH0.wEZTs5Wg9-mQb2lPxGC-02VSoKvwttvinO8-kYeyWGo';

export const SUPABASE_TABLE_NAME = 'S-IMPEL DIGITAL';

export const SUPABASE_STORAGE_BUCKET =
  import.meta.env?.VITE_SUPABASE_STORAGE_BUCKET || 'S-IMPEL DIGITAL';

/**
 * 1. Client-Side Supabase Client (Singleton Public & Anon)
 * Hanya menggunakan Anon Key (tanpa service_role key di kode frontend/client)
 */
export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    heartbeatIntervalMs: 15000,
    params: {
      eventsPerSecond: 50,
    },
  },
});

/**
 * Helper Upload File ke Supabase Storage Bucket: "S-IMPEL DIGITAL"
 * Mengembalikan Public URL jika sukses, atau null jika offline / bucket belum aktif (fallback aman ke data lokal).
 */
export const uploadToSupabaseStorage = async (
  file: File | Blob,
  folder: string,
  fileNameHint?: string
): Promise<string | null> => {
  try {
    const rawExt =
      file instanceof File && file.name.includes('.')
        ? file.name.split('.').pop()?.toLowerCase()
        : (file.type?.split('/')[1]?.split('+')[0] || 'bin');
    const safeExt = (rawExt || 'bin').replace(/[^a-z0-9]/g, '');
    const cleanBase = (fileNameHint || (file instanceof File ? file.name.replace(/\.[^.]+$/, '') : 'asset'))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 40);
    const objectPath = `${folder}/${Date.now()}_${cleanBase}.${safeExt}`;

    const { error } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .upload(objectPath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || undefined,
      });

    if (error) {
      console.warn(`[Supabase Storage "${SUPABASE_STORAGE_BUCKET}"] Upload fallback:`, error.message);
      return null;
    }

    const { data: publicData } = supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .getPublicUrl(objectPath);

    return publicData?.publicUrl || null;
  } catch (err) {
    console.warn(`[Supabase Storage "${SUPABASE_STORAGE_BUCKET}"] Error:`, err);
    return null;
  }
};

/**
 * 2. Supabase Real-Time Broadcast & Postgres CDC Subscription Service (Tabel: S-IMPEL DIGITAL)
 * Menggunakan dua kanal terpisah (Broadcast + Postgres CDC) agar kegagalan salah satu kanal
 * tidak memutus sinkronisasi real-time antar pengguna dan perangkat.
 */
const BROADCAST_CHANNEL_NAME = 'simpel_digital_broadcast_v1';
const CDC_CHANNEL_NAME = 'simpel_digital_cdc_v1';
const TAB_SENDER_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const MAX_BROADCAST_DATA_CHARS = 180000;

let broadcastChannel: RealtimeChannel | null = null;
let cdcChannel: RealtimeChannel | null = null;
let isBroadcastSubscribed = false;
let isDisposingBroadcast = false;
let isDisposingCdc = false;
let broadcastReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let cdcReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let cdcReconnectAttempt = 0;
let hasBroadcastConnectedOnce = false;
let hasCdcConnectedOnce = false;
const pendingBroadcasts = new Map<string, any>();
const listeners = new Set<(event: string, payload?: any) => void>();

const emitToListeners = (event: string, payload?: any) => {
  listeners.forEach((callback) => {
    try {
      callback(event, payload);
    } catch (err) {
      console.warn('[Supabase Realtime] Listener error:', err);
    }
  });
};

const sendRealtimePayload = async (type: string, data?: any): Promise<void> => {
  if (!broadcastChannel || !isBroadcastSubscribed) return;

  let compact = false;
  let payloadData = data;
  if (data !== undefined) {
    try {
      const serialized = JSON.stringify(data);
      if (serialized.length > MAX_BROADCAST_DATA_CHARS) {
        compact = true;
        payloadData = undefined;
      }
    } catch {
      compact = true;
      payloadData = undefined;
    }
  }

  await broadcastChannel.send({
    type: 'broadcast',
    event: 'data_changed',
    payload: {
      type,
      data: payloadData,
      compact,
      senderId: TAB_SENDER_ID,
      timestamp: Date.now(),
    },
  });
};

const flushPendingBroadcasts = async () => {
  if (!broadcastChannel || !isBroadcastSubscribed || pendingBroadcasts.size === 0) return;
  const queued = Array.from(pendingBroadcasts.entries());
  pendingBroadcasts.clear();
  for (const [type, data] of queued) {
    try {
      await sendRealtimePayload(type, data);
    } catch (err) {
      console.warn('[Supabase Realtime] Flush queued broadcast failed:', err);
    }
  }
};

const scheduleBroadcastReconnect = () => {
  if (broadcastReconnectTimer || isDisposingBroadcast || typeof window === 'undefined') return;
  broadcastReconnectTimer = setTimeout(() => {
    broadcastReconnectTimer = null;
    if (broadcastChannel) {
      isDisposingBroadcast = true;
      try {
        supabase.removeChannel(broadcastChannel);
      } catch {}
      broadcastChannel = null;
      isDisposingBroadcast = false;
    }
    isBroadcastSubscribed = false;
    initBroadcastChannel();
  }, 1500);
};

const scheduleCdcReconnect = () => {
  if (cdcReconnectTimer || isDisposingCdc || typeof window === 'undefined') return;
  const delayMs = Math.min(15000, 2000 * Math.pow(1.6, cdcReconnectAttempt));
  cdcReconnectAttempt += 1;
  cdcReconnectTimer = setTimeout(() => {
    cdcReconnectTimer = null;
    if (cdcChannel) {
      isDisposingCdc = true;
      try {
        supabase.removeChannel(cdcChannel);
      } catch {}
      cdcChannel = null;
      isDisposingCdc = false;
    }
    initCdcChannel();
  }, delayMs);
};

const initBroadcastChannel = (): RealtimeChannel => {
  if (broadcastChannel) return broadcastChannel;

  broadcastChannel = supabase.channel(BROADCAST_CHANNEL_NAME, {
    config: {
      broadcast: {
        self: false,
        ack: false,
      },
    },
  });

  broadcastChannel.on('broadcast', { event: 'data_changed' }, (payload) => {
    const inner = payload?.payload;
    if (inner?.senderId && inner.senderId === TAB_SENDER_ID) return;
    const type = inner?.type || 'remote_update';
    emitToListeners(type, inner);
  });

  broadcastChannel.subscribe((status, err) => {
    if (isDisposingBroadcast) return;
    if (status === 'SUBSCRIBED') {
      isBroadcastSubscribed = true;
      flushPendingBroadcasts().catch(() => {});
      if (hasBroadcastConnectedOnce) {
        emitToListeners('realtime_reconnected', { channel: 'broadcast', timestamp: Date.now() });
      }
      hasBroadcastConnectedOnce = true;
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      if (err) {
        console.warn('[Supabase Broadcast] Channel status:', status, err.message || err);
      }
      isBroadcastSubscribed = false;
      scheduleBroadcastReconnect();
    }
  });

  return broadcastChannel;
};

const initCdcChannel = (): RealtimeChannel => {
  if (cdcChannel) return cdcChannel;

  cdcChannel = supabase.channel(CDC_CHANNEL_NAME);

  cdcChannel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: SUPABASE_TABLE_NAME },
    (payload) => {
      emitToListeners(`postgres_${SUPABASE_TABLE_NAME}_${payload.eventType}`, payload);
    }
  );

  cdcChannel.subscribe((status, err) => {
    if (isDisposingCdc) return;
    if (status === 'SUBSCRIBED') {
      cdcReconnectAttempt = 0;
      if (hasCdcConnectedOnce) {
        emitToListeners('realtime_reconnected', { channel: 'cdc', timestamp: Date.now() });
      }
      hasCdcConnectedOnce = true;
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      if (err) {
        console.warn(
          `[Supabase CDC "${SUPABASE_TABLE_NAME}"] Status ${status}:`,
          err.message || err,
          '— Pastikan script supabase_schema.sql sudah dijalankan di SQL Editor Supabase.'
        );
      }
      scheduleCdcReconnect();
    }
  });

  return cdcChannel;
};

export const initSupabaseRealtime = (): RealtimeChannel => {
  try {
    const bChan = initBroadcastChannel();
    initCdcChannel();
    return bChan;
  } catch (err) {
    console.warn('[Supabase Realtime] Failed to initialize channels:', err);
    return null as unknown as RealtimeChannel;
  }
};

// Mulai koneksi WebSocket Realtime secepat mungkin di browser & pulihkan saat online kembali
if (typeof window !== 'undefined') {
  initSupabaseRealtime();
  window.addEventListener('online', () => {
    if (!isBroadcastSubscribed) {
      scheduleBroadcastReconnect();
    }
    cdcReconnectAttempt = 0;
    if (!cdcChannel) {
      initCdcChannel();
    }
  });
}

/**
 * Mengirimkan sinyal pembaruan data secara Real-Time ke semua klien / perangkat lain.
 * Jika kanal WebSocket masih menghubungkan/reconnect, sinyal ditampung di antrean agar tidak hilang.
 */
export const broadcastRealtimeChange = async (type: string, data?: any): Promise<void> => {
  try {
    if (!broadcastChannel) {
      initSupabaseRealtime();
    }
    if (!broadcastChannel || !isBroadcastSubscribed) {
      pendingBroadcasts.set(type, data);
      return;
    }

    await sendRealtimePayload(type, data);
  } catch (err) {
    console.warn('[Supabase Realtime] Send broadcast failed, queuing:', err);
    pendingBroadcasts.set(type, data);
  }
};

/**
 * Mendaftarkan callback untuk menerima event perubahan data secara live dari Supabase
 */
export const subscribeToRealtimeChanges = (callback: (type: string, payload?: any) => void): (() => void) => {
  listeners.add(callback);
  if (!broadcastChannel || !cdcChannel) {
    initSupabaseRealtime();
  }

  return () => {
    listeners.delete(callback);
  };
};

export const SUPABASE_SCHEMA_SQL = `-- ==============================================================================
-- SKEMA DATABASE TUNGGAL (TABEL: "S-IMPEL DIGITAL") & REALTIME
-- Proyek Supabase: nzbaqerfaxjjrwhlaway
-- URL: https://nzbaqerfaxjjrwhlaway.supabase.co
-- Nama Tabel Utama (Table Editor): S-IMPEL DIGITAL
-- Jalankan seluruh skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL UTAMA: public."S-IMPEL DIGITAL"
CREATE TABLE IF NOT EXISTS public."S-IMPEL DIGITAL" (
    "id" TEXT PRIMARY KEY,
    "entity_type" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "nama" TEXT DEFAULT '',
    "kode" TEXT DEFAULT '',
    "kategori" TEXT DEFAULT '',
    "role" TEXT DEFAULT '',
    "username" TEXT DEFAULT '',
    "mataLombaId" TEXT DEFAULT '',
    "pesertaId" TEXT DEFAULT '',
    "juriId" TEXT DEFAULT '',
    "voterId" TEXT DEFAULT '',
    "votingCategoryId" TEXT DEFAULT '',
    "totalNilai" NUMERIC DEFAULT 0,
    "jumlahVote" INTEGER DEFAULT 0,
    "status" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_simpel_digital_entity_type ON public."S-IMPEL DIGITAL" ("entity_type");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_mata_lomba ON public."S-IMPEL DIGITAL" ("mataLombaId");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_peserta ON public."S-IMPEL DIGITAL" ("pesertaId");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_status ON public."S-IMPEL DIGITAL" ("status");

-- ==============================================================================
-- 2. ROW LEVEL SECURITY (RLS) & POLICY AKSES PENUH (ANON / GUEST & AUTHENTICATED)
-- ==============================================================================
ALTER TABLE public."S-IMPEL DIGITAL" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access S-IMPEL DIGITAL" ON public."S-IMPEL DIGITAL";
CREATE POLICY "Allow anon full access S-IMPEL DIGITAL"
ON public."S-IMPEL DIGITAL"
FOR ALL
TO anon
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated full access S-IMPEL DIGITAL" ON public."S-IMPEL DIGITAL";
CREATE POLICY "Allow authenticated full access S-IMPEL DIGITAL"
ON public."S-IMPEL DIGITAL"
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ==============================================================================
-- 3. HAK AKSES SCHEMA PUBLIC (MEMASTIKAN CRUD & REALTIME BERJALAN LANCAR)
-- ==============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public."S-IMPEL DIGITAL" TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ==============================================================================
-- 4. REPLICA IDENTITY FULL & PUBLIKASI SUPABASE REALTIME PADA TABEL "S-IMPEL DIGITAL"
-- (Dijalankan tepat setelah tabel dibuat agar Realtime selalu aktif 100%)
-- ==============================================================================
ALTER TABLE public."S-IMPEL DIGITAL" REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public."S-IMPEL DIGITAL";
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 5. STORAGE BUCKET: S-IMPEL DIGITAL & POLICY AKSES PUBLIK (AMAN TERISOLASI)
-- ==============================================================================
DO $$
BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('S-IMPEL DIGITAL', 'S-IMPEL DIGITAL', true)
    ON CONFLICT (id) DO UPDATE SET public = true;

    DROP POLICY IF EXISTS "S-IMPEL DIGITAL Public Read" ON storage.objects;
    CREATE POLICY "S-IMPEL DIGITAL Public Read"
    ON storage.objects FOR SELECT
    TO anon, authenticated
    USING (bucket_id = 'S-IMPEL DIGITAL');

    DROP POLICY IF EXISTS "S-IMPEL DIGITAL Public Insert" ON storage.objects;
    CREATE POLICY "S-IMPEL DIGITAL Public Insert"
    ON storage.objects FOR INSERT
    TO anon, authenticated
    WITH CHECK (bucket_id = 'S-IMPEL DIGITAL');

    DROP POLICY IF EXISTS "S-IMPEL DIGITAL Public Update" ON storage.objects;
    CREATE POLICY "S-IMPEL DIGITAL Public Update"
    ON storage.objects FOR UPDATE
    TO anon, authenticated
    USING (bucket_id = 'S-IMPEL DIGITAL')
    WITH CHECK (bucket_id = 'S-IMPEL DIGITAL');

    DROP POLICY IF EXISTS "S-IMPEL DIGITAL Public Delete" ON storage.objects;
    CREATE POLICY "S-IMPEL DIGITAL Public Delete"
    ON storage.objects FOR DELETE
    TO anon, authenticated
    USING (bucket_id = 'S-IMPEL DIGITAL');

    GRANT USAGE ON SCHEMA storage TO anon, authenticated;
    GRANT ALL PRIVILEGES ON TABLE storage.buckets TO anon, authenticated;
    GRANT ALL PRIVILEGES ON TABLE storage.objects TO anon, authenticated;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Storage bucket/policy dilewati (%). Silakan buat bucket "S-IMPEL DIGITAL" (Public) lewat menu Storage jika diperlukan.', SQLERRM;
END $$;`;
