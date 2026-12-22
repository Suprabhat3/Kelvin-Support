// Only these reviewed snapshots can appear in the workspace. Never select
// the latest import or let a browser choose the source.
export const demoVersion = "781051d855d9d664e990b0d65d84d1c72e043859ce4059b3a3908e0af4ea02aa";
export const clientVersion = "4ce813356bda29bce8187cd764f2aa40e42209c1b5b63e44c99adcf371ee65d8";

export function localClient(env: Record<string, string | undefined>) {
  return env.KELVIN_LOCAL_CLIENT === "1" && env.NODE_ENV !== "production" &&
    !env.VERCEL && !env.VERCEL_ENV && env.DATABASE_URL === "file:./data/kelvin.db";
}
