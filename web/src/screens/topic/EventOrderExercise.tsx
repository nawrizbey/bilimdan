import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EventOrderData } from '../../types/api';
import { CheckButton, TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

interface EventTile {
  /** Index into `data.events` — this, not the text, is what gets sent as the
   * response (see the note on EventOrderData for why grading is index-based). */
  index: number;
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

/** "Put the events/performances in the correct order" — same tap-to-place
 * interaction as SentenceOrderExercise, but the tiles are whole sentences and
 * the submitted answer is the sequence of original indices, not rejoined
 * text (server grades it as an exact array, not a typed-answer comparison). */
export function EventOrderExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<EventOrderData>) {
  const { t } = useTranslation();
  const initial = useMemo<EventTile[]>(
    () => shuffle(data.events.map((text, index) => ({ index, text, placed: false }))),
    [data.events],
  );

  const [tiles, setTiles] = useState<EventTile[]>(initial);
  const [answer, setAnswer] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const tileByIndex = new Map(tiles.map((tl) => [tl.index, tl]));
  const allPlaced = tiles.length > 0 && answer.length === tiles.length;
  const locked = disabled || submitted;

  const handlePoolTap = (index: number) => {
    if (locked) return;
    const tile = tileByIndex.get(index);
    if (!tile || tile.placed) return;
    setTiles((prev) => prev.map((tl) => (tl.index === index ? { ...tl, placed: true } : tl)));
    setAnswer((prev) => [...prev, index]);
  };

  const handleAnswerTap = (pos: number) => {
    if (locked) return;
    const index = answer[pos];
    setTiles((prev) => prev.map((tl) => (tl.index === index ? { ...tl, placed: false } : tl)));
    setAnswer((prev) => prev.filter((_, i) => i !== pos));
  };

  const submit = () => {
    if (locked || !allPlaced) return;
    setSubmitted(true);
    onAnswer(answer);
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <div className="mb-3">
          {answer.length === 0 ? (
            <div
              className="min-h-[52px] rounded-[12px] flex items-center justify-center text-[13px] font-bold text-text-softer p-3"
              style={{ border: '2px dashed #99F6E4' }}
            >
              {t('newTopic.eventOrderHint')}
            </div>
          ) : (
            <div className="flex flex-col gap-[8px] py-1">
              {answer.map((index, pos) => (
                <button
                  key={`ans-${index}`}
                  onClick={() => handleAnswerTap(pos)}
                  disabled={locked}
                  className="flex items-center w-full text-left rounded-[10px] py-[10px] px-[13px] font-bold text-[14.5px] transition-all duration-200"
                  style={{
                    background: '#FFFFFF',
                    border: '2px solid #14B8A6',
                    color: '#0F766E',
                    cursor: locked ? 'default' : 'pointer',
                  }}
                >
                  <span
                    className="w-[22px] h-[22px] flex-none rounded-full flex items-center justify-center font-extrabold text-[12px] mr-[10px]"
                    style={{ background: '#14B8A6', color: '#fff' }}
                  >
                    {pos + 1}
                  </span>
                  {tileByIndex.get(index)?.text ?? ''}
                </button>
              ))}
            </div>
          )}
        </div>

        {!submitted && <CheckButton onClick={submit} disabled={locked || !allPlaced} />}

        <div className="border-t border-border-2 mt-4 mb-4" />

        <div className="flex flex-col gap-[8px]">
          {tiles.map((tile) => (
            <button
              key={tile.index}
              onClick={() => handlePoolTap(tile.index)}
              disabled={tile.placed || locked}
              aria-hidden={tile.placed}
              className="w-full text-left rounded-[10px] py-[10px] px-[13px] font-bold text-[14.5px] transition-all duration-200"
              style={{
                border: `2px solid ${tile.placed ? 'transparent' : '#99F6E4'}`,
                background: tile.placed ? 'transparent' : '#F0FDFA',
                color: tile.placed ? 'transparent' : '#0F766E',
                boxShadow: tile.placed ? 'none' : '0 2px 0 #99F6E4',
                cursor: tile.placed || locked ? 'default' : 'pointer',
                pointerEvents: tile.placed ? 'none' : 'auto',
              }}
            >
              {/* Text stays in the DOM when placed so the pool keeps its height. */}
              {tile.text}
            </button>
          ))}
        </div>
      </TopicCard>
    </div>
  );
}
