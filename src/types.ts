export type Task = { description: string };

export type Provider = {
  run(task: Task): Promise<Attempt>;
};

export type Usage = { input: number | null; output: number | null };

export type Attempt = {
  provider: string;
  mode: "simulated" | "live";
  patch: string;
  usage?: Usage;
};

export type VerificationResult = "not_run" | "passed" | "failed" | "unavailable";
