'use client';

import { useMemo, useRef, useState } from 'react';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FaLightbulb } from 'react-icons/fa';
import { HiSparkles } from 'react-icons/hi2';

import { getPgnSuggestion } from '@/app/[locale]/(public)/games/play/_lib/pgn-parser';
import { TEXT_LINK_DESTRUCTIVE_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { useDebouncedInput } from '../_hooks/use-debounced-input';
import { useIsMobile } from '../_hooks/use-is-mobile';
import { usePgnValidation } from '../_hooks/use-pgn-validation';
import { ConfirmationModal } from './ConfirmationModal';

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Custom placeholder text. If not provided, uses default from translations */
  placeholder?: string;
  /** Custom height class for textarea (e.g., 'h-40', 'h-32'). Defaults to 'h-40' */
  heightClass?: string;
  /**
   * Whether to show real-time validation feedback.
   * Set to false when PGN validation depends on external context (e.g., custom FEN).
   * Defaults to true.
   */
  showValidation?: boolean;
};

const DEBOUNCE_DELAY = 1000;

export function PgnInput({
  value,
  onChange,
  placeholder,
  heightClass = 'h-40',
  showValidation = true,
}: Props) {
  const t = useTranslations('pgnInput');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const isMobile = useIsMobile();
  const { debouncedValue, handlePaste } = useDebouncedInput({ value, delay: DEBOUNCE_DELAY });
  const { showSuccess, showError, invalidMove, errorMessage } = usePgnValidation({
    debouncedValue,
    showValidation,
  });

  // Calculate suggestion from value
  const suggestion = useMemo(() => getPgnSuggestion(value), [value]);

  // Select invalid move in textarea
  const selectInvalidMove = () => {
    if (!invalidMove || !textareaRef.current) return;

    const text = value;
    const index = text.indexOf(invalidMove);
    if (index !== -1) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(index, index + invalidMove.length);
    }
  };

  const applySuggestion = () => {
    if (suggestion) {
      onChange(value + suggestion);
      // Focus textarea after applying suggestion
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Handle Tab key for completion
    if (e.key === 'Tab' && suggestion && !isMobile) {
      e.preventDefault();
      applySuggestion();
    }
  };

  const handleClearConfirm = () => {
    setShowClearConfirm(false);
    onChange('');
    textareaRef.current?.focus();
  };

  const defaultPlaceholder = t('placeholder');

  return (
    <div className="space-y-3">
      <div className="relative">
        {/* Background layer for suggestion display */}
        <div className="relative">
          <div
            className={`absolute inset-0 px-4 py-3 font-mono text-base pointer-events-none whitespace-pre-wrap break-words overflow-hidden`}
            aria-hidden="true"
          >
            <span className="invisible">{value}</span>
            {suggestion && !isMobile && (
              <span className="text-muted-foreground/50">{suggestion}</span>
            )}
          </div>
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            placeholder={placeholder || defaultPlaceholder}
            inputMode="text"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            className={`
              relative w-full ${heightClass} px-4 py-3 border rounded-md bg-transparent font-mono text-base resize-none
              focus:outline-none focus:ring-2 focus:ring-opacity-20 transition-colors
              ${showError ? 'border-destructive focus:ring-destructive/20' : 'border-border focus:border-foreground focus:ring-ring'}
            `}
          />
          {(showSuccess || value.length > 0) && (
            <div className="absolute top-3 right-3 flex items-center gap-1">
              {showSuccess && (
                <div className="w-6 h-6 bg-success rounded-full flex items-center justify-center">
                  <svg
                    className="w-4 h-4 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
              )}
              {value.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(true)}
                  aria-label={t('clear')}
                  title={t('clear')}
                  className="w-6 h-6 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile suggestion button */}
      {suggestion && isMobile && !showError && (
        <Button variant="outline" size="sm" fullWidth onClick={applySuggestion}>
          <HiSparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('completeSuggestion', { suggestion })}
        </Button>
      )}

      {/* Desktop hint */}
      {suggestion && !isMobile && !showError && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <FaLightbulb className="h-3 w-3 shrink-0" aria-hidden="true" />
          {t('tabToComplete', { suggestion })}
        </p>
      )}

      {showError &&
        errorMessage &&
        (invalidMove ? (
          <button
            type="button"
            onClick={selectInvalidMove}
            className={`text-sm text-left ${TEXT_LINK_DESTRUCTIVE_CLASSES}`}
          >
            {errorMessage}
          </button>
        ) : (
          <p className="text-sm text-destructive">{errorMessage}</p>
        ))}

      <ConfirmationModal
        isOpen={showClearConfirm}
        onConfirm={handleClearConfirm}
        onCancel={() => setShowClearConfirm(false)}
        title={t('clearConfirmTitle')}
        message={t('clearConfirmMessage')}
        confirmText={t('clearConfirmButton')}
        cancelText={t('clearConfirmCancel')}
        confirmVariant="danger"
      />
    </div>
  );
}
