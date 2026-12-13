import type { Command, Snapshot } from "./types";

export interface Backend {
  snapshot(): Promise<Snapshot>;
  mutate(command: Command): Promise<Snapshot>;
}

/** Present only inside the Tauri webview. */
export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let chosen: Backend | null = null;

/**
 * Inside the app the Rust core answers. Alone in a browser the fixture does,
 * so a screen can be measured against the reference captures without a build.
 */
export async function backend(): Promise<Backend> {
  if (chosen) return chosen;
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    chosen = {
      snapshot: () => invoke<Snapshot>("snapshot"),
      mutate: (command: Command) => invoke<Snapshot>("mutate", { command }),
    };
  } else {
    const { fixtureBackend } = await import("./fixture");
    chosen = fixtureBackend();
  }
  return chosen;
}
