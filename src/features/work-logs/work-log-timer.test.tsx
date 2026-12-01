import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WorkLogTimer } from "@/features/work-logs/work-log-timer";

describe("WorkLogTimer", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("calculates elapsed time from the server reference instead of a local counter", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-04T10:00:05.000Z"));
    render(<WorkLogTimer disabled={false} onReset={vi.fn()} serverNow="2026-09-04T10:00:00.000Z" startedAt="2026-09-04T09:59:00.000Z" startResetUsedAt={null} />);
    expect(screen.getByLabelText("Tiempo transcurrido")).toHaveTextContent("00:01:00");
    expect(screen.getByText(/Reinicio disponible/)).toBeInTheDocument();
  });

  it("shows the timer alone for records without update permission", () => {
    render(<WorkLogTimer allowReset={false} disabled={false} onReset={vi.fn()} serverNow="2026-09-04T10:00:00.000Z" startedAt="2026-09-04T09:59:00.000Z" startResetUsedAt={null} />);
    expect(screen.getByLabelText("Tiempo transcurrido")).toBeVisible();
    expect(screen.queryByText(/Reinicio disponible/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reiniciar inicio/i })).not.toBeInTheDocument();
  });

  it("communicates when the one-time reset is unavailable", () => {
    render(<WorkLogTimer disabled={false} onReset={vi.fn()} serverNow="2026-09-04T10:03:00.000Z" startedAt="2026-09-04T10:00:00.000Z" startResetUsedAt="2026-09-04T10:01:00.000Z" />);
    expect(screen.getByText("Reinicio ya utilizado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reiniciar inicio/i })).not.toBeInTheDocument();
  });
});
