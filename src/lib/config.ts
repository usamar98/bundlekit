function upperBound(value: string | undefined, fallback: number, ceiling: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, ceiling) : fallback;
}

export const settings = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100",
  bundleEnabled: process.env.ENABLE_BUNDLE_MODE === "true",
  support: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
  briefDaily: upperBound(process.env.BRIEFS_PER_DAY, 3, 12),
  previewDaily: upperBound(process.env.FREE_PREVIEWS_PER_DAY, 2, 8),
  regenProject: upperBound(process.env.REGENERATIONS_PER_PROJECT, 8, 30),
  tokens: upperBound(process.env.OPENAI_MAX_OUTPUT_TOKENS, 6000, 16_000),
  workerPoll: upperBound(process.env.WORKER_POLL_MS, 1400, 60_000),
};

export function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be configured.`);
  return value;
}
