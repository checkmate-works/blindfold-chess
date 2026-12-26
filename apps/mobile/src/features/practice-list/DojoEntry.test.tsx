import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildRankJourney,
  type JourneyInput,
} from "@blindfold-chess/features/dojo-journey";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("expo-router", () => ({ useRouter: () => ({ navigate }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("../../components", () => ({
  ListSection: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ListRow: ({
    leading,
    title,
    subtitle,
    footnote,
    onPress,
    testID,
  }: {
    leading: ReactNode;
    title: string;
    subtitle?: string;
    footnote?: ReactNode;
    onPress: () => void;
    testID: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {leading}
      <b>{title}</b>
      {subtitle && <p data-testid="line">{subtitle}</p>}
      {footnote}
    </button>
  ),
  SkeletonText: () => <i data-testid="skeleton" />,
}));
vi.mock("../../components/Skeleton", () => ({ LIST_FOOTNOTE_LINE: 18 }));
vi.mock("../dojo/BeltBadge", () => ({
  BeltBadge: ({ slug }: { slug: string }) => (
    <i data-testid="belt" data-slug={slug} />
  ),
}));
vi.mock("../dojo/RankStageProgress", () => ({
  stageValue: ({ done, total }: { done: number; total: number }) =>
    `${done} / ${total}`,
}));

import { DojoEntry } from "./DojoEntry";

const input: JourneyInput = {
  highest: undefined,
  completedSteps: new Set(),
  attemptedChallenges: new Set(),
  bestScores: [],
  guidePageCounts: { mukyu: 3, "5kyu": 2 },
};

const belt = () => screen.getByTestId("belt").getAttribute("data-slug");
const line = () => screen.getByTestId("line").textContent;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DojoEntry", () => {
  it("shows the next goal and the stage in progress, and opens the dojo", () => {
    render(
      <DojoEntry
        highest={undefined}
        nextJourney={buildRankJourney("5kyu", input)}
        rankKnown
      />,
    );

    expect(belt()).toBe("5kyu");
    expect(line()).toBe(
      'dojo.entry.goal {"rank":"ranks.names.5kyu"} · dojo.stages.learn 0 / 5',
    );
    fireEvent.click(screen.getByTestId("practice-dojo"));
    expect(navigate).toHaveBeenCalledWith("/dojo");
  });

  it("still leads to the dojo once every rank is held", () => {
    render(<DojoEntry highest="1dan" nextJourney={undefined} rankKnown />);

    expect(belt()).toBe("1dan");
    expect(line()).toBe('dojo.entry.allAchieved {"rank":"ranks.names.1dan"}');
    fireEvent.click(screen.getByTestId("practice-dojo"));
    expect(navigate).toHaveBeenCalledWith("/dojo");
  });

  it("names no rank until the player's is known", () => {
    render(
      <DojoEntry
        highest={undefined}
        nextJourney={buildRankJourney("5kyu", input)}
        rankKnown={false}
      />,
    );

    expect(belt()).toBe("mukyu");
    expect(screen.queryByTestId("line")).toBeNull();
    expect(screen.getByTestId("skeleton")).toBeTruthy();
  });
});
