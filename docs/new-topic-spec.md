# "Taza tema úyreniw" (Learn a New Topic) — texnik spetsifikatsiya

Status: **contract** — A/B/C agentlari shu hujjatga qarab parallel ishlaydi. Hech kim
bu fayldagi shakllarni o'zgartirmaydi; o'zgartirish kerak bo'lsa avval kelishiladi.

## 1. Nima quriladi

`/app/new-topic` hozir bo'sh placeholder (`web/src/screens/NewTopicScreen.tsx`).
Uning o'rniga **tema bo'yicha mashq moduli** quriladi.

Mavjud `Sóz yadlaw` moduli 18 temaning **lug'atini** o'rgatadi (179 so'z, FSRS bilan).
`Taza tema úyreniw` esa **grammatika + talaffuz** qatlamini o'rgatadi — ya'ni
darslikning lug'atdan keyingi qismi.

Manba: `books/` dagi Cambridge *Guess What!* Workbook kitoblari — ulardagi mashq
**turlari va o'quv maqsadlari** namuna sifatida olinadi.

> **Mualliflik huquqi — majburiy qoida.** Cambridge matnlari (© CUP 2016, 2021)
> to'g'ridan-to'g'ri **ko'chirilmaydi**. Har bir gap, savol va variant **yangidan
> yoziladi**: bir xil grammatik maqsad, bir xil lug'at, lekin **boshqa gaplar,
> boshqa ismlar, boshqa kontekst**. Kitobdagi gapni qayta yozish (paraphrase) ham
> mumkin emas — yangi gap o'ylab topiladi. Bu TASK.md dagi "Honesty rule" bilan bir
> qatorda turadigan qattiq talab.

Bu bosqichda **faqat 5-sinf** (1–9 temalar). 6-sinf keyingi bosqichda, xuddi shu
shakl bilan.

## 2. Sinf bo'yicha ajratish

> **O'zgartirildi (2026-08-24).** Dastlab bu bo'lim "o'quvchi faqat o'z sinfining
> temalarini ko'radi, boshqasiga 403" deb yozilgan edi. Egasining ko'rsatmasi
> bilan (*"mavzular hammaga ochiq bolsin, mashqlarni hamma qila olsin"*) bu
> **bekor qilindi**. Sabab amaliy ham edi: demo hisob 6-sinf, 6-sinf kontenti esa
> hali yo'q edi — natijada hech kim hech narsa ko'ra olmasdi.

**Barcha temalar barcha o'quvchilarga ochiq.** 5-sinf o'quvchisi oldinga ketishi,
6-sinf o'quvchisi o'tgan yilgi grammatikani takrorlashi mumkin.

`grade` maydoni saqlanadi, lekin u endi **faqat yorliq** — ro'yxat shu bo'yicha
guruhlanadi ("5-KLAS TEMALARI" / "6-KLAS TEMALARI"), kirish cheklovi emas.
`User.grade` bu modulda ishlatilmaydi.

Tema ↔ sinf bog'lanishi kontent faylining o'zida (`grade` maydoni). `Unit` modeliga
yangi ustun **qo'shilmaydi**.

## 3. Kontent fayli

Yo'l: `server/content/topics-g5.json` (keyin `topics-g6.json`).
`server/content/` allaqachon seed kontenti uchun ishlatiladi va deploy rsync unga
kiradi (TASK.md).

```jsonc
[
  {
    "grade": "5",
    "unit": 2,                    // Unit.order — mavjud units.json bilan bir xil raqam
    "title": "Family and pets",   // inglizcha sarlavha (ma'lumot uchun)
    "grammar": [
      {
        "focus": "Comparative adjectives",
        "explain": {
          "kaa": "Sıpatlardı salıstırıw ushın -er qosamız...",
          "uz": "Sifatlarni taqqoslash uchun -er qo'shamiz...",
          "en": "To compare, add -er to short adjectives..."
        },
        "examples": ["My dog is smarter than my cat."]   // ORIGINAL gap, kitobdan emas
      }
    ],
    "sayIt": {
      "focus": "Syllable stress",
      "explain": { "kaa": "...", "uz": "...", "en": "..." },
      "items": ["friend·ly", "hard·wor·king"]
    },
    "exercises": [ /* 3.1 ga qarang */ ]
  }
]
```

### 3.1 Mashq turlari (7 ta)

Har bir mashq — bitta savol (bitta javob = bitta `POST /answer`).
`data` klientga boradi, `answer` **hech qachon klientga yuborilmaydi**.

| `type` | `data` | `answer` | Baholash |
|---|---|---|---|
| `mcq_word` | `{ sentence, options[] }` | `{ correctIndex }` | indeks tengligi |
| `fill_blank_box` | `{ sentence, bank[] }` | `{ text }` | matn, xato toleransi |
| `sentence_order` | `{ tokens[] }` | `{ text }` | matn, xato toleransi |
| `match_pairs` | `{ left[], right[] }` | `{ pairs: [[l,r],…] }` | juftliklar to'liq mos |
| `true_false` | `{ statement }` | `{ value: bool }` | bool tengligi |
| `transform` | `{ prompt, hint }` | `{ text }` | matn, xato toleransi |
| `type_answer` | `{ question, hint? }` | `{ accept: [text,…] }` | biror variantga mos |

`sentence` va `prompt` ichidagi bo'sh joy `___` (uchta pastki chiziq) bilan belgilanadi.

Namuna:

```jsonc
{
  "id": "g5-u2-e03",              // unikal, barqaror: g5-u<unit>-e<NN>
  "type": "sentence_order",
  "grammarRef": 0,                // grammar[] indeksi (0-based) yoki null
  "prompt": {                     // ko'rsatma, 3 tilda
    "kaa": "Sózlerdi durıs tártipke saliń.",
    "uz": "So'zlarni to'g'ri tartibga soling.",
    "en": "Put the words in the correct order."
  },
  "data": { "tokens": ["is", "My", "dog", "smarter", "than", "my", "cat"] },
  "answer": { "text": "My dog is smarter than my cat" }
}
```

### 3.2 Har bir tema uchun hajm

- **2 ta** `grammar` yozuvi (darslikdagi 2 grammatik qurilma)
- **1 ta** `sayIt`
- **14 ta** `exercises`, turlar bo'yicha taqsimot:
  `mcq_word` ×4, `fill_blank_box` ×3, `sentence_order` ×2,
  `match_pairs` ×1, `true_false` ×2, `transform` ×1, `type_answer` ×1

5-sinf jami: 9 tema × 14 = **126 mashq**, 18 grammatika, 9 talaffuz.

### 3.3 Kontent sifati qoidalari

- Lug'at **shu temaning** so'zlaridan olinadi (`server/content/units.json`, `unit` mos)
- Yosh: 10–12 yosh bolalar. Sodda, aniq, do'stona ohang
- Ismlar O'zbekiston/Qoraqalpog'iston kontekstida (Aygul, Sardor, Nurlan…) yoki neytral
- TASK.md "Audience rule": kamsituvchi, qo'rqituvchi yoki bosim o'tkazuvchi matn yo'q
- Har bir `mcq_word` da chalg'ituvchi variantlar **shu temaning** so'zlaridan
- `explain` matnlari **uch tilda ham** to'ldiriladi (kaa/uz/en)

## 4. Backend shartnomasi

### 4.1 Yangi Prisma modeli

```prisma
model TopicProgress {
  id           Int       @id @default(autoincrement())
  userId       Int
  unitOrder    Int       // 1–18, kontent faylidagi `unit`
  correctCount Int       @default(0)
  totalCount   Int       @default(0)
  completedAt  DateTime?
  updatedAt    DateTime  @updatedAt

  user User @relation(fields: [userId], references: [id])

  @@unique([userId, unitOrder])
  @@index([userId])
}
```

`User` modeliga `topicProgress TopicProgress[]` qo'shiladi.
Migratsiya **qo'lda** yoziladi (`server/prisma/migrations/<ts>_topic_progress/migration.sql`) —
sandboxda dev Postgres yo'q, `20260824210000_remove_listen_and_add_skills` xuddi shunday yozilgan.

### 4.2 Endpointlar — `server/src/routes/topics.ts`

Hammasi `requireAuth`. Kontent fayli boot vaqtida bir marta o'qiladi
(`seed.ts` dagi `loadContent` uslubida, `../content` nisbiy yo'l).

| Metod | Yo'l | Javob |
|---|---|---|
| `GET` | `/api/topics` | `{ topics: [{ unit, title, emoji, exerciseCount, correctCount, totalCount, completedAt }] }` — **faqat foydalanuvchi sinfi** |
| `GET` | `/api/topics/:unit` | `{ unit, title, emoji, grammar[], sayIt, exercises: [{ id, type, prompt, data }] }` — **`answer` yo'q** |
| `POST` | `/api/topics/:unit/answer` | body `{ exerciseId, response }` → `{ correct, expected?, almost? }` |
| `POST` | `/api/topics/:unit/complete` | `{ correctCount, totalCount, xpAwarded, user }` |

- Boshqa sinf temasi so'ralsa → `403` (`server/src/lib/errors.ts` uslubida)
- `GET /api/topics/:unit` javobida javob kaliti bo'lmasligi **majburiy** — bu testda tekshiriladi
- `POST /answer` **serverda baholaydi** (klient hech qachon `correct` yubormaydi)
- Matnli turlar `server/src/lib/typing.ts` dagi `gradeTypedAnswer` ni ishlatadi (Levenshtein toleransi, `almost` bayrog'i)
- `rateLimit` — `/answer` uchun `(120, 60_000)`, `/complete` uchun `(15, 60_000)`

### 4.3 Mavjud tizimlarga ulanish

`POST /api/topics/:unit/answer` ichida, faqat **birinchi marta** javob berilganda
(takroriy urinish XP bermaydi):

- `awardProgress(userId, { minutes: 1, xpGain: correct ? 4 : 0 })` — `server/src/lib/progress.ts`
- `recordActivity(userId, { answerCount: 1, activeMs: <responseMs> })` — `server/src/lib/activity.ts`
- **Skill hisobi** — `server/src/lib/skills.ts` dagi `recordSkillAnswer` orqali:
  - `sentence_order`, `transform`, `type_answer`, `fill_blank_box` → **writing**
  - `mcq_word`, `true_false`, `match_pairs` → **reading**

  Buning uchun `skills.ts` dagi mapping kengaytiriladi (mavjud `listen_pick`/`mcq_en2kaa`/
  `type_en`/`speak` yozuvlariga tegilmaydi).

`server/src/index.ts` ga `app.use('/api/topics', topicsRouter)` qo'shiladi.

## 5. Frontend shartnomasi

### 5.1 Ekranlar

**`NewTopicScreen.tsx`** (mavjud placeholder o'rniga) — tema ro'yxati:
- `GET /api/topics` dan keladi, o'quvchining sinfi avtomatik
- Har tema kartasi: emoji, sarlavha, mashq soni, progress bar (`correctCount/totalCount`), tugagani ✓
- Sarlavhada sinf ko'rsatiladi ("5-sinf temaları")
- Bosilganda → `/app/new-topic/:unit`

**`TopicSessionScreen.tsx`** (yangi) — mashq sessiyasi:
1. Avval **grammatika kartasi**: `grammar[]` va `sayIt` tushuntirishi (o'qiladi, baholanmaydi)
2. Keyin mashqlar ketma-ket, bittadan
3. Har javobdan keyin darhol feedback (to'g'ri/xato + `expected`), keyin keyingisi
4. Oxirida yakun: `correctCount/totalCount`, olingan XP, "Qaytadan" / "Bosh sahifa"

Progress bar, `animate-pop` kirish animatsiyasi, yuraklar **yo'q** (bu FSRS sessiyasi emas).

### 5.2 Mashq komponentlari — `web/src/screens/topic/`

Har tur uchun bitta komponent, umumiy `TopicExerciseProps` interfeysi bilan:

```ts
interface TopicExerciseProps<D> {
  data: D;
  prompt: string;                   // allaqachon tarjima qilingan
  disabled: boolean;                // javob berilgandan keyin true
  onAnswer: (response: unknown) => void;
}
```

- `McqWordExercise` — variantlar ustma-ust, `LearnSessionScreen` dagi MCQ uslubida
- `FillBlankBoxExercise` — gap + tagida so'z banki (chip'lar), bosib joylashtiriladi
- `SentenceOrderExercise` — token'lar aralash, bosib tartibga solinadi (namuna: `games/SentenceScramblePhase.tsx`)
- `MatchPairsExercise` — chap/o'ng ustun, juftlab bosiladi
- `TrueFalseExercise` — ikkita katta tugma (namuna: `games/TrueFalsePhase.tsx`)
- `TransformExercise` — matn kiritish + `hint` ko'rsatiladi
- `TypeAnswerExercise` — matn kiritish

Dizayn tokenlari `web/src/index.css` dan (`--color-lessons: #14B8A6` — nav'dagi tema rangi).
Yangi rang tokeni **qo'shilmaydi**.

### 5.3 Store va tiplar

- `web/src/types/api.ts` — `ApiTopicSummary`, `ApiTopicDetail`, `ApiTopicExercise`, `TopicExerciseType`
- `web/src/store/useAppStore.ts` — `topics`, `loadTopics`, `topicSession`, `startTopic`,
  `answerTopicExercise`, `completeTopic`, `resetTopicSession`; `logout()` da tozalanadi
- Marshrutlar `web/src/App.tsx`: `new-topic` (ro'yxat) va `new-topic/:unit` (sessiya), lazy

### 5.4 i18n

`kaa.ts`, `en.ts`, `uz.ts` — mavjud `newTopic` bo'limi kengaytiriladi
(`newTopic.comingSoon` olib tashlanadi). Kalitlar: `listTitle`, `gradeLabel`,
`exerciseCount`, `startBtn`, `continueBtn`, `doneLabel`, `grammarTitle`,
`sayItTitle`, `understood`, `checkBtn`, `nextBtn`, `correct`, `wrong`,
`expectedWas`, `finishedTitle`, `scoreLine`, `xpEarned`, `retry`.

**Qoida (TASK.md):** mavjud kalitlar qayta tartiblanmaydi, faqat qo'shiladi.

## 6. Tekshirish

Har bir agent o'z qismini topshirishdan oldin:

1. `cd server && corepack npm exec -- prisma generate` (schema o'zgargan bo'lsa)
2. `cd server && corepack npm exec tsc -- --noEmit` — toza
3. `cd web && corepack npm exec -- tsc -b --noEmit` — toza
4. `cd web && corepack npm run build` — muvaffaqiyatli

> Muhit eslatmasi: `npm`/`npx` PATH da yo'q — `corepack npm exec -- <cmd>` ishlatiladi.
> Sandboxda dev Postgres yo'q, shuning uchun migratsiya SQL **qo'lda** yoziladi.

Deploy **qilinmaydi**, git commit **qilinmaydi** — o'zgarishlar working tree'da qoladi.
