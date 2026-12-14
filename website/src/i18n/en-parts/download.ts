// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
export const download = {
  title: 'Download NexQ',
  lede: 'Free and open source. Pick your system, run the installer, and start your next call with it open.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '{count} installer downloads so far.',
  yourSystem: 'Your system',
  beta: 'Beta',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10 and 11, x64',
    pick: 'On the release page, pick the file that ends in <code>x64-setup.exe</code>. It is a per-user installer, so no admin rights are needed.',
    smartscreen: 'Windows may show a SmartScreen warning, because the installer is not code-signed yet. Choose <strong>More info</strong>, then <strong>Run anyway</strong>.',
    button: 'Download for Windows',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'Apple Silicon. Intel Macs are not supported yet.',
    pick: 'On the release page, pick the file that ends in <code>.dmg</code>.',
    gatekeeper: 'The beta is not notarized, so Gatekeeper blocks the first launch. After you drag NexQ into Applications, clear the quarantine flag once:',
    microphone: 'Allow microphone access when macOS asks.',
    button: 'Download for Mac',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 or newer).',
    pick: 'On the release page, pick the <code>.AppImage</code>, the <code>.deb</code> (Debian, Ubuntu) or the <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'For the AppImage, make it executable and start it:',
    appimageUpdates: 'Only the AppImage updates itself. A .deb or .rpm updates when you install the newer package.',
    needs: 'NexQ needs PipeWire for the other side of the call and a keyring (GNOME Keyring or KWallet) for your API keys. Meeting detection and Hide from screen share are not on Linux yet.',
    button: 'Download for Linux',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: 'Your installer shows this wave.',
  waveNote: 'It fills as NexQ installs, and the update dialog draws the same one.',
  otherBuilds: 'Other builds and checksums',
  buildFromSource: 'Build from source',
};
