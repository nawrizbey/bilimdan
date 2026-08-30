import { useState } from 'react';
import type { McqWordData } from '../../types/api';
import { BlankedSentence, TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** "Read and choose the correct word" — the sentence carries a `___` gap and
 * the options are words from this unit's own vocabulary. Same A/B/C option
 * list as the learn module's MCQ, but the correct/wrong coloring is driven by
 * the session screen (which holds the server's verdict), not by the component. */
export function McqWordExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<McqWordData>) {
  const [selected, setSelected] = useState<number | null>(null);

  const handlePick = (i: number) => {
    if (disabled || selected !== null) return;
    setSelected(i);
    onAnswer(i);
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <div className="mb-5">
          <BlankedSentence sentence={data.sentence} filled={selected !== null ? data.options[selected] : undefined} />
        </div>

        <div className="flex flex-col gap-[10px]">
          {data.options.map((opt, i) => (
            <button
              key={i}
              onClick={() => handlePick(i)}
              disabled={disabled || selected !== null}
              className="flex items-center w-full text-left p-[14px] rounded-[15px] border-2 font-sans font-bold text-[16px] transition-all"
              style={{
                background: selected === i ? '#F0FDFA' : '#F8FAFC',
                borderColor: selected === i ? '#14B8A6' : '#E8EDF3',
                color: '#0F172A',
                cursor: selected !== null ? 'default' : 'pointer',
              }}
            >
              <span
                className="w-[30px] h-[30px] flex-none rounded-[9px] flex items-center justify-center font-extrabold text-[14px] mr-[13px]"
                style={{
                  background: selected === i ? '#14B8A6' : '#E2E8F0',
                  color: selected === i ? '#fff' : '#64748B',
                }}
              >
                {String.fromCharCode(65 + i)}
              </span>
              {opt}
            </button>
          ))}
        </div>
      </TopicCard>
    </div>
  );
}
