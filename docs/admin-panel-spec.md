# School administration rebuild — spec

> Written 2026-08-30. Owner decisions are recorded in §0 and are **not** open for
> re-interpretation by an implementing agent. Everything else in this file is the
> contract two agents build against in parallel: one backend, one frontend.

## 0. Owner decisions (fixed)

| # | Question | Decision |
|---|---|---|
| 1 | How are student accounts created? | **Administrator only.** Public self-signup is removed entirely — no `/signup` page, no `POST /api/auth/signup`, no join-by-code. |
| 2 | Group structure | **Grade + letter + group number, all mandatory.** No free-text name. `5 or 6` → `A`..`Z` → `1 or 2`. |
| 3 | Teachers per group | **Exactly one.** |

A school signs in with a single account (e.g. `chimboy45maktab`, role `administrator`)
and from there registers its own teachers and students. That account is created by the
platform operator through the existing `/admin` panel
(`PATCH /api/admin/users/:id/role`) — unchanged, out of scope here.

## 1. Why this is a rebuild, not an edit

The current model cannot express what the owner asked for:

- `Class.name` is free text (`"5-A Klass"`, `"6-A"`, `"6-A"` in production today) so two
  schools — or two admins in one school — describe the same thing differently.
- `Class.groupNumber` is sequential **per school** (1, 2, 3…). The new meaning is "which
  of the two English groups this class was split into", scoped to `(grade, letter)`.
  Same column name, different concept — a rename would be more confusing than a reshape.
- `Class.joinCode` exists only for student self-join, which decision #1 removes.

## 2. Schema

```prisma
model Class {
  id          Int      @id @default(autoincrement())
  schoolId    Int
  grade       String   // '5' | '6' — same domain as User.grade
  letter      String   // 'A'..'Z'
  groupNumber Int      // 1 | 2, within (schoolId, grade, letter)
  teacherId   Int
  createdAt   DateTime @default(now())

  teacher User          @relation("TeacherClasses", fields: [teacherId], references: [id])
  school  School        @relation(fields: [schoolId], references: [id])
  members ClassMember[]

  @@unique([schoolId, grade, letter, groupNumber])
  @@index([teacherId])
  @@index([schoolId])
}
```

Removed: `name`, `joinCode`, and the old `@@unique([schoolId, groupNumber])`.
`ClassMember` is unchanged.

**The display name is never stored.** It is derived in the client from the three fields
so it can be localized — see §5.

### 2.1 Migration

`grade`/`letter` cannot be defaulted honestly, so the migration must map the rows that
exist. Production currently holds exactly three (verified 2026-08-30):

| id | name | groupNumber | → grade | → letter | → groupNumber |
|---|---|---|---|---|---|
| 1 | `5-A Klass` | 1 | `5` | `A` | 1 |
| 2 | `6-A` | 2 | `6` | `A` | 1 |
| 3 | `6-A` | 3 | `6` | `A` | 2 |

Write the mapping as explicit `UPDATE`s keyed on `id`, then drop the old columns and add
the constraint. Do **not** try to parse `name` generically — three rows do not justify a
parser, and a parser that silently mis-parses is worse than a mapping that is obviously
wrong if the data ever differs. Guard the migration so it is a no-op on a database that
has no `Class` rows (a fresh dev DB).

`pg_dump` before applying to production. This migration drops columns.

## 3. Server API

All routes below are `/api/school/*`, `requireAuth` + `requireRole('administrator')`,
and **every query is scoped to the calling admin's own `schoolId`** — never a
client-supplied one. That rule already exists in `routes/school.ts`; keep it.

Writes keep the existing `REGISTRATION_RATE_LIMIT`.

### 3.1 Statistics

`GET /overview` → school KPIs. Extend what exists today with per-group rows:
```
{ school: { name, district, region },
  totals: { teachers, groups, students, activeToday, activeWeek },
  sparkline: [{ dateKey, activeCount }],       // last 30 days, unchanged
  groups: [{ id, grade, letter, groupNumber, teacherName,
             studentCount, avgXp, activeWeek }] }
```

### 3.2 Teachers

| Method | Path | Notes |
|---|---|---|
| `GET` | `/teachers` | `[{ id, fullName, username, groupCount, createdAt }]` |
| `POST` | `/teachers` | `{ fullName, username, password }` → 201. Password min 8 (`ADMIN_CREATED_PASSWORD_MIN`, already defined). |
| `PATCH` | `/teachers/:id` | `{ fullName? , password? }` |
| `DELETE` | `/teachers/:id` | **409 if the teacher still owns a group.** Reassign first. |

### 3.3 Groups

| Method | Path | Notes |
|---|---|---|
| `GET` | `/groups` | `[{ id, grade, letter, groupNumber, teacher: { id, fullName }, studentCount }]` |
| `POST` | `/groups` | `{ grade, letter, groupNumber, teacherId }` → 201. |
| `PATCH` | `/groups/:id` | `{ teacherId }` — reassign only. Identity (grade/letter/number) is immutable; to change it, delete and recreate. |
| `DELETE` | `/groups/:id` | **409 if the group still has members.** |
| `GET` | `/groups/:id/roster` | Unchanged shape (reuses `rosterQuery.ts`). |

Validation: `grade ∈ {'5','6'}`, `letter ∈ {'A'..'Z'}`, `groupNumber ∈ {1,2}`,
teacher must exist, have role `teacher`, and belong to the admin's school. A duplicate
`(grade, letter, groupNumber)` is a **409 `GROUP_EXISTS`**, not a 500.

### 3.4 Students

| Method | Path | Notes |
|---|---|---|
| `GET` | `/students` | Query: `groupId?`, `grade?`, `q?` (name/username search), `limit`/`offset`. Returns `{ students: [{ id, fullName, username, grade, group: { id, grade, letter, groupNumber } \| null, xp, wordsKnownCount, lastActiveDate }], total }` |
| `POST` | `/students` | `{ fullName, groupId }` → 201 `{ id, fullName, username, password, group }`. `User.grade` is **taken from the group**, never from the request. |
| `POST` | `/students/bulk` | `{ groupId, fullNames: string[] }` → 201 `{ created: [{ id, fullName, username, password }] }`. All-or-nothing. Cap at 60 names per call. |
| `PATCH` | `/students/:id` | `{ fullName?, password?, groupId? }`. Moving groups updates `ClassMember` **and** `User.grade` together. |
| `DELETE` | `/students/:id` | Removes the account and its `ClassMember` row. See §3.6. |

Bulk entry is the difference between this panel being usable and not: a school enrolls a
group of ~30 at once, and 30 individual form submissions is not a workflow anyone
completes.

**The server generates the username and password; the admin supplies only names.** Asking
an administrator to invent 30 unique usernames and 30 passwords is the same workflow
problem one form at a time was — it just moves the tedium. Both create endpoints therefore
return the generated credentials **once, in the response**, and the UI must show them in a
form the school can print or copy before leaving the screen; they are not recoverable
afterwards (passwords are hashed), only resettable via `PATCH /students/:id`.

Username shape: `<schoolSlug>_<4-digit sequence>` (e.g. `45m_0142`), unique across the
platform, retried on collision. Deliberately **not** derived from the group — a student
moved between groups by `PATCH /students/:id` would otherwise carry a username that lies
about where they are. Password: a readable generated string, minimum
`ADMIN_CREATED_PASSWORD_MIN`.

### 3.5 Settings

| Method | Path | Notes |
|---|---|---|
| `GET` | `/settings` | `{ school: { name, district, region }, admin: { username, fullName } }` |
| `PATCH` | `/settings` | `{ fullName?, password? }` — the admin's **own** account only. School/district/region are platform-owned and read-only here. |

### 3.6 Deleting a student

A student row is referenced by `UserWordProgress`, `LearnSession`, `LearnBlockProgress`,
`DailyQuestProgress`, `ActivityDay`, `TopicProgress`, `UserBadge`, `ClassMember`, and
both `BattleMatch` player columns. None of these cascade
(see `schema.prisma`) — `admin.ts`'s unit delete already hand-cascades for the same
reason. Delete the dependent rows in one transaction, in FK order, `BattleMatch` last
(set `player1Id`/`player2Id` handling: a match row whose player is gone must not be left
dangling — decide and document, do not leave it to chance).

If that proves too invasive, the acceptable alternative is a soft delete
(`User.active: Boolean @default(true)`, excluded from every roster and leaderboard
query) — but pick one and apply it consistently, and say which in the commit message.

## 4. What is removed

| Removed | Why |
|---|---|
| `POST /api/auth/signup` and `web/src/screens/SignupScreen.tsx`, its route, and the "Ro'yxatdan o'ting" link on the login screen | Decision #1 |
| `POST /api/classes/join`, `server/src/routes/classes.ts`, `web/src/lib/classesApi.ts`, and the join-code field in Settings | Decision #1 — nothing self-joins any more |
| `POST /api/teacher/classes` | Groups are created by the administrator now, not by teachers |
| `Class.joinCode`, `Class.name` | §2 |

`GET /api/locations` stays: the platform operator still needs region→district→school when
creating a school's admin account.

Existing students who signed up publicly before this change keep working. This closes the
door; it does not evict anyone.

## 5. Frontend

`web/src/screens/SchoolScreen.tsx` is replaced by a five-section panel. Sections, in the
order the owner gave them:

1. **Statistika** — KPI cards, the 30-day sparkline, and a per-group table (group,
   teacher, students, avg XP, active this week).
2. **O'qituvchilar** — table + "add teacher" form + edit/delete per row.
3. **Guruhlar** — table + create form. Create is grade and group-number chips, a letter
   select (the set is the whole alphabet — 26 chips would dwarf the row) and a teacher
   select; the resulting name is previewed live before submit.
4. **O'quvchilar** — the main working surface: search, filter by group, single-add form,
   **bulk-add** (paste one student per line), move-between-groups, edit, delete.
5. **Sozlash** — the admin's own name/password; school identity shown read-only.

Rules:

- **Every string goes through i18n**, in all three locales (`en`, `uz`, `kaa`). Compile-time
  parity is enforced by `DeepStringRecord` — a key added to one file and forgotten in
  another fails `tsc`. Append to the existing sections; never re-sort those files.
- The group's display name is composed client-side from `grade`/`letter`/`groupNumber`
  via one shared helper, so `"6-B 2-guruh"` / `"6-B Group 2"` are one i18n key with
  interpolation, not three string concatenations spread through the tree.
- Every table lives in its own `overflow-x-auto` container (the repo's standing mobile
  rule).
- Destructive actions get a real confirmation surface, not `window.confirm` — that
  pattern is already flagged as unlocalizable in TASK.md.
- Loading and error states reuse `ContentLoader` and the shared `LoadError` (retry).
- Lint must stay at zero: derive state rather than syncing it from effects; the games and
  admin screens were rewritten this way on 2026-08-30 and CI now enforces it.

Teachers are unaffected except that they can no longer create groups. `routes/teacher.ts`
already scopes every read to the caller's own classes — verify, do not rewrite.

## 6. Acceptance

- A fresh school admin can, in one sitting: add three teachers → create four groups →
  bulk-add 30 students into one of them → see them in Statistika, and each teacher sees
  only their own groups.
- A teacher hitting any `/api/school/*` route gets 403. An admin from another school
  gets 403 on this school's data. (Both are already covered by `requireRole` +
  `schoolId` scoping — the point is that the new routes do not regress it.)
- `npm test` (server) and `npm run lint` + `tsc -b` (web) are green; new pure logic —
  group-name formatting, bulk-input parsing, validation — has unit tests.
