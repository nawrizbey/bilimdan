import { useState } from 'react';
import type { FillBlankBoxData } from '../../types/api';
import { BlankedSentence, TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** "Complete the sentence" with a shared word bank underneath. Tapping a chip
 * drops it into the gap; tapping the filled gap clears it again so the student
 * can change their mind before submitting. */
export function FillBlankBoxExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<FillBlankBoxData>) {
  const [picked, setPicked] = useState<string | null>(null);

  const handlePick = (word: string) => {
    if (disabled || picked !== null) return;
    setPicked(word);
    onAnswer(word);
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <div className="mb-5">
          <BlankedSentence sentence={data.sentence} filled={picked ?? undefined} />
        </div>

        <div className="border-t border-border-2 mt-4 mb-4" />

        <div className="flex gap-[8px] flex-wrap justify-center">
          {data.bank.map((word) => {
            const used = picked === word;
            return (
              <button
                key={word}
                onClick={() => handlePick(word)}
                disabled={disabled || picked !== null}
                className="rounded-[10px] py-[8px] px-[12px] font-bold text-[15px] flex-shrink-0 transition-all"
                style={{
                  border: `2px solid ${used ? '#14B8A6' : '#99F6E4'}`,
                  background: used ? '#14B8A6' : '#F0FDFA',
                  color: used ? '#fff' : '#0F766E',
                  boxShadow: picked === null ? '0 2px 0 #99F6E4' : 'none',
                  cursor: picked !== null ? 'default' : 'pointer',
                }}
              >
                {word}
              </button>
            );
          })}
        </div>
      </TopicCard>
    </div>
  );
}
