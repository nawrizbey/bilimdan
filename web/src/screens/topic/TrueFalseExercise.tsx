import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TrueFalseData } from '../../types/api';
import { TopicCard, TopicPrompt } from './shared';
import { type TopicExerciseProps } from './topicKit';

/** "Read and decide: true or false" — two large tap targets, sized for the
 * 10–12 year old audience on a phone. `data.labels` swaps the button text for
 * a same-mechanism binary classification that isn't literally true/false
 * (e.g. "Then or Now?") — the ✓/✕ icons are dropped in that case, since they
 * imply one option is "wrong", which isn't true for a tense classification. */
export function TrueFalseExercise({ data, prompt, disabled, onAnswer }: TopicExerciseProps<TrueFalseData>) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<boolean | null>(null);
  const [trueLabel, falseLabel] = data.labels ?? [t('newTopic.trueLabel'), t('newTopic.falseLabel')];
  const showIcons = !data.labels;

  const handlePick = (value: boolean) => {
    if (disabled || picked !== null) return;
    setPicked(value);
    onAnswer(value);
  };

  const buttonStyle = (value: boolean, base: string) => ({
    background: picked === value ? base : '#F8FAFC',
    borderColor: picked === value ? base : '#E8EDF3',
    color: picked === value ? '#fff' : '#334155',
    cursor: picked !== null ? 'default' : 'pointer',
  });

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <TopicPrompt prompt={prompt} />
      <TopicCard>
        <p className="font-bold text-[18px] text-text leading-relaxed m-0 mb-6">{data.statement}</p>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => handlePick(true)}
            disabled={disabled || picked !== null}
            className="py-[18px] rounded-[16px] border-2 font-display font-extrabold text-[17px] transition-all"
            style={buttonStyle(true, '#22C55E')}
          >
            {showIcons && '✓ '}
            {trueLabel}
          </button>
          <button
            onClick={() => handlePick(false)}
            disabled={disabled || picked !== null}
            className="py-[18px] rounded-[16px] border-2 font-display font-extrabold text-[17px] transition-all"
            style={buttonStyle(false, '#EF4444')}
          >
            {showIcons && '✕ '}
            {falseLabel}
          </button>
        </div>
      </TopicCard>
    </div>
  );
}
