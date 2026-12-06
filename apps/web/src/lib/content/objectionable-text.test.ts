import { describe, expect, it } from 'vitest';

import { containsObjectionableText } from './objectionable-text';

describe('containsObjectionableText', () => {
  it.each([
    'you are a faggot',
    'what a slut',
    'shut up, retard',
    'RETARDED move',
    'cunt',
    'buttsex',
    'cyka blyat',
    'nigger',
    'NIGGAS',
    'nigga please',
  ])('refuses a blocked word as a whole token: %s', (text) => {
    expect(containsObjectionableText(text)).toBe(true);
  });

  it.each(['cunnilingus'])('refuses any word starting with a blocked stem: %s', (text) => {
    expect(containsObjectionableText(text)).toBe(true);
  });

  it.each(['5lut', 'wh0re', 'r3tard', '$lut', 'f@g', 'n1gger', 'pid@r'])(
    'refuses look-alike spellings once digits and symbols are folded back: %s',
    (text) => {
      expect(containsObjectionableText(text)).toBe(true);
    }
  );

  it('folds full-width and upper-case forms before matching', () => {
    expect(containsObjectionableText('ＳＬＵＴ')).toBe(true);
  });

  it('matches the numeric hate codes in their digit form', () => {
    expect(containsObjectionableText('1488')).toBe(true);
    expect(containsObjectionableText('8814 forever')).toBe(true);
  });

  it('splits on punctuation so a blocked word glued to symbols is still a token', () => {
    expect(containsObjectionableText('...whore!!!')).toBe(true);
    expect(containsObjectionableText('(retard)')).toBe(true);
  });

  it.each([
    'I resign',
    'he might cheat',
    'cancer',
    'Scunthorpe',
    'Slutsk',
    'flame retardant',
    'Pedro',
    'analysis',
    'class',
    'e4 e5 Nf3',
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
    'this blunder was terrible, damn',
    'torpedo attack on the kingside',
    'ni pedo',
    'je kunt dit doen',
    'a niggling doubt',
    'ナイトを先に展開した方が良いと思います。',
    'この手は悪手でした',
    '',
  ])('lets ordinary conversation through: %s', (text) => {
    expect(containsObjectionableText(text)).toBe(false);
  });
});
