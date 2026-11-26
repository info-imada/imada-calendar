// This marker applies only to new Calendar reservations. Historical object keys
// and rows with no recorded ETag remain readable.
export const calendarUploadMarker = "/calendar-confirmation-v1/";

export const confirmedSharedAttachmentSql =
  "(etag IS NOT NULL OR INSTR(object_key, '/calendar-confirmation-v1/') = 0)";
