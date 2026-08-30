import { useState } from 'react';
import type { TypeAnswerData } from '../../types/api';
import { CheckButton, TopicCard, TopicPrompt, TopicTextInput } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** "Answer the question in a full sentence" — free typing, graded server-side
 * against a list of accepted answers with typo tolerance. `hint` is optional
 * and only shown when the content provides one. */
export function TypeAnswerExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<TypeAnswerData>) {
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
        <p className="font-display font-extrabold text-[20px] text-text leading-snug m-0 mb-5">{data.question}</p>

        {data.hint && (
          <div className="inline-flex items-center gap-2 bg-[#FFFBEB] text-[#B45309] font-extrabold text-[13px] py-[7px] px-[14px] rounded-[20px] mb-5">
            💡 {data.hint}
          </div>
        )}

        <TopicTextInput value={value} onChange={setValue} onSubmit={submit} disabled={locked} state={null} />

        {!submitted && <CheckButton onClick={submit} disabled={locked || value.trim() === ''} />}
      </TopicCard>
    </div>
  );
}
