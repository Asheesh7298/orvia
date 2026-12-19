export type Task = { description: string };

export type Provider = {
  run(task: Task): Promise<Attempt>;
};

export type Attempt = {
  provider: string;
  mode: "simulated" | "live";
  patch: string;
};

export type VerificationResult = "not_run" | "passed" | "failed" | "unavailable";
