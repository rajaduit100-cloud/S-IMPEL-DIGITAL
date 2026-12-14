-- ==============================================================================
-- SKEMA DATABASE TUNGGAL (TABEL: sirekap) & REALTIME - S-IMPEL DIGITAL
-- Proyek Supabase: fidnvsdhyswsbnlwifnu
-- URL: https://fidnvsdhyswsbnlwifnu.supabase.co
-- Nama Tabel Utama: sirekap
-- Jalankan seluruh skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL UTAMA: public.sirekap
-- Menyimpan seluruh data aplikasi (event_config, users, mata_lomba, peserta,
-- submissions, voting_categories, topup_requests, vote_records) secara terstruktur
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
-- 4. STORAGE BUCKET: S-IMPEL DIGITAL & POLICY AKSES PUBLIK (OPSIONAL MEDIA)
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
END $$;
