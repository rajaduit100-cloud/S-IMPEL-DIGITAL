import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

// Supabase Connection Credentials (Proyek: fknluftshbuqefrfryua)
// Note: When URL includes '/rest/v1/', strip it to get the standard Supabase Project Origin
const rawUrl = import.meta.env?.VITE_SUPABASE_URL || 'https://fknluftshbuqefrfryua.supabase.co/rest/v1/';
export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

export const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZrbmx1ZnRzaGJ1cWVmcmZyeXVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNjA4ODAsImV4cCI6MjExMjczNjg4MH0.Lxdi-04AO_UDjIl6CHNIk-OR9zNRwVFqlzacz2jtQ9Q';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_qh3-H4gzcGCVjeDOt2QcGA_pXzQ2BWl';

export const SUPABASE_STORAGE_BUCKET =
  import.meta.env?.VITE_SUPABASE_STORAGE_BUCKET || 'S-IMPEL DIGITAL';

// Service Role Key: Digunakan khusus untuk operasi server-side / admin backend dengan bypass RLS
export const SUPABASE_SERVICE_ROLE_KEY =
  import.meta.env?.SUPABASE_SERVICE_ROLE_KEY || '';

export const SUPABASE_SECRET_KEY =
  import.meta.env?.SUPABASE_SECRET_KEY || '';

/**
 * 1. Client-Side Supabase Client (Singleton Public & Anon)
 * Digunakan untuk seluruh operasi browser, Storage ('S-IMPEL DIGITAL'), dan Realtime Subscriptions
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
 * Server-Side / Admin Client Factory
 * Gunakan hanya jika dijalankan di Node.js / backend route yang aman
 */
export const getSupabaseAdmin = (): SupabaseClient => {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};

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
 * 2. Supabase Real-Time Broadcast & Postgres CDC Subscription Service
 * Menyediakan kanal sinkronisasi live real-time cepat & akurat antar semua perangkat pengguna
 */
const CHANNEL_NAME = 'simpel_digital_realtime_v1';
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
          self: false, // Jangan kirim kembali ke tab pengirim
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

    // B. Dengarkan Postgres CDC (Change Data Capture) untuk seluruh tabel database
    realtimeChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      (payload) => {
        emitToListeners(`postgres_${payload.table}_${payload.eventType}`, payload);
      }
    );

    // Subscribe ke kanal dengan auto-reconnect cepat & catch-up sync bila terhubung kembali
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
-- SKEMA DATABASE & STORAGE LENGKAP: APLIKASI PENILAIAN LOMBA DIGITAL (S-IMPEL DIGITAL)
-- Proyek Supabase: fknluftshbuqefrfryua
-- URL: https://fknluftshbuqefrfryua.supabase.co
-- Nama Storage Bucket: S-IMPEL DIGITAL
-- Jalankan skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL: event_config (Pengaturan Informasi Acara, Background, BGM & DANA)
CREATE TABLE IF NOT EXISTS public.event_config (
    "id" TEXT PRIMARY KEY DEFAULT 'default_config',
    "judulKegiatan" TEXT DEFAULT 'APLIKASI PENILAIAN LOMBA DIGITAL',
    "subJudul" TEXT DEFAULT 'S-IMPEL DIGITAL: Sistem Penilaian Digital Terintegrasi & Voting Berbayar',
    "deskripsi" TEXT DEFAULT 'Ajang bergengsi kejuaraan dengan transparansi penilaian dewan juri secara real-time dan voting berbayar.',
    "tempat" TEXT DEFAULT 'Jawa Barat',
    "tanggalWaktu" TEXT DEFAULT 'Hari, Tanggal Bulan Tahun | 08:00 WIB s.d Selesai',
    "penyelenggara" TEXT DEFAULT 'S-IMPEL DIGITAL',
    "logoUrl" TEXT DEFAULT '',
    "backgroundUrl" TEXT DEFAULT '',
    "backgroundColor" TEXT DEFAULT '#fefce8',
    "primaryColor" TEXT DEFAULT '#b45309',
    "secondaryColor" TEXT DEFAULT '#b91c1c',
    "videoTeaserUrl" TEXT DEFAULT '',
    "bgmAudioUrl" TEXT DEFAULT '',
    "bgmEnabled" BOOLEAN DEFAULT true,
    "bgmVolume" NUMERIC DEFAULT 0.35,
    "peraturanLomba" JSONB DEFAULT '[]'::jsonb,
    "nomorDanaAdmin" TEXT DEFAULT '081314420312',
    "namaAkunDana" TEXT DEFAULT 'S-IMPEL DIGITAL (081314420312)',
    "qrisImageUrl" TEXT DEFAULT '',
    "votingClosed" BOOLEAN DEFAULT false,
    "danaTransferDisabled" BOOLEAN DEFAULT false,
    "autoApproveWebhookEnabled" BOOLEAN DEFAULT false,
    "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 2. TABEL: users (Akun Super Admin, Shadow Admin, Dewan Juri, dan Voter)
CREATE TABLE IF NOT EXISTS public.users (
    "id" TEXT PRIMARY KEY,
    "username" TEXT UNIQUE NOT NULL,
    "password" TEXT,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "phone" TEXT,
    "avatarUrl" TEXT DEFAULT '',
    "assignedMataLombaIds" JSONB DEFAULT '[]'::jsonb,
    "voteBalance" INTEGER DEFAULT 0,
    "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 3. TABEL: mata_lomba (Cabang Mata Lomba, Paket Lomba & Kriteria Penilaian)
CREATE TABLE IF NOT EXISTS public.mata_lomba (
    "id" TEXT PRIMARY KEY,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kategori" TEXT,
    "deskripsi" TEXT,
    "lokasi" TEXT,
    "jadwal" TEXT,
    "durasiMaksimalMenit" INTEGER DEFAULT 10,
    "durasiTargetDetik" INTEGER DEFAULT 420,
    "kriteriaList" JSONB DEFAULT '[]'::jsonb,
    "assignedJuriIds" JSONB DEFAULT '[]'::jsonb,
    "icon" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 4. TABEL: peserta (Daftar Peserta Perlombaan)
CREATE TABLE IF NOT EXISTS public.peserta (
    "id" TEXT PRIMARY KEY,
    "nomorUrut" INTEGER NOT NULL,
    "nomorDada" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "asalInstansi" TEXT,
    "mataLombaId" TEXT,
    "kategori" TEXT DEFAULT '',
    "kontak" TEXT DEFAULT '',
    "fotoUrl" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 5. TABEL: submissions (Lembar Nilai, Waktu Manual, Pelanggaran & Tanda Tangan Juri)
CREATE TABLE IF NOT EXISTS public.submissions (
    "id" TEXT PRIMARY KEY,
    "mataLombaId" TEXT NOT NULL,
    "pesertaId" TEXT NOT NULL,
    "juriId" TEXT NOT NULL,
    "juriNama" TEXT NOT NULL,
    "waktuPengerjaanDetik" INTEGER DEFAULT 0,
    "nilaiKriteria" JSONB DEFAULT '[]'::jsonb,
    "pelanggaranList" JSONB DEFAULT '[]'::jsonb,
    "totalPengurangan" NUMERIC DEFAULT 0,
    "totalNilai" NUMERIC DEFAULT 0,
    "catatanJuri" TEXT DEFAULT '',
    "tandaTanganUrl" TEXT DEFAULT '',
    "paktaIntegritasDisetujui" BOOLEAN DEFAULT true,
    "status" TEXT DEFAULT 'pending',
    "adminNotes" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "approvedAt" TIMESTAMPTZ,
    "approvedBy" TEXT
);

-- 6. TABEL: voting_categories (Kategori Voting Berbayar)
CREATE TABLE IF NOT EXISTS public.voting_categories (
    "id" TEXT PRIMARY KEY,
    "nama" TEXT NOT NULL,
    "deskripsi" TEXT DEFAULT '',
    "hargaPerVote" NUMERIC DEFAULT 5000,
    "mataLombaId" TEXT,
    "isActive" BOOLEAN DEFAULT true,
    "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- 7. TABEL: topup_requests (Pengajuan Topup Saldo Vote via QRIS DANA)
CREATE TABLE IF NOT EXISTS public.topup_requests (
    "id" TEXT PRIMARY KEY,
    "voterId" TEXT NOT NULL,
    "voterNama" TEXT NOT NULL,
    "jumlahVote" INTEGER DEFAULT 1,
    "hargaTotal" NUMERIC DEFAULT 5000,
    "metode" TEXT DEFAULT 'DANA_QRIS',
    "nomorDanaTujuan" TEXT DEFAULT '081314420312',
    "buktiTransferUrl" TEXT DEFAULT '',
    "pengirimNama" TEXT NOT NULL,
    "pengirimNomorHp" TEXT DEFAULT '',
    "status" TEXT DEFAULT 'pending',
    "catatanAdmin" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "approvedAt" TIMESTAMPTZ
);

-- 8. TABEL: vote_records (Rekam Jejak Transaksi Vote Masuk)
CREATE TABLE IF NOT EXISTS public.vote_records (
    "id" TEXT PRIMARY KEY,
    "votingCategoryId" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "pesertaId" TEXT NOT NULL,
    "jumlahVote" INTEGER DEFAULT 1,
    "createdAt" TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) & POLICY AKSES CRUD (ANON & AUTHENTICATED)
-- ==============================================================================
ALTER TABLE public.event_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mata_lomba ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peserta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vote_records ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('event_config', 'users', 'mata_lomba', 'peserta', 'submissions', 'voting_categories', 'topup_requests', 'vote_records')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Allow anon full access" ON public.%I;', tbl);
        EXECUTE format('CREATE POLICY "Allow anon full access" ON public.%I FOR ALL TO anon USING (true) WITH CHECK (true);', tbl);

        EXECUTE format('DROP POLICY IF EXISTS "Allow authenticated full access" ON public.%I;', tbl);
        EXECUTE format('CREATE POLICY "Allow authenticated full access" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true);', tbl);
    END LOOP;
END $$;

-- ==============================================================================
-- STORAGE BUCKET: S-IMPEL DIGITAL & POLICY AKSES PUBLIK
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

-- ==============================================================================
-- HAK AKSES PENUH SCHEMA PUBLIC & STORAGE (MINIMALISIR PEMBATASAN AKSES)
-- ==============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE storage.buckets TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE storage.objects TO anon, authenticated;

-- ==============================================================================
-- REPLICA IDENTITY FULL & SUPABASE REALTIME REPLICATION
-- ==============================================================================
ALTER TABLE public.event_config REPLICA IDENTITY FULL;
ALTER TABLE public.users REPLICA IDENTITY FULL;
ALTER TABLE public.mata_lomba REPLICA IDENTITY FULL;
ALTER TABLE public.peserta REPLICA IDENTITY FULL;
ALTER TABLE public.submissions REPLICA IDENTITY FULL;
ALTER TABLE public.voting_categories REPLICA IDENTITY FULL;
ALTER TABLE public.topup_requests REPLICA IDENTITY FULL;
ALTER TABLE public.vote_records REPLICA IDENTITY FULL;

DO $$
DECLARE
    rt_tbl text;
BEGIN
    FOR rt_tbl IN
        SELECT unnest(ARRAY[
            'event_config',
            'users',
            'mata_lomba',
            'peserta',
            'submissions',
            'voting_categories',
            'topup_requests',
            'vote_records'
        ])
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', rt_tbl);
        EXCEPTION
            WHEN duplicate_object THEN NULL;
        END;
    END LOOP;
END $$;`;
