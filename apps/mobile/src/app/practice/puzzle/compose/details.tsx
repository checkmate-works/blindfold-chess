import { ComposeDetailsScreen } from "../../../../features/position-compose/ComposeDetailsScreen";

/**
 * Puzzle Details (パズルの仕上げ): the last of the three steps that write a
 * puzzle. Its title, description and tags, and Publish.
 */
export default function PuzzleDetailsRoute() {
  return <ComposeDetailsScreen kind="puzzle" />;
}
