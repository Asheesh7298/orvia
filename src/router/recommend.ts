import type { ProviderId } from "../providers/adapter.ts";
import type { Sample } from "../storage/routing.ts";

export const minimumRuns = 10;

type Recommendation = {
  id?: ProviderId;
  reason: string;
};

function perFix(total: number | null, passed: number) {
  return total === null || !passed ? "unknown" : String(Math.round(total / passed));
}

export function describeSample(sample: Sample) {
  const { id, runs, passed, attempts, tokens, elapsedMs } = sample;
  return `${id}: ${passed}/${runs} verified, ${passed ? (attempts / passed).toFixed(2) : "unknown"} attempts/fix, ` +
    `tokens/fix ${perFix(tokens, passed)}, ms/fix ${perFix(elapsedMs, passed)}`;
}

// Only break an exact reliability tie with efficiency. Comparing ratios by
// cross multiplication avoids rounding at the decision boundary.
function advantage(a: Sample, b: Sample) {
  const lead = a.passed * b.runs - b.passed * a.runs;
  if (lead !== 0) return 5 * lead >= a.runs * b.runs ? "higher verified rate" : null;
  if (!a.passed) return null;

  const workA = a.attempts * b.passed;
  const workB = b.attempts * a.passed;
  if (workA !== workB) return 5 * workA <= 4 * workB ? "fewer attempts per fix" : null;
  if (a.tokens === null || b.tokens === null || b.tokens === 0) return null;
  return 5 * a.tokens * b.passed <= 4 * b.tokens * a.passed ? "fewer reported tokens per fix" : null;
}

export function recommend(samples: Sample[] | null): Recommendation {
  if (!samples) return { reason: "history unavailable" };
  if (samples.length < 2) return { reason: "need two eligible providers" };
  if (samples.some(s => s.runs < minimumRuns)) {
    return { reason: `need ${minimumRuns} comparable runs per eligible provider` };
  }
  for (const candidate of samples) {
    const reasons = samples.filter(other => other.id !== candidate.id)
      .map(other => advantage(candidate, other));
    if (reasons.length && reasons.every(Boolean)) {
      return { id: candidate.id, reason: [...new Set(reasons)].join(" and ") };
    }
  }
  return { reason: "no clear advantage" };
}
