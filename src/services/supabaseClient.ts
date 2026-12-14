/**
 * Supabase Client & CRUD Helpers untuk Aplikasi Penilaian Lomba Digital ("aplikasilomba")
 * Terhubung ke tabel tunggal 'sirekap' dengan Supabase Realtime CDC.
 */
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_TABLE_NAME } from './supabase';
import { NilaiSubmission, Peserta, VoteRecord } from '../types';

// Re-export client utama (tanpa service_role key di frontend)
export { supabase, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_TABLE_NAME };

/**
 * Google OAuth Login Function via Supabase
 */
export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error) {
    console.error('[Supabase OAuth] Error signing in with Google:', error.message);
    throw error;
  }

  return data;
}

export async function signOutFromSupabase() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.warn('[Supabase OAuth] Error signing out:', error.message);
  }
}

export function onAuthStateChange(callback: (event: string, session: any) => void) {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => {
    subscription?.unsubscribe();
  };
}

/**
 * 1. OPERASI SELECT: Mengambil daftar peserta perlombaan dari tabel 'sirekap'
 */
export async function getPesertaFromSupabase(mataLombaId?: string): Promise<{ data: Peserta[] | null; error: any }> {
  try {
    let query = supabase
      .from(SUPABASE_TABLE_NAME)
      .select('*')
      .eq('entity_type', 'peserta');

    if (mataLombaId) {
      query = query.eq('mataLombaId', mataLombaId);
    }

    const { data, error } = await query;
    const mapped = Array.isArray(data)
      ? data
          .map((row: any) => (row?.data ? { ...row.data, id: row.data.id || row.id } : row))
          .sort((a: Peserta, b: Peserta) => (a.nomorUrut || 0) - (b.nomorUrut || 0))
      : null;
    return { data: mapped as Peserta[] | null, error };
  } catch (err) {
    console.warn('[Supabase SELECT] Gagal mengambil peserta:', err);
    return { data: null, error: err };
  }
}

/**
 * 2. OPERASI INSERT: Menyimpan lembar nilai juri baru ke tabel 'sirekap'
 */
export async function insertSubmissionToSupabase(
  submission: Partial<NilaiSubmission>
): Promise<{ data: any; error: any }> {
  try {
    const id = submission.id || `sub_${Date.now()}`;
    const payloadData = {
      id,
      mataLombaId: submission.mataLombaId || '',
      pesertaId: submission.pesertaId || '',
      juriId: submission.juriId || '',
      juriNama: submission.juriNama || '',
      waktuPengerjaanDetik: submission.waktuPengerjaanDetik || 0,
      totalNilai: submission.totalNilai || 0,
      totalPengurangan: submission.totalPengurangan || 0,
      nilaiKriteria: submission.nilaiKriteria || [],
      pelanggaranList: submission.pelanggaranList || [],
      catatanJuri: submission.catatanJuri || '',
      tandaTanganUrl: submission.tandaTanganUrl || '',
      paktaIntegritasDisetujui: submission.paktaIntegritasDisetujui ?? true,
      status: submission.status || 'pending',
      createdAt: submission.createdAt || new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from(SUPABASE_TABLE_NAME)
      .upsert([
        {
          id,
          entity_type: 'submissions',
          data: payloadData,
          mataLombaId: payloadData.mataLombaId,
          pesertaId: payloadData.pesertaId,
          juriId: payloadData.juriId,
          totalNilai: payloadData.totalNilai,
          status: payloadData.status,
          createdAt: payloadData.createdAt,
          updatedAt: new Date().toISOString(),
        },
      ], { onConflict: 'id' })
      .select();

    return { data, error };
  } catch (err) {
    console.warn('[Supabase INSERT] Gagal menyimpan submission:', err);
    return { data: null, error: err };
  }
}

/**
 * 3. OPERASI UPDATE: Memperbarui status persetujuan nilai di tabel 'sirekap'
 */
export async function updateSubmissionStatusInSupabase(
  submissionId: string,
  status: 'approved' | 'rejected',
  adminName: string
): Promise<{ data: any; error: any }> {
  try {
    const { data: existingRow } = await supabase
      .from(SUPABASE_TABLE_NAME)
      .select('*')
      .eq('id', submissionId)
      .maybeSingle();

    const approvedAt = new Date().toISOString();
    const updatedJson = {
      ...(existingRow?.data || { id: submissionId }),
      status,
      approvedAt,
      approvedBy: adminName,
    };

    const { data, error } = await supabase
      .from(SUPABASE_TABLE_NAME)
      .update({
        status,
        data: updatedJson,
        updatedAt: approvedAt,
      })
      .eq('id', submissionId)
      .select();

    return { data, error };
  } catch (err) {
    console.warn('[Supabase UPDATE] Gagal memperbarui status submission:', err);
    return { data: null, error: err };
  }
}

/**
 * 4. OPERASI INSERT: Menyimpan rekaman voting baru ke tabel 'sirekap'
 */
export async function insertVoteToSupabase(
  voteRecord: Partial<VoteRecord>
): Promise<{ data: any; error: any }> {
  try {
    const id = voteRecord.id || `vr_${Date.now()}`;
    const payloadData = {
      id,
      votingCategoryId: voteRecord.votingCategoryId || '',
      voterId: voteRecord.voterId || '',
      pesertaId: voteRecord.pesertaId || '',
      jumlahVote: voteRecord.jumlahVote || 1,
      createdAt: voteRecord.createdAt || new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from(SUPABASE_TABLE_NAME)
      .upsert([
        {
          id,
          entity_type: 'vote_records',
          data: payloadData,
          votingCategoryId: payloadData.votingCategoryId,
          voterId: payloadData.voterId,
          pesertaId: payloadData.pesertaId,
          jumlahVote: payloadData.jumlahVote,
          createdAt: payloadData.createdAt,
          updatedAt: new Date().toISOString(),
        },
      ], { onConflict: 'id' })
      .select();

    return { data, error };
  } catch (err) {
    console.warn('[Supabase INSERT] Gagal menyimpan vote:', err);
    return { data: null, error: err };
  }
}

/**
 * 5. OPERASI REALTIME SUBSCRIPTION PADA TABEL 'sirekap'
 */
export function subscribeToSubmissionsTable(onUpdate: (payload: any) => void) {
  const channel = supabase
    .channel('simpel_digital_submissions_feed')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SUPABASE_TABLE_NAME },
      (payload) => {
        const record: any = payload.new || payload.old;
        if (!record?.entity_type || record.entity_type === 'submissions') {
          onUpdate(payload);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export default supabase;
