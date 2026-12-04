export type WorkLogStatus =
  | "IN_PROGRESS"
  | "COMPLETION_PENDING"
  | "COMPLETED"
  | "CANCELLED";

export type WorkLogSource = "CALENDAR" | "CONTROL_HORARIO";

export type WorkLogCustomer = {
  id: string;
  name: string;
  code: string | null;
  isActive: boolean;
  locations: { id: string; name: string; isActive: boolean }[];
};

export type WorkLogActivityOption = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay?: boolean;
  schedulingTimezone?: string | null;
  country: { id: string; code: string; name: string };
  team: { id: string; name: string } | null;
  customer: { id: string; name: string; code: string | null; isActive: boolean } | null;
  assignedTo: { id: string; name: string | null; email: string | null } | null;
  status: { code: string; name: string; color: string };
  priority: { code: string; name: string; color: string; level: number };
  partNumber: string | null;
  machineReference?: string | null;
  customerLocation?: { name: string } | null;
};

export type WorkLogAttachmentPresentation = {
  id: string;
  uploadUuid: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  referenceUrl: string | null;
};

export type JourneyActivity = {
  id: string;
  updatedAt: string;
  title: string;
  description: string | null;
  partNumber: string | null;
  typeId: string;
  priorityId: string;
  customer: { id: string; name: string } | null;
  status: { name: string };
  type: { name: string };
  priority: { name: string };
  attachments: WorkLogAttachmentPresentation[];
};

export type WorkLogPresentation = {
  id: string;
  historyId: string;
  source: WorkLogSource;
  userId: string;
  technician: { id: string; name: string | null; email: string | null };
  activityId: string | null;
  activity: { id: string; title: string; description?: string | null; partNumber?: string | null } | null;
  recordedActivities?: JourneyActivity[];
  country: { id: string; code: string; name: string };
  team: { id: string; name: string } | null;
  customer: { id: string; name: string; code: string | null; isActive: boolean } | null;
  customerLocation: { id: string; name: string; isActive: boolean } | null;
  workDate: string;
  timezone: string;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  status: WorkLogStatus;
  startResetUsedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  draftNotifiedAt: string | null;
  machineReference: string | null;
  location: string | null;
  description: string | null;
  attachments: WorkLogAttachmentPresentation[];
  createdAt: string;
  updatedAt: string;
  capabilities: {
    canUpdate: boolean;
    canFinish: boolean;
    canComplete: boolean;
    canAdminUpdate: boolean;
    canCancel: boolean;
    canUnlink: boolean;
    canDelete: boolean;
  };
};

export type WorkLogFilters = {
  dateFrom?: Date;
  dateTo?: Date;
  userId?: string;
  customerId?: string;
  reference?: string;
  status?: WorkLogStatus;
};

export type WorkLogHistoryModel = {
  legacyUnavailable?: boolean;
  items: WorkLogPresentation[];
  /** A source-qualified key (`calendar:<cuid>` or `control_horario:<bigint>`). */
  highlightedItem?: WorkLogPresentation | null;
  highlightedHistoryId?: string | null;
  highlightedWorkLogId?: string | null;
  page: number;
  pageSize: number;
  total: number;
  hasNextPage: boolean;
  nextCursor?: string | null;
  previousCursor?: string | null;
};

export type WorkLogWorkspaceModel = {
  serverNow: string;
  currentUser: {
    id: string;
    name: string | null;
    email: string | null;
    timezone: string;
  };
  activeWorkLog: WorkLogPresentation | null;
  customers: WorkLogCustomer[];
  activities: WorkLogActivityOption[];
  journeyActivityCatalog?: { types: { id: string; name: string }[]; priorities: { id: string; name: string }[] };
  canStartDirectly?: boolean;
  capabilities: {
    canRead: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canFinish: boolean;
    canComplete: boolean;
    canAdminUpdate: boolean;
    canDelete: boolean;
  };
};
