# Installer signing

The tag workflow can sign the Windows and macOS installers once maintainer credentials are configured. The existing Tauri updater key continues to sign update payloads. [Tauri updater signing](https://v2.tauri.app/plugin/updater/)

## Windows

For the workflow's SignTool configuration, add `WINDOWS_CERTIFICATE` containing a base64-encoded PFX with an exportable code-signing private key, and add `WINDOWS_CERTIFICATE_PASSWORD`. The runner imports the PFX into the current user's certificate store before the Tauri build and uses SHA-256 signing with a timestamp. For keys held in a hardware token or cloud signing service, set up the provider's Tauri signing command. [Windows code signing](https://v2.tauri.app/distribute/sign/windows/)

After downloading both installers from the draft release, verify each with `signtool verify /pa /v` before publication.

## macOS

Add a base64-encoded Developer ID Application certificate with its private key in `APPLE_CERTIFICATE` and the P12 password in `APPLE_CERTIFICATE_PASSWORD`. Set `APPLE_SIGNING_IDENTITY` if the runner needs an explicit identity. The tag workflow uses `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password), and `APPLE_TEAM_ID` for notarization. [macOS code signing and notarization](https://v2.tauri.app/distribute/sign/macos/)

After downloading and mounting each DMG from the draft release, validate the stapled ticket with `xcrun stapler validate` and assess the contained app with `spctl --assess --type execute` before publication.
