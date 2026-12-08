import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server
from test_scheduler import Request, Wled


class SceneDevice(Wled):
    def __init__(self, counts, pins, rgbw=False):
        super().__init__()
        start = 0
        self.config["hw"]["led"]["ins"] = []
        for count, pin in zip(counts, pins):
            self.config["hw"]["led"]["ins"].append({"type": 30 if rgbw else 22, "pin": [pin], "len": count, "start": start, "order": 0, "rgbwm": 0})
            start += count
        self.config["hw"]["led"]["total"] = start

    def __call__(self, base, path, body=None):
        if path == "/json/cfg" and body is not None:
            self.calls.append((path, copy.deepcopy(body)))

            def merge(destination, incoming):
                for key, value in incoming.items():
                    if isinstance(value, dict):
                        merge(destination.setdefault(key, {}), value)
                    else:
                        destination[key] = copy.deepcopy(value)

            merge(self.config, body)
            # TLS6 BusNetwork inherits Bus::getColorOrder(), which always returns
            # COL_ORDER_RGB (1), regardless of the order supplied in the write.
            for bus in self.config["hw"]["led"]["ins"]:
                if bus.get("type") in (80, 88):
                    bus["order"] = 1
            return {"success": True}
        return super().__call__(base, path, body)


class SceneTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.multiple(server, DB_PATH=str(Path(directory) / "studio.sqlite"), SCHEDULERS={}))
        self.source = SceneDevice((326, 271, 127), (2, 4, 12))
        self.target = SceneDevice((17,), (16,), rgbw=True)
        settings = {**server.DEFAULT_SETTINGS, "mode": "wled", "host": "10.1.50.250", "channelCount": 4,
                    "outputs": [{"leds": count} for count in (326, 271, 127)]}
        remote = {**settings, "host": "10.1.50.249", "outputs": [{"leds": 17}], "houseViews": {
            "front": {"lines": [{"id": "front", "name": "Front landscape", "kind": "landscape", "output": 1,
                                  "first": 1, "last": 8, "points": [[10, 80], [90, 80]]}]},
            "left": {"lines": [{"id": "left", "name": "Side landscape", "kind": "landscape", "output": 1,
                                 "first": 9, "last": 17, "points": [[10, 85], [90, 85]]}]}}}
        with server.database() as conn:
            server.write_state(conn, "controllers", {"landscape": "Landscape"})
            server.write_state(conn, "settings", settings)
            server.write_state(conn, server.controller_key("landscape", "settings"), remote)
        self.body = {"on": True, "bri": 150, "transition": 20, "seg": [
            {"id": 0, "start": 0, "stop": 326, "fx": 0, "col": [[255, 0, 0]]},
            {"id": 1, "start": 326, "stop": 724, "fx": 8, "sx": 60, "col": [[0, 0, 255]]}],
            "_scene": [
                {"section": "landscape:front:front", "sourceStart": 0, "sourceStop": 326},
                {"section": "landscape:left:left", "sourceStart": 326, "sourceStop": 724}]}
        self.enterContext(patch.object(server, "wled_json", self.device))
        self.enterContext(patch.object(server.time, "sleep"))

    def device(self, base, path, body=None):
        return {"http://10.1.50.250": self.source, "http://10.1.50.249": self.target}[base](base, path, body)

    def test_combined_push_renders_both_sides_on_one_clock_and_streams_rgbw(self):
        physical = copy.deepcopy(self.source.config["hw"]["led"]["ins"])
        remote_buses = copy.deepcopy(self.target.config["hw"]["led"]["ins"])
        status, result = Request("/api/controller/push", self.body).post()
        self.assertEqual(status, 200, result)
        self.assertEqual(self.source.config["hw"]["led"]["ins"][:3], physical)
        network = self.source.config["hw"]["led"]["ins"][3]
        self.assertEqual(network["order"], 1)
        self.assertEqual((network["type"], network["pin"], network["start"], network["len"]), (88, [10, 1, 50, 249], 724, 17))
        self.assertEqual(self.target.config["hw"]["led"]["ins"], remote_buses)
        by_name = {segment.get("n"): segment for segment in result["expected"]}
        self.assertEqual((by_name["Front landscape"]["start"], by_name["Front landscape"]["stop"]), (724, 732))
        self.assertEqual(by_name["Front landscape"]["col"], [[255, 0, 0]])
        self.assertEqual((by_name["Side landscape"]["start"], by_name["Side landscape"]["stop"]), (732, 741))
        self.assertEqual(by_name["Side landscape"]["fx"], 8)
        self.assertEqual(by_name["Side landscape"]["sx"], 60)
        self.assertEqual(self.source.presets["3"]["seg"], result["expected"] + [{"id": i, "stop": 0} for i in range(len(result["expected"]), 32)])
        self.assertFalse(any(path == "/json/state" for path, _ in self.target.writes))
        before = len([body for path, body in self.source.writes if path == "/json/cfg" and "ins" in body.get("hw", {}).get("led", {})])
        self.assertEqual(Request("/api/controller/push", self.body).post()[0], 200)
        after = len([body for path, body in self.source.writes if path == "/json/cfg" and "ins" in body.get("hw", {}).get("led", {})])
        self.assertEqual(before, after)

    def test_rgb_receiver_uses_wled_network_color_order_and_retries_without_rewriting(self):
        self.target = SceneDevice((17,), (16,))
        for _ in range(2):
            status, result = Request("/api/controller/push", self.body).post()
            self.assertEqual(status, 200, result)
        writes = [body for path, body in self.source.writes
                  if path == "/json/cfg" and "ins" in body.get("hw", {}).get("led", {})]
        self.assertEqual(len(writes), 1)
        network = writes[0]["hw"]["led"]["ins"][-1]
        self.assertEqual((network["type"], network["order"]), (80, 1))

    def test_retry_accepts_output_left_by_the_previously_failed_verification(self):
        # The original request sent order=0. WLED retained the output as RGB=1,
        # while Studio retained its intended topology for retry recovery.
        network = {"type": 88, "pin": [10, 1, 50, 249], "start": 724, "len": 17}
        self.source.config["hw"]["led"]["ins"].append({**network, "order": 1, "rgbwm": 0})
        self.source.config["hw"]["led"]["total"] = 741
        with server.database() as conn:
            server.write_state(conn, "scene_outputs", {"landscape": network})
        status, result = Request("/api/controller/push", self.body).post()
        self.assertEqual(status, 200, result)
        self.assertFalse(any(path == "/json/cfg" for path, _ in self.source.writes))

    def test_a_dropped_network_output_still_fails_verification(self):
        def reject_network(base, path, body=None):
            response = self.device(base, path, body)
            if base.endswith(".250") and path == "/json/cfg" and body is not None:
                self.source.config["hw"]["led"]["ins"] = self.source.config["hw"]["led"]["ins"][:3]
            return response
        with patch.object(server, "wled_json", side_effect=reject_network):
            status, result = Request("/api/controller/push", self.body).post()
        self.assertEqual(status, 400)
        self.assertIn("did not retain", result["error"])
        self.assertFalse(any(path == "/json/state" for path, _ in self.source.writes))

    def test_schedule_and_weekday_presets_store_the_combined_scene(self):
        schedule = {"onMode": "sunset", "eveLook": "flag", "default": {"look": "flag", "body": self.body}}
        timers = [{"en": 1, "hour": 254, "min": 0, "macro": 240, "dow": 127}]
        status, result = Request("/api/schedule/save", {"presets": [{"slot": 244, "body": self.body}],
            "schedule": schedule, "expectedSchedule": None, "timers": timers}).post()
        self.assertEqual(status, 200, result)
        for slot in ("240", "244"):
            self.assertTrue(any(segment.get("stop") == 741 for segment in self.source.presets[slot]["seg"]))
            self.assertNotIn("_scene", self.source.presets[slot])
        self.assertEqual(self.source.config["timers"]["ins"], timers)
        self.assertFalse(self.target.config["timers"]["ins"])

    def test_unselected_landscape_is_black_and_brightness_only_commands_keep_the_scene(self):
        server.scene_body("primary", self.body)
        normal = server.scene_body("primary", {**self.body, "_scene": []})
        active = [segment for segment in normal["seg"] if segment.get("stop", 0) > segment.get("start", 0)]
        self.assertEqual(len(active), 3)
        self.assertEqual(active[-1]["col"], [[0, 0, 0]] * 3)
        dim = {"ifon": True, "bri": 10}
        self.assertEqual(server.scene_body("primary", dim), dim)

    def test_stale_overlapping_and_out_of_bounds_bindings_fail_before_hardware_writes(self):
        for binding in ({"section": "gone", "sourceStart": 0, "sourceStop": 10},
                        {"section": "landscape:front:front", "sourceStart": 0, "sourceStop": 900},
                        self.body["_scene"][0]):
            body = {**self.body, "_scene": [self.body["_scene"][0], binding]}
            with self.assertRaises(ValueError):
                server.scene_body("primary", body)
        self.assertFalse(self.source.writes)
        self.assertFalse(self.target.writes)

    def test_repeated_pixel_groups_are_sampled_without_lighting_their_gaps(self):
        body = {**self.body, "_scene": [self.body["_scene"][0]], "seg": [
            {"id": 0, "start": 0, "stop": 326, "fx": 0, "grp": 1, "spc": 1, "col": [[255, 0, 0]]}]}
        command = server.scene_body("primary", body)
        landscape = [segment for segment in command["seg"] if segment.get("n") == "Front landscape"]
        pixels = {pixel - 724 for segment in landscape for pixel in range(segment["start"], segment["stop"])}
        self.assertEqual(pixels, {index for index in range(8) if int((index + .5) * 326 / 8) % 2 == 0})

    def test_disconnect_releases_outputs_and_can_be_retried(self):
        server.scene_body("primary", self.body)
        self.assertEqual(Request("/api/scene/disconnect", {}).post()[0], 200)
        self.assertEqual(len(self.source.config["hw"]["led"]["ins"]), 3)
        with server.database() as conn:
            self.assertEqual(server.read_state(conn, "scene_outputs"), {})
            self.assertFalse(server.scheduler_enabled(conn))
        self.assertEqual(Request("/api/scene/disconnect", {}).post()[0], 200)

    def test_binding_saves_merge_per_look_and_keep_other_controller_data(self):
        for name in ("flag", "christmas"):
            status, result = Request("/api/scene/look", {"look": name, "bindings": self.body["_scene"]}).post()
            self.assertEqual(status, 200, result)
        with server.database() as conn:
            app = server.read_state(conn, "app")
            self.assertEqual(set(app["landscapeLooks"]), {"flag", "christmas"})
            self.assertIsNone(server.read_state(conn, "controller:landscape:app"))
        self.assertFalse(self.source.writes)
        self.assertFalse(self.target.writes)

    def test_mapping_edits_reset_the_scene_scheduler_and_change_binding_fingerprints(self):
        runtime = server.scheduler_runtime()
        runtime.last_key = "previous scene"
        with server.database() as conn:
            remote = server.read_state(conn, "controller:landscape:settings")
        remote["houseViews"]["left"]["lines"][0]["last"] = 16
        self.assertEqual(Request("/api/settings?controller=landscape", remote).post()[0], 200)
        self.assertIsNone(runtime.last_key)
        selection = {"body": self.body, "name": "Scene", "slot": 240}
        original = server.make_schedule_fingerprint("10.1.50.250", selection)
        changed = {**self.body, "_scene": self.body["_scene"][:1]}
        self.assertNotEqual(original, server.make_schedule_fingerprint("10.1.50.250", {**selection, "body": changed}))

    def test_unreachable_receiver_fails_before_configuring_the_house(self):
        original = copy.deepcopy(self.source.config)
        def device(base, path, body=None):
            if base.endswith(".249"):
                raise ValueError("Landscape controller is offline")
            return self.source(base, path, body)
        with patch.object(server, "wled_json", side_effect=device):
            status, result = Request("/api/controller/push", self.body).post()
        self.assertEqual(status, 400)
        self.assertIn("offline", result["error"])
        self.assertEqual(self.source.config, original)
        self.assertFalse(self.source.writes)

    def test_segment_budget_is_checked_before_configuring_streaming(self):
        body = {**self.body, "seg": [{"id": index, "start": 0, "stop": 724, "fx": 0} for index in range(32)]}
        with self.assertRaisesRegex(ValueError, "32 segments"):
            server.scene_body("primary", body)
        self.assertFalse(self.source.writes)
        self.assertFalse(self.target.writes)
