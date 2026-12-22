export const PLANS = {
  basic: { id: "basic", name: "Basic", pricePaise: 14900, maxDevices: 1, maxStreams: 1, quality: "720p" },
  standard: { id: "standard", name: "Standard", pricePaise: 29900, maxDevices: 3, maxStreams: 2, quality: "1080p" },
  premium: { id: "premium", name: "Premium", pricePaise: 49900, maxDevices: 5, maxStreams: 4, quality: "4K" },
} as const;
export type PlanId = keyof typeof PLANS;
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
export const PERIOD_DAYS = 30;
