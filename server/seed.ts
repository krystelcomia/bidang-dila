import { hashPassword } from './auth.js';
import { getDb } from './db.js';
import type { EvaluationCriterion, SystemSettings } from './types.js';

export const DEFAULT_EVALUATION_CRITERIA: EvaluationCriterion[] = [
  {
    key: 'katatasan',
    label: 'Katatasan at Bigkas',
    description: 'Lakas ng loob, wastong pagbigkas ng mga salitang Filipino, at natural na daloy ng pananalita.',
    maxScore: 25,
  },
  {
    key: 'nilalaman',
    label: 'Nilalaman at Kaugnayan',
    description: 'Lalim ng ideya, malinaw na mensahe, at direktang kaugnayan sa ibinigay na tanong.',
    maxScore: 30,
  },
  {
    key: 'balarila',
    label: 'Wastong Balarila at Bokabularyo',
    description: 'Tamang pagbubuo ng pangungusap at mayamang paggamit ng wikang Filipino.',
    maxScore: 25,
  },
  {
    key: 'kumpiyansa',
    label: 'Kumpiyansa at Linaw ng Boses',
    description: 'Kalinawan ng tinig, tamang bilis, at mahusay na pagpapahayag ng damdamin.',
    maxScore: 20,
  },
];

const INITIAL_CATEGORIES = [
  {
    name: 'Pang-araw-araw na Buhay',
    slug: 'pang-araw-araw-na-buhay',
    description: 'Mga paksa tungkol sa karaniwang karanasan, gawain, at desisyon sa araw-araw.',
  },
  {
    name: 'Edukasyon',
    slug: 'edukasyon',
    description: 'Mga tanong tungkol sa pag-aaral, paaralan, teknolohiya, at kinabukasan ng kabataan.',
  },
  {
    name: 'Pamilya',
    slug: 'pamilya',
    description: 'Mga usapin tungkol sa ugnayan, pagpapahalaga, at pagmamahal sa tahanan.',
  },
  {
    name: 'Komunidad',
    slug: 'komunidad',
    description: 'Mga tanong ukol sa pakikilahok, pagtutulungan, at pag-unlad ng pamayanan.',
  },
  {
    name: 'Kalikasan',
    slug: 'kalikasan',
    description: 'Mga paksang nakatuon sa pangangalaga ng kapaligiran at likas na yaman.',
  },
  {
    name: 'Kultura at Tradisyon',
    slug: 'kultura-at-tradisyon',
    description: 'Mga pagtalakay sa mayamang kultura, sining, at kaugaliang Pilipino.',
  },
  {
    name: 'Personal na Opinyon',
    slug: 'personal-na-opinyon',
    description: 'Mga tanong na humihingi ng sariling pananaw at makatuwirang argumento.',
  },
  {
    name: 'Karanasan sa Buhay',
    slug: 'karanasan-sa-buhay',
    description: 'Mga pagbabahagi ng mahahalagang aral, tagumpay, at hamong napagdaanan.',
  },
  {
    name: 'Pagpapahalaga',
    slug: 'pagpapahalaga',
    description: 'Mga paksa tungkol sa mabuting asal, prinsipyo, at pagkatao.',
  },
  {
    name: 'Malikhaing Pag-iisip',
    slug: 'malikhaing-pag-iisip',
    description: 'Mga sitwasyong humuhubog sa imahinasyon at malikhaing paglutas ng suliranin.',
  },
];

const INITIAL_QUESTIONS = [
  {
    title: 'Pagbabago sa Paaralan',
    content: 'Kung bibigyan ka ng pagkakataong baguhin ang isang bagay sa inyong paaralan, ano ito at bakit?',
    categorySlug: 'edukasyon',
    difficulty: 'Intermediate',
    prepSeconds: 15,
  },
  {
    title: 'Pinakamahalagang Aral sa Buhay',
    content: 'Ano ang pinakamahalagang aral na natutunan mo sa iyong buhay?',
    categorySlug: 'karanasan-sa-buhay',
    difficulty: 'Intermediate',
    prepSeconds: 15,
  },
  {
    title: 'Pangangalaga sa Kalikasan',
    content: 'Bakit mahalagang pangalagaan ang kalikasan?',
    categorySlug: 'kalikasan',
    difficulty: 'Easy',
    prepSeconds: 15,
  },
  {
    title: 'Pagmamahal sa Pamilya',
    content: 'Paano mo maipapakita ang pagmamahal sa iyong pamilya?',
    categorySlug: 'pamilya',
    difficulty: 'Easy',
    prepSeconds: 15,
  },
  {
    title: 'Pangulo ng Pilipinas sa Isang Araw',
    content: 'Kung ikaw ang magiging pangulo ng Pilipinas sa isang araw, ano ang una mong gagawin?',
    categorySlug: 'malikhaing-pag-iisip',
    difficulty: 'Advanced',
    prepSeconds: 20,
  },
  {
    title: 'Teknolohiya sa Edukasyon',
    content: 'Ano ang iyong pananaw tungkol sa paggamit ng teknolohiya sa edukasyon?',
    categorySlug: 'edukasyon',
    difficulty: 'Intermediate',
    prepSeconds: 15,
  },
  {
    title: 'Paghikayat sa Pagbabasa ng Aklat',
    content: 'Paano mo mahihikayat ang kabataan na magbasa ng mga aklat?',
    categorySlug: 'personal-na-opinyon',
    difficulty: 'Intermediate',
    prepSeconds: 15,
  },
  {
    title: 'Kahulugan ng Tunay na Tagumpay',
    content: 'Ano ang kahulugan ng tunay na tagumpay para sa iyo?',
    categorySlug: 'pagpapahalaga',
    difficulty: 'Advanced',
    prepSeconds: 20,
  },
  {
    title: 'Kalinisan at Kaayusan sa Komunidad',
    content: 'Paano ka makakatulong upang mapanatiling malinis at maayos ang inyong barangay o komunidad?',
    categorySlug: 'komunidad',
    difficulty: 'Easy',
    prepSeconds: 15,
  },
  {
    title: 'Kaugaliang Pilipino na Ipinagmamalaki',
    content: 'Aling kaugalian o tradisyong Pilipino ang pinaka-ipinagmamalaki mo at bakit?',
    categorySlug: 'kultura-at-tradisyon',
    difficulty: 'Easy',
    prepSeconds: 15,
  },
  {
    title: 'Isang Araw na Walang Internet',
    content: 'Kung mawawalan ng internet at telepono sa buong araw, paano mo gugugulin ang iyong oras?',
    categorySlug: 'pang-araw-araw-na-buhay',
    difficulty: 'Easy',
    prepSeconds: 15,
  },
  {
    title: 'Pagharap sa Pagsubok',
    content: 'Ikuwento ang isang pagsubok na iyong napagtagumpayan at kung paano ito nakatulong sa iyong paglago bilang tao.',
    categorySlug: 'karanasan-sa-buhay',
    difficulty: 'Advanced',
    prepSeconds: 20,
  },
];

let initPromise: Promise<void> | null = null;
let initializedKey: string | null = null;

export function resetSeedCache(): void {
  initPromise = null;
  initializedKey = null;
}

export async function initDatabase(): Promise<void> {
  const key =
    process.env.DATABASE_URL_POOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_PATH ||
    'default';

  if (initializedKey === key && initPromise) {
    return initPromise;
  }

  initializedKey = key;
  initPromise = (async () => {
    const db = await getDb();

    // 1. Seed configured Admin account
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@bidangdila.edu.ph').trim().toLowerCase();
    const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@BidangDila2026!';
    const adminFullName = (process.env.ADMIN_FULL_NAME || 'Tagapangasiwa ng Bidang-Dila').trim();

    let adminRow = await db.get<{ id: number }>("SELECT id FROM users WHERE role = 'admin' LIMIT 1");

    if (!adminRow) {
      const existingCollision = await db.get<{ id: number }>(
        'SELECT id FROM users WHERE email = ? OR username = ?',
        adminEmail,
        adminUsername
      );

      if (!existingCollision) {
        const inserted = await db.get<{ id: number }>(
          `INSERT INTO users (email, username, password_hash, role, full_name, status)
           VALUES (?, ?, ?, 'admin', ?, 'active')
           RETURNING id`,
          adminEmail,
          adminUsername,
          hashPassword(adminPassword),
          adminFullName
        );
        if (inserted) {
          adminRow = { id: Number(inserted.id) };
        }
      }
    }

    // 2. Seed Filipino question categories
    for (const cat of INITIAL_CATEGORIES) {
      await db.run(
        `INSERT INTO question_categories (name, slug, description)
         VALUES (?, ?, ?)
         ON CONFLICT (slug) DO NOTHING`,
        cat.name,
        cat.slug,
        cat.description
      );
    }

    // 3. Seed Filipino questions only if questions table is empty
    const qCountRow = await db.get<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM questions');
    if (Number(qCountRow?.cnt ?? 0) === 0) {
      for (const q of INITIAL_QUESTIONS) {
        const cat = await db.get<{ id: number }>(
          'SELECT id FROM question_categories WHERE slug = ?',
          q.categorySlug
        );
        if (cat) {
          await db.run(
            `INSERT INTO questions (title, content, category_id, difficulty, status, is_published, prep_seconds, created_by)
             VALUES (?, ?, ?, ?, 'active', 1, ?, ?)`,
            q.title,
            q.content,
            Number(cat.id),
            q.difficulty,
            q.prepSeconds,
            adminRow?.id ?? null
          );
        }
      }
    }

    // 4. Seed default system settings
    const defaultSettings: Record<keyof SystemSettings, unknown> = {
      question_assignment_mode: 'random',
      default_prep_seconds: 15,
      allow_transcript_edit_before_submit: true,
      evaluation_criteria: DEFAULT_EVALUATION_CRITERIA,
    };

    for (const [settingKey, value] of Object.entries(defaultSettings)) {
      await db.run(
        `INSERT INTO system_settings (key, value_json)
         VALUES (?, ?)
         ON CONFLICT (key) DO NOTHING`,
        settingKey,
        JSON.stringify(value)
      );
    }
  })().catch((err) => {
    initPromise = null;
    initializedKey = null;
    throw err;
  });

  return initPromise;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  const db = await getDb();
  const rows = await db.all<{ key: string; value_json: string }>(
    'SELECT key, value_json FROM system_settings'
  );
  const map = new Map<string, unknown>();
  for (const r of rows) {
    try {
      map.set(r.key, JSON.parse(r.value_json));
    } catch {
      // ignore invalid json
    }
  }

  return {
    question_assignment_mode:
      map.get('question_assignment_mode') === 'manual' ? 'manual' : 'random',
    default_prep_seconds:
      typeof map.get('default_prep_seconds') === 'number'
        ? Number(map.get('default_prep_seconds'))
        : 15,
    allow_transcript_edit_before_submit:
      typeof map.get('allow_transcript_edit_before_submit') === 'boolean'
        ? Boolean(map.get('allow_transcript_edit_before_submit'))
        : true,
    evaluation_criteria: Array.isArray(map.get('evaluation_criteria'))
      ? (map.get('evaluation_criteria') as EvaluationCriterion[])
      : DEFAULT_EVALUATION_CRITERIA,
  };
}
