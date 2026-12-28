import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BrainApiError } from '../api/brainApi';

export interface OwnerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSignIn: (token: string) => Promise<void>;
}

export function OwnerAuthModal({
  isOpen,
  onClose,
  onSignIn,
}: OwnerAuthModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const headingId = useId();
  const tokenId = useId();
  const hintId = useId();
  const errorId = useId();
  const toggleWarningId = useId();

  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setToken('');
    setShowToken(false);
    setIsSubmitting(false);
    setErrorMessage(null);
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isOpen]);

  const handleNativeClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setToken('');
    setShowToken(false);
    if (isOpen) {
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanToken = token.trim();
    if (!cleanToken) {
      setErrorMessage('Enter your owner token to sign in.');
      tokenInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await onSignIn(cleanToken);
      setToken('');
      setShowToken(false);
      onClose();
    } catch (err) {
      const detail =
        err instanceof BrainApiError
          ? err.status === 401
            ? 'Invalid owner token. Check MINDPALACE_OWNER_TOKEN and try again.'
            : (err.detail ?? err.message)
          : 'Failed to verify owner token.';
      setErrorMessage(detail);
      tokenInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleNativeClose}
      data-testid="owner-auth-modal"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] p-0 shadow-2xl"
    >
      {isOpen && (
        <form
          method="post"
          action="/api/auth/verify"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div>
              <h1 id={headingId} className="text-base font-semibold">
                Owner Sign In
              </h1>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Unlock private notes, capture, synapse wiring, and AI enrichment.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign-in dialog"
              className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              ✕
            </button>
          </div>

          {errorMessage && (
            <div
              id={errorId}
              role="alert"
              data-testid="owner-auth-error"
              className="rounded-lg border border-[var(--error)]/60 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--foreground)]"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={tokenId} className="text-xs font-medium">
                Owner token <span aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                aria-pressed={showToken}
                aria-describedby={toggleWarningId}
                onClick={() => setShowToken((prev) => !prev)}
                className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-1.5 py-0.5 rounded border border-transparent hover:border-[var(--border)] transition-colors"
              >
                {showToken ? 'Hide token' : 'Show token'}
              </button>
              <span id={toggleWarningId} className="visually-hidden">
                Warning: this will display your owner token on the screen.
              </span>
            </div>

            <input
              ref={tokenInputRef}
              id={tokenId}
              name="token"
              type={showToken ? 'text' : 'password'}
              required
              autoFocus
              autoComplete="current-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              aria-invalid={errorMessage ? 'true' : undefined}
              aria-describedby={errorMessage ? `${hintId} ${errorId}` : hintId}
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              placeholder="Paste MINDPALACE_OWNER_TOKEN"
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--placeholder)] font-mono"
            />
            <span id={hintId} className="text-[11px] text-[var(--muted-foreground)]">
              Stored in this tab session only (sessionStorage/memory) and cleared when
              you sign out or close the tab.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-medium hover:border-[var(--primary)] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {isSubmitting ? 'Verifying…' : 'Sign In'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
