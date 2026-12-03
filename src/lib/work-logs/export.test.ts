import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { toWorkLogPresentation } from "./shared-view-model";
import { buildWorkLogExcel } from "@/lib/work-logs/export";

describe("work log export", () => {
  it("creates a non-empty XLSX with the agreed columns", async () => {
    const bytes = await buildWorkLogExcel([]);
    expect(bytes.slice(0, 2)).toEqual(new Uint8Array([80, 75]));
    expect(bytes.byteLength).toBeGreaterThan(100);
  });
  it("exports authorized activity references and descriptions as text alongside journey fields", async () => {
    const journey = toWorkLogPresentation({
      source: "CALENDAR", id: "journey-qa", technician: { id: "owner", name: "Técnico QA", email: null },
      country: "Panamá", team: null, customer: null, location: "Taller principal", reference: "SERIE-J",
      workDate: "2026-12-03", timezone: "America/Panama", startedAt: "2026-12-03T12:00:00Z",
      endedAt: "2026-12-03T13:00:00Z", durationMinutes: 60, status: "COMPLETED",
      description: "Observación general", attachments: [],
    });
    const activity = {
      id: "qa-a", updatedAt: "2026-12-03T13:00:00.000Z", title: "Trabajo QA", description: "=Texto literal á", partNumber: "SERIE-Á",
      typeId: "type", priorityId: "priority", customer: { id: "customer-a", name: "Almacén" },
      status: { name: "Completada" }, type: { name: "Visita" }, priority: { name: "Media" }, attachments: [],
    };
    const workbook = new ExcelJS.Workbook();
    const bytes = await buildWorkLogExcel([{ ...journey, recordedActivities: [
      activity, { ...activity, id: "qa-b", partNumber: "SERIE-J", description: "Otra revisión" },
      { ...activity, id: "qa-c" },
    ] }, journey]);
    await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
    const sheet = workbook.getWorksheet("Registro de tarea")!;
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell("F2").value).toBe("Taller principal");
    expect(sheet.getCell("G2").value).toBe("SERIE-J; SERIE-Á");
    expect(sheet.getCell("L2").value).toBe("Observación general\n=Texto literal á\nOtra revisión");
    expect(sheet.getCell("L2").type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getCell("G3").value).toBe("SERIE-J");
    expect(sheet.getCell("L3").value).toBe("Observación general");
  });

});
