-- ==============================================================================
-- SKEMA DATABASE UTAMA (TABEL: "SIMPEL DIGITAL") & SUPABASE REALTIME
-- Proyek Supabase: mrbrmkbtidbtubzfhykd
-- URL: https://mrbrmkbtidbtubzfhykd.supabase.co
-- Nama Proyek / Tabel Utama (Table Editor): SIMPEL DIGITAL
-- Jalankan seluruh skrip ini di menu "SQL Editor" pada Dashboard Supabase Anda.
-- ==============================================================================

-- 1. TABEL UTAMA: public."SIMPEL DIGITAL" (Memuat seluruh data aplikasi secara lengkap)
CREATE TABLE IF NOT EXISTS public."SIMPEL DIGITAL" (
    "id" TEXT PRIMARY KEY,
    "entity_type" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "nama" TEXT DEFAULT '',
    "kode" TEXT DEFAULT '',
    "kategori" TEXT DEFAULT '',
    "role" TEXT DEFAULT '',
    "username" TEXT DEFAULT '',
    "phone" TEXT DEFAULT '',
    "asalInstansi" TEXT DEFAULT '',
    "paketLomba" TEXT DEFAULT '',
    "mataLombaId" TEXT DEFAULT '',
    "pesertaId" TEXT DEFAULT '',
    "juriId" TEXT DEFAULT '',
    "voterId" TEXT DEFAULT '',
    "votingCategoryId" TEXT DEFAULT '',
    "totalNilai" NUMERIC DEFAULT 0,
    "jumlahVote" INTEGER DEFAULT 0,
    "hargaTotal" NUMERIC DEFAULT 0,
    "status" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

-- Pastikan kolom tambahan selalu tersedia jika tabel sudah dibuat sebelumnya
ALTER TABLE public."SIMPEL DIGITAL" ADD COLUMN IF NOT EXISTS "phone" TEXT DEFAULT '';
ALTER TABLE public."SIMPEL DIGITAL" ADD COLUMN IF NOT EXISTS "asalInstansi" TEXT DEFAULT '';
ALTER TABLE public."SIMPEL DIGITAL" ADD COLUMN IF NOT EXISTS "paketLomba" TEXT DEFAULT '';
ALTER TABLE public."SIMPEL DIGITAL" ADD COLUMN IF NOT EXISTS "hargaTotal" NUMERIC DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_simpel_digital_entity_type ON public."SIMPEL DIGITAL" ("entity_type");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_mata_lomba ON public."SIMPEL DIGITAL" ("mataLombaId");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_peserta ON public."SIMPEL DIGITAL" ("pesertaId");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_status ON public."SIMPEL DIGITAL" ("status");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_username ON public."SIMPEL DIGITAL" ("username");
CREATE INDEX IF NOT EXISTS idx_simpel_digital_updated_at ON public."SIMPEL DIGITAL" ("updatedAt" DESC);

-- ==============================================================================
-- 2. ROW LEVEL SECURITY (RLS) & POLICY AKSES PENUH (ANON / GUEST & AUTHENTICATED)
-- ==============================================================================
ALTER TABLE public."SIMPEL DIGITAL" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access SIMPEL DIGITAL" ON public."SIMPEL DIGITAL";
CREATE POLICY "Allow anon full access SIMPEL DIGITAL"
ON public."SIMPEL DIGITAL"
FOR ALL
TO anon
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated full access SIMPEL DIGITAL" ON public."SIMPEL DIGITAL";
CREATE POLICY "Allow authenticated full access SIMPEL DIGITAL"
ON public."SIMPEL DIGITAL"
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ==============================================================================
-- 3. HAK AKSES SCHEMA PUBLIC (MEMASTIKAN CRUD & REALTIME BERJALAN LANCAR)
-- ==============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public."SIMPEL DIGITAL" TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ==============================================================================
-- 4. REPLICA IDENTITY FULL & PUBLIKASI SUPABASE REALTIME PADA TABEL "SIMPEL DIGITAL"
-- (Dijalankan tepat setelah tabel dibuat agar Realtime selalu aktif 100%)
-- ==============================================================================
ALTER TABLE public."SIMPEL DIGITAL" REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public."SIMPEL DIGITAL";
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 5. STORAGE BUCKET: SIMPEL DIGITAL & POLICY AKSES PUBLIK (AMAN TERISOLASI)
-- ==============================================================================
DO $$
BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('SIMPEL DIGITAL', 'SIMPEL DIGITAL', true)
    ON CONFLICT (id) DO UPDATE SET public = true;

    DROP POLICY IF EXISTS "SIMPEL DIGITAL Public Read" ON storage.objects;
    CREATE POLICY "SIMPEL DIGITAL Public Read"
    ON storage.objects FOR SELECT
    TO anon, authenticated
    USING (bucket_id = 'SIMPEL DIGITAL');

    DROP POLICY IF EXISTS "SIMPEL DIGITAL Public Insert" ON storage.objects;
    CREATE POLICY "SIMPEL DIGITAL Public Insert"
    ON storage.objects FOR INSERT
    TO anon, authenticated
    WITH CHECK (bucket_id = 'SIMPEL DIGITAL');

    DROP POLICY IF EXISTS "SIMPEL DIGITAL Public Update" ON storage.objects;
    CREATE POLICY "SIMPEL DIGITAL Public Update"
    ON storage.objects FOR UPDATE
    TO anon, authenticated
    USING (bucket_id = 'SIMPEL DIGITAL')
    WITH CHECK (bucket_id = 'SIMPEL DIGITAL');

    DROP POLICY IF EXISTS "SIMPEL DIGITAL Public Delete" ON storage.objects;
    CREATE POLICY "SIMPEL DIGITAL Public Delete"
    ON storage.objects FOR DELETE
    TO anon, authenticated
    USING (bucket_id = 'SIMPEL DIGITAL');

    GRANT USAGE ON SCHEMA storage TO anon, authenticated;
    GRANT ALL PRIVILEGES ON TABLE storage.buckets TO anon, authenticated;
    GRANT ALL PRIVILEGES ON TABLE storage.objects TO anon, authenticated;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Storage bucket/policy dilewati (%). Silakan buat bucket "SIMPEL DIGITAL" (Public) lewat menu Storage jika diperlukan.', SQLERRM;
END $$;
