import en from '@/messages/en.json';
import es from '@/messages/es.json';
import ja from '@/messages/ja.json';
import ptBR from '@/messages/pt-BR.json';
import { SUPPORTED_LOCALES } from '@blindfold-chess/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sendStreakReminders } from './reminders';

describe('the reminder copy', () => {
  const MESSAGES = { en, es, ja, 'pt-BR': ptBR } as const;

  // The streak's own word in each language, and any count. A reminder that
  // names the streak or how long it is reads as a warning about losing it.
  it.each(SUPPORTED_LOCALES)('says nothing about the streak in %s', (locale) => {
    const { title, body } = MESSAGES[locale].StreakReminder;
    for (const text of [title, body]) {
      expect(text).not.toMatch(/連続|streak|racha|sequência|\d/i);
    }
  });
});

const mockExecute = vi.fn();
const mockDevices = vi.fn();
const mockSendExpoPush = vi.fn();
const mockDeletePushTokens = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')),
  db: {
    execute: (...args: unknown[]) => mockExecute(...args),
    select: () => ({ from: () => ({ where: async () => mockDevices() }) }),
  },
}));

vi.mock('@/lib/push/expo', () => ({
  sendExpoPush: (...args: unknown[]) => mockSendExpoPush(...args),
}));

vi.mock('@/lib/push/tokens', () => ({
  deletePushTokens: (...args: unknown[]) => mockDeletePushTokens(...args),
}));

const COPY: Record<string, { title: string; body: string }> = {
  ja: { title: '今日の練習', body: '数分だけでも' },
  en: { title: "Today's practice", body: 'A few minutes' },
};

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale }: { locale: string }) =>
    (key: 'title' | 'body') =>
      COPY[locale][key],
}));

describe('sendStreakReminders', () => {
  beforeEach(() => {
    mockSendExpoPush.mockResolvedValue({ sent: 0, failed: 0, unregisteredTokens: [] });
  });

  it('sends nothing when no reminder is due', async () => {
    mockExecute.mockResolvedValueOnce([]);

    expect(await sendStreakReminders()).toEqual({
      claimed: 0,
      sent: 0,
      failed: 0,
      removedTokens: 0,
    });
    expect(mockSendExpoPush).not.toHaveBeenCalled();
  });

  it("writes each push in its device's language", async () => {
    mockExecute.mockResolvedValueOnce([{ user_id: 'user-1' }]);
    mockDevices.mockReturnValueOnce([
      { token: 'ExponentPushToken[phone]', locale: 'ja' },
      { token: 'ExponentPushToken[tablet]', locale: 'en' },
      { token: 'ExponentPushToken[old]', locale: 'xx' },
    ]);

    await sendStreakReminders();

    expect(mockSendExpoPush).toHaveBeenCalledWith([
      { to: 'ExponentPushToken[phone]', ...COPY.ja, data: { kind: 'streak_reminder' } },
      { to: 'ExponentPushToken[tablet]', ...COPY.en, data: { kind: 'streak_reminder' } },
      // A stray locale falls back to the site default rather than failing the run.
      { to: 'ExponentPushToken[old]', ...COPY.en, data: { kind: 'streak_reminder' } },
    ]);
  });

  it('deletes the tokens Expo no longer knows and reports the counts', async () => {
    mockExecute.mockResolvedValueOnce([{ user_id: 'user-1' }, { user_id: 'user-2' }]);
    mockDevices.mockReturnValueOnce([
      { token: 'ExponentPushToken[a]', locale: 'ja' },
      { token: 'ExponentPushToken[b]', locale: 'ja' },
    ]);
    mockSendExpoPush.mockResolvedValueOnce({
      sent: 1,
      failed: 1,
      unregisteredTokens: ['ExponentPushToken[b]'],
    });

    expect(await sendStreakReminders()).toEqual({
      claimed: 2,
      sent: 1,
      failed: 1,
      removedTokens: 1,
    });
    expect(mockDeletePushTokens).toHaveBeenCalledWith(['ExponentPushToken[b]']);
  });
});
