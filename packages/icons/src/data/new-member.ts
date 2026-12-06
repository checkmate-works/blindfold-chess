import type { StrokeIconSvgData } from "./types";

/**
 * A head and shoulders with a plus beside them: someone has joined.
 *
 * It marks a new member's arrival announcement, which led with 👋. Drawn
 * as a hand, that read as a raised palm ("stop", or paper in
 * rock-paper-scissors) rather than a wave, so the drawing names the event
 * instead of the greeting. It shares the line icons' 24-unit grid, 1.5
 * stroke and round caps and joins.
 */
export const newMemberData: StrokeIconSvgData = {
  viewBox: "0 0 24 24",
  strokeWidth: "1.5",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  paths: [
    "M12.5 8a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0Z",
    "M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6",
    "M18.5 7.5v6M15.5 10.5h6",
  ],
};
