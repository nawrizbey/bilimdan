import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SentenceOrderData } from '../../types/api';
import { CheckButton, TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

interface Token {
  id: number;
  text: string;
  placed: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "Put the words in the correct order" — tokens come pre-listed from the
 * server; we shuffle them client-side so a re-run isn't identical. Tap a pool
 * token to place it, tap a placed token to take it back. Modelled on
 * games/SentenceScramblePhase, but the assembled sentence is graded by the
 * server rather than compared locally. */
export function SentenceOrderExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<SentenceOrderData>) {
  const { t } = useTranslation();
  const initial = useMemo<Token[]>(
    () => shuffle(data.tokens.map((text, id) => ({ id, text, placed: false }))),
    [data.tokens],
  );

  const [tokens, setTokens] = useState<Token[]>(initial);
  const [answer, setAnswer] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const tokenById = new Map(tokens.map((tk) => [tk.id, tk]));
  const allPlaced = tokens.length > 0 && answer.length === tokens.length;
  const locked = disabled || submitted;

  const handlePoolTap = (id: number) => {
    if (locked) return;
    const token = tokenById.get(id);
    if (!token || token.placed) return;
    setTokens((prev) => prev.map((tk) => (tk.id === id ? { ...tk, placed: true } : tk)));
    setAnswer((prev) => [...prev, id]);
  };

  const handleAnswerTap = (idx: number) => {
    if (locked) return;
    const id = answer[idx];
    setTokens((prev) => prev.map((tk) => (tk.id === id ? { ...tk, placed: false } : tk)));
    setAnswer((prev) => prev.filter((_, i) => i !== idx));
  };

  const submit = () => {
    if (locked || !allPlaced) return;
    setSubmitted(true);
    onAnswer(answer.map((id) => tokenById.get(id)?.text ?? '').join(' '));
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <div className="mb-3">
          {answer.length === 0 ? (
            <div
              className="min-h-[52px] rounded-[12px] flex items-center justify-center text-[13px] font-bold text-text-softer"
              style={{ border: '2px dashed #99F6E4' }}
            >
              {t('newTopic.orderHint')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="flex gap-[6px] flex-wrap justify-center py-1 min-h-[44px]">
                {answer.map((id, idx) => (
                  <button
                    key={`ans-${id}`}
                    onClick={() => handleAnswerTap(idx)}
                    disabled={locked}
                    className="rounded-[10px] py-[8px] px-[12px] font-bold text-[15px] flex-shrink-0 transition-all duration-200"
                    style={{
                      background: '#FFFFFF',
                      border: '2px solid #14B8A6',
                      color: '#0F766E',
                      cursor: locked ? 'default' : 'pointer',
                    }}
                  >
                    {tokenById.get(id)?.text ?? ''}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {!submitted && <CheckButton onClick={submit} disabled={locked || !allPlaced} />}

        <div className="border-t border-border-2 mt-4 mb-4" />

        <div className="flex gap-[8px] flex-wrap justify-center">
          {tokens.map((token) => (
            <button
              key={token.id}
              onClick={() => handlePoolTap(token.id)}
              disabled={token.placed || locked}
              aria-hidden={token.placed}
              style={{
                borderRadius: 10,
                border: `2px solid ${token.placed ? 'transparent' : '#99F6E4'}`,
                background: token.placed ? 'transparent' : '#F0FDFA',
                color: token.placed ? 'transparent' : '#0F766E',
                fontSize: 15,
                fontWeight: 700,
                padding: '8px 12px',
                boxShadow: token.placed ? 'none' : '0 2px 0 #99F6E4',
                cursor: token.placed || locked ? 'default' : 'pointer',
                pointerEvents: token.placed ? 'none' : 'auto',
                transition: 'color .15s ease, background .15s ease, border-color .15s ease, box-shadow .15s ease',
                flexShrink: 0,
              }}
            >
              {/* Text stays in the DOM when placed so the pool keeps its width. */}
              {token.text}
            </button>
          ))}
        </div>
      </TopicCard>
    </div>
  );
}
