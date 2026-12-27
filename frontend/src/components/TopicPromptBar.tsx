import { useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useSpeechToText } from '../hooks/useSpeechToText';
import type { QuickTriggerChip } from '../types/brain';

export interface TopicPromptBarProps {
  quickChips: readonly QuickTriggerChip[];
  activeOriginId: string | null;
  disabled?: boolean;
  isFiring?: boolean;
  onFireTopic: (query: string) => void;
  onReplayWave: () => void;
  motionPaused: boolean;
  onToggleMotionPaused: () => void;
}

export function TopicPromptBar({
  quickChips,
  activeOriginId,
  disabled = false,
  isFiring = false,
  onFireTopic,
  onReplayWave,
  motionPaused,
  onToggleMotionPaused,
}: TopicPromptBarProps) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const lastCompositionEndRef = useRef<number | null>(null);

  const {
    isSupported: isSpeechSupported,
    isListening,
    speechError,
    toggleListening,
  } = useSpeechToText({
    onTranscript: (transcript) => {
      setQuery(transcript);
      onFireTopic(transcript);
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || disabled) {
      return;
    }
    onFireTopic(trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    const nativeEvent = event.nativeEvent;
    const recentlyEndedComposition =
      lastCompositionEndRef.current !== null &&
      Math.abs(nativeEvent.timeStamp - lastCompositionEndRef.current) < 50;

    if (nativeEvent.isComposing || recentlyEndedComposition) {
      event.preventDefault();
    }
  };

  const handleQuickChipClick = (chip: QuickTriggerChip) => {
    setQuery(chip.label);
    onFireTopic(chip.query);
  };

  return (
    <search aria-label="Trigger a topic in the brain">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 space-y-2.5">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <label htmlFor={inputId} className="visually-hidden">
              Say or type a topic to fire
            </label>
            <input
              id={inputId}
              name="topic"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onCompositionEnd={(event) => {
                lastCompositionEndRef.current = event.nativeEvent.timeStamp;
              }}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="Say a topic… e.g. poker, cricket, raft, memento, ai agents, ptp"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)] focus:border-[var(--primary)] disabled:opacity-50"
            />
          </div>

          {isSpeechSupported && (
            <button
              type="button"
              onClick={toggleListening}
              disabled={disabled}
              aria-pressed={isListening}
              aria-label={isListening ? 'Stop voice input' : 'Speak a topic'}
              className={`px-3 py-2 rounded-lg border text-xs font-medium shrink-0 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                isListening
                  ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]'
                  : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)]'
              }`}
            >
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
              <span>{isListening ? 'Listening…' : 'Speak'}</span>
            </button>
          )}

          <button
            type="submit"
            disabled={disabled || isFiring}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 shrink-0 transition-opacity disabled:opacity-50"
          >
            Fire Signal
          </button>
        </form>

        {speechError && (
          <p role="alert" className="text-xs text-[var(--error)]">
            {speechError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[var(--muted-foreground)] mr-1">Try saying:</span>
          {quickChips.map((chip) => {
            const isActive = activeOriginId === chip.query;
            return (
              <button
                key={chip.query}
                type="button"
                disabled={disabled}
                onClick={() => handleQuickChipClick(chip)}
                className={`px-2.5 py-1 rounded-full border transition-colors disabled:opacity-50 ${
                  isActive
                    ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--foreground)] font-medium'
                    : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:border-[var(--primary)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={onReplayWave}
              className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)] transition-colors disabled:opacity-50"
            >
              ↻ Replay wave
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onToggleMotionPaused}
              className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:border-[var(--primary)] transition-colors disabled:opacity-50"
            >
              {motionPaused ? 'Resume motion' : 'Pause motion'}
            </button>
          </div>
        </div>
      </div>
    </search>
  );
}
