import { useMemo, useState } from 'react';
import type { MatchPairsData } from '../../types/api';
import { CheckButton, TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** Colors cycled across matched pairs so several links stay visually distinct.
 * Drawn from the palette already used elsewhere in the app. */
const PAIR_COLORS = ['#14B8A6', '#3B82F6', '#F59E0B', '#EC4899', '#8B5CF6', '#22C55E'];

function shuffleIndexes(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** "Match the questions and answers" — tap one item on the left, then its
 * partner on the right. The right column is shuffled for display, but the
 * response sent to the server is always in original `data.right` indexes, so
 * grading stays independent of presentation order. */
export function MatchPairsExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<MatchPairsData>) {
  const rightOrder = useMemo(() => shuffleIndexes(data.right.length), [data.right.length]);

  const [activeLeft, setActiveLeft] = useState<number | null>(null);
  const [pairs, setPairs] = useState<[number, number][]>([]);
  const [submitted, setSubmitted] = useState(false);

  const locked = disabled || submitted;
  const leftPairIndex = (l: number) => pairs.findIndex((p) => p[0] === l);
  const rightPairIndex = (r: number) => pairs.findIndex((p) => p[1] === r);
  const allMatched = pairs.length === data.left.length;

  const handleLeft = (l: number) => {
    if (locked) return;
    const existing = leftPairIndex(l);
    if (existing !== -1) {
      // Tapping an already-linked item unlinks it.
      setPairs((prev) => prev.filter((_, i) => i !== existing));
      setActiveLeft(null);
      return;
    }
    setActiveLeft(activeLeft === l ? null : l);
  };

  const handleRight = (r: number) => {
    if (locked) return;
    const existing = rightPairIndex(r);
    if (existing !== -1) {
      setPairs((prev) => prev.filter((_, i) => i !== existing));
      return;
    }
    if (activeLeft === null) return;
    setPairs((prev) => [...prev, [activeLeft, r]]);
    setActiveLeft(null);
  };

  const submit = () => {
    if (locked || !allMatched) return;
    setSubmitted(true);
    onAnswer(pairs);
  };

  const colorFor = (idx: number) => (idx === -1 ? null : PAIR_COLORS[idx % PAIR_COLORS.length]);

  const itemStyle = (color: string | null, active: boolean) => ({
    background: color ? `${color}1A` : active ? '#F0FDFA' : '#F8FAFC',
    borderColor: color ?? (active ? '#14B8A6' : '#E8EDF3'),
    color: color ?? '#0F172A',
    cursor: locked ? 'default' : 'pointer',
  });

  return (
    <div className="max-w-[560px] mx-auto select-none">
      <div className="text-center">
        <TopicPrompt prompt={prompt} />
      </div>
      <TopicCard>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-[9px]">
            {data.left.map((text, l) => {
              const color = colorFor(leftPairIndex(l));
              return (
                <button
                  key={l}
                  onClick={() => handleLeft(l)}
                  disabled={locked}
                  className="text-left p-[12px] rounded-[14px] border-2 font-bold text-[14px] leading-snug transition-all"
                  style={itemStyle(color, activeLeft === l)}
                >
                  {text}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-[9px]">
            {rightOrder.map((r) => {
              const color = colorFor(rightPairIndex(r));
              return (
                <button
                  key={r}
                  onClick={() => handleRight(r)}
                  disabled={locked}
                  className="text-left p-[12px] rounded-[14px] border-2 font-bold text-[14px] leading-snug transition-all"
                  style={itemStyle(color, false)}
                >
                  {data.right[r]}
                </button>
              );
            })}
          </div>
        </div>

        {!submitted && <CheckButton onClick={submit} disabled={locked || !allMatched} />}
      </TopicCard>
    </div>
  );
}
