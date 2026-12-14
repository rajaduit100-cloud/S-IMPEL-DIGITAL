-- ==============================================================================
-- SKEMA DATABASE TUNGGAL (TABEL: "S-IMPEL DIGITAL") & REALTIME
-- Proyek Supabase: nzbaqerfaxjjrwhlaway
-- URL: https://nzbaqerfaxjjrwhlaway.supabase.co
-- Nama Tabel Utama (Table Editor): S-IMPEL DIGITAL
-- Jalankan seluruh skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL UTAMA: public."S-IMPEL DIGITAL"
-- Menyimpan seluruh data aplikasi (event_config, users, mata_lomba, peserta,
-- submissions, voting_categories, topup_requests, vote_records) secara terstruktur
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
-- (Dijalankan sebelum blok Storage agar Realtime selalu aktif tanpa terhambat izin storage)
-- ==============================================================================
ALTER TABLE public."S-IMPEL DIGITAL" REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public."S-IMPEL DIGITAL";
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 5. STORAGE BUCKET: S-IMPEL DIGITAL & POLICY AKSES PUBLIK (OPSIONAL MEDIA)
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
END $$;
