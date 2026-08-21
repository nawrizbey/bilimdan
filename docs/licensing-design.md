# B2B/B2G Licensing Model — Design Note

**Status: design only, nothing in this document is implemented.** TASK.md D4. Written so the
owner has a real answer when a jury or a school director asks "how does the money actually flow
through the product?" — the application (§6) already promises "maktab obunasi — yillik litsenziya,
o'quvchilar soniga qarab," and §9's month 4–6 KPI is the first 5 paid school contracts. Today the
schema has no concept of a license, a seat, a paid period, or an expiry.

## Product principle first

**A license lapsing never locks a child out of learning.** If a school stops paying, students keep
using the learn path, quiz, listen, games and battle exactly as before — the license only gates the
*teacher and director analytics surfaces* (`TeacherScreen`, `SchoolScreen`). This is the ethically
right default for a product used by 10–12-year-olds, and it is also good sales practice: the thing
that visibly breaks when a contract lapses is the thing the *school* pays for, never the child's
access to the product.

## 1. Data model sketch

```prisma
model SchoolLicense {
  id            Int      @id @default(autoincrement())
  schoolId      Int      @unique   // one license row per school; a renewal updates it in place
  plan          String             // 'pilot' | 'standard' | 'district' — free text for now,
                                    // tighten to an enum once real contract tiers exist
  seatCount     Int?               // contracted seat count; null = unlimited (pilots)
  startsAt      DateTime
  expiresAt     DateTime
  contactName   String?            // who signed — schools have no self-serve billing portal,
  contactPhone  String?            // renewal outreach is a person calling a person
  notes         String?            // invoice/contract reference; the actual paper trail (the
                                    // signed contract, the bank transfer) lives outside the DB —
                                    // this is a pointer to it, not a record of it
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  school School @relation(fields: [schoolId], references: [id])
}
```

**No `status` column** — status is derived (`active` while `now() < expiresAt`, `grace` for 30 days
after, `expired` after that), computed by `server/src/lib/license.ts`, never hand-set. A school with
**no `SchoolLicense` row at all** — every school in the product today — is treated as unrestricted,
exactly like `active`. This matters: shipping this schema is backward-compatible on day one and
never breaks a demo, pilot, or already-onboarded school unless someone deliberately assigns it a
license and lets it lapse.

**Seat consumption** = distinct students who are members of any `Class` where `Class.schoolId`
matches the license's school (i.e. `count(distinct ClassMember.userId)` joined through `Class`) —
not every `User.schoolId = X`, since a school "pays for" the classes it actually runs through the
platform, not every account that happens to be tagged with that school. This is the biggest open
assumption in this document — see §5.

**Grace behavior on expiry**: 30 days at `grace` (dashboards still work, with a "license expiring
— renew by [date]" banner), then `expired` (dashboards degrade — see §2). At no point does anything
change for a student account.

## 2. Enforcement points in the existing code

One new pure function, `getSchoolLicenseStatus(schoolId): 'active' | 'grace' | 'expired'`, called
from exactly two existing route families:

- **`server/src/routes/teacher.ts`** — `requireTeacher()` already loads the teacher's `schoolId`
  for every request in this file; one extra `prisma.schoolLicense.findUnique({ where: { schoolId }
  })` (keyed on the model's own unique index — effectively free) folds `licenseStatus` into the
  existing roster/hard-words responses. On `expired`, the roster response still returns names and
  counts (a teacher without a license can still see their own class exists) but omits the risk
  flags, XP, streak, and last-active columns — the actual analytics — replaced by a single "Bul
  maǵlıwmat licenziya jańalanǵanda qaytadan kórinedi" (this data reappears once the license is
  renewed) message in the UI.
- **`server/src/routes/school.ts`** (TASK.md B3) — same pattern in `requireDirector()`: on
  `expired`, `/api/school/overview` and `/api/school/classes` still return the school name and
  student count (so a director isn't staring at a blank page) but the sparkline, per-class
  averages, and roster drill-down are withheld.
- **Everywhere else — no check added.** `learn.ts`, `quiz.ts`, `listen.ts`, `units.ts`, `ws/
  battle.ts`, `quests.ts` — every student-facing route — stays exactly as it is. This is
  deliberate, not an oversight: the enforcement surface is drawn at the two dashboard route files
  that already exist for exactly this purpose, not scattered through the student-facing API.

A new admin-only endpoint, `POST/PATCH /api/admin/schools/:id/license`, lets the founder create or
renew a license by hand (mirrors the existing `ADMIN_SECRET`-gated role-promotion pattern in
`admin.ts` — no self-serve billing UI, matching §3 below).

## 3. Payment reality in Uzbekistan (B2G/B2B)

Public schools procure through district/regional education departments (*xalq ta'limi bo'limi*),
not a purchasing card. Government and budget-funded organizations in Uzbekistan operate under
public-procurement rules that require a signed contract (*shartnoma*) and, typically, a
completed-services act (*bajarilgan ishlar dalolatnomasi*) before a bank transfer against the
school's or district's own account clears — there usually isn't a "card checkout" option available
to a budget entity at all, regardless of what a vendor builds. Private schools have more payment
flexibility but a signed annual contract is still the market norm for B2B software here, and
keeping one payment flow for both B2B and B2G avoids building two integrations for a jury-facing
MVP that has zero paying customers yet.

**Practical implication for v1**: build a way to *generate* a pro-forma quote (school name, seat
count, plan, price, validity) as a printable/PDF document a director can carry into their own
district budget-approval process — not a payment gateway. The `SchoolLicense` row itself gets
created by the founder, by hand, once a bank transfer against that contract actually clears — the
same trust model every other B2G vendor in this market already operates under. In-app card payment
only makes sense later, for the individual B2C premium tier (§6's freemium promise — parents
subscribing themselves), via a payment aggregator already common for consumer subscriptions in
Uzbekistan (Payme, Click) — a materially different, smaller integration than B2B invoicing, and out
of scope for this note since B2C premium isn't a scoped feature yet either.

## 4. Free-tier / pilot boundary

The B2C freemium promise (§6) is untouched by any of this: individual signup (`SignupScreen.tsx`)
stays open regardless of school licensing, and the license model only ever gates the *teacher and
director* surfaces — never the student experience. A "pilot" school (§9's "10 maktab" 1–3 month
KPI) is simply a `SchoolLicense` row with `plan: 'pilot'`, `seatCount: null` (unlimited), and
`expiresAt` set to the pilot's agreed end date — same enforcement code path as a paid contract, no
separate logic. Once a pilot converts to paid, it's a two-field update (`plan`, `expiresAt`), not a
migration.

## 5. Implementation estimate

| Phase | Scope | Estimate |
|---|---|---|
| 1 | `SchoolLicense` model + migration, `license.ts`, wire `licenseStatus` into `teacher.ts` and `school.ts` responses, admin create/renew endpoint | 2 days |
| 2 | Admin UI (a form in `AdminApp`) + a shared "license status" banner component used in `TeacherScreen`/`SchoolScreen` | 1.5 days |
| 3 | Pro-forma quote/invoice generator (printable HTML or PDF, no payment processing) | 1 day |
| 4 | End-to-end test against one real pilot school's actual roster, and a short internal doc for the founder on issuing/renewing a license by hand | 0.5 day |
| **Total** | Founder-operated v1, no self-serve checkout | **~5 days** |

This excludes any future B2C card-payment integration (Payme/Click) — a separate, larger scope not
needed for the first 5 school contracts §9 targets, and not worth estimating until B2C premium
itself is scoped.

## 6. Open assumptions — need validation with a real school before building this

- **Seat definition.** This note assumes "seat" = students actually rostered into a `Class` at the
  school, not every account tagged with that `schoolId`. A real contract might price per-student
  differently (e.g., flat per-school, or per-grade) — unknown until a first real negotiation.
- **Grace length.** 30 days is a guess, not validated against any school's real budget-approval
  calendar (the Uzbek school year starts in September; district budgets often lock earlier).
- **District-level (B2G) deals.** This sketch is one license per `School`. A real district
  procurement might want a single contract spanning many schools at once — that would need a
  `DistrictLicense` wrapping several `SchoolLicense` rows, not designed here because no district
  conversation has happened yet.
- **Price.** §6 of the application itself leaves the per-student annual price as `[X] so'm` — a
  business decision for the owner, not something this technical note can estimate.
- **What counts as "analytics."** §2 degrades the *whole* teacher/director dashboard on expiry. A
  real customer conversation might reveal that some of it (e.g., B4's at-risk flags) is felt as
  "core teaching support," not "premium analytics," and should stay free past expiry — worth
  revisiting once there is a real renewal conversation to learn from, not before.
