import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getPositionById } from '@/lib/positions/queries';

import { readOfferedProblem } from './offered-problem';
import { problemWritableTopic, resolveProblemTopic } from './problem-comments';

vi.mock('./offered-problem', () => ({ readOfferedProblem: vi.fn() }));
vi.mock('@/lib/positions/queries', () => ({ getPositionById: vi.fn() }));

const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const PROBLEM = { id: ID, title: 'Mate in two', fen: '', description: null, lastEditedAt: null };

beforeEach(() => {
  vi.mocked(readOfferedProblem).mockReset().mockResolvedValue(PROBLEM);
  vi.mocked(getPositionById)
    .mockReset()
    .mockResolvedValue({ id: ID, userId: 'author' } as never);
});

describe('problemWritableTopic', () => {
  it("is the web's thread of the puzzle, where a comment may contain the solution", async () => {
    const topic = await problemWritableTopic('puzzle', 'u1', 'ja', ID);

    expect(topic).toMatchObject({
      topicType: 'position_puzzle',
      topicKey: ID,
      topicAuthorId: 'author',
      emitFeedItem: false,
      replyPermission: 'everyone',
      hasSpoilers: true,
      locale: 'ja',
    });
  });

  it('has no spoiler mark on a position-memory problem', async () => {
    const topic = await problemWritableTopic('memory', 'u1', 'ja', ID);

    expect(topic?.topicType).toBe('position_memory');
    expect(topic).not.toHaveProperty('hasSpoilers');
  });

  it('is null for a problem the app does not offer the member', async () => {
    vi.mocked(readOfferedProblem).mockResolvedValue(null);

    expect(await problemWritableTopic('puzzle', 'u1', 'ja', ID)).toBeNull();
    expect(readOfferedProblem).toHaveBeenCalledWith('puzzle', ID, 'u1');
  });

  it('keys the thread by the stored id, whatever case the URL has it in', async () => {
    const topic = await problemWritableTopic('puzzle', 'u1', 'ja', ID.toUpperCase());

    expect(topic?.topicKey).toBe(ID);
  });
});

describe('resolveProblemTopic', () => {
  it("reads the locale from the request, falling back to the site's", async () => {
    const at = (query: string) =>
      resolveProblemTopic('puzzle')(
        new Request(`https://example.test/x${query}`),
        { id: ID },
        'u1'
      );

    expect((await at('?locale=pt-BR'))?.locale).toBe('pt-BR');
    expect((await at('?locale=xx'))?.locale).toBe('en');
  });
});
