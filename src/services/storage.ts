import {
  EventConfig,
  KriteriaPenilaian,
  MataLomba,
  NilaiSubmission,
  ParticipantMedalTally,
  Peserta,
  RankingParticipant,
  TopupRequest,
  User,
  VoteRecord,
  VotingCategory
} from '../types';
import { supabase, SUPABASE_URL, SUPABASE_TABLE_NAME, broadcastRealtimeChange, subscribeToRealtimeChanges } from './supabase';

export const DEFAULT_PAKET_LOMBA = 'Paket Utama';
const PAKET_ICON_PREFIX = 'paket::';

type SirekapEntityType =
  | 'event_config'
  | 'users'
  | 'mata_lomba'
  | 'peserta'
  | 'submissions'
  | 'voting_categories'
  | 'topup_requests'
  | 'vote_records';

function extractPaketLomba(ml: Partial<MataLomba>): string {
  if (ml.paketLomba && ml.paketLomba.trim()) {
    return ml.paketLomba.trim();
  }
  if (ml.icon && ml.icon.startsWith(PAKET_ICON_PREFIX)) {
    const parsed = ml.icon.slice(PAKET_ICON_PREFIX.length).trim();
    if (parsed) return parsed;
  }
  return DEFAULT_PAKET_LOMBA;
}

function normalizeMataLombaItem(ml: MataLomba): MataLomba {
  const paket = extractPaketLomba(ml);
  return {
    ...ml,
    paketLomba: paket,
    icon: `${PAKET_ICON_PREFIX}${paket}`,
  };
}

function normalizeMataLombaList(list: MataLomba[]): MataLomba[] {
  return Array.isArray(list) ? list.map(normalizeMataLombaItem) : [];
}

function serializeMataLombaForSupabase(ml: MataLomba): Record<string, any> {
  const paket = extractPaketLomba(ml);
  return {
    id: ml.id,
    kode: ml.kode ?? '',
    nama: ml.nama ?? '',
    kategori: ml.kategori ?? '',
    deskripsi: ml.deskripsi ?? '',
    lokasi: ml.lokasi ?? '',
    jadwal: ml.jadwal ?? '',
    durasiMaksimalMenit: typeof ml.durasiMaksimalMenit === 'number' ? ml.durasiMaksimalMenit : 10,
    durasiTargetDetik: typeof ml.durasiTargetDetik === 'number' ? ml.durasiTargetDetik : 420,
    kriteriaList: Array.isArray(ml.kriteriaList) ? ml.kriteriaList : [],
    assignedJuriIds: Array.isArray(ml.assignedJuriIds) ? ml.assignedJuriIds : [],
    paketLomba: paket,
    icon: `${PAKET_ICON_PREFIX}${paket}`,
  };
}

function sanitizeUserForSupabase(u: User): Record<string, any> {
  return {
    id: u.id,
    username: u.username ?? '',
    password: u.password ?? null,
    name: u.name ?? '',
    role: u.role,
    phone: u.phone ?? null,
    avatarUrl: u.avatarUrl ?? '',
    assignedMataLombaIds: Array.isArray(u.assignedMataLombaIds) ? u.assignedMataLombaIds : [],
    voteBalance: typeof u.voteBalance === 'number' ? u.voteBalance : 0,
    createdAt: u.createdAt || new Date().toISOString(),
  };
}

function sanitizePesertaForSupabase(p: Peserta): Record<string, any> {
  return {
    id: p.id,
    nomorUrut: typeof p.nomorUrut === 'number' ? p.nomorUrut : 0,
    nomorDada: p.nomorDada ?? '',
    nama: p.nama ?? '',
    asalInstansi: p.asalInstansi ?? '',
    mataLombaId: p.mataLombaId ?? '',
    kategori: p.kategori ?? '',
    kontak: p.kontak ?? '',
    fotoUrl: p.fotoUrl ?? '',
  };
}

function sanitizeSubmissionForSupabase(s: NilaiSubmission): Record<string, any> {
  return {
    id: s.id,
    mataLombaId: s.mataLombaId,
    pesertaId: s.pesertaId,
    juriId: s.juriId,
    juriNama: s.juriNama ?? '',
    waktuPengerjaanDetik: typeof s.waktuPengerjaanDetik === 'number' ? s.waktuPengerjaanDetik : 0,
    nilaiKriteria: Array.isArray(s.nilaiKriteria) ? s.nilaiKriteria : [],
    pelanggaranList: Array.isArray(s.pelanggaranList) ? s.pelanggaranList : [],
    totalPengurangan: typeof s.totalPengurangan === 'number' ? s.totalPengurangan : 0,
    totalNilai: typeof s.totalNilai === 'number' ? s.totalNilai : 0,
    catatanJuri: s.catatanJuri ?? '',
    tandaTanganUrl: s.tandaTanganUrl ?? '',
    paktaIntegritasDisetujui: Boolean(s.paktaIntegritasDisetujui),
    status: s.status || 'pending',
    adminNotes: s.adminNotes ?? '',
    createdAt: s.createdAt || new Date().toISOString(),
    approvedAt: s.approvedAt ?? null,
    approvedBy: s.approvedBy ?? null,
  };
}

function sanitizeVotingCategoryForSupabase(c: VotingCategory): Record<string, any> {
  return {
    id: c.id,
    nama: c.nama ?? '',
    deskripsi: c.deskripsi ?? '',
    hargaPerVote: typeof c.hargaPerVote === 'number' ? c.hargaPerVote : 5000,
    mataLombaId: c.mataLombaId ?? null,
    isActive: c.isActive !== undefined ? Boolean(c.isActive) : true,
  };
}

function sanitizeTopupRequestForSupabase(t: TopupRequest): Record<string, any> {
  return {
    id: t.id,
    voterId: t.voterId,
    voterNama: t.voterNama ?? '',
    jumlahVote: typeof t.jumlahVote === 'number' ? t.jumlahVote : 1,
    hargaTotal: typeof t.hargaTotal === 'number' ? t.hargaTotal : 5000,
    metode: t.metode || 'DANA_QRIS',
    nomorDanaTujuan: t.nomorDanaTujuan ?? '081314420312',
    buktiTransferUrl: t.buktiTransferUrl ?? '',
    pengirimNama: t.pengirimNama ?? '',
    pengirimNomorHp: t.pengirimNomorHp ?? '',
    status: t.status || 'pending',
    catatanAdmin: t.catatanAdmin ?? '',
    createdAt: t.createdAt || new Date().toISOString(),
    approvedAt: t.approvedAt ?? null,
  };
}

function sanitizeVoteRecordForSupabase(v: VoteRecord): Record<string, any> {
  return {
    id: v.id,
    votingCategoryId: v.votingCategoryId,
    voterId: v.voterId,
    pesertaId: v.pesertaId,
    jumlahVote: typeof v.jumlahVote === 'number' ? v.jumlahVote : 1,
    createdAt: v.createdAt || new Date().toISOString(),
  };
}

function sanitizeEventConfigForSupabase(cfg: EventConfig): Record<string, any> {
  return {
    judulKegiatan: cfg.judulKegiatan ?? '',
    subJudul: cfg.subJudul ?? '',
    deskripsi: cfg.deskripsi ?? '',
    tempat: cfg.tempat ?? '',
    tanggalWaktu: cfg.tanggalWaktu ?? '',
    penyelenggara: cfg.penyelenggara ?? '',
    logoUrl: cfg.logoUrl ?? '',
    backgroundUrl: cfg.backgroundUrl ?? '',
    backgroundColor: cfg.backgroundColor ?? '#fefce8',
    primaryColor: cfg.primaryColor ?? '#b45309',
    secondaryColor: cfg.secondaryColor ?? '#b91c1c',
    videoTeaserUrl: cfg.videoTeaserUrl ?? '',
    bgmAudioUrl: cfg.bgmAudioUrl ?? '',
    bgmEnabled: Boolean(cfg.bgmEnabled),
    bgmVolume: typeof cfg.bgmVolume === 'number' ? cfg.bgmVolume : 0.35,
    peraturanLomba: Array.isArray(cfg.peraturanLomba) ? cfg.peraturanLomba : [],
    nomorDanaAdmin: cfg.nomorDanaAdmin ?? '081314420312',
    namaAkunDana: cfg.namaAkunDana ?? '',
    qrisImageUrl: cfg.qrisImageUrl ?? '',
    votingClosed: Boolean(cfg.votingClosed),
    danaTransferDisabled: Boolean(cfg.danaTransferDisabled),
    autoApproveWebhookEnabled: Boolean(cfg.autoApproveWebhookEnabled),
  };
}

function toSirekapRow(entityType: SirekapEntityType, rawItem: any): Record<string, any> {
  const now = new Date().toISOString();
  let cleanData: Record<string, any>;

  if (entityType === 'event_config') {
    cleanData = sanitizeEventConfigForSupabase(rawItem);
  } else if (entityType === 'users') {
    cleanData = sanitizeUserForSupabase(rawItem);
  } else if (entityType === 'mata_lomba') {
    cleanData = serializeMataLombaForSupabase(rawItem);
  } else if (entityType === 'peserta') {
    cleanData = sanitizePesertaForSupabase(rawItem);
  } else if (entityType === 'submissions') {
    cleanData = sanitizeSubmissionForSupabase(rawItem);
  } else if (entityType === 'voting_categories') {
    cleanData = sanitizeVotingCategoryForSupabase(rawItem);
  } else if (entityType === 'topup_requests') {
    cleanData = sanitizeTopupRequestForSupabase(rawItem);
  } else {
    cleanData = sanitizeVoteRecordForSupabase(rawItem);
  }

  const rowId = entityType === 'event_config' ? 'default_config' : String(cleanData.id || rawItem?.id || '');

  return {
    id: rowId,
    entity_type: entityType,
    data: cleanData,
    nama: String(cleanData.nama || cleanData.name || cleanData.judulKegiatan || cleanData.voterNama || cleanData.juriNama || ''),
    kode: String(cleanData.kode || cleanData.nomorDada || ''),
    kategori: String(cleanData.kategori || ''),
    role: String(cleanData.role || ''),
    username: String(cleanData.username || ''),
    mataLombaId: String(cleanData.mataLombaId || ''),
    pesertaId: String(cleanData.pesertaId || ''),
    juriId: String(cleanData.juriId || ''),
    voterId: String(cleanData.voterId || ''),
    votingCategoryId: String(cleanData.votingCategoryId || ''),
    totalNilai: Number.isFinite(Number(cleanData.totalNilai)) ? Number(cleanData.totalNilai) : 0,
    jumlahVote: Number.isFinite(Number(cleanData.jumlahVote)) ? Math.round(Number(cleanData.jumlahVote)) : 0,
    status: String(cleanData.status || ''),
    createdAt: cleanData.createdAt || now,
    updatedAt: now,
  };
}

function fromSirekapRow(row: any): any {
  if (!row || typeof row !== 'object') return null;
  if (row.data && typeof row.data === 'object' && Object.keys(row.data).length > 0) {
    if (row.entity_type === 'event_config') {
      return normalizeEventConfig(row.data);
    }
    const base = row.data.id ? row.data : { ...row.data, id: row.id };
    return row.entity_type === 'mata_lomba' ? normalizeMataLombaItem(base) : base;
  }
  const {
    entity_type: _omitEntityType,
    data: _omitData,
    updatedAt: _omitUpdatedAt,
    ...rest
  } = row;
  if (row.entity_type === 'event_config') return normalizeEventConfig(rest);
  if (row.entity_type === 'mata_lomba') return normalizeMataLombaItem(rest as MataLomba);
  return rest;
}

const STORAGE_KEYS = {
  USERS: 'simpel_users_v2',
  MATA_LOMBA: 'simpel_matalomba_v2',
  PESERTA: 'simpel_peserta_v2',
  SUBMISSIONS: 'simpel_submissions_v2',
  VOTING_CATEGORIES: 'simpel_voting_cat_v2',
  TOPUP_REQUESTS: 'simpel_topup_req_v2',
  VOTE_RECORDS: 'simpel_vote_records_v2',
  EVENT_CONFIG: 'simpel_event_config_v2',
  CURRENT_USER: 'simpel_current_user_v2',
  INITIALIZED: 'simpel_initialized_v2',
  SUPABASE_PROJECT_MARKER: 'simpel_supabase_url_v2',
};

function ensureProjectCacheClean() {
  if (typeof window === 'undefined') return;
  try {
    const activeUrl = localStorage.getItem(STORAGE_KEYS.SUPABASE_PROJECT_MARKER);
    if (activeUrl !== SUPABASE_URL) {
      Object.entries(STORAGE_KEYS).forEach(([keyName, storageKey]) => {
        if (keyName !== 'SUPABASE_PROJECT_MARKER') {
          localStorage.removeItem(storageKey);
        }
      });
      localStorage.setItem(STORAGE_KEYS.SUPABASE_PROJECT_MARKER, SUPABASE_URL);
    }
  } catch {}
}

if (typeof window !== 'undefined') {
  ensureProjectCacheClean();
}

// Default seed data
const DEFAULT_EVENT_CONFIG: EventConfig = {
  judulKegiatan: 'APLIKASI PENILAIAN LOMBA DIGITAL',
  subJudul: 'S-IMPEL DIGITAL: Sistem Penilaian Digital Terintegrasi & Voting Berbayar',
  deskripsi: 'Ajang bergengsi kejuaraan dengan transparansi penilaian dewan juri secara real-time dan voting berbayar.',
  tempat: 'Jawa Barat',
  tanggalWaktu: 'Hari, Tanggal Bulan Tahun | 08:00 WIB s.d Selesai',
  penyelenggara: 'S-IMPEL DIGITAL',
  logoUrl: '',
  backgroundUrl: '',
  backgroundColor: '#fefce8',
  primaryColor: '#b45309',
  secondaryColor: '#b91c1c',
  videoTeaserUrl: '',
  bgmAudioUrl: '',
  bgmEnabled: true,
  bgmVolume: 0.35,
  peraturanLomba: [
    'Peserta wajib hadir di ruang perlombaan maksimal 15 menit sebelum nomor urut dipanggil oleh panitia.',
    'Pencatatan waktu penyelesaian lomba dilakukan langsung oleh Dewan Juri dan menjadi penentu tie-breaker (kejuaraan jika nilai sama).',
    'Setiap bentuk kecurangan, pelanggaran batas durasi, atau pelanggaran atribut akan dikenakan pengurangan poin/penalti langsung pada lembar penilaian.',
    'Penilaian dewan juri bersifat independen, mutlak, dan disahkan melalui tanda tangan digital serta pakta integritas resmi.',
    'Voting kategori terfavorit dibuka untuk umum melalui sistem voucher berbayar resmi via QRIS DANA (081314420312).'
  ],
  nomorDanaAdmin: '081314420312',
  namaAkunDana: 'S-IMPEL DIGITAL (081314420312)',
  qrisImageUrl: '',
  votingClosed: false,
  danaTransferDisabled: false,
  autoApproveWebhookEnabled: false,
};

const DEFAULT_USERS: User[] = [
  {
    id: 'usr_superadmin',
    username: 'Usseradmin',
    password: '123#',
    name: 'Administrator Utama (Super Admin)',
    role: 'super_admin',
    phone: '081314420312',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_shadowadmin',
    username: 'coadmin',
    password: 'coadmin123',
    name: 'Budi Santoso (Admin Bayangan/Co-Admin)',
    role: 'shadow_admin',
    phone: '081298765432',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_juri1',
    username: 'juri1',
    password: 'juri123',
    name: 'Prof. Dr. Hendra Wijaya, M.Sn',
    role: 'juri',
    phone: '081234567890',
    assignedMataLombaIds: ['ml_01', 'ml_02', 'ml_03'],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_juri2',
    username: 'juri2',
    password: 'juri234',
    name: 'Dra. Hj. Siti Aminah, M.Pd',
    role: 'juri',
    phone: '081234567891',
    assignedMataLombaIds: ['ml_01', 'ml_02'],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_juri3',
    username: 'juri3',
    password: 'juri345',
    name: 'Dr. Ahmad Fauzi, S.Kom, M.T',
    role: 'juri',
    phone: '081234567892',
    assignedMataLombaIds: ['ml_01', 'ml_03'],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_juri4',
    username: 'juri4',
    password: 'juri456',
    name: 'Rina Kusuma Dewi, S.Sn, M.A',
    role: 'juri',
    phone: '081234567893',
    assignedMataLombaIds: ['ml_01', 'ml_02'],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_juri5',
    username: 'juri5',
    password: 'juri567',
    name: 'Drs. Bambang Sutrisno, M.Hum',
    role: 'juri',
    phone: '081234567894',
    assignedMataLombaIds: ['ml_01', 'ml_03'],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_voter1',
    username: 'voter1',
    password: 'voter123',
    name: 'Andi Pratama Wijaya',
    role: 'voter',
    phone: '081388990011',
    voteBalance: 15,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_voter2',
    username: 'voter2',
    password: 'voter234',
    name: 'Dewi Lestari Putri',
    role: 'voter',
    phone: '081399887766',
    voteBalance: 5,
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_MATA_LOMBA: MataLomba[] = [
  {
    id: 'ml_01',
    kode: 'ORASI-01',
    nama: 'Pidato Kebangsaan & Orasi Ilmiah',
    kategori: 'Public Speaking & Retorika',
    deskripsi: 'Kompetisi orasi gagasan kebangsaan dengan penekanan substansi, ketegasan vokal, gestur tubuh, dan kepatuhan durasi pengerjaan.',
    lokasi: 'Panggung Utama Hall A',
    jadwal: 'Sabtu, 24 Okt 2026 - 09:00 WIB',
    durasiMaksimalMenit: 10,
    durasiTargetDetik: 420, // 7 menit
    assignedJuriIds: ['usr_juri1', 'usr_juri2', 'usr_juri3', 'usr_juri4', 'usr_juri5'],
    paketLomba: 'Paket A',
    icon: 'paket::Paket A',
    kriteriaList: [
      {
        id: 'crit_1_1',
        mataLombaId: 'ml_01',
        nama: 'Kesesuaian Gagasan & Argumen',
        deskripsi: 'Kedalaman gagasan ilmiah, data pendukung, dan orisinalitas solusi pemikiran.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
      {
        id: 'crit_1_2',
        mataLombaId: 'ml_01',
        nama: 'Artikulasi, Diksi & Olah Vokal',
        deskripsi: 'Kejelasan pengucapan kata, kekuatan nada, tempo ritmis, dan kehangatan suara.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
      {
        id: 'crit_1_3',
        mataLombaId: 'ml_01',
        nama: 'Gestur, Ekspresi & Penguasaan Panggung',
        deskripsi: 'Kontak mata dengan dewan juri, keselarasan gerak tubuh, etika, dan karisma.',
        tipe: 'number',
        nilaiMaksimal: 25,
      },
      {
        id: 'crit_1_4',
        mataLombaId: 'ml_01',
        nama: 'Daya Tarik & Pesan Moral',
        deskripsi: 'Pengaruh resonansi emosional audiens dan ketepatan kesimpulan akhir pidato.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
    ],
  },
  {
    id: 'ml_02',
    kode: 'SASTRA-02',
    nama: 'Cipta & Baca Puisi Tradisional',
    kategori: 'Seni Pertunjukan & Sastra',
    deskripsi: 'Penampilan pembacaan puisi bertema warisan leluhur nusantara dengan eksplorasi penghayatan batin dan musikalitas kata.',
    lokasi: 'Teater Tertutup Gedung B',
    jadwal: 'Sabtu, 24 Okt 2026 - 13:30 WIB',
    durasiMaksimalMenit: 7,
    durasiTargetDetik: 300, // 5 menit
    assignedJuriIds: ['usr_juri1', 'usr_juri2', 'usr_juri4'],
    paketLomba: 'Paket A',
    icon: 'paket::Paket A',
    kriteriaList: [
      {
        id: 'crit_2_1',
        mataLombaId: 'ml_02',
        nama: 'Penghayatan & Penjiwaan Rasa',
        deskripsi: 'Kekuatan menangkap ruh bait puisi dan kedalaman emosionalitas ekspresi.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
      {
        id: 'crit_2_2',
        mataLombaId: 'ml_02',
        nama: 'Musikalitas Kata & Dinamika Vokal',
        deskripsi: 'Variasi intonasi nada, ritme jeda, desah, dan volume pernafasan.',
        tipe: 'number',
        nilaiMaksimal: 25,
      },
      {
        id: 'crit_2_3',
        mataLombaId: 'ml_02',
        nama: 'Kreativitas Interpretasi Teks',
        deskripsi: 'Keunikan sudut pandang pembawaan dan orisinalitas nuansa panggung.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
    ],
  },
  {
    id: 'ml_03',
    kode: 'TEKNO-03',
    nama: 'Inovasi Teknologi Tepat Guna',
    kategori: 'Sains & Rekayasa Terapan',
    deskripsi: 'Presentasi dan unjuk kerja alat prototype atau perangkat lunak aplikatif pemecah persoalan masyarakat pedesaan / perkotaan.',
    lokasi: 'Exhibition Hall C Lt. 2',
    jadwal: 'Minggu, 25 Okt 2026 - 09:30 WIB',
    durasiMaksimalMenit: 15,
    durasiTargetDetik: 600, // 10 menit
    assignedJuriIds: ['usr_juri1', 'usr_juri3', 'usr_juri5'],
    paketLomba: 'Paket B',
    icon: 'paket::Paket B',
    kriteriaList: [
      {
        id: 'crit_3_1',
        mataLombaId: 'ml_03',
        nama: 'Tingkat Kebaruan (Novelty) & Orisinalitas',
        deskripsi: 'Kekuatan inovasi rekayasa dan perbedaan nyata dari teknologi yang telah ada.',
        tipe: 'number',
        nilaiMaksimal: 30,
      },
      {
        id: 'crit_3_2',
        mataLombaId: 'ml_03',
        nama: 'Kesiapan Operasional Prototype',
        deskripsi: 'Kelayakan uji coba langsung di depan dewan juri dan efisiensi konsumsi daya.',
        tipe: 'number',
        nilaiMaksimal: 30,
      },
      {
        id: 'crit_3_3',
        mataLombaId: 'ml_03',
        nama: 'Kelayakan Ekonomi & Skalabilitas',
        deskripsi: 'Kemudahan replikasi, keterjangkauan biaya produksi, dan manfaat komersial.',
        tipe: 'checkbox',
        nilaiMaksimal: 10,
      },
    ],
  },
];

const DEFAULT_PESERTA: Peserta[] = [
  {
    id: 'pst_01',
    nomorUrut: 1,
    nomorDada: 'OR-01',
    nama: 'Muhammad Fajar Alfian',
    asalInstansi: 'SMA Negeri 1 Garuda Perkasa Jakarta',
    mataLombaId: 'ml_01',
    kategori: 'Tingkat Nasional',
    kontak: '081211112222',
  },
  {
    id: 'pst_02',
    nomorUrut: 2,
    nomorDada: 'OR-02',
    nama: 'Anindya Putri Rahayu',
    asalInstansi: 'Universitas Indonesia Emas',
    mataLombaId: 'ml_01',
    kategori: 'Tingkat Nasional',
    kontak: '081233334444',
  },
  {
    id: 'pst_03',
    nomorUrut: 3,
    nomorDada: 'OR-03',
    nama: 'Bagus Tri Wicaksono',
    asalInstansi: 'Institut Teknologi Mahardika Bandung',
    mataLombaId: 'ml_01',
    kategori: 'Tingkat Nasional',
    kontak: '081255556666',
  },
  {
    id: 'pst_04',
    nomorUrut: 4,
    nomorDada: 'OR-04',
    nama: 'Clara Shinta Maharani',
    asalInstansi: 'SMA Unggulan Bintang Cemerlang Surabaya',
    mataLombaId: 'ml_01',
    kategori: 'Tingkat Nasional',
    kontak: '081277778888',
  },
  {
    id: 'pst_05',
    nomorUrut: 1,
    nomorDada: 'ST-01',
    nama: 'Darmawan Surya Kusuma',
    asalInstansi: 'Sanggar Sastra Nusantara Yogyakarta',
    mataLombaId: 'ml_02',
    kategori: 'Umum',
    kontak: '081299990000',
  },
  {
    id: 'pst_06',
    nomorUrut: 2,
    nomorDada: 'ST-02',
    nama: 'Eka Novitasari Utami',
    asalInstansi: 'Komunitas Puisi Harmoni Solo',
    mataLombaId: 'ml_02',
    kategori: 'Umum',
    kontak: '081311223344',
  },
  {
    id: 'pst_07',
    nomorUrut: 1,
    nomorDada: 'TK-01',
    nama: 'Fikri Haikal & Tim Rekayasa',
    asalInstansi: 'Politeknik Rekayasa Mandiri Malang',
    mataLombaId: 'ml_03',
    kategori: 'Perguruan Tinggi',
    kontak: '081355667788',
  },
];

const DEFAULT_SUBMISSIONS: NilaiSubmission[] = [
  // Fajar Alfian (pst_01) by juri1
  {
    id: 'sub_01_juri1',
    mataLombaId: 'ml_01',
    pesertaId: 'pst_01',
    juriId: 'usr_juri1',
    juriNama: 'Prof. Dr. Hendra Wijaya, M.Sn',
    waktuPengerjaanDetik: 410, // 6m 50s
    nilaiKriteria: [
      { kriteriaId: 'crit_1_1', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { kriteriaId: 'crit_1_2', nilai: 8, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8] },
      { kriteriaId: 'crit_1_3', nilai: 23 },
      { kriteriaId: 'crit_1_4', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    ],
    pelanggaranList: [],
    totalPengurangan: 0,
    totalNilai: 49, // 9 + 8 + 23 + 9
    catatanJuri: 'Gagasan sangat bernas dan artikulasi jelas. Pertahankan tempo pengucapan.',
    tandaTanganUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><path d="M10 25 Q 30 5 50 25 T 90 20" stroke="%2378350f" fill="none" stroke-width="2"/></svg>',
    paktaIntegritasDisetujui: true,
    status: 'approved',
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    approvedAt: new Date(Date.now() - 3000000).toISOString(),
    approvedBy: 'Usseradmin',
  },
  // Fajar Alfian (pst_01) by juri2
  {
    id: 'sub_01_juri2',
    mataLombaId: 'ml_01',
    pesertaId: 'pst_01',
    juriId: 'usr_juri2',
    juriNama: 'Dra. Hj. Siti Aminah, M.Pd',
    waktuPengerjaanDetik: 415,
    nilaiKriteria: [
      { kriteriaId: 'crit_1_1', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { kriteriaId: 'crit_1_2', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { kriteriaId: 'crit_1_3', nilai: 22 },
      { kriteriaId: 'crit_1_4', nilai: 8, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8] },
    ],
    pelanggaranList: [],
    totalPengurangan: 0,
    totalNilai: 48,
    catatanJuri: 'Penampilan mengesankan dan etika panggung terjaga.',
    tandaTanganUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><path d="M10 20 Q 40 30 70 10 T 90 30" stroke="%2378350f" fill="none" stroke-width="2"/></svg>',
    paktaIntegritasDisetujui: true,
    status: 'approved',
    createdAt: new Date(Date.now() - 3500000).toISOString(),
    approvedAt: new Date(Date.now() - 3000000).toISOString(),
    approvedBy: 'Usseradmin',
  },
  // Anindya Putri (pst_02) by juri1
  {
    id: 'sub_02_juri1',
    mataLombaId: 'ml_01',
    pesertaId: 'pst_02',
    juriId: 'usr_juri1',
    juriNama: 'Prof. Dr. Hendra Wijaya, M.Sn',
    waktuPengerjaanDetik: 405, // 6m 45s - faster!
    nilaiKriteria: [
      { kriteriaId: 'crit_1_1', nilai: 10, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
      { kriteriaId: 'crit_1_2', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { kriteriaId: 'crit_1_3', nilai: 24 },
      { kriteriaId: 'crit_1_4', nilai: 9, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    ],
    pelanggaranList: [],
    totalPengurangan: 0,
    totalNilai: 52,
    catatanJuri: 'Luar biasa, orasi sangat membakar semangat!',
    tandaTanganUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><path d="M15 15 Q 35 35 60 15 T 85 25" stroke="%2378350f" fill="none" stroke-width="2"/></svg>',
    paktaIntegritasDisetujui: true,
    status: 'approved',
    createdAt: new Date(Date.now() - 2500000).toISOString(),
    approvedAt: new Date(Date.now() - 2000000).toISOString(),
    approvedBy: 'Usseradmin',
  },
  // Bagus Tri (pst_03) by juri1 - Pending approval
  {
    id: 'sub_03_juri1',
    mataLombaId: 'ml_01',
    pesertaId: 'pst_03',
    juriId: 'usr_juri1',
    juriNama: 'Prof. Dr. Hendra Wijaya, M.Sn',
    waktuPengerjaanDetik: 435,
    nilaiKriteria: [
      { kriteriaId: 'crit_1_1', nilai: 8, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8] },
      { kriteriaId: 'crit_1_2', nilai: 8, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8] },
      { kriteriaId: 'crit_1_3', nilai: 20 },
      { kriteriaId: 'crit_1_4', nilai: 8, checkedIndices: [1, 2, 3, 4, 5, 6, 7, 8] },
    ],
    pelanggaranList: [
      { id: 'p_01', nama: 'Kelebihan durasi 15 detik dari target', poinPengurangan: 2 }
    ],
    totalPengurangan: 2,
    totalNilai: 42,
    catatanJuri: 'Gagasan baik namun sedikit melampaui alokasi target waktu.',
    tandaTanganUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><path d="M10 20 Q 50 5 90 20" stroke="%2378350f" fill="none" stroke-width="2"/></svg>',
    paktaIntegritasDisetujui: true,
    status: 'pending',
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_VOTING_CATEGORIES: VotingCategory[] = [
  {
    id: 'vote_cat_01',
    nama: 'Juara Terfavorit Pemirsa Nasional (Kategori Utama)',
    deskripsi: 'Penghargaan bergengsi pilihan langsung publik dan audiens dari seluruh cabang lomba.',
    hargaPerVote: 5000,
    isActive: true,
  },
  {
    id: 'vote_cat_02',
    nama: 'Best Speaker & Orator Paling Inspiratif',
    deskripsi: 'Pilihan pemirsa untuk peserta dengan pengaruh orasi kebangsaan paling berbobot.',
    hargaPerVote: 5000,
    mataLombaId: 'ml_01',
    isActive: true,
  },
];

const DEFAULT_TOPUP_REQUESTS: TopupRequest[] = [
  {
    id: 'topup_01',
    voterId: 'usr_voter1',
    voterNama: 'Andi Pratama Wijaya',
    jumlahVote: 15,
    hargaTotal: 75000,
    metode: 'DANA_QRIS',
    nomorDanaTujuan: '081314420312',
    buktiTransferUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=400&q=80',
    pengirimNama: 'Andi Pratama',
    pengirimNomorHp: '081388990011',
    status: 'approved',
    catatanAdmin: 'Verifikasi sukses, dana masuk ke rekening DANA.',
    createdAt: new Date(Date.now() - 7200000).toISOString(),
    approvedAt: new Date(Date.now() - 7000000).toISOString(),
  },
  {
    id: 'topup_02',
    voterId: 'usr_voter2',
    voterNama: 'Dewi Lestari Putri',
    jumlahVote: 10,
    hargaTotal: 50000,
    metode: 'DANA_QRIS',
    nomorDanaTujuan: '081314420312',
    buktiTransferUrl: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=400&q=80',
    pengirimNama: 'Dewi Lestari',
    pengirimNomorHp: '081399887766',
    status: 'pending',
    createdAt: new Date(Date.now() - 900000).toISOString(),
  },
];

const DEFAULT_VOTE_RECORDS: VoteRecord[] = [
  {
    id: 'vr_01',
    votingCategoryId: 'vote_cat_01',
    voterId: 'usr_voter1',
    pesertaId: 'pst_02', // Anindya
    jumlahVote: 24,
    createdAt: new Date(Date.now() - 5000000).toISOString(),
  },
  {
    id: 'vr_02',
    votingCategoryId: 'vote_cat_01',
    voterId: 'usr_voter1',
    pesertaId: 'pst_01', // Fajar
    jumlahVote: 19,
    createdAt: new Date(Date.now() - 4000000).toISOString(),
  },
  {
    id: 'vr_03',
    votingCategoryId: 'vote_cat_01',
    voterId: 'usr_voter2',
    pesertaId: 'pst_03', // Bagus Tri
    jumlahVote: 14,
    createdAt: new Date(Date.now() - 3000000).toISOString(),
  },
  {
    id: 'vr_04',
    votingCategoryId: 'vote_cat_01',
    voterId: 'usr_voter2',
    pesertaId: 'pst_05', // Darmawan
    jumlahVote: 8,
    createdAt: new Date(Date.now() - 2000000).toISOString(),
  },
];

// Broadcast channel for multi-tab live sync
let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel('simpel_digital_channel');
  } catch {
    broadcastChannel = null;
  }
}

// Global subscribers set across all React components
const localSubscribers = new Set<(type: string, payload?: any) => void>();

function notifyLocalSubscribers(type: string, payload?: any) {
  localSubscribers.forEach(cb => {
    try {
      cb(type, payload);
    } catch (err) {
      console.warn('[Storage] Subscriber error:', err);
    }
  });
}

const normalizeEventConfig = (raw: any): EventConfig => {
  if (!raw || typeof raw !== 'object') return DEFAULT_EVENT_CONFIG;
  const { id: _omitId, updatedAt: _omitUpdatedAt, ...rest } = raw;
  return { ...DEFAULT_EVENT_CONFIG, ...rest };
};

const setCacheIfChanged = (storageKey: string, value: any): boolean => {
  try {
    const nextSerialized = JSON.stringify(value);
    const prevSerialized = localStorage.getItem(storageKey);
    if (prevSerialized === nextSerialized) {
      return false;
    }
    localStorage.setItem(storageKey, nextSerialized);
    return true;
  } catch {
    return false;
  }
};

// Helper: Terapkan payload data terbaru langsung ke cache lokal (hanya jika benar-benar berubah untuk cegah loop render)
const applyRemoteData = (type: string, data: any): boolean => {
  if (data === undefined || data === null) return false;
  try {
    if (type === 'submissions') {
      return setCacheIfChanged(STORAGE_KEYS.SUBMISSIONS, data);
    } else if (type === 'peserta') {
      return setCacheIfChanged(STORAGE_KEYS.PESERTA, data);
    } else if (type === 'matalomba' || type === 'mata_lomba') {
      return setCacheIfChanged(STORAGE_KEYS.MATA_LOMBA, normalizeMataLombaList(data));
    } else if (type === 'users') {
      return setCacheIfChanged(STORAGE_KEYS.USERS, data);
    } else if (type === 'voting_categories') {
      return setCacheIfChanged(STORAGE_KEYS.VOTING_CATEGORIES, data);
    } else if (type === 'topup_requests') {
      return setCacheIfChanged(STORAGE_KEYS.TOPUP_REQUESTS, data);
    } else if (type === 'vote_records') {
      return setCacheIfChanged(STORAGE_KEYS.VOTE_RECORDS, data);
    } else if (type === 'event_config') {
      return setCacheIfChanged(STORAGE_KEYS.EVENT_CONFIG, normalizeEventConfig(data));
    }
  } catch (err) {
    console.warn('Error applying remote data:', err);
  }
  return false;
};

let realtimeInitialized = false;
let reconnectSyncTimer: ReturnType<typeof setTimeout> | null = null;
const cdcSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleTableSync(table: string) {
  const normalizedTable = table === 'matalomba' ? 'mata_lomba' : table;
  const existingTimer = cdcSyncTimers.get(normalizedTable);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    cdcSyncTimers.delete(normalizedTable);
    if (normalizedTable === SUPABASE_TABLE_NAME) {
      StorageService.syncFromSupabase().catch(() => {});
    } else {
      StorageService.syncTableFromSupabase(normalizedTable).catch(() => {});
    }
  }, 150);
  cdcSyncTimers.set(normalizedTable, timer);
}

function scheduleReconnectSync() {
  if (reconnectSyncTimer) clearTimeout(reconnectSyncTimer);
  reconnectSyncTimer = setTimeout(() => {
    reconnectSyncTimer = null;
    StorageService.syncFromSupabase().catch(() => {});
  }, 200);
}

let lastFocusSyncAt = 0;
function triggerFocusSync() {
  const now = Date.now();
  if (now - lastFocusSyncAt < 800) return;
  lastFocusSyncAt = now;
  StorageService.syncFromSupabase().catch(() => {});
}

function ensureRealtimeSubscribed() {
  if (typeof window === 'undefined' || realtimeInitialized) return;
  realtimeInitialized = true;

  if (broadcastChannel) {
    broadcastChannel.addEventListener('message', (event: MessageEvent) => {
      if (event.data?.type) {
        const changed = applyRemoteData(event.data.type, event.data.data);
        if (changed || event.data.data === undefined) {
          notifyLocalSubscribers(event.data.type, event.data);
        }
      }
    });
  }

  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key && e.key.startsWith('simpel_')) {
      notifyLocalSubscribers('storage_update');
    }
  });

  // Sinkronisasi ulang cepat ketika koneksi internet kembali atau pengguna membuka tab/jendela kembali
  window.addEventListener('online', () => {
    StorageService.syncFromSupabase().catch(() => {});
  });

  window.addEventListener('focus', () => {
    triggerFocusSync();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerFocusSync();
    }
  });

  // Berlangganan Live Real-Time dari Supabase (Cross-Device, Multi-User & Multi-Guest)
  subscribeToRealtimeChanges((type, payload) => {
    // 0. Jika koneksi WebSocket Realtime tersambung kembali setelah terputus, lakukan catch-up sync penuh
    if (type === 'realtime_reconnected') {
      scheduleReconnectSync();
      return;
    }

    // 1. Jika event berasal dari Postgres CDC (INSERT / UPDATE / DELETE) pada tabel 'sirekap'
    if (type.startsWith('postgres_') && payload?.table) {
      const handled = StorageService.applyCdcPayload(payload);
      if (!handled) {
        scheduleTableSync(payload.table);
      }
      return;
    }

    // 2. Jika event berasal dari Realtime Broadcast
    if (payload?.data !== undefined) {
      const changed = applyRemoteData(type, payload.data);
      if (changed) {
        notifyLocalSubscribers(type, payload.data);
      }
      return;
    }

    if (payload?.compact && type) {
      scheduleTableSync(type);
      return;
    }

    notifyLocalSubscribers(type, payload);
  });
}

// Inisialisasi listener secara otomatis di lingkungan browser
if (typeof window !== 'undefined') {
  ensureRealtimeSubscribed();
}

let lastSavedConfigSnapshot = '';
let lastSavedConfigAt = 0;

export const StorageService = {
  // Notifikasi instan lokal (tab aktif & tab lain di browser yang sama)
  notifyLocal(type: string, data?: any) {
    if (broadcastChannel) {
      broadcastChannel.postMessage({ type, data, timestamp: Date.now() });
    }
    notifyLocalSubscribers(type, data);
  },

  // Broadcaster: Sinkronisasi Multi-Tab lokal dan Multi-Device via Supabase Realtime
  broadcastChange(type: string, data?: any) {
    this.notifyLocal(type, data);
    // Kirim sinyal Live Real-Time ke Supabase Realtime Channel
    broadcastRealtimeChange(type, data).catch(() => {});
  },

  // Pastikan write ke tabel 'sirekap' benar-benar commit terlebih dahulu sebelum sinyal broadcast dikirim ke perangkat lain
  // (UI lokal tetap instan 0ms lewat notifyLocal, dan perangkat lain selalu menerima data terbaru yang sudah tersimpan)
  commitAndBroadcast(
    type: string,
    broadcastData: any,
    dbOperation: () => PromiseLike<any>
  ) {
    this.notifyLocal(type, broadcastData);
    Promise.resolve()
      .then(() => dbOperation())
      .then((res: any) => {
        if (res?.error) {
          console.warn(`[Supabase "${SUPABASE_TABLE_NAME}" Sync "${type}"] Write error:`, res.error.message || res.error);
        }
      })
      .catch((err) => {
        console.warn(`[Supabase "${SUPABASE_TABLE_NAME}" Sync "${type}"] Write exception:`, err);
      })
      .finally(() => {
        broadcastRealtimeChange(type, broadcastData).catch(() => {});
      });
  },

  // Menerima pembaruan CDC langsung (INSERT / UPDATE / DELETE) dari tabel 'sirekap'
  // Menggabungkan/memfilter state berdasarkan ID unik baris data agar bebas infinite loop
  applyCdcPayload(payload: any): boolean {
    if (!payload) return false;
    const { eventType, new: newRecord, old: oldRecord } = payload;

    const entityKeyMap: Record<string, string> = {
      submissions: STORAGE_KEYS.SUBMISSIONS,
      peserta: STORAGE_KEYS.PESERTA,
      mata_lomba: STORAGE_KEYS.MATA_LOMBA,
      users: STORAGE_KEYS.USERS,
      voting_categories: STORAGE_KEYS.VOTING_CATEGORIES,
      topup_requests: STORAGE_KEYS.TOPUP_REQUESTS,
      vote_records: STORAGE_KEYS.VOTE_RECORDS,
    };

    const targetId = oldRecord?.id || newRecord?.id;
    const entityType: string | undefined = newRecord?.entity_type || oldRecord?.entity_type;

    // Fallback khusus DELETE apabila entity_type belum tersedia di oldRecord
    if (eventType === 'DELETE' && !entityType && targetId) {
      let removedAny = false;
      Object.entries(entityKeyMap).forEach(([entKey, storageKey]) => {
        try {
          const raw = localStorage.getItem(storageKey);
          if (!raw) return;
          const list: any[] = JSON.parse(raw);
          const filtered = list.filter((item: any) => item.id !== targetId);
          if (filtered.length !== list.length) {
            localStorage.setItem(storageKey, JSON.stringify(filtered));
            notifyLocalSubscribers(entKey, filtered);
            removedAny = true;
          }
        } catch {}
      });
      return removedAny;
    }

    if (!entityType) return false;

    if (entityType === 'event_config') {
      if (newRecord) {
        const mergedConfig = fromSirekapRow(newRecord);
        if (setCacheIfChanged(STORAGE_KEYS.EVENT_CONFIG, mergedConfig)) {
          notifyLocalSubscribers('event_config', mergedConfig);
        }
      }
      return true;
    }

    const storageKey = entityKeyMap[entityType];
    if (!storageKey) return false;

    try {
      const raw = localStorage.getItem(storageKey);
      let list: any[] = raw ? JSON.parse(raw) : [];
      const itemData = newRecord ? fromSirekapRow(newRecord) : null;
      let hasChanged = false;

      if (eventType === 'INSERT' && itemData) {
        const idx = list.findIndex((item: any) => item.id === itemData.id);
        if (idx >= 0) {
          if (JSON.stringify(list[idx]) !== JSON.stringify(itemData)) {
            list[idx] = itemData;
            hasChanged = true;
          }
        } else {
          list.unshift(itemData);
          hasChanged = true;
        }
      } else if (eventType === 'UPDATE' && itemData) {
        const idx = list.findIndex((item: any) => item.id === itemData.id);
        if (idx >= 0) {
          if (JSON.stringify(list[idx]) !== JSON.stringify(itemData)) {
            list[idx] = itemData;
            hasChanged = true;
          }
        } else {
          list.push(itemData);
          hasChanged = true;
        }
      } else if (eventType === 'DELETE' && targetId) {
        const filtered = list.filter((item: any) => item.id !== targetId);
        if (filtered.length !== list.length) {
          list = filtered;
          hasChanged = true;
        }
      }

      if (!hasChanged) return true;

      if (entityType === 'mata_lomba') {
        list = normalizeMataLombaList(list);
      }

      localStorage.setItem(storageKey, JSON.stringify(list));
      notifyLocalSubscribers(entityType, list);
      return true;
    } catch (err) {
      console.warn('[Storage] Error applying sirekap CDC payload:', err);
      return false;
    }
  },

  onRemoteChange(callback: (type: string, payload?: any) => void) {
    if (typeof window === 'undefined') return () => {};
    ensureRealtimeSubscribed();
    localSubscribers.add(callback);
    return () => {
      localSubscribers.delete(callback);
    };
  },

  // Sinkronisasi otomatis seluruh data dari tabel tunggal 'S-IMPEL DIGITAL' ke state aplikasi
  async syncFromSupabase() {
    try {
      ensureProjectCacheClean();
      const { data: rows, error } = await supabase
        .from(SUPABASE_TABLE_NAME)
        .select('*');

      if (error) {
        console.warn(`[Supabase Auto-Sync "${SUPABASE_TABLE_NAME}"] Gagal membaca tabel:`, error.message);
        return;
      }

      const allRows = Array.isArray(rows) ? rows : [];
      const byType: Record<SirekapEntityType, any[]> = {
        event_config: [],
        users: [],
        mata_lomba: [],
        peserta: [],
        submissions: [],
        voting_categories: [],
        topup_requests: [],
        vote_records: [],
      };

      allRows.forEach((row: any) => {
        const et = row?.entity_type as SirekapEntityType;
        if (et && et in byType) {
          const extracted = fromSirekapRow(row);
          if (extracted) byType[et].push(extracted);
        }
      });

      // Penentuan apakah cloud 'sirekap' sudah memiliki data harus murni dari jumlah baris cloud,
      // bukan dari localStorage (agar tabel 'sirekap' yang baru dibuat tidak menimpa data lokal dengan array kosong).
      const hasCloudInitialized = allRows.length > 0;

      let anyChanged = false;

      if (hasCloudInitialized) {
        // 1. Sinkronkan dari Cloud ('sirekap') ke Local hanya jika ada perubahan (mencegah render berulang)
        if (setCacheIfChanged(STORAGE_KEYS.SUBMISSIONS, byType.submissions)) anyChanged = true;
        if (setCacheIfChanged(STORAGE_KEYS.PESERTA, byType.peserta)) anyChanged = true;
        if (setCacheIfChanged(STORAGE_KEYS.MATA_LOMBA, normalizeMataLombaList(byType.mata_lomba))) anyChanged = true;
        if (byType.event_config.length > 0) {
          if (setCacheIfChanged(STORAGE_KEYS.EVENT_CONFIG, normalizeEventConfig(byType.event_config[0]))) anyChanged = true;
        }
        if (setCacheIfChanged(STORAGE_KEYS.VOTE_RECORDS, byType.vote_records)) anyChanged = true;
        if (setCacheIfChanged(STORAGE_KEYS.TOPUP_REQUESTS, byType.topup_requests)) anyChanged = true;
        if (setCacheIfChanged(STORAGE_KEYS.VOTING_CATEGORIES, byType.voting_categories)) anyChanged = true;

        if (byType.users.length > 0) {
          if (setCacheIfChanged(STORAGE_KEYS.USERS, byType.users)) anyChanged = true;
        } else {
          const superAdminOnly = [DEFAULT_USERS[0]];
          if (setCacheIfChanged(STORAGE_KEYS.USERS, superAdminOnly)) anyChanged = true;
          await Promise.resolve(
            supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('users', DEFAULT_USERS[0])], { onConflict: 'id' })
          ).catch(() => {});
        }
      } else {
        // 2. Inisialisasi awal ke tabel 'sirekap' apabila tabel cloud masih benar-benar kosong
        const seedConfig = this.getEventConfig();
        const seedUsers = this.getUsers();
        const seedMataLomba = this.getMataLomba();
        const seedPeserta = this.getPeserta();
        const seedSubmissions = this.getSubmissions();
        const seedVotingCats = this.getVotingCategories();
        const seedTopups = this.getTopupRequests();
        const seedVotes = this.getVoteRecords();

        const initialRows: Record<string, any>[] = [
          toSirekapRow('event_config', seedConfig),
          ...seedUsers.map((u) => toSirekapRow('users', u)),
          ...seedMataLomba.map((ml) => toSirekapRow('mata_lomba', ml)),
          ...seedPeserta.map((p) => toSirekapRow('peserta', p)),
          ...seedSubmissions.map((s) => toSirekapRow('submissions', s)),
          ...seedVotingCats.map((vc) => toSirekapRow('voting_categories', vc)),
          ...seedTopups.map((t) => toSirekapRow('topup_requests', t)),
          ...seedVotes.map((vr) => toSirekapRow('vote_records', vr)),
        ];

        const { error: seedError } = await supabase
          .from(SUPABASE_TABLE_NAME)
          .upsert(initialRows, { onConflict: 'id' });

        if (seedError) {
          console.warn(`[Supabase Auto-Sync "${SUPABASE_TABLE_NAME}"] Gagal mengisi data awal:`, seedError.message);
        }
      }

      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      if (anyChanged || !hasCloudInitialized) {
        notifyLocalSubscribers('cloud_synced');
      }
    } catch (err) {
      console.warn('[Supabase Auto-Sync] Graceful fallback to local cache:', err);
    }
  },

  // Sinkronisasi satu tipe entitas dari tabel 'sirekap' saat menerima sinyal compact broadcast
  async syncTableFromSupabase(cdcType: string) {
    try {
      const rawType = cdcType.replace(/^postgres_/, '').replace(/_(INSERT|UPDATE|DELETE)$/, '');
      const cleanType = rawType === 'matalomba' ? 'mata_lomba' : rawType;

      if (cleanType === SUPABASE_TABLE_NAME) {
        await this.syncFromSupabase();
        return;
      }

      const { data, error } = await supabase
        .from(SUPABASE_TABLE_NAME)
        .select('*')
        .eq('entity_type', cleanType);

      if (error || !Array.isArray(data)) return;

      const items = data.map(fromSirekapRow).filter(Boolean);

      if (cleanType === 'event_config') {
        if (items[0]) {
          const normalized = normalizeEventConfig(items[0]);
          if (setCacheIfChanged(STORAGE_KEYS.EVENT_CONFIG, normalized)) {
            notifyLocalSubscribers('event_config', normalized);
          }
        }
        return;
      }

      const keyMap: Record<string, string> = {
        submissions: STORAGE_KEYS.SUBMISSIONS,
        peserta: STORAGE_KEYS.PESERTA,
        mata_lomba: STORAGE_KEYS.MATA_LOMBA,
        vote_records: STORAGE_KEYS.VOTE_RECORDS,
        topup_requests: STORAGE_KEYS.TOPUP_REQUESTS,
        voting_categories: STORAGE_KEYS.VOTING_CATEGORIES,
        users: STORAGE_KEYS.USERS,
      };

      const targetKey = keyMap[cleanType];
      if (!targetKey) {
        await this.syncFromSupabase();
        return;
      }

      const finalList = cleanType === 'mata_lomba' ? normalizeMataLombaList(items) : items;
      if (setCacheIfChanged(targetKey, finalList)) {
        notifyLocalSubscribers(cleanType, finalList);
      }
    } catch {}
  },

  // USERS
  getUsers(): User[] {
    const raw = localStorage.getItem(STORAGE_KEYS.USERS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(DEFAULT_USERS));
      return DEFAULT_USERS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_USERS;
    }
  },

  saveUsers(users: User[]) {
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (users.length > 0) {
      this.commitAndBroadcast('users', users, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(users.map(u => toSirekapRow('users', u)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('users', users);
    }
  },

  getUserById(id: string): User | undefined {
    return this.getUsers().find(u => u.id === id);
  },

  updateUser(user: User) {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) {
      users[idx] = user;
    } else {
      users.push(user);
    }
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('users', users, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('users', user)], { onConflict: 'id' })
    );

    // If currently logged in user updated, update current session too
    const current = this.getCurrentUser();
    if (current && current.id === user.id) {
      this.setCurrentUser(user);
    }
  },

  deleteUser(userId: string) {
    const existing = this.getUsers();
    const target = existing.find(u => u.id === userId);
    if (target?.role === 'super_admin') return;
    const users = existing.filter(u => u.id !== userId);
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('users', users, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'users').eq('id', userId)
    );
  },

  clearUsersExceptSuperAdmin(): User[] {
    const existing = this.getUsers();
    let superAdmins = existing.filter(u => u.role === 'super_admin');
    if (superAdmins.length === 0) {
      superAdmins = [DEFAULT_USERS[0]];
    }
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(superAdmins));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('users', superAdmins, () =>
      Promise.resolve(
        supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'users').neq('role', 'super_admin')
      ).then(() =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(superAdmins.map(u => toSirekapRow('users', u)), { onConflict: 'id' })
      )
    );
    return superAdmins;
  },

  // AUTH SESSION (Selalu sinkron dengan perubahan terbaru dari data users di perangkat lain)
  getCurrentUser(): User | null {
    const raw = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    if (!raw) return null;
    try {
      const parsed: User = JSON.parse(raw);
      const liveUser = this.getUsers().find(u => u.id === parsed.id);
      if (liveUser) {
        const merged: User = {
          ...parsed,
          name: liveUser.name,
          role: liveUser.role,
          phone: liveUser.phone,
          avatarUrl: liveUser.avatarUrl,
          assignedMataLombaIds: liveUser.assignedMataLombaIds,
          voteBalance: liveUser.voteBalance,
        };
        if (JSON.stringify(merged) !== raw) {
          localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(merged));
        }
        return merged;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  setCurrentUser(user: User | null) {
    if (user) {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
    }
    this.notifyLocal('auth');
  },

  // MATA LOMBA
  getMataLomba(): MataLomba[] {
    const raw = localStorage.getItem(STORAGE_KEYS.MATA_LOMBA);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.MATA_LOMBA, JSON.stringify(DEFAULT_MATA_LOMBA));
      return DEFAULT_MATA_LOMBA;
    }
    try {
      return normalizeMataLombaList(JSON.parse(raw));
    } catch {
      return DEFAULT_MATA_LOMBA;
    }
  },

  saveMataLomba(list: MataLomba[]) {
    const normalized = normalizeMataLombaList(list);
    localStorage.setItem(STORAGE_KEYS.MATA_LOMBA, JSON.stringify(normalized));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (normalized.length > 0) {
      this.commitAndBroadcast('matalomba', normalized, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(normalized.map(ml => toSirekapRow('mata_lomba', ml)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('matalomba', normalized);
    }
  },

  clearMataLomba() {
    localStorage.setItem(STORAGE_KEYS.MATA_LOMBA, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('matalomba', [], () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'mata_lomba')
    );
  },

  // PESERTA
  getPeserta(): Peserta[] {
    const raw = localStorage.getItem(STORAGE_KEYS.PESERTA);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.PESERTA, JSON.stringify(DEFAULT_PESERTA));
      return DEFAULT_PESERTA;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_PESERTA;
    }
  },

  savePeserta(list: Peserta[]) {
    localStorage.setItem(STORAGE_KEYS.PESERTA, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (list.length > 0) {
      this.commitAndBroadcast('peserta', list, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(list.map(p => toSirekapRow('peserta', p)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('peserta', list);
    }
  },

  clearPeserta() {
    localStorage.setItem(STORAGE_KEYS.PESERTA, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('peserta', [], () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'peserta')
    );
  },

  // SUBMISSIONS (NILAI)
  getSubmissions(): NilaiSubmission[] {
    const raw = localStorage.getItem(STORAGE_KEYS.SUBMISSIONS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(DEFAULT_SUBMISSIONS));
      return DEFAULT_SUBMISSIONS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_SUBMISSIONS;
    }
  },

  saveSubmissions(list: NilaiSubmission[]) {
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (list.length > 0) {
      this.commitAndBroadcast('submissions', list, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(list.map(s => toSirekapRow('submissions', s)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('submissions', list);
    }
  },

  addOrUpdateSubmission(sub: NilaiSubmission) {
    const list = this.getSubmissions();
    const idx = list.findIndex(s => s.id === sub.id || (s.pesertaId === sub.pesertaId && s.juriId === sub.juriId && s.mataLombaId === sub.mataLombaId));
    if (idx >= 0) {
      list[idx] = sub;
    } else {
      list.push(sub);
    }
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('submissions', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('submissions', sub)], { onConflict: 'id' })
    );
  },

  async addOrUpdateSubmissionAsync(sub: NilaiSubmission): Promise<any> {
    const list = this.getSubmissions();
    const idx = list.findIndex(s => s.id === sub.id || (s.pesertaId === sub.pesertaId && s.juriId === sub.juriId && s.mataLombaId === sub.mataLombaId));
    if (idx >= 0) {
      list[idx] = sub;
    } else {
      list.push(sub);
    }
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.notifyLocal('submissions', list);
    try {
      const { data, error } = await supabase
        .from(SUPABASE_TABLE_NAME)
        .upsert([toSirekapRow('submissions', sub)], { onConflict: 'id' });
      if (error) throw error;
      return data;
    } finally {
      broadcastRealtimeChange('submissions', list).catch(() => {});
    }
  },

  deleteSubmission(subId: string) {
    const list = this.getSubmissions().filter(s => s.id !== subId);
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('submissions', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'submissions').eq('id', subId)
    );
  },

  clearSubmissions() {
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('submissions', [], () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'submissions')
    );
  },

  // MATA LOMBA HELPERS
  updateMataLomba(ml: MataLomba) {
    const normalizedItem = normalizeMataLombaItem(ml);
    const list = this.getMataLomba();
    const idx = list.findIndex(m => m.id === normalizedItem.id);
    if (idx >= 0) list[idx] = normalizedItem;
    else list.push(normalizedItem);
    const normalizedList = normalizeMataLombaList(list);
    localStorage.setItem(STORAGE_KEYS.MATA_LOMBA, JSON.stringify(normalizedList));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('matalomba', normalizedList, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('mata_lomba', normalizedItem)], { onConflict: 'id' })
    );
  },

  deleteMataLomba(mlId: string) {
    const list = this.getMataLomba().filter(m => m.id !== mlId);
    localStorage.setItem(STORAGE_KEYS.MATA_LOMBA, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('matalomba', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'mata_lomba').eq('id', mlId)
    );
  },

  // PESERTA HELPERS
  updatePeserta(pst: Peserta) {
    const list = this.getPeserta();
    const idx = list.findIndex(p => p.id === pst.id);
    if (idx >= 0) list[idx] = pst;
    else list.push(pst);
    localStorage.setItem(STORAGE_KEYS.PESERTA, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('peserta', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('peserta', pst)], { onConflict: 'id' })
    );
  },

  deletePeserta(pstId: string) {
    const list = this.getPeserta().filter(p => p.id !== pstId);
    localStorage.setItem(STORAGE_KEYS.PESERTA, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('peserta', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'peserta').eq('id', pstId)
    );
  },

  // VOTING CATEGORIES
  getVotingCategories(): VotingCategory[] {
    const raw = localStorage.getItem(STORAGE_KEYS.VOTING_CATEGORIES);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.VOTING_CATEGORIES, JSON.stringify(DEFAULT_VOTING_CATEGORIES));
      return DEFAULT_VOTING_CATEGORIES;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_VOTING_CATEGORIES;
    }
  },

  saveVotingCategories(list: VotingCategory[]) {
    localStorage.setItem(STORAGE_KEYS.VOTING_CATEGORIES, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (list.length > 0) {
      this.commitAndBroadcast('voting_categories', list, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(list.map(c => toSirekapRow('voting_categories', c)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('voting_categories', list);
    }
  },

  updateVotingCategory(cat: VotingCategory) {
    const list = this.getVotingCategories();
    const idx = list.findIndex(c => c.id === cat.id);
    if (idx >= 0) list[idx] = cat;
    else list.push(cat);
    localStorage.setItem(STORAGE_KEYS.VOTING_CATEGORIES, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('voting_categories', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('voting_categories', cat)], { onConflict: 'id' })
    );
  },

  deleteVotingCategory(catId: string) {
    const list = this.getVotingCategories().filter(c => c.id !== catId);
    localStorage.setItem(STORAGE_KEYS.VOTING_CATEGORIES, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('voting_categories', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'voting_categories').eq('id', catId)
    );
  },

  // TOPUP REQUESTS
  getTopupRequests(): TopupRequest[] {
    const raw = localStorage.getItem(STORAGE_KEYS.TOPUP_REQUESTS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify(DEFAULT_TOPUP_REQUESTS));
      return DEFAULT_TOPUP_REQUESTS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_TOPUP_REQUESTS;
    }
  },

  saveTopupRequests(list: TopupRequest[]) {
    localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (list.length > 0) {
      this.commitAndBroadcast('topup_requests', list, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(list.map(t => toSirekapRow('topup_requests', t)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('topup_requests', list);
    }
  },

  updateTopupRequest(req: TopupRequest) {
    const list = this.getTopupRequests();
    const idx = list.findIndex(t => t.id === req.id);
    if (idx >= 0) list[idx] = req;
    else list.unshift(req);
    localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('topup_requests', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('topup_requests', req)], { onConflict: 'id' })
    );
  },

  deleteTopupRequest(reqId: string) {
    const list = this.getTopupRequests().filter(t => t.id !== reqId);
    localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('topup_requests', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'topup_requests').eq('id', reqId)
    );
  },

  addTopupRequest(req: TopupRequest) {
    const list = this.getTopupRequests();
    list.unshift(req);
    localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('topup_requests', list, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('topup_requests', req)], { onConflict: 'id' })
    );
  },

  // VOTE RECORDS
  getVoteRecords(): VoteRecord[] {
    const raw = localStorage.getItem(STORAGE_KEYS.VOTE_RECORDS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.VOTE_RECORDS, JSON.stringify(DEFAULT_VOTE_RECORDS));
      return DEFAULT_VOTE_RECORDS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return DEFAULT_VOTE_RECORDS;
    }
  },

  saveVoteRecords(list: VoteRecord[]) {
    localStorage.setItem(STORAGE_KEYS.VOTE_RECORDS, JSON.stringify(list));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    if (list.length > 0) {
      this.commitAndBroadcast('vote_records', list, () =>
        supabase.from(SUPABASE_TABLE_NAME).upsert(list.map(v => toSirekapRow('vote_records', v)), { onConflict: 'id' })
      );
    } else {
      this.broadcastChange('vote_records', list);
    }
  },

  clearVoteRecords() {
    localStorage.setItem(STORAGE_KEYS.VOTE_RECORDS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('vote_records', [], () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'vote_records')
    );
  },

  clearTopupRequests() {
    localStorage.setItem(STORAGE_KEYS.TOPUP_REQUESTS, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('topup_requests', [], () =>
      supabase.from(SUPABASE_TABLE_NAME).delete().eq('entity_type', 'topup_requests')
    );
  },

  castVote(votingCategoryId: string, voterId: string, pesertaId: string, jumlah: number): { success: boolean; message: string } {
    const users = this.getUsers();
    const voter = users.find(u => u.id === voterId);
    if (!voter) {
      return { success: false, message: 'Pengguna voter tidak ditemukan.' };
    }
    const currentBalance = voter.voteBalance || 0;
    if (currentBalance < jumlah) {
      return { success: false, message: `Saldo vote tidak mencukupi (${currentBalance} suara tersisa). Silakan top-up terlebih dahulu.` };
    }

    // Deduct balance (single-row upsert)
    voter.voteBalance = currentBalance - jumlah;
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('users', users, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('users', voter)], { onConflict: 'id' })
    );

    // Save record (single-row upsert)
    const newRecord: VoteRecord = {
      id: 'vr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      votingCategoryId,
      voterId,
      pesertaId,
      jumlahVote: jumlah,
      createdAt: new Date().toISOString(),
    };
    const records = this.getVoteRecords();
    records.push(newRecord);
    localStorage.setItem(STORAGE_KEYS.VOTE_RECORDS, JSON.stringify(records));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.commitAndBroadcast('vote_records', records, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('vote_records', newRecord)], { onConflict: 'id' })
    );

    return { success: true, message: `Berhasil memberikan ${jumlah} vote!` };
  },

  // EVENT CONFIG
  getEventConfig(): EventConfig {
    const raw = localStorage.getItem(STORAGE_KEYS.EVENT_CONFIG);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.EVENT_CONFIG, JSON.stringify(DEFAULT_EVENT_CONFIG));
      return DEFAULT_EVENT_CONFIG;
    }
    try {
      return normalizeEventConfig(JSON.parse(raw));
    } catch {
      return DEFAULT_EVENT_CONFIG;
    }
  },

  saveEventConfig(cfg: EventConfig) {
    const cleanCfg = normalizeEventConfig(cfg);
    const serialized = JSON.stringify(cleanCfg);
    const now = Date.now();
    localStorage.setItem(STORAGE_KEYS.EVENT_CONFIG, serialized);
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    // Cegah penulisan ganda beruntun dalam jarak sangat singkat (< 300ms)
    if (serialized === lastSavedConfigSnapshot && now - lastSavedConfigAt < 300) {
      notifyLocalSubscribers('event_config', cleanCfg);
      return;
    }
    lastSavedConfigSnapshot = serialized;
    lastSavedConfigAt = now;
    this.commitAndBroadcast('event_config', cleanCfg, () =>
      supabase.from(SUPABASE_TABLE_NAME).upsert([toSirekapRow('event_config', cleanCfg)], { onConflict: 'id' })
    );
  },

  async saveEventConfigAsync(cfg: EventConfig): Promise<any> {
    const cleanCfg = normalizeEventConfig(cfg);
    const serialized = JSON.stringify(cleanCfg);
    lastSavedConfigSnapshot = serialized;
    lastSavedConfigAt = Date.now();
    localStorage.setItem(STORAGE_KEYS.EVENT_CONFIG, serialized);
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    this.notifyLocal('event_config', cleanCfg);
    try {
      const { data, error } = await supabase
        .from(SUPABASE_TABLE_NAME)
        .upsert([toSirekapRow('event_config', cleanCfg)], { onConflict: 'id' });
      if (error) throw error;
      return data;
    } finally {
      broadcastRealtimeChange('event_config', cleanCfg).catch(() => {});
    }
  },

  // BACKUP & RESTORE
  exportFullBackup(): string {
    const data = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      users: this.getUsers(),
      mataLomba: this.getMataLomba(),
      peserta: this.getPeserta(),
      submissions: this.getSubmissions(),
      votingCategories: this.getVotingCategories(),
      topupRequests: this.getTopupRequests(),
      voteRecords: this.getVoteRecords(),
      eventConfig: this.getEventConfig(),
    };
    return JSON.stringify(data, null, 2);
  },

  importFullBackup(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (data.users) this.saveUsers(data.users);
      if (data.mataLomba) this.saveMataLomba(normalizeMataLombaList(data.mataLomba));
      if (data.peserta) this.savePeserta(data.peserta);
      if (data.submissions) this.saveSubmissions(data.submissions);
      if (data.votingCategories) this.saveVotingCategories(data.votingCategories);
      if (data.topupRequests) this.saveTopupRequests(data.topupRequests);
      if (data.voteRecords) this.saveVoteRecords(data.voteRecords);
      if (data.eventConfig) this.saveEventConfig(data.eventConfig);
      this.broadcastChange('all_restored');
      return true;
    } catch {
      return false;
    }
  },

  resetAllToDefault() {
    this.saveUsers(DEFAULT_USERS);
    this.saveMataLomba(DEFAULT_MATA_LOMBA);
    this.savePeserta(DEFAULT_PESERTA);
    this.saveSubmissions(DEFAULT_SUBMISSIONS);
    this.saveVotingCategories(DEFAULT_VOTING_CATEGORIES);
    this.saveTopupRequests(DEFAULT_TOPUP_REQUESTS);
    this.saveVoteRecords(DEFAULT_VOTE_RECORDS);
    this.saveEventConfig(DEFAULT_EVENT_CONFIG);
    this.broadcastChange('all_reset');
  },

  // CALCULATION LOGIC & RANKING
  calculateRanking(mataLombaId: string): RankingParticipant[] {
    const allMataLomba = this.getMataLomba();
    const ml = allMataLomba.find(m => m.id === mataLombaId);
    if (!ml) return [];

    const pesertaList = this.getPeserta().filter(p => p.mataLombaId === mataLombaId);
    const submissions = this.getSubmissions().filter(s => s.mataLombaId === mataLombaId && s.status === 'approved');

    const results: RankingParticipant[] = pesertaList.map(pst => {
      const pstSubs = submissions.filter(s => s.pesertaId === pst.id);
      const count = pstSubs.length;
      const totalScoreSum = pstSubs.reduce((acc, curr) => acc + curr.totalNilai, 0);
      const totalTimeSum = pstSubs.reduce((acc, curr) => acc + curr.waktuPengerjaanDetik, 0);

      const rataRataNilai = count > 0 ? Number((totalScoreSum / count).toFixed(2)) : 0;
      const rataRataWaktuDetik = count > 0 ? Math.round(totalTimeSum / count) : 0;

      const isApprovedComplete = ml.assignedJuriIds.length > 0 && count >= ml.assignedJuriIds.length;

      return {
        peserta: pst,
        mataLomba: ml,
        submissions: pstSubs,
        jumlahJuriMenilai: count,
        rataRataNilai,
        rataRataWaktuDetik,
        rank: 0,
        isApprovedComplete,
      };
    });

    // Ranking algorithm:
    // 1. Highest average score (rataRataNilai DESC)
    // 2. Tie-breaker: Fastest time (rataRataWaktuDetik ASC) when average scores are equal!
    results.sort((a, b) => {
      if (b.rataRataNilai !== a.rataRataNilai) {
        return b.rataRataNilai - a.rataRataNilai;
      }
      // Tie breaker: only compare time if both have score > 0
      if (a.rataRataNilai > 0 && b.rataRataNilai > 0) {
        if (a.rataRataWaktuDetik !== b.rataRataWaktuDetik) {
          // Lesser seconds = faster = better rank!
          return a.rataRataWaktuDetik - b.rataRataWaktuDetik;
        }
      }
      return a.peserta.nomorUrut - b.peserta.nomorUrut;
    });

    // Assign rank and predikat juara:
    results.forEach((item, index) => {
      item.rank = index + 1;
      if (item.rataRataNilai > 0) {
        if (item.rank === 1) item.predikatJuara = 'Juara 1 (Emas)';
        else if (item.rank === 2) item.predikatJuara = 'Juara 2 (Perak)';
        else if (item.rank === 3) item.predikatJuara = 'Juara 3 (Perunggu)';
        else if (item.rank === 4) item.predikatJuara = 'Harapan 1';
        else if (item.rank === 5) item.predikatJuara = 'Harapan 2';
        else if (item.rank === 6) item.predikatJuara = 'Harapan 3';
        else item.predikatJuara = 'Finalis';
      }
    });

    return results;
  },

  // DAFTAR PAKET LOMBA (Untuk memisahkan hasil kejuaraan per Paket Lomba)
  getPaketLombaList(): string[] {
    const mls = this.getMataLomba();
    const seen = new Set<string>();
    const list: string[] = [];
    mls.forEach(ml => {
      const p = extractPaketLomba(ml);
      if (!seen.has(p)) {
        seen.add(p);
        list.push(p);
      }
    });
    return list.sort((a, b) => a.localeCompare(b, 'id'));
  },

  // PEROLEHAN MEDALI SETIAP PESERTA & PENETAPAN JUARA UMUM PER PAKET LOMBA
  // Aturan Juara Umum:
  // 1. Jumlah Emas terbanyak
  // 2. Jika Emas sama -> jumlah Perak terbanyak
  // 3. Jika Perak masih sama -> jumlah Perunggu terbanyak
  calculateMedalStandings(paketLomba?: string): ParticipantMedalTally[] {
    const allMl = this.getMataLomba();
    const targetMl = paketLomba && paketLomba !== 'ALL'
      ? allMl.filter(ml => extractPaketLomba(ml) === paketLomba)
      : allMl;

    if (targetMl.length === 0) return [];

    const targetMlIds = new Set(targetMl.map(m => m.id));
    const allPeserta = this.getPeserta().filter(p => targetMlIds.has(p.mataLombaId));
    const map = new Map<string, ParticipantMedalTally>();

    allPeserta.forEach(pst => {
      const key = `${pst.nama.trim().toLowerCase()}||${pst.asalInstansi.trim().toLowerCase()}`;
      const ml = targetMl.find(m => m.id === pst.mataLombaId);
      const mlPaket = ml ? extractPaketLomba(ml) : DEFAULT_PAKET_LOMBA;

      if (!map.has(key)) {
        map.set(key, {
          key,
          pesertaIds: [pst.id],
          nomorDadaList: pst.nomorDada ? [pst.nomorDada] : [],
          nama: pst.nama,
          asalInstansi: pst.asalInstansi,
          paketLomba: paketLomba && paketLomba !== 'ALL' ? paketLomba : mlPaket,
          emas: 0,
          perak: 0,
          perunggu: 0,
          totalMedali: 0,
          totalNilaiAkumulasi: 0,
          detailMedali: [],
          cabangDiikuti: [],
          rank: 0,
          isJuaraUmum: false,
        });
      } else {
        const entry = map.get(key)!;
        if (!entry.pesertaIds.includes(pst.id)) entry.pesertaIds.push(pst.id);
        if (pst.nomorDada && !entry.nomorDadaList.includes(pst.nomorDada)) {
          entry.nomorDadaList.push(pst.nomorDada);
        }
      }
    });

    targetMl.forEach(ml => {
      const rankings = this.calculateRanking(ml.id);
      const mlPaket = extractPaketLomba(ml);

      rankings.forEach(r => {
        const key = `${r.peserta.nama.trim().toLowerCase()}||${r.peserta.asalInstansi.trim().toLowerCase()}`;
        const entry = map.get(key);
        if (!entry) return;

        entry.cabangDiikuti.push({
          mataLombaId: ml.id,
          mataLombaNama: ml.nama,
          nomorDada: r.peserta.nomorDada,
          rank: r.rank,
          rataRataNilai: r.rataRataNilai,
        });

        if (r.rataRataNilai > 0) {
          entry.totalNilaiAkumulasi = Number((entry.totalNilaiAkumulasi + r.rataRataNilai).toFixed(2));

          if (r.rank === 1) {
            entry.emas += 1;
            entry.totalMedali += 1;
            entry.detailMedali.push({
              mataLombaId: ml.id,
              mataLombaKode: ml.kode,
              mataLombaNama: ml.nama,
              paketLomba: mlPaket,
              rank: 1,
              medali: 'emas',
              rataRataNilai: r.rataRataNilai,
            });
          } else if (r.rank === 2) {
            entry.perak += 1;
            entry.totalMedali += 1;
            entry.detailMedali.push({
              mataLombaId: ml.id,
              mataLombaKode: ml.kode,
              mataLombaNama: ml.nama,
              paketLomba: mlPaket,
              rank: 2,
              medali: 'perak',
              rataRataNilai: r.rataRataNilai,
            });
          } else if (r.rank === 3) {
            entry.perunggu += 1;
            entry.totalMedali += 1;
            entry.detailMedali.push({
              mataLombaId: ml.id,
              mataLombaKode: ml.kode,
              mataLombaNama: ml.nama,
              paketLomba: mlPaket,
              rank: 3,
              medali: 'perunggu',
              rataRataNilai: r.rataRataNilai,
            });
          }
        }
      });
    });

    const standings = Array.from(map.values());

    standings.sort((a, b) => {
      if (b.emas !== a.emas) return b.emas - a.emas;
      if (b.perak !== a.perak) return b.perak - a.perak;
      if (b.perunggu !== a.perunggu) return b.perunggu - a.perunggu;
      if (b.totalNilaiAkumulasi !== a.totalNilaiAkumulasi) return b.totalNilaiAkumulasi - a.totalNilaiAkumulasi;
      return a.nama.localeCompare(b.nama, 'id');
    });

    standings.forEach((item, index) => {
      item.rank = index + 1;
      item.isJuaraUmum = index === 0 && item.totalMedali > 0;
    });

    return standings;
  },

  // VOTE TOTALS PER PARTICIPANT
  getVoteCounts(votingCategoryId?: string): Record<string, number> {
    const records = this.getVoteRecords();
    const counts: Record<string, number> = {};

    records.forEach(r => {
      if (!votingCategoryId || r.votingCategoryId === votingCategoryId) {
        counts[r.pesertaId] = (counts[r.pesertaId] || 0) + r.jumlahVote;
      }
    });

    return counts;
  },
};

// Utility to compress and resize uploaded images for reliable localStorage storage
export const compressImageFile = (
  file: File,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.85
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawDataUrl = e.target?.result as string;
      if (!rawDataUrl) {
        resolve('');
        return;
      }

      // If it's an SVG or small file, return directly
      if (file.type === 'image/svg+xml' || file.size < 80 * 1024) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };

      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};
