import { useCallback, useEffect, useState } from "react";
import type { MemorySettings } from "../lib/types";
import { getMemorySettings, setMemorySettings } from "../lib/ipc";
import { onMemorySettingsChanged } from "../lib/events";
import type { ModelValue } from "../models/ModelField";
import i18n from "../i18n";

const AUTOMATIC: ModelValue = { provider: null, model: null, effort: null };
const asValue = (s: Partial<MemorySettings> | null | undefined): ModelValue =>
  s && typeof s === "object" ? { provider: s.provider ?? null, model: s.model ?? null, effort: s.effort ?? null } : AUTOMATIC;

/** Which AI proposes memory. Follows the other window; a failure is said, not hidden. */
export function useMemoryModel(): {
  value: ModelValue;
  change: (v: ModelValue) => Promise<void>;
  error: string | null;
  /** The saved choice has been read: until then `value` is only the default. */
  loaded: boolean;
} {
  const [value, setValue] = useState<ModelValue>(AUTOMATIC);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    let off: (() => void) | undefined;
    getMemorySettings()
      .then((s) => {
        if (gone) return;
        setValue(asValue(s));
        setLoaded(true);
      })
      .catch(() => !gone && setError(i18n.t("context:memory.model.readFailed")));
    onMemorySettingsChanged((s) => {
      setValue(asValue(s));
      setLoaded(true);
    })
      .then((u) => (gone ? u() : (off = u)))
      .catch(() => {});
    return () => {
      gone = true;
      off?.();
    };
  }, []);

  const change = useCallback(async (v: ModelValue) => {
    const before = value;
    setValue(v);
    setError(null);
    try {
      setValue(asValue(await setMemorySettings({ provider: v.provider, model: v.model, effort: v.effort })));
    } catch {
      setValue(before);
      setError(i18n.t("context:memory.model.saveFailed"));
    }
  }, [value]);

  return { value, change, error, loaded };
}
