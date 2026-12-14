# Changelog

## v0.1.13

- Align and center the GitHub link with the other update controls on mobile. No launcher changes.

## v0.1.12

- On iPhone, tap Side chat to reopen a saved side chat; use the plus button in the picker to start a new one.
- Keep usage and reset times visible above the sidebar in portrait.
- Let the launcher pause dictation when OpenResearch closes and resume when it reopens.
- Use the optional `--tailscale` launcher flag to share one private add-on instance and HTTPS link across Mac and iPhone.
- Existing installs need to use the new launcher once to get the lifecycle and Tailscale changes.

## v0.1.11

- Discover updates through the public GitHub Releases page when the GitHub API is blocked or rate limited. Downloads still require a valid signature and checksum.
- Show both error statuses when neither endpoint is reachable.

## v0.1.10

- Separate the GitHub release link from downloading and verifying an update.
- Restart the add-on from Settings once an update is verified, after active dictation finishes. Keep the previous version if the update fails to launch.
- Run the new launcher once to enable the in-page restart on an existing setup.

## v0.1.9

- Add a microphone to each side-chat composer, alongside the mic in the main chat.
- Insert dictation only into the originating draft, with a copyable transcript if that chat closes or changes during the request.

## v0.1.8

- Restore the Dictation settings card and composer controls after a UI initialization regression in v0.1.7.

## v0.1.7

- Show the microphone reported by the browser after capture starts and allow users to disable echo cancellation per browser.

- Synchronize update preferences across browsers connected to the same installation. Automatic install turns daily checks on; turning daily checks off also turns automatic installs off.

## v0.1.6

- Use the navy triangle on the browser sidebar’s OpenResearch menu, without changing the installed desktop app.

## v0.1.5

- The optional login supervisor waits for OpenResearch and restarts the add-on if it stops.
- Select a microphone per browser, without recording from settings.
- Group automatic-check and installation options in a distinct Updates section.

## v0.1.4

- Put the installed version next to the Dictation add-on title and match the native Integrations heading and description spacing.

## v0.1.3

- Optional signed add-on updates, installed on the next add-on start rather than during use.
- Optional macOS login scripts independent of update preferences.
- Show the selected model and whether it is warm, loading, unloaded, or transcribing.

- Keep only the recording controls in the composer. Setup, warm mode, version, timings, and update checks are in Dictation add-on under Settings → Integrations.

## v0.1.2

- Add dictation controls and the add-on update checker to Settings → Integrations. The sliders next to the chat mic remain available.

## v0.1.1

- Use the custom navy OpenResearch icon in browser tabs as well as on iPhone Home Screen shortcuts.

## v0.1.0

- In-app **Check for updates** and optional daily checks with links to GitHub Releases. No automatic installation.
- Local dictation for OpenResearch’s browser composer, with insertion at the cursor and separate finish/discard controls.
- Optional two-minute or continuous warm mode, and a last-dictation timing breakdown.
- A navy OpenResearch-derived Home Screen icon and instructions for optional owner-restricted private HTTPS.
- Apple Silicon release ZIP with a setup and start script. No OpenResearch binary, model weights, recordings, local configuration or secrets are included.

Early preview. The wrapper depends on the current OpenResearch browser composer. The warm worker is built for macOS 14+ and was tested on macOS 27.2.1 with OpenResearch 0.2.32, not on every earlier macOS release. The ZIP is not a signed/notarized macOS app installer. It checks the official Handy download’s signature. If macOS prevents the optional warm worker from starting, leave warm mode off and use regular dictation; do not disable macOS protections.
