export const filenames = ["config.yml", "prompt-config.yml"] as const;
export type Filename = (typeof filenames)[number];

export const storageKey = (file: Filename) => "cmdp.studio.v1." + file;

export function hasStoredConfig() {
  try {
    return filenames.some((file) => localStorage.getItem(storageKey(file)) !== null);
  } catch {
    return false;
  }
}
