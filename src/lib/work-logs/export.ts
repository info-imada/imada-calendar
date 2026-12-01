import ExcelJS from "exceljs";

import type { WorkLogPresentation } from "@/features/work-logs/work-log-types";
import { formatDate, formatDateTime, formatDuration, formatWorkLogStatus, normalizeCustomerDisplayName } from "@/lib/presentation/formatters";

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
] as const;

export async function buildWorkLogExcel(items: WorkLogPresentation[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Calendar";
  const worksheet = workbook.addWorksheet("Registro de tarea");
  worksheet.columns = workLogExportColumns.map((header) => ({ header, key: header, width: Math.max(header.length + 2, 16) }));
  worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF679436" } };
  items.forEach((item) => worksheet.addRow({
    Estado: formatWorkLogStatus(item.status),
    ID: item.id,
    Origen: item.source === "CONTROL_HORARIO" ? "Control Horario" : "IMADA",
    Técnico: item.technician.name ?? item.technician.email ?? "",
    Cliente: normalizeCustomerDisplayName(item.customer?.name) ?? "",
    Ubicación: item.customerLocation?.name ?? item.location ?? "",
    "Modelo o número de serie": item.machineReference ?? "",
    Fecha: formatDate(item.workDate, item.timezone),
    Inicio: formatDateTime(item.startedAt, item.timezone),
    Fin: item.endedAt ? formatDateTime(item.endedAt, item.timezone) : "",
    Duración: formatDuration(item.durationMinutes) ?? "",
    Descripción: item.description ?? "",
    Adjuntos: item.attachments.length,
    Creación: formatDateTime(item.createdAt, item.timezone),
  }));
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
