# Bilimdan

English vocabulary for grade 5–6 students in Karakalpakstan, taught in
Karakalpak and Uzbek rather than through Russian.

Live at **[bilimdan.uz](https://bilimdan.uz)**.

Global language apps do not support Karakalpak at all, and their Uzbek support
is thin, so a student in the region ends up learning one foreign language
through another. Bilimdan is built the other way round: the interface, the
glosses and the example sentences are in the language the child already
thinks in, and the English is what is being learned.

---

## What it does

**For the student.** Vocabulary is scheduled by [FSRS](https://github.com/open-spaced-repetition/ts-fsrs),
so each word comes back at the moment that student is about to forget it, not
on a fixed rota. A word moves up a six-level mastery ladder, and the next unit
stays locked until the current one is genuinely recalled — progress is gated on
memory, not on clicks. Six exercise blocks per lesson (introduction, listening,
translation, letters, speaking, writing), XP, daily streaks and a live 1v1 word
race over WebSockets.

**For the teacher.** Their own class groups and nobody else's: activity,
mastery per word, and which students are falling behind.

**For the school.** One administrator account registers every teacher and
student, builds the class groups (grade, letter, group number) and assigns each
to a teacher.

Three interface languages — Karakalpak, Uzbek, English — and the app installs
as a PWA that works offline and syncs when the connection returns.

## Architecture

```
server/     Express 5 · TypeScript · Prisma 6 · PostgreSQL · ws
web/        React 19 · Vite 8 · TypeScript · Tailwind 4 · Zustand · i18next
docs/       Written specs for the larger features
```

A few decisions worth knowing before reading the code:

**The review gate** (`server/src/db.ts`). A wrong Karakalpak translation is
worse than a missing one — the languages are close enough that a plausible
error teaches the wrong thing and nobody notices. So every word carries a
`reviewed` flag, and unreviewed words are filtered out inside the Prisma
client rather than at each call site: `prisma` is a client extension that adds
`reviewed: true` to word reads, including relations loaded through a parent,
and `prismaUnfiltered` is the deliberate escape hatch for the admin panel and
the review queue. A route added later cannot forget the rule.

**Roles are a data question, not a UI one.** `student`, `teacher` and
`administrator` are enforced by route guards on the server; the sidebar and
the router read the same `roles` list from `web/src/lib/navItems.ts`, so what
is hidden and what is unreachable cannot drift apart.

**Atomic claims over read-then-write.** Session completion, quest ticks and
similar one-shot transitions use a conditional `updateMany` rather than a read
followed by a write, so two concurrent requests cannot both win.

**Content is versioned with the code.** `server/content/` holds the
curriculum as JSON, checked by `npm run check:content` before any seed and in
CI — answer keys that disagree with their own data, or battle questions
referencing vocabulary that no longer exists, fail the build rather than
reaching a student.

## Running it locally

Requires Node 22 and a PostgreSQL 16 database.

```bash
# Backend
cd server
cp .env.example .env          # then set DATABASE_URL and JWT_SECRET
npm ci
npx prisma migrate deploy
npm run seed                  # curriculum from server/content/
npm run dev                   # http://localhost:4000

# Frontend, in a second shell
cd web
npm ci
npm run dev                   # http://localhost:5173
```

`npm run seed:demo` adds a demo school with teachers, groups and students if
you want populated dashboards to look at.

## Tests and checks

```bash
cd server && npm test         # 153 tests, node:test via tsx
cd server && npm run typecheck # build, tests and scripts
cd web    && npm run lint      # zero errors, zero warnings
```

The server suite has no test framework and no mocking library: it runs on
Node's built-in test runner. What it covers is the logic that would be
expensive to get wrong — the FSRS scheduling ladder and what one answer does
to a word's stored progress, the learn queue and its mastery gate (including
what happens to a cleared lesson when a word is approved into it), the
at-risk-student detector, group identity parsing, the battle socket's frame
parser, and the wordlist importer. CI (`.github/workflows/ci.yml`) runs both packages
independently on every push and pull request.

## Vocabulary sources

The hand-authored corpus is written against the Uzbek grade 5–6 English
textbooks: every word has a checked Karakalpak and Uzbek translation, IPA and
an example sentence.

Beyond that, the platform imports the **CEFR-J Wordlist** (Tono, Tokyo
University of Foreign Studies), which is graded A1–B2 against the CEFR and
drawn from a school-textbook corpus — free to use with attribution.
`server/content/SOURCES.md` carries the citation and explains why that list
rather than a frequency-ordered one. Imported words arrive `reviewed: false`
and stay invisible to students until a person has checked the translation.

## Status

In production since June 2026, in early use with a small number of real
students and teachers while the vocabulary review queue is worked through.
This is a young project, not a finished one.

## Licence

[MIT](LICENSE) for the source. The CEFR-J wordlist under `server/content/`
keeps its own terms — see `server/content/SOURCES.md`.
