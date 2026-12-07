// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync("src-tauri/tauri.linux.conf.json", "utf8")) as {
  bundle: { linux: { deb: { depends: string[] }; rpm: { depends: string[] } } };
};

// nexq links libssl.so.3 and libcrypto.so.3 (native-tls, through reqwest and tokio-tungstenite). The
// bundler does not add them, and nothing else pulls them in once a distribution moves on: Fedora 45 ships
// OpenSSL 4, so without these the .rpm installed and then failed to start (#220).
describe("Linux packages", () => {
  it("the .rpm requires OpenSSL 3 by soname, whichever package provides it", () => {
    // openssl-libs (Fedora 43), openssl3-libs (Fedora 45), libopenssl3 (openSUSE)
    expect(config.bundle.linux.rpm.depends).toEqual(expect.arrayContaining(["libssl.so.3()(64bit)", "libcrypto.so.3()(64bit)"]));
  });

  it("the .deb depends on OpenSSL 3 under its current and its older name", () => {
    expect(config.bundle.linux.deb.depends).toContain("libssl3t64 | libssl3");
  });
});
