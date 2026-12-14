# Optional: private Safari HTTPS link

This is for a personal tailnet, on a Mac you control. Use **Serve**, never **Funnel**. The add-on checks both the exact HTTPS hostname and your Tailscale login before it forwards anything, including chat requests. Keep the loopback listener private: do not forward its backend port over SSH, a public proxy, Funnel, or a shared local host. The Tailscale identity header is trusted only from the local Serve proxy.

1. Verify local dictation first. Make sure your Mac and phone are signed in to the same Tailscale account.
2. In the extracted folder, set the following variables to your Mac’s own Tailscale DNS name and your exact Tailscale account email. Confirm ports 8444 and 4794 are free or choose separate free ports (keep the values consistent).
3. Start the guarded backend, then enable the HTTPS proxy in a second Terminal. The bundled installer does not run these commands for you.

In the first Terminal:

```bash
export OR_HOST="your-mac.your-tailnet.ts.net:8444"
export OR_OWNER="you@example.com"
umask 077
mkdir -p .local
node -e 'const fs=require("node:fs"); if(!process.env.OR_HOST||!process.env.OR_OWNER)process.exit(2); fs.writeFileSync(".local/tailscale-owner.json",JSON.stringify({authority:process.env.OR_HOST,owner:process.env.OR_OWNER}),{mode:0o600});'
OR_PREVIEW_PORT=4794 OR_PREVIEW_TAILSCALE_CONFIG="$PWD/.local/tailscale-owner.json" node supervise.mjs
```

In another Terminal:

```bash
# On Macs where tailscale is not in PATH, use:
# /Applications/Tailscale.app/Contents/MacOS/Tailscale instead of tailscale
tailscale serve --bg --https=8444 http://127.0.0.1:4794
tailscale serve status
```

Check that it says **tailnet only**, then open the HTTPS address it prints in Safari on your phone. If asked, allow the browser mic for that site. If you add it to your Home Screen, the add-on supplies its icon. The Mac and OpenResearch must stay running. To remove just this route, run `tailscale serve --https=8444 off` and stop the add-on with Ctrl+C.

See [Tailscale’s Serve documentation](https://tailscale.com/docs/features/tailscale-serve) for prerequisites, access controls, and identity headers. Never ignore invalid Host/Origin errors or remove the owner check to make a remote route work.

## Use one launcher and one address

Once the private Serve route and owner configuration are in place, stop any older add-on launchers and run `bash "Start Dictation.command" --tailscale`. Use the HTTPS address printed in Terminal on both the Mac and iPhone. Only one add-on runs, with one model worker and one installed update state. Leave Terminal open; Ctrl+C stops the add-on for both devices. Omit `--tailscale` if you want to run locally without Tailscale.
