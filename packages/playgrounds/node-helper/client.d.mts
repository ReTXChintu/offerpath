/** Types for client.mjs (plain JS, shipped as it is to the desktop). */
export declare const HELPER: string;
export interface HelperClient {
  info: { node: string; pid: number };
  child: { pid: number; exitCode: number | null };
  stderr(): string;
  run(job: Record<string, unknown>): Promise<{
    passed: boolean;
    stopped?: boolean;
    checks: { id: string; label: string; ok: boolean; message?: string; info?: string }[];
    output: unknown[];
    ms: number;
  }>;
  ping(): Promise<{ running: number }>;
  stop(graceMs?: number): Promise<void>;
}
export declare function startHelper(options?: {
  node?: string;
  roots?: string[];
  env?: Record<string, string | undefined>;
}): Promise<HelperClient>;
