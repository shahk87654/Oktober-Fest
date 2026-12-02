"use client";

import { ArrowRight, Check, Ruler, ScanLine, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { WOMEN_DIRNDL_DEFAULT } from "@/lib/default-size-charts";
import { FitFeedbackSurvey } from "./size-advisor/fit-feedback-survey";

const FitAvatar3D = dynamic(
  () => import("./size-advisor/fit-avatar-3d").then((module) => module.FitAvatar3D),
  { ssr: false, loading: () => <div className="fit-avatar-loading"><span>Building fit model...</span></div> },
);

const SizeAdvisorDrawer = dynamic(
  () => import("./size-advisor/size-advisor-drawer").then((module) => module.SizeAdvisorDrawer),
  { loading: () => null },
);

export function SizeAdvisorDemo() {
  const [open, setOpen] = useState(false);
  const [selectedSize, setSelectedSize] = useState("");
  return (
    <main className="size-advisor-demo">
      <div className="size-advisor-demo-grid">
        <div className="size-advisor-demo-copy">
          <div className="size-demo-status"><span /> FIT SYSTEM / 01</div>
          <span className="eyebrow">PERSONALIZED GARMENT FIT</span>
          <h1>Made to fit<br /><em>you perfectly.</em></h1>
          <p className="size-demo-lede">Discover the size that feels right with a tailored recommendation based on your proportions and preferred fit.</p>

          <button type="button" className="size-demo-primary" onClick={() => setOpen(true)}>
            <Ruler size={17} />
            Find my size
            <ArrowRight size={17} />
          </button>

          <div className="size-demo-proof">
            <span><Check size={13} /> 2–3 minute setup</span>
            <span><ShieldCheck size={13} /> Privacy-first</span>
          </div>

          {selectedSize && <p className="size-demo-selected" role="status">Recommended size applied: <strong>{selectedSize}</strong></p>}
          {selectedSize && <FitFeedbackSurvey product="Demo dirndl" size={selectedSize} />}
        </div>

        <div className="size-demo-stage">
          <div className="size-demo-stage-header">
            <span><i /> LIVE 3D MODEL</span>
            <span>ADAPTIVE FIT / 360°</span>
          </div>
          <div className="size-demo-model">
            <FitAvatar3D gender="women" activeMeasurement="bust" fitPreference="regular" />
          </div>
          <div className="size-demo-stage-footer">
            <div>
              <ScanLine size={16} />
              <span><small>PROFILE</small><strong>Body proportions</strong></span>
            </div>
            <div>
              <Ruler size={16} />
              <span><small>METHOD</small><strong>Exact measurement</strong></span>
            </div>
            <div>
              <ShieldCheck size={16} />
              <span><small>DATA</small><strong>Stored on device</strong></span>
            </div>
          </div>
        </div>
      </div>
      {open && (
        <SizeAdvisorDrawer
          open={open}
          onClose={() => setOpen(false)}
          productTitle="Alpine embroidered dirndl"
          productType="Dirndl"
          sizeChartValue={JSON.stringify(WOMEN_DIRNDL_DEFAULT)}
          availableSizes={WOMEN_DIRNDL_DEFAULT.sizes.map((row) => row.eu ?? row.size)}
          onSelectSize={setSelectedSize}
        />
      )}
    </main>
  );
}
