/**
 * What the report form sends. Every field is re-validated on the server:
 * a Server Action's arguments are whatever the client chose to send.
 */
export type ReportFormInput = {
  targetType: string;
  targetId: string;
  reason: string;
  details: string;
};
