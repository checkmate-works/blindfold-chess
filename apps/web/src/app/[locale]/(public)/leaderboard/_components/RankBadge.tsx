import { MedalMark, isMedalRank } from '@/app/_components/ToneIcons';

type Props = {
  rank: number;
};

export function RankBadge({ rank }: Props) {
  if (isMedalRank(rank)) {
    return (
      <span className="inline-flex items-center justify-center w-8 h-8">
        <MedalMark rank={rank} size={24} label={`Rank ${rank}`} />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center justify-center w-8 h-8 text-muted-foreground text-sm font-medium">
      {rank}
    </span>
  );
}
