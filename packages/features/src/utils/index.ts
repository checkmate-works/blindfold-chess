export { escapeHtml } from "./escape-html";
export { type Result, err, ok } from "./result";
export { type PaginatedResult, clampPage, paginateItems } from "./pagination";
export {
  type DatePeriod,
  type PeriodRange,
  formatLocalIsoDate,
  getMondayOfWeek,
  getPeriodRange,
  getPreviousPeriodRange,
} from "./period-utils";
export { type RelativeAge, relativeAge } from "./relative-age";
export { truncateContent } from "./truncate-content";
