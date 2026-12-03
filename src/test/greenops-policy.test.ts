import { describe, expect, it } from "vitest";
import { averageIntensity, co2Grams, lowCarbonWindows, planJob, type JobInput, type Slot } from "@/lib/greenops/policy";

const HALF_HOUR = 30 * 60_000;
const T0 = Date.UTC(2026, 0, 1, 12, 0);
/** Back-to-back half-hour slots starting at T0. */
const forecast = (intensities: number[]): Slot[] =>
  intensities.map((intensity, i) => ({ start: T0 + i * HALF_HOUR, end: T0 + (i + 1) * HALF_HOUR, intensity }));

const SLOTS = forecast([300, 280, 100, 120, 90, 310, 60, 400]);
const job = (over: Partial<JobInput> = {}): JobInput => ({
  type: "nightly_build",
  urgency: "normal",
  durationMinutes: 60,
  energyKwh: 2,
  deadline: T0 + 8 * HALF_HOUR,
  ...over,
});

describe("CO2 estimate", () => {
  it("is energy in kWh times average carbon intensity", () => {
    expect(co2Grams(2, 150)).toBe(300);
    expect(co2Grams(0.5, 211)).toBe(105.5);
  });

  it("averages intensity over the span, weighted by time", () => {
    expect(averageIntensity(SLOTS, T0, T0 + 2 * HALF_HOUR)).toBe(290);
    // 15 minutes at 300, 30 at 280, 15 at 100
    expect(averageIntensity(SLOTS, T0 + HALF_HOUR / 2, T0 + 2.5 * HALF_HOUR)).toBe(240);
    expect(averageIntensity(SLOTS, T0 + 7 * HALF_HOUR, T0 + 9 * HALF_HOUR)).toBeNull();
  });
});

describe("scheduler", () => {
  it("runs urgent jobs immediately", () => {
    const plan = planJob(job({ urgency: "urgent" }), SLOTS, T0);
    expect(plan.decision).toBe("immediate_urgent");
    expect(plan.start).toBe(T0);
    expect(plan.savedCo2G).toBe(0);
  });

  it("runs hotfixes immediately", () => {
    const plan = planJob(job({ type: "hotfix" }), SLOTS, T0);
    expect(plan.decision).toBe("immediate_urgent");
    expect(plan.start).toBe(T0);
  });

  it("gives other jobs the lowest-average-carbon window that fits and finishes before the deadline", () => {
    // 60-minute windows: [2,3]=110, [3,4]=105 (lowest), [6,7]=230.
    const plan = planJob(job(), SLOTS, T0);
    expect(plan.decision).toBe("low_carbon_window");
    expect(plan.start).toBe(T0 + 3 * HALF_HOUR);
    expect(plan.end).toBe(T0 + 5 * HALF_HOUR);
    expect(plan.plannedIntensity).toBe(105);
    expect(plan.baselineIntensity).toBe(290);
    expect(plan.plannedCo2G).toBe(210);
    expect(plan.baselineCo2G).toBe(580);
    expect(plan.savedCo2G).toBe(370);
  });

  it("ignores windows that would finish after the deadline", () => {
    // Deadline after slot 3: only [0,1]=290, [1,2]=190 and [2,3]=110 can finish in time.
    const plan = planJob(job({ deadline: T0 + 4 * HALF_HOUR }), SLOTS, T0);
    expect(plan.start).toBe(T0 + 2 * HALF_HOUR);
    expect(plan.end).toBeLessThanOrEqual(T0 + 4 * HALF_HOUR);
  });

  it("runs immediately and records why when no window fits", () => {
    const plan = planJob(job({ durationMinutes: 120, deadline: T0 + HALF_HOUR }), SLOTS, T0);
    expect(plan.decision).toBe("no_window_fits");
    expect(plan.start).toBe(T0);
    expect(plan.reason).toMatch(/No window fits/);
  });

  it("runs immediately and records why when there is no forecast", () => {
    const plan = planJob(job(), [], T0);
    expect(plan.decision).toBe("no_forecast");
    expect(plan.start).toBe(T0);
    expect(plan.savedCo2G).toBeNull();
    expect(plan.reason).toMatch(/No forecast/);
  });

  it("runs immediately when now is already the lowest-carbon window", () => {
    const plan = planJob(job(), forecast([50, 60, 200, 210, 220, 230, 240, 250]), T0);
    expect(plan.decision).toBe("immediate_best");
    expect(plan.start).toBe(T0);
    expect(plan.savedCo2G).toBe(0);
  });
});

describe("low-carbon windows", () => {
  it("groups back-to-back slots from the lowest quarter of the forecast", () => {
    // Lowest quarter of 8 slots is the two lowest: 60 and 90.
    expect(lowCarbonWindows(SLOTS)).toEqual([
      { start: T0 + 4 * HALF_HOUR, end: T0 + 5 * HALF_HOUR, averageIntensity: 90 },
      { start: T0 + 6 * HALF_HOUR, end: T0 + 7 * HALF_HOUR, averageIntensity: 60 },
    ]);
  });
});
