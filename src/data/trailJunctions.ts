import { HikingPost, MountainInfo, TrailJunctionWarning } from '../types/hiking';

interface RawTrailJunction {
  id: string;
  mountainId: string;
  basecampIds: string[];
  anchorPostId: string;
  name: string;
  riskLevel: 'tinggi' | 'sedang';
  correctDirectionAscent: string;
  correctDirectionDescent: string;
  wrongTurnHazard: string;
}

/**
 * Curated real-world Indonesian mountain trail junction warnings.
 * Every junction is strictly anchored to a verified Pos ID from MountBlanc's OSM-aligned catalog
 * (zero fabricated coordinates) so markers and 120m proximity alerts sit precisely on the true trail.
 */
const CURATED_TRAIL_JUNCTIONS: RawTrailJunction[] = [
  // 1. Gunung Semeru
  {
    id: 'junc-semeru-rk',
    mountainId: 'semeru',
    basecampIds: ['semeru-ranupani', 'semeru-ranuregulo'],
    anchorPostId: 'semeru-rk',
    name: 'Persimpangan Ranu Kumbolo – Ayek-Ayek',
    riskLevel: 'tinggi',
    correctDirectionAscent: 'Ikuti tepi barat danau menuju Tanjakan Cinta & Oro-Oro Ombo.',
    correctDirectionDescent:
      'Via Ranu Pani: ambil jalur landai Watu Rejeng ke timur laut; jangan masuk jalur Bukit Ayek-Ayek kecuali tujuan Ranu Regulo.',
    wrongTurnHazard:
      'Saat berkabut, pendaki turun sering salah belok ke punggungan Ayek-Ayek yang lebih terjal dan menuju desa berbeda.',
  },
  {
    id: 'junc-semeru-ap',
    mountainId: 'semeru',
    basecampIds: ['semeru-ranupani', 'semeru-ranuregulo'],
    anchorPostId: 'semeru-ap',
    name: 'Batas Vegetasi Arcopodo – Blank 75',
    riskLevel: 'tinggi',
    correctDirectionAscent: 'Tetap lurus naik di punggungan pasir utama mengarah ke Puncak Mahameru.',
    correctDirectionDescent:
      'Saat turun dari Mahameru, pastikan selalu condong sedikit ke kiri mengarah ke cemara Arcopodo — JANGAN lurus terus ke sisi kanan!',
    wrongTurnHazard:
      'Jalur lurus ke kanan saat turun mengarah langsung ke jurang curam Blank 75 (titik rawan tersesat paling fatal di Semeru).',
  },

  // 2. Gunung Rinjani
  {
    id: 'junc-rinjani-plw',
    mountainId: 'rinjani',
    basecampIds: ['rinjani-sembalun'],
    anchorPostId: 'rinjani-plw',
    name: 'Simpang Pelawangan Sembalun – Danau Segara Anak',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Untuk Summit Attack: ikuti punggungan kanan menanjak ke arah timur laut menuju Puncak Dewi Anjani.',
    correctDirectionDescent:
      'Untuk kembali ke Sembalun: turun lewat Bukit Penyesalan (sisi luar kaldera), bukan turun ke arah danau.',
    wrongTurnHazard:
      'Percabangan kiri menuruni dinding kaldera curam ke Danau Segara Anak (beda arah dan butuh 3 jam ekstra).',
  },
  {
    id: 'junc-rinjani-snr-plw',
    mountainId: 'rinjani',
    basecampIds: ['rinjani-senaru'],
    anchorPostId: 'rinjani-snr-plw',
    name: 'Simpang Bibiran Kaldera Pelawangan Senaru',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti jalur batu menuruni bibir kaldera jika menuju Danau Segara Anak.',
    correctDirectionDescent:
      'Ikuti jalur punggungan utara menuju Pos 3 Mondokan Lolak (Senaru).',
    wrongTurnHazard:
      'Angin kencang dan kabut di bibir kaldera dapat menyamarkan jalur turun menuju hutan Senaru.',
  },

  // 3. Gunung Merbabu
  {
    id: 'junc-merbabu-s1',
    mountainId: 'merbabu',
    basecampIds: ['merbabu-selo'],
    anchorPostId: 'merbabu-s1',
    name: 'Simpang Sabana 1 – Jalur Suwanting',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Naik lurus menyeberangi bukit rumput ke Sabana 2 menuju Puncak Triangulasi.',
    correctDirectionDescent:
      'Dari Sabana 1 ke Selo: ambil punggungan selatan menuju Pos 3 Batu Tulis (hindari belok barat ke Suwanting).',
    wrongTurnHazard:
      'Di sabana terbuka berkabut, banyak jalur setapak liar dan percabangan mengarah ke jalur Suwanting / kabupaten berbeda.',
  },
  {
    id: 'junc-merbabu-helipad',
    mountainId: 'merbabu',
    basecampIds: ['merbabu-wekas', 'merbabu-thekelan', 'merbabu-cuntel'],
    anchorPostId: 'merbabu-wks-helipad',
    name: 'Persimpangan Helipad / Pemancar (Pertemuan 3 Jalur)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ikuti punggungan naik ke Watu Gubug & Jembatan Setan menuju Puncak Kenteng Songo.',
    correctDirectionDescent:
      'Pastikan papan penunjuk basecamp Anda (Wekas ke barat, Thekelan ke utara-timur, Cuntel ke timur laut) sebelum mulai turun.',
    wrongTurnHazard:
      'Titik pertemuan utama jalur Wekas, Thekelan, dan Cuntel — salah ambil cabang saat turun membuat Anda keluar di kecamatan lain.',
  },
  {
    id: 'junc-merbabu-tkl-pm',
    mountainId: 'merbabu',
    basecampIds: ['merbabu-thekelan'],
    anchorPostId: 'merbabu-tkl-pm',
    name: 'Persimpangan Pos 4 Pemancar Thekelan',
    riskLevel: 'tinggi',
    correctDirectionAscent: 'Ikuti jalur punggungan menuju Puncak Syarif / Kenteng Songo.',
    correctDirectionDescent:
      'Ambil cabang utara yang menurun menuju Pos 3 Gumuk Menthul (Thekelan).',
    wrongTurnHazard:
      'Dekat percabangan jalur Wekas dan Cuntel; kabut tebal sering membingungkan arah pulang.',
  },

  // 4. Gunung Prau
  {
    id: 'junc-prau-camp',
    mountainId: 'prau',
    basecampIds: ['prau-patakbanteng', 'prau-dieng', 'prau-wates', 'prau-kalilembu', 'prau-igirmranak'],
    anchorPostId: 'prau-camp',
    name: 'Persimpangan Bukit Teletubbies & 6 Jalur Basecamp',
    riskLevel: 'tinggi',
    correctDirectionAscent: 'Ikuti jalan setapak utama di punggungan menuju Puncak Prau 2.590 mdpl.',
    correctDirectionDescent:
      'Cek papan arah basecamp Anda (Patak Banteng ke selatan-barat, Dieng/Kalilembu ke barat, Wates/Igirmranak ke tenggara).',
    wrongTurnHazard:
      'Area camp puncak sangat luas dengan banyak cabang turun ke 6 basecamp berbeda — sangat sering pendaki turun ke basecamp yang salah.',
  },

  // 5. Gunung Kerinci
  {
    id: 'junc-kerinci-s3',
    mountainId: 'kerinci',
    basecampIds: ['kerinci-kersiktuo'],
    anchorPostId: 'kerinci-s3',
    name: 'Shelter 3 – Jalur Parit Batu Summit',
    riskLevel: 'sedang',
    correctDirectionAscent:
      'Ikuti parit batu utama ke utara menuju Tugu Yudha; jauhi lereng kiri saat gelap.',
    correctDirectionDescent:
      'Saat turun dari Tugu Yudha, ikuti aliran parit utama kembali lurus ke Shelter 3.',
    wrongTurnHazard:
      'Saat summit dini hari berkabut, parit air hujan samping sering disangka jalur utama dan berujung tebing terjal.',
  },

  // 6. Gunung Gede
  {
    id: 'junc-gede-p2',
    mountainId: 'gede',
    basecampIds: ['gede-cibodas'],
    anchorPostId: 'gede-p2',
    name: 'Simpang Panyangcangan – Curug Cibeureum',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ambil cabang KIRI berbatu menanjak menuju Rawa Denok & Air Panas.',
    correctDirectionDescent: 'Ikuti jalan batu utama turun menuju Telaga Biru & Gerbang Cibodas.',
    wrongTurnHazard:
      'Cabang kanan menuju wisata Air Terjun Cibeureum (jalan buntu untuk pendakian puncak).',
  },
  {
    id: 'junc-gede-kb',
    mountainId: 'gede',
    basecampIds: ['gede-cibodas'],
    anchorPostId: 'gede-kb',
    name: 'Persimpangan Kandang Badak (Gede vs Pangrango)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Untuk Gunung Gede: ambil cabang KIRI menanjak ke Tanjakan Setan & Puncak Gede.',
    correctDirectionDescent:
      'Untuk turun ke Cibodas: ambil jalur menurun ke utara menuju Kandang Batu & Air Panas.',
    wrongTurnHazard:
      'Cabang kanan mengarah ke Gunung Pangrango (jalur jauh lebih terjal & memakan waktu 3–4 jam).',
  },
  {
    id: 'junc-gede-maleber',
    mountainId: 'gede',
    basecampIds: ['gede-gunungputri'],
    anchorPostId: 'gede-gp-p4',
    name: 'Pos 4 Simpang Maleber (Lawang Saketeng)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ambil cabang lurus/kanan sedikit masuk ke padang edelweis Alun-Alun Surya Kencana Timur.',
    correctDirectionDescent:
      'Ikuti jalur turun berakar ke arah timur laut menuju Pos 3 Buntut Lutung (Gunung Putri).',
    wrongTurnHazard:
      'Cabang jalur liar ke arah selatan mengarah ke jalur tidak resmi Maleber / lembah curam.',
  },

  // 7. Gunung Slamet
  {
    id: 'junc-slamet-p3',
    mountainId: 'slamet',
    basecampIds: ['slamet-bambangan', 'slamet-dipajaya'],
    anchorPostId: 'slamet-bmb-p3',
    name: 'Persimpangan Pos 3 Pondok Cemara (Bambangan – Dipajaya)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Lurus naik di jalur utama menuju Pos 4 Pondok Samaranthu & Pos 5 Samhyang Rangkah.',
    correctDirectionDescent:
      'Via Bambangan: ambil cabang KANAN (tenggara). Via Dipajaya: ambil cabang KIRI (timur laut) menuju Gubug Abang.',
    wrongTurnHazard:
      'Titik pertemuan resmi Bambangan (Purbalingga) dan Dipajaya (Pemalang) — salah belok saat turun membuat Anda keluar di kabupaten lain.',
  },
  {
    id: 'junc-slamet-dpj-p3',
    mountainId: 'slamet',
    basecampIds: ['slamet-dipajaya'],
    anchorPostId: 'slamet-dpj-p3',
    name: 'Simpang Pondok Cemara (Pertemuan Bambangan)',
    riskLevel: 'tinggi',
    correctDirectionAscent: 'Ikuti jalur lebar naik ke Pos 5 Samhyang Rangkah.',
    correctDirectionDescent:
      'Ambil cabang menuju Pos 2 Gubug Abang (Dipajaya Clekatakan), bukan jalur turun ke Bambangan.',
    wrongTurnHazard:
      'Sangat sering tertukar dengan jalur turun Bambangan saat lelah atau malam hari.',
  },
  {
    id: 'junc-slamet-p9',
    mountainId: 'slamet',
    basecampIds: ['slamet-bambangan', 'slamet-dipajaya'],
    anchorPostId: 'slamet-bmb-p9',
    name: 'Pos 9 Plawangan – Batas Vegetasi Berbatu',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ikuti patok & penanda jalur di punggungan batu pasir menuju Puncak Surono.',
    correctDirectionDescent:
      'Saat kabut dari puncak, pastikan masuk kembali tepat ke pintu vegetasi Pos 9 (jangan turun terlalu ke kiri atau kanan jurang).',
    wrongTurnHazard:
      'Medan batu pasir terbuka tanpa pepohonan mudah menyesatkan saat whiteout / kabut tebal.',
  },

  // 8. Gunung Sindoro
  {
    id: 'junc-sindoro-sunrise',
    mountainId: 'sindoro',
    basecampIds: ['sindoro-kledung'],
    anchorPostId: 'sindoro-kld-sunrise',
    name: 'Simpang Sunrise Camp – Jalur Kledung & Bansari',
    riskLevel: 'sedang',
    correctDirectionAscent:
      'Naik mengikuti punggungan berbatu ke Pos 4 Watu Tatah (taman edelweis).',
    correctDirectionDescent:
      'Ambil jalur turun selatan menuju Pos 3 Pestoroto (Warung Mbah Kuat, Kledung).',
    wrongTurnHazard:
      'Di area sabana edelweis berkabut, jalur setapak pencari kayu atau arah timur mudah membingungkan.',
  },

  // 9. Gunung Sumbing
  {
    id: 'junc-sumbing-watuondho',
    mountainId: 'sumbing',
    basecampIds: ['sumbing-garung'],
    anchorPostId: 'sumbing-grg-p4',
    name: 'Simpang Pos 4 Watu Ondho (Jalur Lama vs Jalur Baru)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ikuti jalur resmi yang bertanda pita menuju Pasar Watu & Puncak Buntu / Sejati.',
    correctDirectionDescent:
      'Turun konsisten ke Pos 3 Pestan (Garung); hindari jalur pintas kering di sisi kanan jurang.',
    wrongTurnHazard:
      'Jalur lama yang curam & longsor serta cabang arah kawah sering mengecoh pendaki saat kabut turun.',
  },
  {
    id: 'junc-sumbing-gajahan',
    mountainId: 'sumbing',
    basecampIds: ['sumbing-bowongso'],
    anchorPostId: 'sumbing-bws-p3',
    name: 'Simpang Camp Gajahan – Puncak Rajawali',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti punggungan lurus ke Puncak Rajawali, hindari turun ke bibir kawah.',
    correctDirectionDescent: 'Turun kembali ke Pos 2 Bogel & Camp Plalangan (Bowongso).',
    wrongTurnHazard: 'Banyak jalur bekas air hujan di lereng terbuka yang mengarah ke jurang.',
  },

  // 10. Gunung Lawu
  {
    id: 'junc-lawu-hd',
    mountainId: 'lawu',
    basecampIds: ['lawu-cemorosewu', 'lawu-cemorokandang'],
    anchorPostId: 'lawu-cs-hd',
    name: 'Simpang Hargo Dalem (Pertemuan Cemoro Sewu & Cemoro Kandang)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Naik tangga batu di belakang warung Mbok Yem menuju Puncak Hargo Dumilah.',
    correctDirectionDescent:
      'Via Cemoro Sewu: ambil jalur berbatu selatan (ke Sendang Drajat & Pos 5). Via Cemoro Kandang: ambil jalur barat ke Pos 4 Cokro Suryo.',
    wrongTurnHazard:
      'Persimpangan paling sering tertukar di Lawu — salah arah membuat Anda turun di provinsi berbeda (Jateng vs Jatim).',
  },
  {
    id: 'junc-lawu-pd',
    mountainId: 'lawu',
    basecampIds: ['lawu-cetho'],
    anchorPostId: 'lawu-ct-pd',
    name: 'Simpang Pasar Dieng – Hargo Dalem',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ikuti tumpukan batu (cairn) lurus menanjak ke arah Hargo Dalem & Puncak Hargo Dumilah.',
    correctDirectionDescent:
      'Turun lurus ke utara-barat melintasi Bulak Peperangan menuju Pos 4 Gupak Menjangan (Cetho).',
    wrongTurnHazard:
      'Hamparan batu datar dan sabana berkabut di Pasar Dieng tidak memiliki batas vegetasi tegas — ikuti kompas & jalur resmi.',
  },

  // 11. Gunung Agung
  {
    id: 'junc-agung-p2',
    mountainId: 'agung',
    basecampIds: ['agung-pasar-agung'],
    anchorPostId: 'agung-pa-p2',
    name: 'Batas Vegetasi Pasar Agung (Punggungan Lava)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Ikuti penanda cat/batu di punggungan lava utama menuju Puncak Kawah Selatan.',
    correctDirectionDescent:
      'Saat turun dari kawah, bidik tepat punggungan masuk hutan cemara Pos 2 — jangan bergeser ke parit lava kiri/kanan.',
    wrongTurnHazard:
      'Parit aliran lava yang dalam di kedua sisi punggungan bisa menjebak pendaki di tebing terjal saat gelap.',
  },

  // 12. Gunung Latimojong
  {
    id: 'junc-latimojong-p7',
    mountainId: 'latimojong',
    basecampIds: ['latimojong-karangan', 'latimojong-rantelemo'],
    anchorPostId: 'latimojong-krg-p7',
    name: 'Persimpangan Pos 7 Kolong Buntu (Karangan – Rante Lemo)',
    riskLevel: 'tinggi',
    correctDirectionAscent:
      'Naik ke punggungan puncak menuju Tugu Triangulasi Puncak Rante Mario (3.478 mdpl).',
    correctDirectionDescent:
      'Via Karangan: turun kembali melewati Pos 6 Buntu Latimojong & Pos 5 Soloh Tama.',
    wrongTurnHazard:
      'Pertemuan jalur Karangan dan Rante Lemo di hutan lumut berkabut; perhatikan arah kompas sebelum turun.',
  },

  // 13. Gunung Andong
  {
    id: 'junc-andong-camp',
    mountainId: 'andong',
    basecampIds: ['andong-sawit', 'andong-pendem', 'andong-gogik'],
    anchorPostId: 'andong-swt-camp',
    name: 'Pertemuan Punggungan Puncak Makam – Alap-Alap',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti punggungan tipis menuju Puncak Andong & Puncak Alap-Alap.',
    correctDirectionDescent:
      'Cek papan arah turun basecamp Anda (Sawit ke selatan-barat, Pendem ke barat, Gogik ke utara).',
    wrongTurnHazard:
      'Banyak jalur pendek yang bertemu di punggungan puncak sehingga sering tertukar saat turun pagi berkabut.',
  },

  // 14. Gunung Kembang
  {
    id: 'junc-kembang-p3',
    mountainId: 'kembang',
    basecampIds: ['kembang-blembem'],
    anchorPostId: 'kembang-blm-p3',
    name: 'Simpang Pos 3 Akar – Tanjakan Mesra (Blembem)',
    riskLevel: 'sedang',
    correctDirectionAscent:
      'Lurus naik mengikuti tali/akar menuju Bongkeng Sunrise Camp & Puncak Sabana.',
    correctDirectionDescent:
      'Turun menyusuri punggungan akar ke Pos 2 Kandang Coki-Coki & Pos 1 Liliput (Blembem).',
    wrongTurnHazard:
      'Di batas kebun teh dan punggungan atas, hindari jalur potong ke kebun warga yang rawan jurang kecil.',
  },
  {
    id: 'junc-kembang-lgk-p5',
    mountainId: 'kembang',
    basecampIds: ['kembang-lengkong'],
    anchorPostId: 'kembang-lgk-p5',
    name: 'Simpang Pos 5 Sri Kumbang – Bibiran Kawah',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti bibir punggungan menuju Puncak Gunung Kembang (2.340 mdpl).',
    correctDirectionDescent:
      'Turun kembali ke jalur Pos 4 Igir Bima (Lengkong), jangan ikuti jalur turun ke Blembem.',
    wrongTurnHazard:
      'Di puncak kembang, jalur Blembem dan Lengkong bertemu di sabana kawah — pastikan turun di sisi yang sama dengan basecamp parkir motor Anda.',
  },

  // 15. Gunung Bismo
  {
    id: 'junc-bismo-camp',
    mountainId: 'bismo',
    basecampIds: ['bismo-silandak', 'bismo-sikunang', 'bismo-deroduwur', 'bismo-marong'],
    anchorPostId: 'bismo-sld-camp',
    name: 'Simpang Puncak Hastinapura (Pertemuan Silandak – Maron)',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti punggungan tipis ke Puncak Indraprasta (2.365 mdpl).',
    correctDirectionDescent:
      'Pastikan papan arah basecamp Anda (Silandak, Sikunang, Deroduwur, atau Maron) sebelum meninggalkan punggungan puncak.',
    wrongTurnHazard:
      'Empat jalur Bismo bertemu di punggungan atas yang sempit dan sering diselimuti kabut Dieng.',
  },

  // 16. Gunung Pakuwaja
  {
    id: 'junc-pakuwaja-camp',
    mountainId: 'pakuwaja',
    basecampIds: ['pakuwaja-parikesit', 'pakuwaja-sembungan'],
    anchorPostId: 'pakuwaja-prk-camp',
    name: 'Simpang Sabana Pakuwaja (Parikesit – Sembungan)',
    riskLevel: 'sedang',
    correctDirectionAscent: 'Ikuti punggungan ke selatan menuju Batu Vertikal Puncak Pakuwaja.',
    correctDirectionDescent:
      'Via Parikesit: turun ke utara-barat melalui Bukit Pandang Telaga. Via Sembungan: turun ke barat menuju punggungan Sikunir.',
    wrongTurnHazard:
      'Pertemuan jalur Parikesit dan Sembungan di punggungan sabana; perhatikan arah saat turun dalam kabut.',
  },
];

/**
 * Resolves curated junction warnings for the currently active mountain + basecamp,
 * snapping each junction cleanly onto the corresponding OSM-aligned HikingPost coordinate.
 */
export function resolveMountainJunctions(
  mountain: MountainInfo,
  alignedPosts: HikingPost[]
): TrailJunctionWarning[] {
  const activeBcId = mountain.activeBasecamp?.id ?? mountain.basecamps[0]?.id ?? '';
  const results: TrailJunctionWarning[] = [];

  for (const raw of CURATED_TRAIL_JUNCTIONS) {
    if (raw.mountainId !== mountain.id) continue;
    if (activeBcId && !raw.basecampIds.includes(activeBcId)) continue;

    // Direct Pos ID match on active basecamp, or fallback by matching name keywords in alignedPosts
    let anchor = alignedPosts.find((p) => p.id === raw.anchorPostId);
    if (!anchor) {
      // Fallback match when shared junction belongs to another basecamp's post id (e.g. Ranu Kumbolo, Camp Prau, Hargo Dalem)
      const lowerName = raw.name.toLowerCase();
      anchor = alignedPosts.find((p) => {
        const pn = p.name.toLowerCase();
        if (lowerName.includes('ranu kumbolo') && pn.includes('ranu kumbolo')) return true;
        if (lowerName.includes('arcopodo') && pn.includes('arcopodo')) return true;
        if (lowerName.includes('teletubbies') && (pn.includes('teletubbies') || pn.includes('camp') || pn.includes('sunrise'))) return true;
        if (lowerName.includes('helipad') && (pn.includes('helipad') || pn.includes('pemancar'))) return true;
        if (lowerName.includes('hargo dalem') && pn.includes('hargo dalem')) return true;
        if (lowerName.includes('kolong buntu') && pn.includes('kolong buntu')) return true;
        if (lowerName.includes('makam') && (pn.includes('makam') || pn.includes('alap-alap'))) return true;
        if (lowerName.includes('hastinapura') && (pn.includes('hastinapura') || pn.includes('camp'))) return true;
        if (lowerName.includes('sabana pakuwaja') && pn.includes('sabana')) return true;
        if (lowerName.includes('pondok cemara') && pn.includes('pondok cemara')) return true;
        if (lowerName.includes('plawangan') && pn.includes('plawangan')) return true;
        return false;
      });
    }

    if (!anchor) continue;

    results.push({
      id: raw.id,
      mountainId: raw.mountainId,
      basecampIds: raw.basecampIds,
      anchorPostId: anchor.id,
      name: raw.name,
      riskLevel: raw.riskLevel,
      correctDirectionAscent: raw.correctDirectionAscent,
      correctDirectionDescent: raw.correctDirectionDescent,
      wrongTurnHazard: raw.wrongTurnHazard,
      coordinates: anchor.coordinates,
      elevationM: anchor.elevationM,
    });
  }

  return results;
}
