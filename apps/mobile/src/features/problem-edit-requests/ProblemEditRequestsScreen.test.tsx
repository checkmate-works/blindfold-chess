import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn(), alert: vi.fn() }));

vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Alert: { alert: mocks.alert },
    ScrollView: box,
    StyleSheet: { create: (styles: unknown) => styles },
    Text: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
      <span data-testid={testID}>{children}</span>
    ),
    View: box,
  };
});
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useLocalSearchParams: () => ({ id: "p1" }),
    useRouter: () => ({ push: mocks.push }),
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(() => effect(), [effect]),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../../auth/membership", () => ({ mayHaveUsername: () => true }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn" }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Button: (props: { onPress: () => void; testID: string }) => (
      <button data-testid={props.testID} onClick={props.onPress} />
    ),
    ListRow: ({ title, testID }: { title: string; testID?: string }) => (
      <p data-testid={testID}>{title}</p>
    ),
    ListSection: box,
    Screen: box,
    SectionTitle: box,
    SkeletonListSection: () => null,
  };
});
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../../theme", () => ({
  fontSize: {},
  spacing: {},
  useTheme: () => ({ colors: {} }),
}));
// The card reduced to its buttons and what it is given to draw.
vi.mock("../edit-requests/EditRequestCard", () => ({
  EditRequestCard: (props: {
    owner: boolean;
    request: { self: boolean };
    reportTargetType: string;
    onResolve: (action: string) => void;
    testID: string;
    children: ReactNode;
  }) => (
    <div data-testid={props.testID} data-report={props.reportTargetType}>
      {props.children}
      {props.owner && !props.request.self ? (
        <button
          data-testid={`${props.testID}-accept`}
          onClick={() => props.onResolve("accept")}
        />
      ) : null}
      {props.request.self ? (
        <button
          data-testid={`${props.testID}-withdraw`}
          onClick={() => props.onResolve("withdraw")}
        />
      ) : null}
    </div>
  ),
  EditRequestPart: ({
    text,
    testID,
    children,
  }: {
    text?: string | null;
    testID?: string;
    children?: ReactNode;
  }) => (text ? <p data-testid={testID}>{text}</p> : <>{children}</>),
}));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => null,
  PlayerActionsSheet: () => null,
}));
vi.mock("../moderation/use-hidden-by-me", () => ({
  useHiddenByMe: () => ({ hidden: { users: new Set(), targets: new Set() } }),
}));
vi.mock("../topic-comments/comment-thread", () => ({
  isHiddenHere: () => false,
}));
vi.mock("../own-problems/own-problems-api", () => ({
  OWN_PROBLEM_ROUTES: {
    puzzle: { practice: "/practice/puzzle" },
    memoryPosition: { practice: "/practice/position-memory" },
  },
}));
vi.mock("./ProblemEditRequestsSignUpOffer", () => ({
  ProblemEditRequestsSignUpOffer: () => null,
}));
vi.mock("./ProblemTagList", () => ({
  ProblemTagList: (props: {
    themes: { label: string }[];
    hiddenCount?: number;
    testID: string;
  }) => (
    <p data-testid={props.testID}>
      {props.themes.map((theme) => theme.label).join(",")}
      {props.hiddenCount ? ` +${props.hiddenCount}` : ""}
    </p>
  ),
}));
vi.mock("./problem-edit-requests-api", () => ({
  fetchProblemEditRequests: vi.fn(),
  problemEditRequestErrorKey: (code: string) => code,
  resolveProblemEditRequest: vi.fn(),
}));

import { ProblemEditRequestsScreen } from "./ProblemEditRequestsScreen";
import {
  fetchProblemEditRequests,
  resolveProblemEditRequest,
  type ProblemEditRequest,
  type ProblemEditRequests,
} from "./problem-edit-requests-api";

const theme = (label: string) =>
  ({
    id: label,
    slug: label,
    label,
  }) as ProblemEditRequests["currentThemes"][0];

const request = (
  id: string,
  over: Partial<ProblemEditRequest> = {},
): ProblemEditRequest => ({
  id,
  themes: [theme("Fork")],
  chunks: [],
  hiddenTagCount: 0,
  comment: "It is one",
  createdAt: "2026-12-01T00:00:00.000Z",
  proposer: {
    userId: "ann",
    username: "ann",
  } as ProblemEditRequest["proposer"],
  self: false,
  checked: true,
  ...over,
});

const serve = (answer: Partial<ProblemEditRequests>) =>
  vi.mocked(fetchProblemEditRequests).mockResolvedValue({
    owner: false,
    currentThemes: [],
    currentChunks: [],
    requests: [],
    ...answer,
  });

/** Presses the last button of the question asked: the action itself. */
const confirm = () =>
  act(async () => {
    const buttons = mocks.alert.mock.lastCall?.[2] as {
      onPress?: () => void;
    }[];
    buttons.at(-1)?.onPress?.();
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveProblemEditRequest).mockResolvedValue({ ok: true });
});
afterEach(cleanup);

it("shows the author the tags the problem has and what each suggestion would add", async () => {
  serve({
    owner: true,
    currentThemes: [theme("Pin")],
    requests: [request("r1", { hiddenTagCount: 2 })],
  });
  render(<ProblemEditRequestsScreen kind="puzzle" />);

  expect((await screen.findByTestId("problem-current-tags")).textContent).toBe(
    "Pin",
  );
  expect(screen.getByTestId("problem-edit-request-r1-tags").textContent).toBe(
    "Fork +2",
  );
  expect(
    screen.getByTestId("problem-edit-request-r1-comment").textContent,
  ).toBe("It is one");
  expect(screen.getByTestId("problem-edit-request-r1").dataset.report).toBe(
    "position_edit_request",
  );
  expect(screen.queryByTestId("problem-edit-requests-suggest")).toBeNull();
});

it.each([
  ["puzzle", true, "accept"],
  ["memoryPosition", false, "withdraw"],
] as const)(
  "answers a suggestion on a %s only once confirmed, then reads the list again",
  async (kind, owner, action) => {
    serve({ owner, requests: [request("r1", { self: !owner })] });
    render(<ProblemEditRequestsScreen kind={kind} />);

    fireEvent.click(
      await screen.findByTestId(`problem-edit-request-r1-${action}`),
    );
    expect(mocks.alert).toHaveBeenCalledExactlyOnceWith(
      `problemEditRequests.confirm.${action}.title`,
      `problemEditRequests.confirm.${action}.message`,
      expect.anything(),
    );
    expect(resolveProblemEditRequest).not.toHaveBeenCalled();

    await confirm();
    expect(resolveProblemEditRequest).toHaveBeenCalledExactlyOnceWith(
      { kind, id: "p1" },
      "r1",
      action,
    );
    expect(fetchProblemEditRequests).toHaveBeenCalledTimes(2);
  },
);

it("says why an answer failed", async () => {
  serve({ owner: true, requests: [request("r1")] });
  vi.mocked(resolveProblemEditRequest).mockResolvedValue({
    error: "alreadyResolved",
  });
  render(<ProblemEditRequestsScreen kind="puzzle" />);
  fireEvent.click(await screen.findByTestId("problem-edit-request-r1-accept"));
  await confirm();

  expect(mocks.alert).toHaveBeenLastCalledWith("alreadyResolved");
});

it("offers the form to a member with no suggestion pending", async () => {
  serve({ owner: false, requests: [] });
  render(<ProblemEditRequestsScreen kind="memoryPosition" />);

  fireEvent.click(await screen.findByTestId("problem-edit-requests-suggest"));
  expect(mocks.push).toHaveBeenCalledExactlyOnceWith({
    pathname: "/practice/position-memory/suggest",
    params: { id: "p1" },
  });
});

it("says so when the problem is not shown to the viewer", async () => {
  vi.mocked(fetchProblemEditRequests).mockResolvedValue("notFound");
  render(<ProblemEditRequestsScreen kind="puzzle" />);

  expect(
    (await screen.findByTestId("problem-edit-requests-notFound")).textContent,
  ).toBe("problemEditRequests.notFound");
});
