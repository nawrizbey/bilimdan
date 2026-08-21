// TASK.md B1 — compile-time key-parity guard. Every non-kaa locale's export
// is annotated `DeepStringRecord<typeof kaa>`, which requires the exact same
// nested key shape as kaa.ts (any string leaf may hold a different value,
// but every key must exist and no extra key may sneak in via excess-property
// checking on the literal). Add a key to kaa.ts and forget it in uz.ts (or
// vice versa) and `tsc`/`npm run build` fails at the uz.ts declaration site
// instead of shipping a raw i18next key to a student.
export type DeepStringRecord<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends object ? DeepStringRecord<T[K]> : never;
};
