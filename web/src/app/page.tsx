"use client";

import React, { useCallback } from "react";
import { useRouter } from "next/navigation";
import { FloatingGetStartedButton } from "@/components/landing/FloatingGetStartedButton";
import { LandingFaqSection } from "@/components/landing/LandingFaqSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingHero } from "@/components/landing/LandingHero";
import { ResolutionPillarsSection } from "@/components/landing/ResolutionPillarsSection";
import { ScrollableSplitShowcase } from "@/components/landing/ScrollableSplitShowcase";
import { SecurityRailSection } from "@/components/landing/SecurityRailSection";
import type { AccordRole } from "@/components/landing/types";
import { UseCasesWheelSection } from "@/components/landing/UseCasesWheelSection";
import { WhyAevumGridSection } from "@/components/landing/WhyAevumGridSection";

export default function HomePage() {
  const router = useRouter();

  // Wallet is identity: every "get started" CTA goes straight to the builder.
  const handleGetStarted = useCallback(
    (_role?: AccordRole, _initialQuery?: string) => {
      router.push("/onboarding");
    },
    [router]
  );

  return (
    <div className="accord-landing">
      <LandingHeader onGetStarted={() => handleGetStarted()} />
      <FloatingGetStartedButton onGetStarted={() => handleGetStarted()} />

      <main className="accord-main">
        <LandingHero />
        <ScrollableSplitShowcase
          onGetStarted={(role) => handleGetStarted(role)}
        />
        <UseCasesWheelSection
          onGetStarted={(role, query) => handleGetStarted(role, query)}
        />
        <ResolutionPillarsSection />
        <WhyAevumGridSection />
        <SecurityRailSection />
        <LandingFaqSection />
      </main>

      <LandingFooter
        onGetStarted={(role, query) => handleGetStarted(role, query)}
      />
    </div>
  );
}
