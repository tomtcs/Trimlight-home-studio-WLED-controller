# Studio Layers for Gledopto WLED 16.0.1

The firmware supports the Gledopto GL-C-618WL through the `esp32_eth` build and classic ESP32 Wi-Fi controllers with 4 MB flash through `esp32dev`. Both builds add the same six Studio effects, preset handling, scheduling fixes, and boot diagnostics. The controller identifies the build as `16.0.1-tls6`.

## Build

The **Build Studio firmware** GitHub Actions workflow uses the pinned Gledopto source and packages the OTA binary, its SHA-256 checksum, the ESP32 image inspection, and the corresponding source and license. For a local build, install Git, Python, Node.js and PlatformIO, then run these commands from the Studio repository root with a fresh `wled` checkout.

```sh
git clone https://github.com/GLEDOPTO/WLED.git wled
git -C wled checkout 0d4b90840b81a2bac98abcf053a2fa55659c6d45
git -C wled submodule update --init --recursive
python3 firmware/studio-layers/prepare.py wled
cd wled
npm ci
pio run -e gledopto_elite_tls
```

For a classic ESP32 Wi-Fi controller, use `pio run -e esp32_wifi_tls` in the final step.

| Controller | PlatformIO environment | OTA image |
| --- | --- | --- |
| Gledopto GL-C-618WL Ethernet | `gledopto_elite_tls` | `.pio/build/gledopto_elite_tls/firmware.bin` |
| Classic ESP32 Wi-Fi, 4 MB flash | `esp32_wifi_tls` | `.pio/build/esp32_wifi_tls/firmware.bin` |

The Wi-Fi build inherits the standard ESP32 DIO flash settings and includes AudioReactive and RGBW bus support. Saved WLED settings determine the output GPIOs, pixel type, LED count, and microphone configuration. Studio layer blending uses RGB colors, as in the Ethernet TLS6 build. Native WLED effects provide dedicated RGBW white control.

Before upgrading, export WLED configuration and presets and save a Studio backup. After upgrading, confirm that WLED reports `16.0.1-tls6` and lists the six Studio effects. `/json/info` includes `studioBoot` with the last reset reason, current app slot and next OTA slot capacity. Re-push Studio looks and re-save the schedule to regenerate WLED presets with the effect IDs for this firmware. Presets created directly in WLED on older firmware may need to be recreated if their effect IDs changed.

## Controller verification

Verify the configured LED outputs, time zone, NTP, and latitude and longitude. Confirm that a layered look renders, survives a preset reload, and starts on the correct weekday at sunset. In WLED 16, sunset timers use hour `254` and sunrise timers use hour `255`.
