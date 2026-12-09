import { describe, expect, it } from "vitest";
import { recommendSize, validateMeasurements } from "./size-engine";
import { MEN_LEDERHOSEN_DEFAULT, WOMEN_DIRNDL_DEFAULT } from "./default-size-charts";
import type { SizeChart, SizeProfile } from "./size-types";

const chart: SizeChart = {
  name: "test",
  category: "dirndl",
  gender: "women",
  sizes: [
    { size: "S", body_ranges: { waist: { min: 60, max: 70 }, bust: { min: 80, max: 90 } } },
    { size: "M", body_ranges: { waist: { min: 70, max: 80 }, bust: { min: 90, max: 100 } } },
    { size: "L", body_ranges: { waist: { min: 80, max: 90 }, bust: { min: 100, max: 110 } } },
  ],
};

function profile(measurements: Record<string, number>): SizeProfile {
  return {
    gender: "women",
    unit: "metric",
    mode: "exact",
    consent: false,
    fit_preference: "regular",
    measurements,
  };
}

describe("recommendSize", () => {
  it("uses the standard chart's EU women's size range", () => {
    expect(WOMEN_DIRNDL_DEFAULT.sizes[0].size).toBe("32");
    expect(WOMEN_DIRNDL_DEFAULT.sizes[WOMEN_DIRNDL_DEFAULT.sizes.length - 1].size).toBe("44");
    expect(WOMEN_DIRNDL_DEFAULT.isIllustrative).toBe(true);
    expect(WOMEN_DIRNDL_DEFAULT.sizes.find((row) => row.size === "44")?.us).toBe("XXL");
  });

  it("derives estimated body ranges from the standard garment dimensions and fit ease", () => {
    const size36 = WOMEN_DIRNDL_DEFAULT.sizes.find((row) => row.size === "36");
    expect(size36?.garment_measurements?.["chest-width"]).toBe(44);
    expect(size36?.body_ranges.bust).toEqual({ min: 82, max: 87 });
  });

  it("uses the standard chart's EU men's bottoms model", () => {
    expect(recommendSize(profile({ waist: 80 }), MEN_LEDERHOSEN_DEFAULT).recommendedSize).toBe("48");
    expect(MEN_LEDERHOSEN_DEFAULT.sizes.find((row) => row.size === "44")?.us).toBe("28");
  });

  it("reports neighboring sizes when a measurement sits on a shared boundary", () => {
    const result = recommendSize(profile({ waist: 70 }), chart);
    expect(result.recommendedSize).toBe("S");
    expect(result.betweenSizes).toBe("M");
    expect(result.confidence).toBe("Low");
  });

  it("chooses the nearest available range for out-of-range measurements", () => {
    const result = recommendSize(profile({ waist: 94 }), chart);
    expect(result.recommendedSize).toBe("L");
    expect(result.betweenSizes).toBeNull();
  });

  it("does not widen chart ranges using generic stretch allowances", () => {
    const result = recommendSize(profile({ waist: 70.5 }), chart);
    expect(result.recommendedSize).toBe("M");
  });

  it("keeps quick-estimate results at low confidence", () => {
    const result = recommendSize({ ...profile({ waist: 65 }), mode: "quick" }, chart);
    expect(result.recommendedSize).toBe("S");
    expect(result.confidence).toBe("Low");
  });

  it("raises exact-measurement confidence when several measures fit one chart row", () => {
    const result = recommendSize(profile({
      bust: 91,
      underbust: 84,
      waist: 76,
      hip: 102,
      back_length: 41,
      shoulder: 38,
    }), WOMEN_DIRNDL_DEFAULT);
    expect(result.recommendedSize).toBe("38");
    expect(result.confidence).toBe("High");
  });

  it("keeps confidence low when exact measures do not fit one chart row", () => {
    const result = recommendSize(profile({
      bust: 94,
      underbust: 84,
      waist: 140,
      hip: 160,
      back_length: 41,
      shoulder: 38,
    }), WOMEN_DIRNDL_DEFAULT);
    expect(result.confidence).toBe("Low");
  });

  it("scores on measurements provided and tolerates missing optional values", () => {
    const result = recommendSize(profile({ bust: 95 }), chart);
    expect(result.recommendedSize).toBe("M");
    expect(result.explanation).toContain("bust (95 cm)");
  });

  it("flags impossible female measurement combinations for re-measurement", () => {
    expect(validateMeasurements({ bust: 80, underbust: 85 }, "women").bust).toContain("re-measure");
    expect(validateMeasurements({ waist: 110, hip: 75 }, "women").waist).toContain("re-measure");
  });
});
