import en from '@/messages/en.json';
import es from '@/messages/es.json';
import ja from '@/messages/ja.json';
import ptBR from '@/messages/pt-BR.json';
import { OPENING_NAMES } from '@blindfold-chess/features/openings';
import { describe, expect, it } from 'vitest';

const dictionaries = { en, ja, es, 'pt-BR': ptBR } as const;

describe('opening display names', () => {
  it.each(Object.keys(dictionaries) as (keyof typeof dictionaries)[])(
    'the %s dictionary and the shared package hold the same names',
    (locale) => {
      expect(
        dictionaries[locale].topics.openings.names,
        'Opening display names live in two places: packages/features/src/openings/names.ts (read by the mobile app) and topics.openings.names in apps/web/src/messages/<locale>.json (read by the web). Change both to the same value.'
      ).toEqual(OPENING_NAMES[locale]);
    }
  );
});
