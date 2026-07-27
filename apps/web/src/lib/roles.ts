import type { MessageKey } from "../i18n/messages";
import type { DocumentStatus, RoleSlug } from "@docs-organizer/shared";

export const ALL_ROLES: RoleSlug[] = [
  "client_user",
  "employee",
  "office_admin",
];

export function roleLabelKey(role: RoleSlug): MessageKey {
  switch (role) {
    case "office_admin":
      return "roleOfficeAdmin";
    case "employee":
      return "roleEmployee";
    default:
      return "roleClientUser";
  }
}

export function statusLabelKey(status: DocumentStatus | string): MessageKey {
  switch (status) {
    case "unprocessed":
      return "statusUnprocessed";
    case "in_progress":
      return "statusInProgress";
    case "needs_info":
      return "statusNeedsInfo";
    case "processed":
      return "statusProcessed";
    case "rejected":
      return "statusRejected";
    default:
      return "statusUnprocessed";
  }
}

export const WORKFLOW_STATUSES: DocumentStatus[] = [
  "unprocessed",
  "in_progress",
  "needs_info",
  "processed",
  "rejected",
];
