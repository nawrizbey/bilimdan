import { useTranslation } from 'react-i18next';
import i18nInstance from '../../i18n';
import { TOPIC_BLANK, type LocalizedText } from '../../types/api';

/** Picks the current UI language out of a three-language content string.
 * Falls back through uz → en → kaa so a topic still reads if one translation
 * is ever missing, rather than rendering an empty exercise. */
export function localizedText(text: LocalizedText | undefined, lang = i18nInstance.language): string {
  if (!text) return '';
  const key = lang === 'uz' || lang === 'en' || lang === 'kaa' ? lang : 'kaa';
  return text[key] || text.uz || text.en || text.kaa || '';
}

/** Every topic exercise component shares this contract: render `data` with the
 * already-translated `prompt`, then hand the student's raw response to
 * `onAnswer`. Grading happens server-side (POST /api/topics/:unit/answer) — the
 * client never sees an answer key, so components render feedback from the
 * verdict the session screen passes back down via `result`. */
export interface TopicExerciseProps<D> {
  data: D;
  prompt: string;
  /** True once the attempt has been submitted — locks all inputs. */
  disabled: boolean;
  onAnswer: (response: unknown) => void;
}

/** The topic module's accent (--color-lessons), matching its nav entry. */
export const TOPIC_ACCENT = '#14B8A6';
export const TOPIC_ACCENT_DARK = '#0F766E';
export const TOPIC_ACCENT_SOFT = '#F0FDFA';
export const TOPIC_ACCENT_BORDER = '#99F6E4';

export function TopicPrompt({ prompt }: { prompt: string }) {
  return (
    <div className="inline-flex items-center gap-2 bg-[#F0FDFA] text-[#0F766E] font-extrabold text-[12.5px] py-[6px] px-[14px] rounded-[20px] mb-[10px]">
      {prompt}
    </div>
  );
}

export function TopicCard({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="bg-white border border-border-2 rounded-[26px] p-6 pb-7"
      style={{ boxShadow: '0 10px 30px rgba(15,23,42,.06)' }}
    >
      {children}
    </div>
  );
}

/** Renders a sentence containing `___`, showing the gap as a chip. Once
 * answered, the gap is filled with `filled` (the student's own word, or the
 * expected one on a miss). */
export function BlankedSentence({ sentence, filled }: { sentence: string; filled?: string }) {
  const parts = sentence.split(TOPIC_BLANK);
  return (
    <p className="font-bold text-[17px] text-text leading-relaxed m-0">
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && (
            <span
              className="font-display font-extrabold text-[19px] px-2 py-0.5 rounded-[6px] mx-1 inline-block leading-snug"
              style={{
                background: filled ? '#DCFCE7' : TOPIC_ACCENT_SOFT,
                color: filled ? '#15803D' : TOPIC_ACCENT_DARK,
              }}
            >
              {filled ?? TOPIC_BLANK}
            </span>
          )}
        </span>
      ))}
    </p>
  );
}

/** Full-width primary action, used as the "check my answer" button by the
 * exercises that need an explicit submit (typing, ordering, matching). */
export function CheckButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full mt-4 text-white font-display font-extrabold text-[16px] border-none rounded-[16px] py-[14px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ background: TOPIC_ACCENT }}
    >
      {t('newTopic.checkBtn')}
    </button>
  );
}

/** Shared text input styling for the two free-typing exercise types. */
export function TopicTextInput({
  value,
  onChange,
  onSubmit,
  disabled,
  state,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  state: null | 'correct' | 'almost' | 'wrong';
}) {
  const { t } = useTranslation();
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
      disabled={disabled}
      autoFocus
      placeholder={t('learn.typePlaceholder') ?? undefined}
      className="w-full text-center font-sans font-bold text-[18px] border-2 border-border-2 rounded-[14px] py-[13px] px-4 outline-none"
      style={{
        borderColor:
          state === 'correct' ? '#22C55E' : state === 'almost' ? '#F59E0B' : state === 'wrong' ? '#EF4444' : undefined,
        background:
          state === 'correct' ? '#F0FDF4' : state === 'almost' ? '#FFFBEB' : state === 'wrong' ? '#FEF2F2' : '#fff',
      }}
    />
  );
}
