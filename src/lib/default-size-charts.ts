import mensBottoms from "@kobolabs/garment-measurements/data/size-charts/mens-bottoms.json";
import mensTops from "@kobolabs/garment-measurements/data/size-charts/mens-tops.json";
import womensBottoms from "@kobolabs/garment-measurements/data/size-charts/womens-bottoms.json";
import womensTops from "@kobolabs/garment-measurements/data/size-charts/womens-tops.json";
import type { SizeChart, SizeRow } from "./size-types";

type StandardChart = {
  regions: {
    EU: {
      sizes: string[];
      measurements: Record<string, Record<string, number>>;
    };
  };
  sizeConversions?: {
    "US-to-EU"?: Record<string, string>;
    "US-to-UK"?: Record<string, string>;
  };
};

type MeasurementMapping = {
  source: string;
  profile: string;
  kind: "half-circumference" | "width" | "length";
  ease: number;
};

type StandardModel = {
  source: StandardChart;
  sourceName: string;
  name: string;
  category: SizeChart["category"];
  gender: SizeChart["gender"];
  measurements: MeasurementMapping[];
  disclaimer: string;
};

function roundToTenth(value: number) {
  return Math.round(value * 10) / 10;
}

function inferBodyMeasurement(value: number, mapping: MeasurementMapping) {
  const garmentDimension = mapping.kind === "half-circumference" ? value * 2 : value;
  return roundToTenth(garmentDimension - mapping.ease);
}

function isMeasurement(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function inferBodyRanges(values: number[]) {
  if (values.length < 2 || new Set(values).size < 2) return [];

  return values.map((value, index) => {
    const previous = values[index - 1];
    const next = values[index + 1];
    const min = previous === undefined ? value - (next - value) / 2 : (previous + value) / 2;
    const max = next === undefined ? value + (value - previous) / 2 : (value + next) / 2;
    return { min: roundToTenth(min), max: roundToTenth(max) };
  });
}

function findRegionalSize(size: string, conversions: Record<string, string> | undefined) {
  const euSize = Number(size);
  if (!Number.isFinite(euSize) || !conversions) return undefined;

  let closest: { label: string; distance: number } | undefined;
  for (const [label, convertedSizes] of Object.entries(conversions)) {
    const [start, end = start] = convertedSizes.split("-").map(Number);
    if (!Number.isFinite(start) || !Number.isFinite(end) || euSize < start || euSize > end) continue;

    const distance = Math.abs(euSize - (start + end) / 2);
    if (!closest || distance <= closest.distance) closest = { label, distance };
  }
  return closest?.label;
}

function buildStandardChart(model: StandardModel): SizeChart {
  const region = model.source.regions.EU;
  const usToEu = model.source.sizeConversions?.["US-to-EU"];
  const usToUk = model.source.sizeConversions?.["US-to-UK"];
  const bodyRangesByMeasurement = new Map<string, Array<{ min: number; max: number }>>();

  for (const mapping of model.measurements) {
    const sourceValues = region.sizes.map((size) => region.measurements[mapping.source]?.[size]);
    if (!sourceValues.every(isMeasurement)) continue;

    const ranges = inferBodyRanges(sourceValues.map((value) => inferBodyMeasurement(value, mapping)));
    if (ranges.length === region.sizes.length) {
      bodyRangesByMeasurement.set(mapping.profile, ranges);
    }
  }

  const sizes: SizeRow[] = region.sizes.map((size, index) => {
    const garmentMeasurements = Object.fromEntries(
      Object.entries(region.measurements)
        .flatMap(([measurement, values]) => {
          const value = values[size];
          return value === undefined ? [] : [[measurement, value]];
        }),
    );
    const body_ranges = Object.fromEntries(
      Array.from(bodyRangesByMeasurement, ([measurement, ranges]) => [measurement, ranges[index]]),
    );

    return {
      size,
      eu: size,
      us: findRegionalSize(size, usToEu),
      uk: usToUk?.[findRegionalSize(size, usToEu) ?? ""],
      body_ranges,
      garment_measurements: garmentMeasurements,
      fit_type: "regular",
    };
  });

  return {
    name: model.name,
    category: model.category,
    gender: model.gender,
    sizes,
    isIllustrative: true,
    disclaimer: `${model.disclaimer} The underlying garment measurements are from ${model.sourceName}.`,
  };
}

const womenDirndlModel: StandardModel = {
  source: womensTops,
  sourceName: "Kobo Labs Research standard EU women's tops chart",
  name: "Estimated dirndl fit from standard women's tops",
  category: "dirndl",
  gender: "women",
  measurements: [
    { source: "chest-width", profile: "bust", kind: "half-circumference", ease: 4 },
    { source: "waist-width-top", profile: "waist", kind: "half-circumference", ease: 4 },
    { source: "across-shoulder", profile: "shoulder", kind: "width", ease: 2 },
  ],
  disclaimer: "Illustrative estimate only. Body ranges infer a close fit using 4 cm bust and waist ease and 2 cm shoulder ease. Confirm against the product's actual fit chart.",
};

const womenBlouseModel: StandardModel = {
  ...womenDirndlModel,
  name: "Estimated blouse fit from standard women's tops",
  category: "blouse",
  measurements: [
    { source: "chest-width", profile: "bust", kind: "half-circumference", ease: 8 },
    { source: "waist-width-top", profile: "waist", kind: "half-circumference", ease: 8 },
    { source: "across-shoulder", profile: "shoulder", kind: "width", ease: 2 },
    { source: "sleeve-length", profile: "sleeve_length", kind: "length", ease: 0 },
  ],
  disclaimer: "Illustrative estimate only. Body ranges infer a regular fit using 8 cm bust and waist ease and 2 cm shoulder ease. Sleeve length is compared directly. Confirm against the product's actual fit chart.",
};

const womenApronModel: StandardModel = {
  source: womensBottoms,
  sourceName: "Kobo Labs Research standard EU women's bottoms chart",
  name: "Estimated apron fit from standard women's bottoms",
  category: "apron",
  gender: "women",
  measurements: [
    { source: "waist-width", profile: "waist", kind: "half-circumference", ease: 4 },
    { source: "hip-width", profile: "hip", kind: "half-circumference", ease: 6 },
  ],
  disclaimer: "Illustrative waist and hip proxy only, using 4 cm waist and 6 cm hip ease. Aprons are often adjustable, so this is not an apron-specific fit chart.",
};

const menLederhosenModel: StandardModel = {
  source: mensBottoms,
  sourceName: "Kobo Labs Research standard EU men's bottoms chart",
  name: "Estimated lederhosen fit from standard men's bottoms",
  category: "lederhosen",
  gender: "men",
  measurements: [
    { source: "waist-width", profile: "waist", kind: "half-circumference", ease: 4 },
    { source: "hip-width", profile: "hip", kind: "half-circumference", ease: 6 },
    { source: "thigh-width", profile: "thigh", kind: "half-circumference", ease: 6 },
  ],
  disclaimer: "Illustrative estimate only. Body ranges infer a close fit using 4 cm waist, 6 cm hip, and 6 cm thigh ease. Rise is not inferred because the garment point is not directly comparable to the shopper's body measurement. Confirm against the product's actual fit chart.",
};

const menShirtModel: StandardModel = {
  source: mensTops,
  sourceName: "Kobo Labs Research standard EU men's tops chart",
  name: "Estimated shirt fit from standard men's tops",
  category: "shirt",
  gender: "men",
  measurements: [
    { source: "chest-width", profile: "chest", kind: "half-circumference", ease: 10 },
    { source: "across-shoulder", profile: "shoulder", kind: "width", ease: 2 },
    { source: "sleeve-length", profile: "sleeve_length", kind: "length", ease: 0 },
  ],
  disclaimer: "Illustrative estimate only. Body ranges infer a regular fit using 10 cm chest and 2 cm shoulder ease. Sleeve length is compared directly. Confirm against the product's actual fit chart.",
};

const menJankerModel: StandardModel = {
  ...menShirtModel,
  name: "Estimated janker fit from standard men's tops",
  category: "janker",
  measurements: [
    { source: "chest-width", profile: "chest", kind: "half-circumference", ease: 16 },
    { source: "across-shoulder", profile: "shoulder", kind: "width", ease: 4 },
    { source: "sleeve-length", profile: "sleeve_length", kind: "length", ease: 0 },
  ],
  disclaimer: "Illustrative estimate only. Body ranges infer an outerwear fit using 16 cm chest and 4 cm shoulder ease. Sleeve length is compared directly. Confirm against the product's actual fit chart.",
};

export const WOMEN_DIRNDL_DEFAULT = buildStandardChart(womenDirndlModel);
export const MEN_LEDERHOSEN_DEFAULT = buildStandardChart(menLederhosenModel);
export const WOMEN_BLOUSE_DEFAULT = buildStandardChart(womenBlouseModel);
export const WOMEN_APRON_DEFAULT = buildStandardChart(womenApronModel);
export const MEN_SHIRT_DEFAULT = buildStandardChart(menShirtModel);
export const MEN_JANKER_DEFAULT = buildStandardChart(menJankerModel);
