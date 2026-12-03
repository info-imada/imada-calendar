import ExcelJS from "exceljs";

import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDateTime, formatWorkLogStatus, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";

import { workLogTemporalDisplay } from "./time";

export const workLogExportColumns = [
  "Estado",
  "ID",
  "Origen",
  "Técnico",
  "Cliente",
  "Ubicación",
  "Modelo o número de serie",
  "Fecha",
  "Inicio",
  "Fin",
  "Duración",
  "Descripción",
  "Adjuntos",
  "Creación",
  "Zona horaria",
  "Completado",
] as const;

function joinDistinctText(values: (string | null | undefined)[], separator: string) {
  return [...new Set(values.flatMap((value) => value?.trim() ? [value.trim()] : []))].join(separator);
}

export async function buildWorkLogExcel(items: WorkLogPresentation[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Calendar";
  const worksheet = workbook.addWorksheet("Registro de tarea");
  worksheet.columns = workLogExportColumns.map((header) => ({ header, key: header, width: Math.max(header.length + 2, 16) }));
  worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF679436" } };
  items.forEach((item) => {
    const temporal = workLogTemporalDisplay(item);
    const activities = item.recordedActivities ?? [];
    const customers = [item.customer?.name, ...activities.map(({ customer }) => customer?.name)]
      .map(normalizeCustomerDisplayName);
    const attachmentIds = new Set(item.attachments.map(({ id }) => id));
    for (const activity of activities) {
      for (const { id } of activity.attachments) attachmentIds.add(id);
    }
    worksheet.addRow({
      Estado: formatWorkLogStatus(item.status),
      ID: item.id,
      Origen: item.source === "CONTROL_HORARIO" ? "Control Horario" : "IMADA",
      Técnico: item.technician.name ?? item.technician.email ?? "",
      Cliente: joinDistinctText(customers, "; "),
      Ubicación: item.customerLocation?.name ?? item.location ?? "",
      "Modelo o número de serie": joinDistinctText([item.machineReference, ...activities.map(({ partNumber }) => partNumber)], "; "),
      Fecha: temporal.date,
      Inicio: temporal.start,
      Fin: temporal.end ?? "",
      Duración: temporal.duration,
      Descripción: joinDistinctText([item.description, ...activities.map(({ description }) => description)], "\n"),
      Adjuntos: attachmentIds.size,
      Creación: formatDateTime(item.createdAt, item.timezone),
      "Zona horaria": temporal.timezone,
      Completado: temporal.completed ?? "",
    });
  });
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
