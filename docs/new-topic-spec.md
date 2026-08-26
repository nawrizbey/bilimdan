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
>
> **Qayta o'zgartirildi (2026-08-26).** Grade 6 kontenti endi to'liq (18 tema,
> 823 mashq), demo-hisob muammosi endi mavjud emas. Egasining yangi ko'rsatmasi
> bilan (*"registraciya qilganda oquvchilar sinifini kiritadi shu sinifiga mos
> mavzular chiqarilsin yangi mavzu organish bolimida"*) ro'yxat **standart
> bo'yicha** o'quvchining ro'yxatdan o'tgan sinfiga filtrlanadi —
> `GET /api/topics` faqat `topic.grade === user.grade` bo'lgan temalarni
> qaytaradi (`server/src/routes/topics.ts`). Bu **kirish cheklovi emas, faqat
> ro'yxat filtri**: `resolveTopic()` hamon har qanday `unit`ni sinfdan
> qat'i nazar ochadi, shuning uchun to'g'ridan-to'g'ri havola (oldinga ketish,
> o'tgan yilni takrorlash, demo hisob) hamon ishlaydi — faqat standart ro'yxatda
> ko'rinmaydi.

`grade` maydoni tema kontentida saqlanadi va ikki ish bajaradi: (1) ro'yxat
ekranida guruh sarlavhasi ("5-KLAS TEMALARI" / "6-KLAS TEMALARI") va (2) endi
`GET /api/topics`ning standart filtri. `User.grade` shu ikkinchi maqsad uchun
o'qiladi (avval bu modulda umuman ishlatilmagan edi).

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

---

## 7. O'qish matni kengaytmasi (2026-08-26)

**Manba:** `books/Learn a New Topic/*.docx` — 10 ta Word fayl, "BILIMDANǴA" brendi
bilan, bu loyiha uchun махсус yozilgan (Cambridge darsligidan olingan emas —
shuning uchun §0'dagi "har bir gap qaytadan yoziladi" qoidasi bu yerga
**tegishli emas**: bu matnlar allaqachon original, faqat transkripsiya qilinadi,
kerak bo'lsa xatolar tuzatiladi). 9 ta fayl 6-sinf uchun (har birida bitta unit),
bitta fayl (`BILIMDANǴA 5kl (2).docx`) 5-sinfning barcha 9 ta unitini birlashtirib
o'z ichiga oladi.

Har bir fayl: bitta o'qish matni (yosh bolalar uchun hikoya/tavsif) + shu matn
asosidagi 4-6 ta mashq bloki, javob kaliti bilan birga. Lug'at **units.json**dagi
tegishli unitning so'z ro'yxati bilan bevosita mos keladi (tekshirildi: masalan
5-sinf 2-unit — artistic/friendly/funny/hardworking/kind/naughty/shy/smart/
sporty/talkative — aynan shu 10 so'z docx'dagi "My Wonderful Family" +
"My Favourite Pet" matnlarining lug'at ro'yxati bilan bir xil).

Bu bosqichda **faqat 5-sinf** (1-9 unit). 6-sinf keyingi bosqichda.

### 7.1 Nima qo'shiladi, har tema uchun

- `Topic.reading: ReadingPassage[]` — ko'pchilik 5-sinf temalari uchun 1 ta,
  2-unit (Family and pets) uchun 2 ta (Family matni + Pet matni, chunki ikkalasi
  ham bir xil 10 ta sifat-so'zni ikki xil kontekstda mustahkamlaydi).
  ```ts
  interface ReadingPassage { title: string; passage: string }
  ```
  Faqat inglizcha — bu o'qish matnining o'zi (so'zning misol jumlasi kabi
  tarjima qilinmaydi). `TopicIntroCard`da `sayIt`dan keyin, "Túsindim" tugmasidan
  oldin yangi kartada ko'rsatiladi (2026-08-26'da qo'shildi).
- Ko'proq `exercises`, mavjud 14 tadan keyin davom etadi (`g5-u<unit>-e15`dan
  boshlab). **Yangi mashq turi qo'shilmaydi** — docx'dagi har bir vazifa
  mavjud 4 turdan biriga to'g'ri keladi:

  | Manbadagi vazifa | → tur | Izoh |
  |---|---|---|
  | Multiple Choice (tushunish savoli, bo'sh joysiz) | `mcq_word` | `data.sentence` — bo'sh savol matni (bo'sh joysiz). `BlankedSentence` (`web/.../shared.tsx`) "___" topilmasa oddiy matn sifatida to'g'ri chizadi — tekshirildi. `checkContent.ts`ning "___" talabi shu sabab olib tashlandi (2026-08-26). |
  | Match X with Y | `match_pairs` | `left`/`right` to'liq jumla bo'lishi mumkin, faqat bitta so'z emas — sxema allaqachon umumiy |
  | Fill in the blanks (умumiy so'z banki, N jumla) | `fill_blank_box` ×N | **har jumla uchun bitta mashq**, har biri **to'liq umumiy bankni** `data.bank` sifatida olib yuradi |
  | True or False (N gap) | `true_false` ×N | har gap uchun bitta mashq |
  | [Tema] Vocabulary – Gap Filling (ikkinchi cloze, yangi jumlalar) | `fill_blank_box` ×N | yuqoridagi bilan bir xil shakl, ikkinchi partiya |

  Vazifadagi element sonini **manbadan olingandek** saqlang — to'ldirmang,
  qisqartirmang.

### 7.2 Standart promptlar (aynan shu ko'rinishda ishlating — har mashq uchun yangi ibora o'ylab topmang)

`~30-50` yangi mashq bir tema ichida bir xil ko'rsatma uslubida bo'lishi uchun,
quyidagi `prompt` qiymatlarini **so'zma-so'z** ishlating:

```jsonc
// mcq_word — tushunish savoli (bo'sh joysiz)
{ "kaa": "Tekstti oqıń hám durıs juwaptı saylań.", "uz": "Matnni o'qing va to'g'ri javobni tanlang.", "en": "Read the text and choose the correct answer." }

// match_pairs
{ "kaa": "Tekstti qayta oqıń hám juplardı sáykeslendiriń.", "uz": "Matnni qayta o'qing va juftliklarni moslashtiring.", "en": "Read the text again and match the pairs." }

// fill_blank_box — tekst asosida (birinchi partiya)
{ "kaa": "Tekstti oqıń hám qutıdaǵı sóz benen gaptı toltırıń.", "uz": "Matnni o'qing va qutidagi so'z bilan gapni to'ldiring.", "en": "Read the text and complete the sentence with a word from the box." }

// fill_blank_box — qosımsha lug'at (ekinshi partiya, tekstten tısqarı jańa gaplar)
{ "kaa": "Qutıdaǵı sózler menen gapti toltırıń.", "uz": "Qutidagi so'z bilan gapni to'ldiring.", "en": "Complete the sentence with a word from the box." }

// true_false
{ "kaa": "Tekstti oqıń hám gap durıs pa yamasa qáte pe, anıqlań.", "uz": "Matnni o'qing va gap to'g'ri yoki noto'g'ri ekanini aniqlang.", "en": "Read the text and decide if the sentence is true or false." }
```

### 7.3 Kontent sifati qoidalari

- **Manbadagi xatolarni tuzating, ko'chirmang.** Bu qo'lda yozilgan Word fayllar
  — masalan "International food" faylida Task 5'ning javob kaliti xato ravishda
  "Task 8" deb yozilgan; har bir vazifaning javob kalitini o'z savol ro'yxati
  bilan qatorma-qator solishtiring, kelishmovchilik topsangiz **manbani emas,
  mantiqni** ergashing (savol ro'yxatining tartibi haqiqiy tartib).
- **ID**: `g5-u<unit>-e<NN>`, mavjud 14 tadan keyin ketma-ket davom etadi
  (`e15`, `e16`, …).
- **`grammarRef: null`** — bu mashqlar grammatika bandiga bog'lanmagan.
- Lug'atni **units.json**dagi shu unit so'z ro'yxati bilan tekshiring — mos
  kelmasa (masalan docx'da bo'lmagan so'z), buni belgilang, o'zingiz
  o'zgartirmang.
- Yosh: 10–12 yosh bolalar (TASK.md Audience rule — kamsituvchi/qo'rqituvchi
  matn yo'q). Bu allaqachon manba matnida ta'minlangan, faqat buzmang.

### 7.4 Tekshirish (har bir birlik uchun)

`npm run check:content` (`server/scripts/checkContent.ts`) — yangi
`reading`/mashqlarni ham tekshiradi (id unikaligi, javob kaliti mosligi,
lokalizatsiya to'liqligi). Qizil natija — xato tuzatilmaguncha topshirilmaydi.

---

## 8. 6-sinf o'qish-tushunish kengaytmasi (2026-08-26)

§7'ning davomi — sama manba turi (`books/Learn a New Topic/BILIMDANǴA 6kl <Unit> <N>.docx`,
6-sinfning har bir uniti uchun alohida fayl), sama qoidalar (original kontent, tuzatib
transkripsiya qilinadi, ko'chirilmaydi). Fayl↔unit mosligi tekshirildi va aniq:

| docx fayl raqami | topics-g6.json unit | Sarlavha |
|---|---|---|
| Seasons 1 | 10 | Seasons and weather |
| Camping 2 | 11 | Camping |
| Talent show 3 | 12 | Talent show |
| International food 4 | 13 | International food |
| Music 5 | 14 | Music |
| Now and then 6 | 15 | Now and then |
| The environment 7 | 16 | The environment |
| Space 8 | 17 | Space |
| Celebrations 9 | 18 | Celebrations |

### 8.1 Yangi mashq turi: `event_order`

6-sinf manbasining 6/9 unitida ("Put the Events/Performances in Order") butun jumlalarni
(nafaqat bitta so'zni) 1-N tartiblash mashqi bor. Mavjud `sentence_order` bunga **mos emas** —
u javobni probel bo'yicha bo'lib, `gradeTypedAnswer` orqali solishtiradi, ya'ni ko'p-so'zli
jumla-plitalarini alohida so'zlarga bo'lib yuboradi va noto'g'ri baholaydi. Shu sabab yangi tur
qo'shildi (2026-08-26, `server/src/lib/topics.ts`, `server/scripts/checkContent.ts`,
`web/src/types/api.ts`, `web/src/screens/topic/EventOrderExercise.tsx`,
`web/src/screens/TopicSessionScreen.tsx`):

```jsonc
{
  "id": "g6-u11-e18",
  "type": "event_order",
  "grammarRef": null,
  "prompt": { "kaa": "...", "uz": "...", "en": "Put the events in the correct order." },
  "data": {
    // Voqealar ARALASHTIRILGAN tartibda — aynan shu tartibda ko'rsatiladi.
    "events": ["They set up the tent near the lake.", "They went camping near a beautiful lake.", "..."]
  },
  "answer": {
    // order[k] = data.events ichidagi indeks, k-inchi xronologik o'rinda turishi kerak bo'lgan voqea.
    // Ya'ni data.events[order[0]], data.events[order[1]], ... to'g'ri ketma-ketlikni beradi.
    "order": [1, 2, 0, /* ... */]
  }
}
```

Baholash — `match_pairs`dagidek **aniq massiv tengligi** (`JSON.stringify` solishtirish), matn
solishtirish emas. Skill xaritasi: `event_order` → **reading** (mcq_word/true_false/match_pairs
bilan bir qatorda — bu ham matn asosida tushunish, yozish emas).

### 8.2 `true_false`ning kichik kengaytmasi: ixtiyoriy `labels`

"Now and then" unitida "Task 4/5. Then or Now?" — aynan boolean mexanizm (True/False bilan bir
xil), lekin tugma matni "THEN"/"NOW" bo'lishi kerak, "True"/"False" emas. Shu sabab
`TrueFalseData`ga ixtiyoriy `labels: [string, string]` qo'shildi:

```jsonc
{
  "type": "true_false",
  "data": { "statement": "People often sent letters to family and friends.", "labels": ["Now", "Then"] },
  "answer": { "value": false }   // "Then" = false, "Now" = true — labels[0]=true holati, labels[1]=false holati
}
```

`labels` bo'lmasa (oddiy true/false mashqlarda, hammasida) — xatti-harakat **bir xil qoladi**
(✓/✕ belgilar bilan "True"/"False"). `labels` bo'lganda ✓/✕ belgilar ko'rsatilmaydi (ular
"noto'g'ri variant" degan ma'noni bildiradi, "Then/Now" klassifikatsiyasida esa ikkalasi ham
"noto'g'ri" emas).

### 8.3 Har bir unitning mashq-turi katalogi

Barcha 9 unit: `match_pairs` (1 ta, butun ro'yxat) + `fill_blank_box` (tekstga asoslangan,
birinchi partiya) + `fill_blank_box` (qo'shimcha lug'at, ikkinchi partiya) — bular §7.1'dagi kabi.
Farqlar:

| Unit | `true_false` bormi? | Qo'shimcha vazifa |
|---|---|---|
| Seasons (10) | **Yo'q** | Cause-Effect (erkin matn jadvali — pastga qarang) + `event_order` (5) |
| Camping (11) | Bor (10) | `event_order` (6) + Cause-Effect (4, allaqachon `match_pairs` shaklida) |
| Talent show (12) | Bor (10) | `event_order` (8) |
| International food (13) | Bor (10) | "Who chose/brought the food" (7, `match_pairs` shaklida) |
| Music (14) | Bor (10) | `event_order` (7) |
| Now and then (15) | **Yo'q** — o'rniga `true_false` + `labels:["Now","Then"]` (8) | — |
| The environment (16) | Bor (10) | Cause-Effect (5, `match_pairs` shaklida) |
| Space (17) | Bor (10) | `event_order` (7) |
| Celebrations (18) | Bor (10) | — |

**Seasons'ning Cause-Effect vazifasi boshqacha**: manbada jadval to'ldirish (har sabab uchun
erkin matnli natija yozish) shaklida, harfli variant tanlash emas (Camping/Environment'dagidek).
Ishonchli avtomatik baholash uchun **`match_pairs`ga aylantiring** (5 ta sabab = `left`, 5 ta
natija = `right`, aralashtirilgan) — erkin matn kiritish (`type_answer`/`transform`) o'rniga.
Bu formatni o'zgartiradi (yozishdan — tanlashga), lekin bir xil bilimni tekshiradi va ishonchli
baholanadi; boshqa 2 ta unitning Cause-Effect vazifasi bilan bir xil shaklda bo'ladi.

### 8.4 Standart promptlar (qo'shimcha, §7.2'dagilarga qo'shiladi)

```jsonc
// event_order
{ "kaa": "Waqıyalardı durıs tártipke qoyıń.", "uz": "Voqealarni to'g'ri tartibga qo'ying.", "en": "Put the events in the correct order." }

// true_false + labels (Then/Now klassifikatsiyasi)
{ "kaa": "Tekstke qarap, «Burın» ba «Házir» ma ekenin belgileń.", "uz": "Matnga qarab, «Avval»mi yoki «Hozir»mi ekanini belgilang.", "en": "Read the text and decide: then or now?" }
// data.labels har doim ["Now","Then"] (inglizcha, chunki tugma matni shu — localized emas,
// boshqa barcha data.* maydonlar kabi faqat inglizcha qoladi)
```

### 8.5 Bilingan nomuvofiqlik: Unit 18 (Celebrations/Bayramlar)

Docx matni ("Gion Matsuri in Japan") lug'ati: *festival, parade, traditional, celebration,
costume, dancer, dragon, float, mask, musician*. `units.json`dagi haqiqiy Unit 18 lug'ati:
*clown, costume, dancer, dragon, **fireworks**, float, **amusement park**, mask, musician,
**pirate***. 6/10 so'z mos keladi; **4 tasi** (`clown`, `fireworks`, `amusement park`, `pirate`)
docx matnida umuman ishlatilmagan.

**Qoida**: bu 4 so'z uchun mashq to'qib chiqarmang. Manbada bor narsani transkripsiya qiling,
`_note` maydoniga bu nomuvofiqlikni yozing (§7.3'dagi kabi) — keyingi bosqichda alohida hal
qilinadi (yo yangi qisqa gaplar yozish, yo lug'at ro'yxatini qayta ko'rib chiqish).
