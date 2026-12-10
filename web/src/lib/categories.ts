// Job categories: the ten verticals shown on the landing page.
export const CATEGORIES = [
  "Freelance Dev",
  "UI/UX Design",
  "Smart Audits",
  "Agencies",
  "AI & Data Ops",
  "Construction",
  "Supply Chain",
  "Creator Studios",
  "Legal & Advisory",
  "Global B2B",
] as const;
export type Category = (typeof CATEGORIES)[number];
