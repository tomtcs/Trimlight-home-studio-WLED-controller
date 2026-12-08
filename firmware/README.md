# Studio firmware downloads

**WLED 16.0.1-tls6** provides the Studio effects, preset handling, scheduling fixes, and boot diagnostics for these classic ESP32 controllers with 4 MB flash. Select the image that matches the controller's reported architecture and release.

| Controller | OTA download |
| --- | --- |
| Gledopto GL-C-618WL Ethernet | [WLED_16.0.1-tls6_ESP32_Ethernet.bin](https://raw.githubusercontent.com/tomtcs/Trimlight-home-studio-WLED-controller/main/firmware/WLED_16.0.1-tls6_ESP32_Ethernet.bin) |
| Classic ESP32 Wi-Fi, reported as `arch: esp32`, `release: ESP32`, `flash: 4` | [WLED_16.0.1-tls6_ESP32.bin](https://raw.githubusercontent.com/tomtcs/Trimlight-home-studio-WLED-controller/main/firmware/WLED_16.0.1-tls6_ESP32.bin) |

Export your WLED configuration and presets from **Config → Security & Updates**. Upload the selected `.bin` using **Manual OTA Update** on that page. After rebooting, confirm the reported version is `16.0.1-tls6`, check the LED output pins, RGB/RGBW pixel type and LED count, then re-push Studio looks and save the schedule to regenerate presets for the new effect IDs.

- [SHA-256 checksum](SHA256SUMS)
- [Build and controller verification instructions](studio-layers/README.md)

The Wi-Fi build includes AudioReactive and WLED RGBW support. Studio layer blending uses RGB colors, as in the Ethernet TLS6 build. Native WLED effects provide dedicated RGBW white control. Build validation verifies the ESP32 image checksum, validation hash, application descriptor, and size against both build-time OTA slots. Operation with the landscape controller's LED and microphone configuration requires verification on the device.

These builds modify Gledopto WLED with Studio layer effects, preset handling, and boot diagnostics. Copyright © 2016–present Christian Schwinne and individual WLED contributors. The firmware is licensed under the [EUPL v1.2 or later](WLED-LICENSE).

Both builds use the pinned [Gledopto WLED revision](https://github.com/GLEDOPTO/WLED/tree/0d4b90840b81a2bac98abcf053a2fa55659c6d45).

| Published binary | Studio source | Build validation |
| --- | --- | --- |
| ESP32 Ethernet, built November 12, 2026 (U.S. Eastern) | [TLS6 Ethernet source](https://github.com/tomtcs/Trimlight-home-studio-WLED-controller/tree/cd7cc4900fc347e6321c1e8a627398246a0136c7/firmware/studio-layers) | [Build run](https://github.com/tomtcs/Trimlight-home-studio-WLED-controller/actions/runs/43359815417) |
| ESP32 Wi-Fi, built December 8, 2026 (U.S. Eastern) | [TLS6 Wi-Fi source](https://github.com/tomtcs/Trimlight-home-studio-WLED-controller/tree/a03a59fd4b9b3cde7d86bb8df05b1dd636c43424/firmware/studio-layers) | [Build run](https://github.com/tomtcs/Trimlight-home-studio-WLED-controller/actions/runs/48161489616) |
