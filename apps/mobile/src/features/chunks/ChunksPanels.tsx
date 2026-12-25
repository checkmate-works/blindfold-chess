import { useTranslation } from "react-i18next";

import { ListRow, ListSection } from "../../components";
import { ProblemListSections } from "../problem-list/ProblemListSections";
import { SharedGamesSignUpOffer } from "../shared-games/SharedGamesList";
import type { PagedProblems } from "../problem-list/use-paged-problems";
import { ChunkRow } from "./ChunkRow";
import type { ChunkSummary } from "./chunks-api";

/**
 * The panels of a list of chunks read with `usePagedProblems`: skeleton
 * rows of a chunk row's shape until the first answer, then the chunks and
 * "Load more", or one line for an empty list. The same panels as the lists
 * of the viewer's problems, since a chunk's row is led by a board as theirs
 * are.
 */
export function ChunksPanels({
  list,
  emptyTitle,
  testID,
}: {
  list: PagedProblems<ChunkSummary>;
  emptyTitle: string;
  testID: string;
}) {
  return (
    <ProblemListSections
      list={list}
      renderRow={(chunk) => <ChunkRow key={chunk.id} chunk={chunk} />}
      empty={
        <ListSection>
          <ListRow title={emptyTitle} testID={`${testID}-empty`} />
        </ListSection>
      }
      subtitle
      testID={testID}
    />
  );
}

/**
 * What a player who may not see the chunks is offered in their place:
 * signing up (or in) when signed out, choosing a username when signed in
 * without one. The published games' offer with the chunks' words.
 */
export function ChunksSignUpOffer() {
  const { t } = useTranslation();
  return (
    <SharedGamesSignUpOffer
      messages={{
        signUp: t("chunks.signUpMessage"),
        username: t("chunks.usernameMessage"),
      }}
    />
  );
}
