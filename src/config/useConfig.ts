import { useEffect, useMemo, useRef, useState } from "react";
import general from "../../fixtures/config.yml?raw";
import prompts from "../../fixtures/prompt-config.yml?raw";
import { record, useHistory } from "../history";
import { editYaml, readYaml, type Edit, type YamlFile } from "./document";
import { inspectConfig } from "./validation";
import { storageKey } from "./files";

const defaults = {
  "config.yml": readYaml(general, "config.yml"),
  "prompt-config.yml": readYaml(prompts, "prompt-config.yml"),
};

function useFile(file: keyof typeof defaults, report: (text: string, error?: boolean) => void) {
  const key = storageKey(file);
  const [saved, save] = useState(true);
  const { current, update, controls } = useHistory(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored) return readYaml(stored, file);
    } catch {
      // Storage may be blocked, or contain a file from a newer version.
    }
    return defaults[file];
  });
  // Switching tabs or opening a link must never overwrite a different tab's work.
  const last = useRef(current);
  useEffect(() => {
    if (last.current === current) return;
    last.current = current;
    try {
      localStorage.setItem(key, current.source);
      save(true);
    } catch {
      save(false);
    }
  }, [current, key]);
  const config = useMemo(() => inspectConfig(current, defaults[file]), [current, file]);
  function replace(next: YamlFile, group?: string) {
    if (next.file !== file || next.source === current.source) return;
    update((history) => record(history, next, group));
  }
  function edit(patch: Edit) {
    try {
      const typing = document.activeElement?.matches("input,textarea") && patch.kind === "set";
      replace(editYaml(current, patch), typing ? JSON.stringify(patch.path) : undefined);
    } catch (error) {
      report(error instanceof Error ? error.message : "Could not edit this setting.", true);
    }
  }
  return { config, edit, replace, saved, ...controls };
}

export function useConfig(report: (text: string, error?: boolean) => void) {
  return {
    "config.yml": useFile("config.yml", report),
    "prompt-config.yml": useFile("prompt-config.yml", report),
  };
}
export type ConfigFiles = ReturnType<typeof useConfig>;
export type ConfigWorkspace = ConfigFiles[keyof ConfigFiles];
