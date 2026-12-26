import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type {
  ArticleFeedItem,
  ChallengeRankUpdateFeedItem,
  ChunkFeedItem,
  FeedItem,
  GameFeedItem,
  MemberJoinedFeedItem,
  PositionFeedItem,
  TopicPostFeedItem,
} from '../_lib/types';
import { FeedCard } from './FeedCard';

vi.mock('./TopicPostCard', () => ({
  TopicPostCard: ({ post }: { post: unknown }) => (
    <div data-testid="topic-post-card">{JSON.stringify(post)}</div>
  ),
}));

vi.mock('./ChallengeRankUpdateCard', () => ({
  ChallengeRankUpdateCard: ({ data }: { data: unknown }) => (
    <div data-testid="challenge-rank-update-card">{JSON.stringify(data)}</div>
  ),
}));

vi.mock('./PositionFeedCard', () => ({
  PositionFeedCard: ({ data }: { data: unknown }) => (
    <div data-testid="position-feed-card">{JSON.stringify(data)}</div>
  ),
}));

vi.mock('./ChunkFeedCard', () => ({
  ChunkFeedCard: ({ data }: { data: unknown }) => (
    <div data-testid="chunk-feed-card">{JSON.stringify(data)}</div>
  ),
}));

vi.mock('./GameFeedCard', () => ({
  GameFeedCard: ({ data }: { data: unknown }) => (
    <div data-testid="game-feed-card">{JSON.stringify(data)}</div>
  ),
}));

vi.mock('./MemberJoinedCard', () => ({
  MemberJoinedCard: ({ feedItemId, onRemoved }: { feedItemId: string; onRemoved?: () => void }) => (
    <button type="button" data-testid="member-joined-card" onClick={onRemoved}>
      {feedItemId}
    </button>
  ),
}));

vi.mock('./ArticleCard', () => ({
  ArticleCard: ({ data }: { data: unknown }) => (
    <div data-testid="article-card">{JSON.stringify(data)}</div>
  ),
}));

// --- Helpers ---

function createTopicPostFeedItem(overrides: Partial<TopicPostFeedItem> = {}): TopicPostFeedItem {
  return {
    id: 'feed-1',
    entityType: 'topic_post',
    entityId: 'post-1',
    actorId: 'user-1',
    createdAt: '2025-01-15T10:00:00.000Z',
    data: {
      id: 'post-1',
      content: 'Test content',
      topicType: 'opening',
      topicKey: 'sicilian-defense',
      createdAt: new Date('2025-01-15T10:00:00.000Z'),
      userId: 'user-1',
      parentId: null,
      rootPostId: null,
      replyPermission: 'everyone',
      deletedAt: null,
      updatedAt: new Date('2025-01-15T10:00:00.000Z'),
      author: {
        username: 'testuser',
        displayName: 'Test User',
        avatarUrl: null,
        flair: null,
        supporterBadgeShape: null,
        supporterBadgeColor: null,
        country: null,
      },
      replyMeta: {
        replyCount: 0,
        latestReplyAt: null,
        repliers: [],
        uniqueReplierCount: 0,
      },
      likeMeta: {
        likeCount: 0,
        likedByMe: false,
      },
      rating: null,
      openingName: 'Sicilian Defense',
      openingFen: null,
    },
    ...overrides,
  } as TopicPostFeedItem;
}

const defaultProps = {
  locale: 'en',
  showMoreLabel: 'Show more',
  justNowLabel: 'Just now',
};

// --- Tests ---

describe('FeedCard', () => {
  it('should render TopicPostCard for topic_post entityType', () => {
    const item = createTopicPostFeedItem();

    render(<FeedCard item={item} {...defaultProps} />);

    expect(screen.getByTestId('topic-post-card')).toBeInTheDocument();
  });

  it('should pass post data to TopicPostCard', () => {
    const item = createTopicPostFeedItem();

    render(<FeedCard item={item} {...defaultProps} />);

    const card = screen.getByTestId('topic-post-card');
    expect(card.textContent).toContain('Test content');
    expect(card.textContent).toContain('sicilian-defense');
  });

  it('should render ChallengeRankUpdateCard for challenge_rank_update entityType', () => {
    const item: ChallengeRankUpdateFeedItem = {
      id: 'feed-2',
      entityType: 'challenge_rank_update',
      entityId: 'result-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {
        menuType: 'coordinate_quiz',
        leaderboardKey: 'white',
        score: 25,
        incorrectAnswers: 3,
        timeTaken: 45,
        rank: 5,
        isNewEntry: true,
        actor: {
          username: 'testuser',
          displayName: 'Test User',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: { likeCount: 0, likedByMe: false },
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    expect(screen.getByTestId('challenge-rank-update-card')).toBeInTheDocument();
  });

  it('should render PositionFeedCard for position entityType', () => {
    const item: PositionFeedItem = {
      id: 'feed-3',
      entityType: 'position',
      entityId: 'position-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {
        id: 'position-1',
        type: 'memory',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        createdAt: '2025-01-15T10:00:00.000Z',
        author: {
          username: 'testuser',
          displayName: 'Test User',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: {
          likeCount: 0,
          likedByMe: false,
        },
        replyMeta: {
          replyCount: 0,
          latestReplyAt: null,
          repliers: [],
          uniqueReplierCount: 0,
        },
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    expect(screen.getByTestId('position-feed-card')).toBeInTheDocument();
  });

  it('should pass position data to PositionFeedCard', () => {
    const item: PositionFeedItem = {
      id: 'feed-3',
      entityType: 'position',
      entityId: 'position-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {
        id: 'position-1',
        type: 'memory',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        createdAt: '2025-01-15T10:00:00.000Z',
        author: {
          username: 'testuser',
          displayName: 'Test User',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: {
          likeCount: 3,
          likedByMe: true,
        },
        replyMeta: {
          replyCount: 0,
          latestReplyAt: null,
          repliers: [],
          uniqueReplierCount: 0,
        },
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    const card = screen.getByTestId('position-feed-card');
    expect(card.textContent).toContain('position-1');
    expect(card.textContent).toContain('rnbqkbnr');
  });

  it('should render ChunkFeedCard for chunk entityType', () => {
    const item: ChunkFeedItem = {
      id: 'feed-4',
      entityType: 'chunk',
      entityId: 'chunk-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {
        id: 'chunk-1',
        slug: 'rook-battery',
        title: 'Rook Battery',
        description: 'Doubled rooks on an open file',
        representativeFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        annotations: { arrows: [], circles: [] },
        kind: 'created',
        createdAt: '2025-01-15T10:00:00.000Z',
        author: {
          username: 'testuser',
          displayName: 'Test User',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: { likeCount: 0, likedByMe: false },
        replyMeta: { replyCount: 0, latestReplyAt: null, repliers: [], uniqueReplierCount: 0 },
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    const card = screen.getByTestId('chunk-feed-card');
    expect(card).toBeInTheDocument();
    expect(card.textContent).toContain('rook-battery');
    expect(card.textContent).toContain('Rook Battery');
  });

  it('should render GameFeedCard for game entityType', () => {
    const item: GameFeedItem = {
      id: 'feed-5',
      entityType: 'game',
      entityId: 'game-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {
        id: 'game-1',
        title: 'Stockfish Lv 5 — Win',
        finalFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        thumbnailDisplay: null,
        playerColor: 'white',
        result: 'win',
        createdAt: '2025-01-15T10:00:00.000Z',
        author: {
          username: 'testuser',
          displayName: 'Test User',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: { likeCount: 0, likedByMe: false },
        replyMeta: { replyCount: 0, latestReplyAt: null, repliers: [], uniqueReplierCount: 0 },
        aiReviewed: false,
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    const card = screen.getByTestId('game-feed-card');
    expect(card).toBeInTheDocument();
    expect(card.textContent).toContain('game-1');
    expect(card.textContent).toContain('Stockfish Lv 5');
  });

  it('should render MemberJoinedCard keyed by the feed row and wire onRemove to it', () => {
    const onRemove = vi.fn();
    const item: MemberJoinedFeedItem = {
      id: 'feed-mj',
      entityType: 'member_joined',
      entityId: 'user-1',
      actorId: 'user-1',
      createdAt: '2026-10-24T00:00:00.000Z',
      data: {
        member: {
          username: 'alice',
          displayName: 'Alice',
          avatarUrl: null,
          country: 'JP',
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
        likeMeta: { likeCount: 0, likedByMe: false },
        isMine: true,
      },
    };

    render(<FeedCard item={item} {...defaultProps} onRemove={onRemove} />);

    const card = screen.getByTestId('member-joined-card');
    expect(card.textContent).toBe('feed-mj');
    card.click();
    expect(onRemove).toHaveBeenCalledWith('feed-mj');
  });

  it('should render ArticleCard for a published member article', () => {
    const item: ArticleFeedItem = {
      id: 'feed-art',
      entityType: 'article',
      entityId: 'article-1',
      actorId: 'user-1',
      createdAt: '2026-12-18T00:00:00.000Z',
      data: {
        id: 'article-1',
        slug: 'my-first-article',
        title: 'My First Article',
        excerpt: 'How I learned to see the board',
        author: {
          username: 'alice',
          displayName: 'Alice',
          avatarUrl: null,
          country: null,
          flair: null,
          supporterBadgeShape: null,
          supporterBadgeColor: null,
        },
      },
    };

    render(<FeedCard item={item} {...defaultProps} />);

    const card = screen.getByTestId('article-card');
    expect(card.textContent).toContain('my-first-article');
    expect(card.textContent).toContain('My First Article');
  });

  it('should return null for unknown entityType', () => {
    // Force an unknown entity type by casting
    const item = {
      id: 'feed-1',
      entityType: 'unknown_type',
      entityId: 'entity-1',
      actorId: 'user-1',
      createdAt: '2025-01-15T10:00:00.000Z',
      data: {},
    } as unknown as FeedItem;

    const { container } = render(<FeedCard item={item} {...defaultProps} />);

    expect(container.innerHTML).toBe('');
  });
});
