import { useT } from "../i18n";
import { isLinuxPlatform, isMacPlatform } from "./shortcutLabel";

export type SecretStorePlatform = "windows" | "mac" | "linux";

/** Where this PC keeps secrets: the Windows Credential Manager, the macOS Keychain or the Linux Secret Service. */
export function secretStorePlatform(mac = isMacPlatform(), linux = isLinuxPlatform()): SecretStorePlatform {
  return mac ? "mac" : linux ? "linux" : "windows";
}

/**
 * The name of this PC's secret store, as a phrase for a sentence. `store` reads "in the Windows
 * Credential Manager" (or the Keychain, or the keyring), `storeFrom` reads "from ...". Pass both
 * to `t()`: texts use `{{store}}` and `{{storeFrom}}`. The words around each name belong to the
 * phrase, so every language can put them in the right case.
 */
export function useSecretStore(): { store: string; storeFrom: string } {
  const t = useT("common");
  const platform = secretStorePlatform();
  return { store: t(`secretStore.in.${platform}`), storeFrom: t(`secretStore.from.${platform}`) };
}
