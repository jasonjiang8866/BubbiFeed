"""Verify folding and draft continuity on an Expo iPhone Duo session."""
from contextlib import suppress
import json
import os
import re
from pathlib import Path
import subprocess
import time

BUNDLE = "com.nfusia.feedmybaby"
OUT = Path(os.environ["EVIDENCE_DIR"])


def command(program, *args, timeout=40):
    # Controller errors may contain the private session URL. Report the action only.
    result = subprocess.run([program, *args], capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise AssertionError(f"{program} {' '.join(args)} failed (exit {result.returncode})")
    return result.stdout


def control(action, *args):
    return command("eas", "simulator:control", action, *args)


def pose(value):
    print(f"Hinge: {value}", flush=True)
    control("hinge.set", value)
    time.sleep(1)


def screen(name):
    control("screenshot.capture", "--output", str(OUT / f"{name}.png"))


def agent(*args):
    return command("agent-device", *args)


def snapshot(*flags):
    return json.loads(agent("snapshot", *flags, "--json"))["data"]["nodes"]


def reveal(selector):
    # At the scroll boundary the controller can report no further movement even
    # after scrolling the requested control on-screen. Validate the control itself.
    with suppress(AssertionError):
        agent("scroll", "down", "--until", selector, "--max-passes", "5")
    agent("wait", selector, "4000")


def press(text, *, scroll=False):
    print(f"Press {text}", flush=True)
    selector = f"label={json.dumps(text)}"
    if scroll:
        reveal(selector)
    agent("press", selector)


def wait_for_nodes(predicate, description, timeout=30):
    deadline = time.monotonic() + timeout
    while True:
        try:
            nodes = snapshot("--raw")
        except (AssertionError, subprocess.TimeoutExpired):
            # UIKit can be briefly unavailable while Duo replaces the active display.
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.5)
            continue
        if predicate(nodes):
            return nodes
        if time.monotonic() >= deadline:
            raise AssertionError(description)
        time.sleep(0.4)


def has_label(nodes, label):
    return any(label in (node.get("label") or "") for node in nodes)


def press_button(label):
    # A scroll container can inherit its first child's label. Target the actual button.
    nodes = wait_for_nodes(lambda ns: any(n.get("type") == "Button" and n.get("label") == label for n in ns),
                           f"Missing button: {label}")
    rect = next(node["rect"] for node in nodes
                if node.get("type") == "Button" and node.get("label") == label)
    x, y = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
    agent("press", str(round(x)), str(round(y)))


def check_panels(expanded):
    nodes = snapshot("--raw")
    frames = {node.get("identifier"): node["rect"] for node in nodes if node.get("rect")}
    a, b = frames["feeding-overview"], frames["feeding-actions"]
    if expanded:
        assert b["x"] >= a["x"] + a["width"] - 2 and abs(a["y"] - b["y"]) < 3, (a, b)
    else:
        assert b["y"] >= a["y"] + a["height"] - 2, (a, b)
    return [a, b]


def handoff_layout(nodes, wide):
    frames = {n.get("identifier"): n["rect"] for n in nodes if n.get("rect")}
    recent, overview = frames.get("handoff-recent"), frames.get("handoff-overview")
    if not recent or not overview:
        return False
    if wide:
        return overview["x"] >= recent["x"] + recent["width"] - 2 and abs(overview["y"] - recent["y"]) < 3
    return overview["y"] >= recent["y"] + recent["height"] - 2


def verify():
    # The preview server can capture both displays even before the UI controller attaches.
    pose("fold")
    screen("duo-closed")
    pose("unfold")
    screen("duo-open")
    print("Read the expanded Home screen", flush=True)
    agent("open", BUNDLE, "--platform", "ios")
    opened = check_panels(True)
    press("Log Manual Feed", scroll=True)
    press("BOTTLE")
    press("90 ml", scroll=True)
    print("Find the bottle notes field", flush=True)
    note = "Duo fold test"
    # The empty iOS TextView joins its label and placeholder. Its editable role is stable.
    field = 'label="Feeding notes Spit up slightly, very hungry, fell asleep..." editable=true'
    with suppress(AssertionError):
        agent("scroll", "bottom")
    agent("wait", field, "4000")
    agent("fill", field, note)
    pose("fold")
    fields = [n for n in snapshot("--raw") if n.get("type") == "TextView"]
    assert any(note in (n.get("value") or "") or note in (n.get("label") or "") for n in fields), "Folded note missing"
    screen("duo-folded-draft")
    with suppress(AssertionError):
        agent("scroll", "bottom")
    press("SAVE FEEDING SESSION")
    wait_for_nodes(lambda nodes: not any(n.get("type") == "Keyboard" for n in nodes),
                   "Keyboard still covers navigation after saving")
    # Check the saved record after a cold launch, including the active baby's daily total.
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    wait_for_nodes(lambda nodes: any(n.get("identifier") == "feeding-overview" for n in nodes),
                   "Home did not load after relaunch")
    closed = check_panels(False)
    press("Care handoff", scroll=True)
    nodes = wait_for_nodes(lambda ns: handoff_layout(ns, False) and has_label(ns, "1 bottle · 90 ml"),
                           "Expected a compact handoff for one 90 ml bottle")
    as_of = next(n["label"] for n in nodes if (n.get("label") or "").startswith("As of "))
    screen("duo-saved-once")
    pose("unfold")
    wait_for_nodes(lambda ns: handoff_layout(ns, True) and has_label(ns, as_of) and has_label(ns, "Bottle · 90 ml"),
                   "Expanded handoff did not show both panes and the original snapshot")
    screen("duo-handoff-open")
    pose("fold")
    wait_for_nodes(lambda ns: handoff_layout(ns, False) and has_label(ns, as_of) and has_label(ns, "1 bottle · 90 ml"),
                   "Original handoff did not return to the compact outer display")
    screen("duo-handoff-refolded")
    press("Close handoff")
    press_button("History")
    wait_for_nodes(lambda nodes: has_label(nodes, note) and has_label(nodes, "Edit bottle 90 ml"),
                   "Saved bottle or its original note missing from History")
    screen("duo-history")
    return f"PASS. Closed panels: {closed}. Open panels: {opened}. Same 90 ml handoff through fold/unfold/refold; original note in History."


def panel_axis(nodes):
    frames = {n.get("identifier"): n["rect"] for n in nodes if n.get("rect")}
    readout, controls = frames.get("bedside-readout"), frames.get("bedside-controls")
    if not readout or not controls:
        return None
    if controls["x"] >= readout["x"] + readout["width"] - 1:
        return "vertical fold"
    if controls["y"] >= readout["y"] + readout["height"] - 1:
        return "horizontal fold"
    return None


def history_duration(seconds):
    minutes, seconds = divmod(seconds, 60)
    return f"{minutes}m {seconds}s" if minutes else f"{seconds}s"


def verify_bedside():
    pose("fold")
    print("Attach to the foreground app", flush=True)
    with suppress(subprocess.TimeoutExpired):
        command("agent-device", "open", BUNDLE, "--platform", "ios", timeout=85)
    wait_for_nodes(lambda ns: any(n.get("identifier") == "feeding-overview" for n in ns),
                   "Home not ready after attaching")
    print("Open the Log Feed tab", flush=True)
    press_button("Log Feed")
    press("Start left timer", scroll=True)
    pose("half")
    nodes = wait_for_nodes(lambda n: has_label(n, "Switch to right") and panel_axis(n),
                           "Bedside timer did not open on a half fold")
    first_axis = panel_axis(nodes)
    screen("bedside-half")
    # The open inner display is wider than it is tall in book orientation.
    new_orientation = "portrait" if first_axis == "vertical fold" else "landscape_left"
    control("rotate", new_orientation)
    wait_for_nodes(lambda n: panel_axis(n) is not None and panel_axis(n) != first_axis,
                   "Timer panels did not rotate around the fold")
    screen("bedside-rotated")
    press_button("Switch to right")
    wait_for_nodes(lambda n: has_label(n, "Switch to left") and has_label(n, "Pause timer"),
                   "Switch did not start the right side")
    pose("fold")
    def controls_fit(nodes):
        frame = next((n["rect"] for n in nodes if n.get("identifier") == "bedside-controls"), None)
        if not frame or min(frame["width"], frame["height"]) < 180:
            return False
        labels = {"Switch to left", "Pause timer", "Finish and save"}
        buttons = [n["rect"] for n in nodes if n.get("type") == "Button" and n.get("label") in labels]
        return len(buttons) == len(labels) and all(
            min(b["width"], b["height"]) >= 44 and b["x"] >= frame["x"] and b["y"] >= frame["y"]
            and b["x"] + b["width"] <= frame["x"] + frame["width"] + 1
            and b["y"] + b["height"] <= frame["y"] + frame["height"] + 1 for b in buttons)

    wait_for_nodes(controls_fit, "Buttons squeezed on the folded outer display")
    screen("bedside-outer-landscape")
    def tap_outer(label, method):
        nodes = snapshot("--raw")
        win = next(n["rect"] for n in nodes if n.get("type") == "Application" and n.get("label") == "BubbiFeed")
        assert win["width"] > win["height"], "Expected landscape outer display"
        rect = next(n["rect"] for n in nodes if n.get("type") == "Button" and n.get("label") == label)
        x = (rect["x"] + rect["width"] / 2) / win["width"]
        y = (rect["y"] + rect["height"] / 2) / win["height"]
        print(f"Landscape {label}, method {method}, window {win}, target {rect}", flush=True)
        if method == "button selector":
            agent("press", f'role=button label="{label}"')
        elif method == "portrait-native":
            control("tap", str(1 - y), str(x))
        elif method == "opposite-native":
            control("tap", str(y), str(1 - x))
        else:
            agent("press", str(round(rect["x"] + 12)), str(round(y * win["height"])))

    for method in ("button selector", "portrait-native", "opposite-native", "leading edge"):
        try:
            tap_outer("Pause timer", method)
            wait_for_nodes(lambda ns: has_label(ns, "Paused · Right side") and has_label(ns, "Resume right"),
                           "Right timer still running", timeout=4)
            break
        except AssertionError as error:
            print(f"Landscape attempt: {error}", flush=True)
            nodes = snapshot("--raw")
            if has_label(nodes, "Paused · Right side") and has_label(nodes, "Resume right"):
                break
            assert has_label(nodes, "Pause timer") and has_label(nodes, "Right side"), "Another control was activated"
    else:
        raise AssertionError("Landscape pause did not reach the timer")
    screen("bedside-landscape-paused")
    tap_outer("Resume right", method)
    wait_for_nodes(lambda ns: has_label(ns, "Right side") and has_label(ns, "Pause timer"),
                   "Landscape resume did not reach the timer")
    print(f"Landscape pause and resume passed using {method}", flush=True)
    # On Duo the inner and outer panels have different natural orientations.
    # Read the lit application's dimensions before exercising the upright outer controls.
    def outer_upright(nodes):
        return any(n.get("type") == "Application" and n.get("label") == "BubbiFeed"
                   and n["rect"]["height"] > n["rect"]["width"] for n in nodes)

    for orientation in ("portrait", "landscape_left"):
        control("rotate", orientation)
        try:
            wait_for_nodes(outer_upright, "Outer screen still landscape")
            break
        except AssertionError as error:
            if orientation == "landscape_left" or str(error) != "Outer screen still landscape":
                raise
    wait_for_nodes(lambda n: controls_fit(n) and has_label(n, "Right side"), "Outer timer did not settle")
    press_button("Pause timer")
    nodes = wait_for_nodes(lambda n: has_label(n, "Resume right"), "Right timer did not pause")
    labels = {n.get("label") or "" for n in nodes}

    def seconds(pattern, candidates):
        match = next((m for label in candidates if (m := re.fullmatch(pattern, label))), None)
        assert match, f"Missing duration matching {pattern}"
        return int(match[1]) * 60 + int(match[2])

    elapsed = [n.get("label") or "" for n in nodes if n.get("identifier") == "bedside-elapsed"]
    right = seconds(r"(\d+):(\d{2})", elapsed)
    left = seconds(r"Total (\d+):(\d{2})", labels) - right
    assert left > 0 and right > 0, (left, right)
    screen("bedside-folded")
    press_button("Finish and save")
    wait_for_nodes(lambda n: has_label(n, "Start left timer"), "Timer did not finish")
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    press_button("History")
    nodes = wait_for_nodes(lambda n: has_label(n, "L: " + history_duration(left))
                           and has_label(n, "R: " + history_duration(right)),
                           f"Expected saved nursing times {left}s left and {right}s right")
    ids = {n["identifier"] for n in nodes if (n.get("identifier") or "").startswith("history-feed-")}
    assert len(ids) == 1, f"Expected one history entry, found {len(ids)}"
    screen("bedside-history")
    return f"PASS. Both fold axes, single nursing entry after relaunch: left {left}s and right {right}s."


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        result = verify_bedside() if os.environ.get("DUO_FLOW") == "bedside" else verify()
    except Exception as exc:
        result = f"FAIL: {exc}" if isinstance(exc, (AssertionError, KeyError)) else f"FAIL: {type(exc).__name__}"
        (OUT / "results.txt").write_text(result + "\n")
        with suppress(Exception):
            screen("duo-failure")
        with suppress(Exception):
            fields = ("type", "role", "label", "identifier", "value", "rect")
            nodes = [{k: n[k] for k in fields if k in n} for n in snapshot("--raw")]
            (OUT / "duo-failure-ui.json").write_text(json.dumps(nodes))
        raise SystemExit(result)
    (OUT / "results.txt").write_text(result + "\n")
    print(result, flush=True)
