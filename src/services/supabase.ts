import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

// Supabase Connection Credentials (Proyek: fidnvsdhyswsbnlwifnu)
// Project URL tanpa '/rest/v1/' untuk inisialisasi resmi @supabase/supabase-js
const rawUrl = import.meta.env?.VITE_SUPABASE_URL || 'https://fidnvsdhyswsbnlwifnu.supabase.co';
export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

export const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZpZG52c2RoeXN3c2JubHdpZm51Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNDk3NDEsImV4cCI6MjExMjgyNTc0MX0.IKlwEhM7tSmacMtkWCVyernsJoFFj1QFxUy9p3G_Emo';

export const SUPABASE_TABLE_NAME = 'sirekap';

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
 * 2. Supabase Real-Time Broadcast & Postgres CDC Subscription Service (Tabel: sirekap)
 * Menyediakan kanal sinkronisasi live real-time cepat & akurat antar semua pengguna dan perangkat
 */
const CHANNEL_NAME = 'sirekap_realtime_channel_v1';
const TAB_SENDER_ID = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const MAX_BROADCAST_DATA_CHARS = 180000;

let realtimeChannel: RealtimeChannel | null = null;
let isChannelSubscribed = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let hasConnectedOnce = false;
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
  if (!realtimeChannel || !isChannelSubscribed) return;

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

  await realtimeChannel.send({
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
  if (!realtimeChannel || !isChannelSubscribed || pendingBroadcasts.size === 0) return;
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

const scheduleReconnect = () => {
  if (reconnectTimer || typeof window === 'undefined') return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (realtimeChannel) {
      try {
        supabase.removeChannel(realtimeChannel);
      } catch {}
      realtimeChannel = null;
    }
    isChannelSubscribed = false;
    initSupabaseRealtime();
  }, 1200);
};

export const initSupabaseRealtime = (): RealtimeChannel => {
  if (realtimeChannel) {
    return realtimeChannel;
  }

  try {
    realtimeChannel = supabase.channel(CHANNEL_NAME, {
      config: {
        broadcast: {
          self: false, // Jangan kirim broadcast kembali ke tab pengirim
          ack: false,
        },
      },
    });

    // A. Dengarkan Realtime Broadcast antar browser/device
    realtimeChannel.on('broadcast', { event: 'data_changed' }, (payload) => {
      const inner = payload?.payload;
      if (inner?.senderId && inner.senderId === TAB_SENDER_ID) return;
      const type = inner?.type || 'remote_update';
      emitToListeners(type, inner);
    });

    // B. Dengarkan Postgres CDC (INSERT, UPDATE, DELETE) langsung pada tabel 'sirekap'
    realtimeChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SUPABASE_TABLE_NAME },
      (payload) => {
        emitToListeners(`postgres_${SUPABASE_TABLE_NAME}_${payload.eventType}`, payload);
      }
    );

    // Subscribe ke kanal dengan auto-reconnect & catch-up sync saat terhubung kembali
    realtimeChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        isChannelSubscribed = true;
        flushPendingBroadcasts().catch(() => {});
        if (hasConnectedOnce) {
          emitToListeners('realtime_reconnected', { timestamp: Date.now() });
        }
        hasConnectedOnce = true;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        isChannelSubscribed = false;
        scheduleReconnect();
      }
    });

    return realtimeChannel;
  } catch (err) {
    console.warn('[Supabase Realtime] Failed to initialize channel:', err);
    return null as unknown as RealtimeChannel;
  }
};

// Mulai koneksi WebSocket Realtime secepat mungkin di browser
if (typeof window !== 'undefined') {
  initSupabaseRealtime();
}

/**
 * Mengirimkan sinyal pembaruan data secara Real-Time ke semua klien / perangkat lain.
 * Jika kanal WebSocket masih menghubungkan/reconnect, sinyal ditampung di antrean agar tidak hilang.
 */
export const broadcastRealtimeChange = async (type: string, data?: any): Promise<void> => {
  try {
    if (!realtimeChannel) {
      initSupabaseRealtime();
    }
    if (!realtimeChannel || !isChannelSubscribed) {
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
  if (!realtimeChannel) {
    initSupabaseRealtime();
  }

  return () => {
    listeners.delete(callback);
  };
};

export const SUPABASE_SCHEMA_SQL = `-- ==============================================================================
-- SKEMA DATABASE TUNGGAL (TABEL: sirekap) & REALTIME - S-IMPEL DIGITAL
-- Proyek Supabase: fidnvsdhyswsbnlwifnu
-- URL: https://fidnvsdhyswsbnlwifnu.supabase.co
-- Nama Tabel Utama: sirekap
-- Jalankan seluruh skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL UTAMA: public.sirekap
CREATE TABLE IF NOT EXISTS public.sirekap (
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

CREATE INDEX IF NOT EXISTS idx_sirekap_entity_type ON public.sirekap ("entity_type");
CREATE INDEX IF NOT EXISTS idx_sirekap_mata_lomba ON public.sirekap ("mataLombaId");
CREATE INDEX IF NOT EXISTS idx_sirekap_peserta ON public.sirekap ("pesertaId");
CREATE INDEX IF NOT EXISTS idx_sirekap_status ON public.sirekap ("status");

-- ==============================================================================
-- 2. ROW LEVEL SECURITY (RLS) & POLICY AKSES PENUH (ANON / GUEST & AUTHENTICATED)
-- ==============================================================================
ALTER TABLE public.sirekap ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access sirekap" ON public.sirekap;
CREATE POLICY "Allow anon full access sirekap"
ON public.sirekap
FOR ALL
TO anon
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated full access sirekap" ON public.sirekap;
CREATE POLICY "Allow authenticated full access sirekap"
ON public.sirekap
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ==============================================================================
-- 3. HAK AKSES SCHEMA PUBLIC (MEMASTIKAN CRUD & REALTIME BERJALAN LANCAR)
-- ==============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.sirekap TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ==============================================================================
-- 4. STORAGE BUCKET: S-IMPEL DIGITAL & POLICY AKSES PUBLIK
-- ==============================================================================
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

-- ==============================================================================
-- 5. REPLICA IDENTITY FULL & PUBLIKASI SUPABASE REALTIME PADA TABEL sirekap
-- ==============================================================================
ALTER TABLE public.sirekap REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sirekap;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;`;
