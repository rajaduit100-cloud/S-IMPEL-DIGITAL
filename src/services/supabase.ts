import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

// Supabase Connection Credentials
// Note: When URL includes '/rest/v1/', strip it to get the standard Supabase Project Origin
const rawUrl = import.meta.env?.VITE_SUPABASE_URL || 'https://sterzffkhjvfzmplrqem.supabase.co/rest/v1/';
export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

export const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN0ZXJ6ZmZraGp2ZnptcGxycWVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNTY4MTcsImV4cCI6MjExMjczMjgxN30.7QMbDv5VXWg46SYzCheMvEKlGqTrMFO_GkBZOkP8iEo';

export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_nG2YaJmgwt_28IGbUzNubw_EZFPZTT3';

// Service Role Key: Digunakan khusus untuk operasi server-side / admin backend dengan bypass RLS
export const SUPABASE_SERVICE_ROLE_KEY =
  import.meta.env?.SUPABASE_SERVICE_ROLE_KEY ||
  '';

export const SUPABASE_SECRET_KEY =
  import.meta.env?.SUPABASE_SECRET_KEY ||
  '';

/**
 * 1. Client-Side Supabase Client (Public & Anon)
 * Digunakan untuk operasi publik di browser, autentikasi voter/juri, dan Realtime Subscriptions
 */
export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

/**
 * Server-Side / Admin Client Factory
 * Gunakan hanya jika dijalankan di Node.js / backend route yang aman
 */
export const getSupabaseAdmin = (): SupabaseClient => {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};

/**
 * 2. Supabase Real-Time Broadcast & Subscription Service
 * Menyediakan kanal sinkronisasi live real-time antar perangkat dan jendela browser
 */
const CHANNEL_NAME = 'simpel_digital_realtime_v1';
let realtimeChannel: RealtimeChannel | null = null;
const listeners = new Set<(event: string, payload?: any) => void>();

export const initSupabaseRealtime = (): RealtimeChannel => {
  if (realtimeChannel) {
    return realtimeChannel;
  }

  try {
    realtimeChannel = supabase.channel(CHANNEL_NAME, {
      config: {
        broadcast: {
          self: false, // Jangan kirim kembali ke jendela/tab pengirim
        },
      },
    });

    // A. Dengarkan Realtime Broadcast antar browser/device
    realtimeChannel.on('broadcast', { event: 'data_changed' }, (payload) => {
      const type = payload?.payload?.type || 'remote_update';
      listeners.forEach((callback) => {
        try {
          callback(type, payload?.payload);
        } catch (err) {
          console.warn('[Supabase Realtime] Listener error:', err);
        }
      });
    });

    // B. Dengarkan Postgres CDC (Change Data Capture) jika tabel database ada
    realtimeChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      (payload) => {
        listeners.forEach((callback) => {
          try {
            callback(`postgres_${payload.table}_${payload.eventType}`, payload);
          } catch (err) {
            console.warn('[Supabase Realtime] Postgres CDC listener error:', err);
          }
        });
      }
    );

    // Subscribe ke kanal
    realtimeChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        // Connected to Supabase Realtime
      } else if (status === 'CHANNEL_ERROR') {
        console.warn('[Supabase Realtime] Channel subscription error');
      }
    });

    return realtimeChannel;
  } catch (err) {
    console.warn('[Supabase Realtime] Failed to initialize channel:', err);
    return null as unknown as RealtimeChannel;
  }
};

/**
 * Mengirimkan sinyal pembaruan data secara Real-Time ke semua klien / perangkat lain
 */
export const broadcastRealtimeChange = async (type: string, data?: any): Promise<void> => {
  try {
    if (!realtimeChannel) {
      initSupabaseRealtime();
    }
    if (realtimeChannel) {
      await realtimeChannel.send({
        type: 'broadcast',
        event: 'data_changed',
        payload: {
          type,
          data,
          timestamp: Date.now(),
        },
      });
    }
  } catch (err) {
    console.warn('[Supabase Realtime] Send broadcast failed:', err);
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
-- SKEMA DATABASE LENGKAP: APLIKASI PENILAIAN LOMBA DIGITAL (S-IMPEL DIGITAL)
-- Proyek Supabase: sterzffkhjvfzmplrqem
-- URL: https://sterzffkhjvfzmplrqem.supabase.co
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
