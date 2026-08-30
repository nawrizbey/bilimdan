import { useState } from 'react';
import type { TransformData } from '../../types/api';
import { BlankedSentence, CheckButton, TopicCard, TopicPrompt, TopicTextInput } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** "Complete the sentence using the word in brackets" — the prompt carries a
 * `___` gap and `hint` is the base word the student has to reshape (e.g. shy →
 * shyer than). Graded server-side with typo tolerance. */
export function TransformExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<TransformData>) {
  const [value, setValue] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const locked = disabled || submitted;

  const submit = () => {
    if (locked || value.trim() === '') return;
    setSubmitted(true);
    onAnswer(value.trim());
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <div className="mb-4">
          <BlankedSentence sentence={data.prompt} filled={submitted ? value.trim() : undefined} />
        </div>

        <div className="inline-flex items-center gap-2 bg-[#FFFBEB] text-[#B45309] font-extrabold text-[13px] py-[7px] px-[14px] rounded-[20px] mb-5">
          💡 {data.hint}
        </div>

        <TopicTextInput
          value={value}
          onChange={setValue}
          onSubmit={submit}
          disabled={locked}
          state={null}
        />

        {!submitted && <CheckButton onClick={submit} disabled={locked || value.trim() === ''} />}
      </TopicCard>
    </div>
  );
}
