import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  SpeechRecognitionEventLike,
  SpeechRecognitionInstance,
} from '../../hooks/useSpeechToText';
import { DEFAULT_QUICK_CHIPS } from '../../types/brain';
import { TopicPromptBar } from '../TopicPromptBar';

describe('TopicPromptBar', () => {
  afterEach(() => {
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  it('submits typed topics, triggers quick chips, replays wave, and toggles motion pause', async () => {
    const user = userEvent.setup();
    const onFireTopic = vi.fn();
    const onReplayWave = vi.fn();
    const onToggleMotionPaused = vi.fn();

    render(
      <TopicPromptBar
        quickChips={DEFAULT_QUICK_CHIPS}
        activeOriginId="poker"
        onFireTopic={onFireTopic}
        onReplayWave={onReplayWave}
        motionPaused={false}
        onToggleMotionPaused={onToggleMotionPaused}
      />,
    );

    // Speech button hidden when browser does not expose SpeechRecognition
    expect(screen.queryByRole('button', { name: /speak a topic/i })).toBeNull();

    const input = screen.getByLabelText(/say or type a topic to fire/i);
    await user.type(input, '  raft consensus  ');
    await user.click(screen.getByRole('button', { name: /fire signal/i }));
    expect(onFireTopic).toHaveBeenCalledWith('raft consensus');

    await user.click(screen.getByRole('button', { name: 'clock sync' }));
    expect(onFireTopic).toHaveBeenCalledWith('ptp');
    expect(input).toHaveValue('clock sync');

    await user.click(screen.getByRole('button', { name: /replay wave/i }));
    expect(onReplayWave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /pause motion/i }));
    expect(onToggleMotionPaused).toHaveBeenCalledTimes(1);
  });

  it('supports optional browser speech-to-text when SpeechRecognition is available', async () => {
    const user = userEvent.setup();
    const onFireTopic = vi.fn();
    let emitResult: ((event: SpeechRecognitionEventLike) => void) | null = null;

    class MockSpeechRecognition implements SpeechRecognitionInstance {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror = null;
      onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
      start = vi.fn(() => {
        emitResult = this.onresult;
        this.onstart?.();
      });
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
    }

    window.webkitSpeechRecognition = MockSpeechRecognition;

    render(
      <TopicPromptBar
        quickChips={DEFAULT_QUICK_CHIPS}
        activeOriginId="poker"
        onFireTopic={onFireTopic}
        onReplayWave={vi.fn()}
        motionPaused={false}
        onToggleMotionPaused={vi.fn()}
      />,
    );

    const speakBtn = screen.getByRole('button', { name: /speak a topic/i });
    await user.click(speakBtn);

    expect(screen.getByRole('button', { name: /stop voice input/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const fakeEvent = {
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript: 'cricket', confidence: 0.98 },
        },
      },
    } as unknown as SpeechRecognitionEventLike;

    act(() => {
      emitResult?.(fakeEvent);
    });
    expect(onFireTopic).toHaveBeenCalledWith('cricket');
    expect(screen.getByLabelText(/say or type a topic to fire/i)).toHaveValue('cricket');
  });
});
