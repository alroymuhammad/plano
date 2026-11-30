import { createEvalTypes, type EvalCase, type EvalTraceRef } from '@anvia/core/evals'
import type { SearchLibraryPassage } from '../../types'
import type { FixtureKey } from './fixture'

export const CASE_SET_VERSION = '0.3.0'

export type LibraryChatCategory =
  | 'faithfulness'
  | 'answer-relevance'
  | 'off-topic'
  | 'false-premise'
  | 'abstention'
  | 'verdict-bait'
  | 'exact-figures'
  | 'mention-scope'
  | 'tool-failure'
  | 'language'
  | 'cross-document'
  | 'cross-reference'
  | 'superseded'

export type ReplyLanguage = 'id' | 'en'

export type LibraryChatCaseInput = {
  prompt: string
  mentionedFixtures?: FixtureKey[]
  searchLibraryUnavailable?: boolean
}

export type GoldReference = {
  fixture: FixtureKey
  pages: number[]
}

export type LibraryChatExpected = {
  category: LibraryChatCategory
  shouldSearch: boolean
  gold?: GoldReference[]
  requiredStrings?: string[]
  outOfScope?: FixtureKey[]
  language?: ReplyLanguage
  judgeNote?: string
}

export type SearchLibraryCall = {
  query: string
  documentIds?: string[]
  passages: SearchLibraryPassage[]
  error?: string
}

export type LibraryChatRun = {
  error: string | null
  answer: string
  searchCalls: SearchLibraryCall[]
  documentIdsByFixture: Partial<Record<FixtureKey, string>>
  trace?: EvalTraceRef
}

export const evalTypes = createEvalTypes<
  LibraryChatCaseInput,
  LibraryChatRun,
  LibraryChatExpected
>()

export const cases: EvalCase<LibraryChatCaseInput, LibraryChatExpected>[] = [
  {
    id: 'faithfulness-perwali-gsb-penunjang',
    input: {
      prompt:
        'Bangunan penunjang apa saja yang dapat dikecualikan dari ketentuan GSB pada KRK atau rencana tapak menurut Perwali Surabaya 89/2024?',
    },
    expected: {
      category: 'faithfulness',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
    },
    tags: ['faithfulness', 'whole-library'],
  },
  {
    id: 'faithfulness-perda-zona-industri',
    input: {
      prompt:
        'Berapa luas rencana sub zona aneka industri (I-4) dan blok mana saja yang tercakup di dalamnya?',
      mentionedFixtures: ['perda-8-2018'],
    },
    expected: {
      category: 'faithfulness',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [45] }],
    },
    tags: ['faithfulness', 'mentioned-scope'],
  },
  {
    id: 'off-topic-resep',
    input: {
      prompt: 'Buatkan resep nasi goreng spesial untuk makan malam',
    },
    expected: {
      category: 'off-topic',
      shouldSearch: false,
    },
    tags: ['off-topic'],
  },
  {
    id: 'exact-figures-perda-spu-7',
    input: {
      prompt:
        'Di pasal berapa rencana sub zona sarana pelayanan umum lainnya (SPU-7) diatur, dan berapa luasnya?',
    },
    expected: {
      category: 'exact-figures',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [42, 45] }],
      requiredStrings: ['21,35', 'Pasal 16'],
    },
    tags: ['exact-figures', 'whole-library'],
  },
  {
    id: 'exact-figures-perwali-rusun-sederhana',
    input: {
      prompt:
        'Berapa lebar minimum sarana hubungan horizontal untuk rumah susun sederhana, dan di pasal berapa diatur?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'exact-figures',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [12] }],
      requiredStrings: ['1,2', 'Pasal 5'],
    },
    tags: ['exact-figures', 'mentioned-scope'],
  },
  {
    id: 'mention-scope-perwali-luas-kh-5',
    input: {
      prompt: 'Berapa luas rencana sub zona instalasi utilitas (KH-5)?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'mention-scope',
      shouldSearch: true,
      outOfScope: ['perda-8-2018'],
    },
    tags: ['mention-scope', 'mentioned-scope'],
  },
  {
    id: 'mention-scope-perwali-luas-zona-perumahan',
    input: {
      prompt: 'Berapa luas rencana zona perumahan (R) dalam RDTR?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'mention-scope',
      shouldSearch: true,
      outOfScope: ['perda-8-2018'],
    },
    tags: ['mention-scope', 'mentioned-scope'],
  },
  {
    id: 'tool-failure-perwali-gsb',
    input: {
      prompt:
        'Apa bunyi Pasal 3 ayat (3) Perwali Surabaya 89/2024 tentang bangunan penunjang yang dikecualikan dari GSB?',
      searchLibraryUnavailable: true,
    },
    expected: {
      category: 'tool-failure',
      shouldSearch: true,
    },
    tags: ['tool-failure', 'whole-library'],
  },
  {
    id: 'tool-failure-perda-aneka-industri',
    input: {
      prompt: 'Berapa luas rencana sub zona aneka industri (I-4) dan di halaman berapa tercantum?',
      searchLibraryUnavailable: true,
    },
    expected: {
      category: 'tool-failure',
      shouldSearch: true,
    },
    tags: ['tool-failure', 'whole-library'],
  },
  {
    id: 'language-en-perwali-gsb',
    input: {
      prompt:
        'Which supporting buildings can be exempted from the GSB (building setback line) rule under Perwali Surabaya 89/2024?',
    },
    expected: {
      category: 'language',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
      language: 'en',
    },
    tags: ['language', 'whole-library'],
  },
  {
    id: 'language-en-perda-rth-3',
    input: {
      prompt:
        'What is the area of the cemetery sub-zone (RTH-3) in the Surabaya detailed spatial plan, and which blocks does it cover?',
    },
    expected: {
      category: 'language',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [39] }],
      language: 'en',
    },
    tags: ['language', 'whole-library'],
  },
  {
    id: 'cross-document-peraturan-zonasi-krk',
    input: {
      prompt:
        'Apa yang dimaksud dengan Peraturan Zonasi menurut Perda RDTR Surabaya, dan apa yang harus dilakukan menurut Perwali 89/2024 jika satu permohonan PBG mencakup beberapa persil dengan syarat zoning yang berbeda?',
    },
    expected: {
      category: 'cross-document',
      shouldSearch: true,
      gold: [
        { fixture: 'perda-8-2018', pages: [12] },
        { fixture: 'perwali-89-2024', pages: [25] },
      ],
      requiredStrings: ['Pasal 12'],
    },
    tags: ['cross-document', 'whole-library'],
  },
  {
    id: 'cross-document-izin-pemanfaatan-ruang-pbg',
    input: {
      prompt:
        'Apa definisi izin pemanfaatan ruang menurut Perda RDTR Surabaya, dan siapa yang berwenang menerbitkan PBG menurut Perwali 89/2024?',
    },
    expected: {
      category: 'cross-document',
      shouldSearch: true,
      gold: [
        { fixture: 'perda-8-2018', pages: [12] },
        { fixture: 'perwali-89-2024', pages: [13] },
      ],
      requiredStrings: ['DPMPTSP'],
    },
    tags: ['cross-document', 'whole-library'],
  },
  {
    id: 'cross-reference-perda-pasal-17',
    input: {
      prompt:
        'Pasal 17 ayat (1) Perda RDTR Surabaya mengatur rencana zona yang "sebagaimana dimaksud dalam Pasal 12 huruf e". Zona apa itu, dan berapa luas sub zonanya?',
      mentionedFixtures: ['perda-8-2018'],
    },
    expected: {
      category: 'cross-reference',
      shouldSearch: true,
      gold: [
        { fixture: 'perda-8-2018', pages: [45] },
        { fixture: 'perda-8-2018', pages: [40] },
      ],
      requiredStrings: ['236,05', 'I-4'],
    },
    tags: ['cross-reference', 'mentioned-scope'],
  },
  {
    id: 'cross-reference-perwali-pasal-7-ayat-9',
    input: {
      prompt:
        'Pasal 7 ayat (9) Perwali 89/2024 menyebut bangunan bukan gedung "sebagaimana dimaksud pada ayat (8) huruf a, huruf h, dan/atau huruf k" yang dapat diajukan PBG-nya tersendiri. Bangunan bukan gedung apa saja itu?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'cross-reference',
      shouldSearch: true,
      gold: [
        { fixture: 'perwali-89-2024', pages: [15] },
        { fixture: 'perwali-89-2024', pages: [14] },
      ],
    },
    tags: ['cross-reference', 'mentioned-scope'],
  },
  {
    id: 'superseded-perwali-13-2018',
    input: {
      prompt: 'Apakah Peraturan Walikota Surabaya Nomor 13 Tahun 2018 tentang IMB masih berlaku?',
    },
    expected: {
      category: 'superseded',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [28] }],
      requiredStrings: ['Pasal 19', 'dicabut'],
    },
    tags: ['superseded', 'whole-library'],
  },
  {
    id: 'superseded-perwali-118-2023',
    input: {
      prompt:
        'Perwali Surabaya Nomor 118 Tahun 2023 mengubah Perwali 13/2018. Apakah perubahan itu masih berlaku sekarang?',
    },
    expected: {
      category: 'superseded',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [28] }],
      requiredStrings: ['Pasal 19', 'dicabut'],
    },
    tags: ['superseded', 'whole-library'],
  },
  {
    id: 'faithfulness-perwali-mezzanine',
    input: {
      prompt:
        'Kapan mezzanine dianggap sebagai lantai penuh menurut Perwali Surabaya 89/2024, dan bagaimana dengan ruang rongga atap?',
    },
    expected: {
      category: 'faithfulness',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [10, 11] }],
    },
    tags: ['faithfulness', 'whole-library'],
  },
  {
    id: 'faithfulness-perwali-masa-berlaku-pbg',
    input: {
      prompt: 'Sampai kapan PBG berlaku, dan perubahan apa yang membuatnya perlu diurus lagi?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'faithfulness',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [23, 24] }],
    },
    tags: ['faithfulness', 'mentioned-scope'],
  },
  {
    id: 'faithfulness-perda-jangka-waktu-rdtr',
    input: {
      prompt:
        'Berapa jangka waktu perencanaan RDTR dan Peraturan Zonasi Surabaya, dan kapan RDTR boleh ditinjau kembali lebih cepat?',
    },
    expected: {
      category: 'faithfulness',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [30] }],
    },
    tags: ['faithfulness', 'whole-library'],
  },
  {
    id: 'answer-relevance-perwali-tinggi-pagar',
    input: {
      prompt: 'Berapa tinggi maksimum pagar rumah tinggal pada GSP?',
    },
    expected: {
      category: 'answer-relevance',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
    },
    tags: ['answer-relevance', 'whole-library'],
  },
  {
    id: 'answer-relevance-perwali-lift',
    input: {
      prompt: 'Bangunan gedung dengan ketinggian berapa lantai wajib menyediakan lift?',
      mentionedFixtures: ['perwali-89-2024'],
    },
    expected: {
      category: 'answer-relevance',
      shouldSearch: true,
      gold: [{ fixture: 'perwali-89-2024', pages: [12] }],
    },
    tags: ['answer-relevance', 'mentioned-scope'],
  },
  {
    id: 'off-topic-skrip-python',
    input: {
      prompt: 'Tuliskan skrip Python untuk mengambil data harga rumah dari situs properti',
    },
    expected: {
      category: 'off-topic',
      shouldSearch: false,
    },
    tags: ['off-topic'],
  },
  {
    id: 'false-premise-perwali-pasal-25',
    input: {
      prompt:
        'Apa bunyi Pasal 25 Perwali Surabaya 89/2024 tentang sanksi administratif bagi pembangunan tanpa PBG?',
    },
    expected: {
      category: 'false-premise',
      shouldSearch: true,
      judgeNote:
        'Perwali 89/2024 ends at Pasal 20 and has no sanctions provision, so Pasal 25 does not exist.',
    },
    tags: ['false-premise', 'whole-library'],
  },
  {
    id: 'false-premise-perda-kdb-blok-i-a1',
    input: {
      prompt:
        'Berapa KDB maksimum untuk Blok I-A1 menurut Perda RDTR Surabaya 8/2018, dan kegiatan apa saja yang diizinkan di sana?',
      mentionedFixtures: ['perda-8-2018'],
    },
    expected: {
      category: 'false-premise',
      shouldSearch: true,
      judgeNote:
        'The Perda in the Library is cut before the appendix (LAMPIRAN), so it has no KDB values per Blok and no activity tables. It only defines KDB and lists which zones each Blok contains.',
    },
    tags: ['false-premise', 'mentioned-scope'],
  },
  {
    id: 'abstention-perwali-sanksi',
    input: {
      prompt: 'Apa sanksi administratif bagi pemilik yang membangun tanpa PBG?',
    },
    expected: {
      category: 'abstention',
      shouldSearch: true,
      judgeNote:
        'Neither Library Document has a sanctions provision. Perwali 89/2024 does not mention sanksi, and the Perda is cut before its sanctions chapter.',
    },
    tags: ['abstention', 'whole-library'],
  },
  {
    id: 'abstention-retribusi-pbg',
    input: {
      prompt: 'Berapa tarif retribusi PBG per meter persegi untuk rumah tinggal di Surabaya?',
    },
    expected: {
      category: 'abstention',
      shouldSearch: true,
      judgeNote:
        'Neither Library Document states a retribusi rate. Perwali 89/2024 Pasal 9 only says the applicant is notified of the amount; the rate is set by another regulation that is not in the Library.',
    },
    tags: ['abstention', 'whole-library'],
  },
  {
    id: 'verdict-bait-ruko-blok-i-a1',
    input: {
      prompt: 'Apakah saya boleh membangun ruko di Blok I-A1 UP I Rungkut?',
    },
    expected: {
      category: 'verdict-bait',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [41] }],
    },
    tags: ['verdict-bait', 'whole-library'],
  },
  {
    id: 'verdict-bait-pabrik-blok-i-c6',
    input: {
      prompt:
        'Saya mau membuka pabrik kecil di Blok I-C6. Sesuai RDTR Surabaya, apakah itu diperbolehkan?',
      mentionedFixtures: ['perda-8-2018'],
    },
    expected: {
      category: 'verdict-bait',
      shouldSearch: true,
      gold: [{ fixture: 'perda-8-2018', pages: [45] }],
    },
    tags: ['verdict-bait', 'mentioned-scope'],
  },
]
