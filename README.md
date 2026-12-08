# Trimlight Home Studio · WLED Edition

A WLED lighting interface for mapping roofline and landscape lights, previewing effects, and controlling multiple WLED devices.

## Studio firmware

Download [Studio firmware 16.0.1-tls6](firmware/README.md) for the Gledopto GL-C-618WL Ethernet controller or a classic ESP32 Wi-Fi controller with 4 MB flash. The firmware folder includes the OTA binaries, their SHA-256 checksums, and links to the corresponding source.

## Run locally

Use <code>docker compose up -d --build</code> and open <http://localhost:8080>. In **Wiring &amp; setup**, choose **Real WLED controller**, enter its IP address or <code>.local</code> hostname, then select **Test connection**. Review the detected output channels, LED counts, and color order. Choose the controller's 2-, 4-, or 6-channel capacity; the number of configured outputs may be lower. Use **Map property lighting** to upload elevation photos, trace roof edges or ridges, and toggle wire-only links. **Manage elevations** lets each installation add, rename, or remove house sides. Once setup is saved, the selected elevation photo and traced paths are used in the look previews; uploaded photos are shown in grayscale so the animated colors stand out. **Apply settings &amp; connect** writes changed LED counts and color order to WLED, then reconnects the app. Optional latitude and longitude values update WLED's location while leaving its configured time zone unchanged. Demo mode can save controller-capacity and output settings without contacting hardware, as well as store home photos and traces.

## Add landscape lighting

1. Configure the landscape output in WLED, including the GPIO, pixel type, and LED count. In Studio, select **Wiring & setup → Test connection** on the primary controller. Set **Lighting use** to **Landscape** on output 4 and select **Apply settings & connect**.
2. For a second device, enter a name such as **Far-side landscape** under **Wiring & setup → Add controller**. Enter the device address, test it, and save its detected outputs. Switch between profiles from the sidebar or **Wiring & setup**.
3. Under **Map property lighting**, upload a photo and choose **Trace a section → Landscape lighting**. Select the output and enter the first and last bulb on that output, counted from 1. Tap once for a single addressable fixture or trace the run in data-flow order. Mark unlit spans as **Wire only**.
4. Use **Apply color** or **Turn off** on the saved trace for live control. RGBW outputs also show **White mix %**, which adds the fixture’s white emitter to the chosen color, and **White only**, which uses the emitter at the selected brightness. For explicit white in **WLED → LED Preferences**, set **Auto-calculate white channel from RGB** to **None** or **Dual** and make sure the global override allows the same. Run **Test connection → Apply settings & connect** after changing output types in WLED.
5. Use **Section looks → Landscape sections** to give each range its own effect or **Dedicated white %** on an RGBW landscape range. Set it to 0 to use the selected library look. Save the Section look and select it in playlists or schedules. The physical fixture determines the white color temperature.

Each controller has its own photos, looks, playlists, and schedule. Existing installations use their current data as the **Primary controller** profile. Export backups per profile.

## Combine house and landscape lighting in one look

Add and test the landscape controller in **Wiring & setup**. In its **Map property lighting** view, define separate landscape ranges for the front and side of the house, with the correct output and bulb numbers. Use matching elevation photos when positioning the landscape lights for the combined preview.

Switch to the house controller profile and select **Landscape lighting** on a library look or in the Look Builder. Check each landscape section, choose the house section it should match, and select **Save with this look**. Named roof sections and configured house outputs are available as source ranges. Push the look or select it in the house controller's schedule or playlist.

On the first push or preset save, Studio adds WLED DDP network outputs on the house controller and enables live input on the selected landscape receivers. The house controller renders both sets of lights using its effects, palettes and timing. RGBW receivers use a DDP RGBW output. The house controller and local network must stay available while the scene runs. Unselected bulbs on linked receivers are black. The combined look uses the house controller's segment budget, with a maximum of 32 segments.

The preview positions landscape lights from their saved elevation traces and samples the selected house ranges to show their coordinated colors. Effect details can vary with the landscape range's shorter pixel count. Physical streaming should be verified on the installed controllers. **Stop streaming & pause scheduler** removes the managed network outputs and pauses automatic calendar preset updates. Pushing a combined look reconnects its receivers.

## Proxmox LXC

The [Proxmox installer](deploy/proxmox/README.md) runs Studio directly in an unprivileged Debian container with Nginx and systemd. It includes an in-container `update` command and a migration path from Docker.

## Persistent application data

The web container serves the UI; a separate small API container stores the app's records in SQLite at <code>/data/studio.sqlite3</code>. Docker Compose mounts <code>/data</code> from the named <code>studio-data</code> volume, outside either container image. App patterns, edits, playlists, schedules, controller connection/output setup, five elevation photos and traced sections, and named bulb-range sections are saved there and shared by clients using this server. Rebuilding or replacing the containers keeps this volume. <code>docker compose down</code> also keeps it; <code>docker compose down -v</code> removes it. Back up the Docker volume before host migrations or destructive volume cleanup.

Use **Wiring &amp; setup → Backup &amp; restore** to download a versioned JSON backup of the selected controller profile’s saved patterns, edits, playlists, schedules, named roof sections, controller connection/output setup, elevation photos, and lighting traces. Restore validates the file and replaces the selected controller profile’s records as one database transaction; the page reloads after a successful restore. This restores the app’s controller settings only and does not apply settings to a WLED device. Keep downloaded backups separately from the Docker host. The app backup does not include WLED Wi-Fi credentials or arbitrary WLED device configuration.

## Network requirements

The app opens WLED's WebSocket directly from the browser and uses the Studio API to coordinate calendar and preset writes. WLED documents its [JSON API](https://kno.wled.ge/interfaces/json-api/) and [WebSocket API](https://kno.wled.ge/interfaces/websocket/). Use the app on a trusted LAN. To publish port 8080 on a specific host interface, set `STUDIO_BIND_ADDRESS` to its LAN IP in Compose’s `.env` file. Set it to `127.0.0.1` when a local proxy provides access.

Never expose WLED's unauthenticated local API to the public internet. This app does not collect or store WLED credentials. Controllers requiring HTTP authentication are not supported by this browser client.

## Supported behavior and limits

- Real mode reads controller metadata, palettes, state, and live WebSocket updates. Push, schedule saves, and preset storage share the Studio API’s controller write lock.
- The property mapper stores roof edges, ridges, and landscape sections per photo. Landscape sections bind to explicit output bulb ranges and support wire-only gaps.
- The Controller page exposes output counts and a named roof-section manager. In the Look Builder’s **Where** tab, select one or more saved ranges for a color layer; add another layer to paint a different selection another color. Saved ranges can also partition section looks.
- Channel counts and color order can be applied to existing WLED output entries. **Controller → Power limit** sets WLED’s total or per-output current limit and verifies it after saving. The app leaves GPIO pin assignments, LED type and Wi-Fi settings to WLED.
- WLED runs the nightly on, bedtime, and off timers. The Docker API selects the date-range program in the installation’s saved time zone and updates the matching nightly or weekday preset. When programs overlap, the one that starts later wins. Use **Schedule → Calendar → Enable calendar scheduler** to pause or resume automatic calendar preset updates. The setting survives restarts, and WLED continues running its existing timers. **Save Schedule** still programs those timers. Studio firmware `16.0.1-tls5` stores presets without changing the live output and runs bedtime presets only while the lights are on. Earlier firmware can temporarily apply a preset while storing it. The scheduler checks for an existing match first and backs off on failure.
- Mixed looks use standard WLED effects as the base, with Studio shapes layered above them.
- Demo mode remains available and never sends commands to a physical controller.

## Source and licensing

The project source code is licensed under the MIT License; see [LICENSE](LICENSE). See [SECURITY_REVIEW.md](SECURITY_REVIEW.md) for review scope and deployment limits. Third-party firmware, libraries, trademarks, and other contributed assets may carry separate terms; retain and follow their included license and attribution notices.
