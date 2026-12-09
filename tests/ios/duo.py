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


def wait_for_nodes(predicate, description):
    deadline = time.monotonic() + 30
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


def verify_appearance():
    from PIL import Image

    def check_color(name, rgb):
        for _ in range(4):
            screen(name)
            with Image.open(OUT / f"{name}.png") as source:
                image = source.convert("RGB")
            image.thumbnail((180, 180))
            matches = sum(1 for pixel in image.getdata() if max(abs(a - b) for a, b in zip(pixel, rgb)) <= 4)
            if matches > image.width * image.height * 0.025:
                return
            time.sleep(0.5)
        raise AssertionError(f"{name}: expected {rgb} on screen, got {matches} matching samples")

    def select(option):
        agent("press", f'id="appearance-{option.lower()}"', "--raw")

    def tab(label):
        agent("press", f'role=button label="{label}"')

    pose("unfold")
    agent("open", BUNDLE, "--platform", "ios")
    tab("Settings")
    for mode in ("Light", "Dark"):
        select(mode)
        check_color(f"classic-{mode.lower()}", (255, 249, 246) if mode == "Light" else (31, 25, 22))
    select("Nyonya")
    check_color("nyonya-dark", (16, 41, 35))
    tab("Home")
    press_button("Care handoff")
    check_color("nyonya-dark-handoff", (16, 41, 35))
    pose("fold")
    check_color("nyonya-dark-handoff-folded", (16, 41, 35))
    press_button("Close handoff")
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    wait_for_nodes(lambda ns: has_label(ns, "Welcome back!"), "Home did not reopen")
    check_color("nyonya-dark-relaunch", (16, 41, 35))
    tab("Settings")
    select("Light")
    check_color("nyonya-light", (248, 246, 235))
    select("System")
    return "PASS. Both Classic and Nyonya rendered in light and dark. Nyonya dark persisted across a fold, handoff, and cold relaunch."


def verify_handoff():
    pose("unfold")
    agent("open", BUNDLE, "--platform", "ios")
    wait_for_nodes(lambda ns: any(n.get("identifier") == "feeding-actions" for n in ns), "Home did not load")
    # Home's speedy presets are visible on the inner display. The raw tree includes
    # their React Native Pressables even when XCTest classifies them as Other.
    for amount, expected_total in [(90, 90), (120, 210)]:
        agent("press", f'label="{amount} ml"', "--raw")
        wait_for_nodes(lambda ns: any(n.get("type") == "StaticText" and n.get("label") == f"{expected_total} ml"
                                      for n in ns), f"Home did not record a total of {expected_total} ml")
    press_button("Care handoff")
    latest, earlier = "Bottle · 120 ml · Formula", "Bottle · 90 ml · Formula"
    total = "2 bottles · 210 ml"
    nodes = wait_for_nodes(lambda ns: handoff_layout(ns, True) and has_label(ns, latest)
                           and has_label(ns, earlier) and has_label(ns, total), "Expanded handoff missing either feed")
    as_of = next(n["label"] for n in nodes if (n.get("label") or "").startswith("As of "))
    screen("duo-handoff-open")
    pose("fold")
    wait_for_nodes(lambda ns: handoff_layout(ns, False) and has_label(ns, as_of) and has_label(ns, latest)
                   and not has_label(ns, earlier) and has_label(ns, total), "Compact preview lost its snapshot")
    screen("duo-handoff-closed")
    press_button("Show earlier feeds (1)")
    wait_for_nodes(lambda ns: has_label(ns, earlier), "Earlier feed did not expand")
    pose("unfold")
    wait_for_nodes(lambda ns: handoff_layout(ns, True) and has_label(ns, as_of), "Expanded snapshot changed")
    pose("fold")
    wait_for_nodes(lambda ns: handoff_layout(ns, False) and has_label(ns, "Hide earlier feeds")
                   and has_label(ns, earlier) and has_label(ns, as_of), "Refolding reset the selected detail")
    screen("duo-handoff-refolded")
    press_button("Close handoff")
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    press("Care handoff", scroll=True)
    wait_for_nodes(lambda ns: has_label(ns, total) and has_label(ns, latest), "Saved total changed after relaunch")
    return "PASS. Same handoff through open/fold/unfold/refold. Latest 120 ml, earlier 90 ml, exactly two bottles totaling 210 ml after relaunch."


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
    agent("press", 'label="90 ml"', "--raw")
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
    wait_for_nodes(lambda nodes: has_label(nodes, "1 bottle · 90 ml"), "Expected exactly one 90 ml bottle")
    screen("duo-saved-once")
    press("Close handoff")
    press_button("History")
    wait_for_nodes(lambda nodes: has_label(nodes, note) and has_label(nodes, "Edit bottle 90 ml"),
                   "Saved bottle or its original note missing from History")
    screen("duo-history")
    return f"PASS. Closed panels: {closed}. Open panels: {opened}. One 90 ml bottle, original note in History."


def verify_history_edits():
    agent("open", BUNDLE, "--platform", "ios")
    wait_for_nodes(lambda ns: any(n.get("identifier") == "feeding-overview" for n in ns), "Home did not load")
    pose("unfold")
    press_button("Log Feed")
    press("SOLID")
    press("Oatmeal", scroll=True)
    press("SAVE FEEDING SESSION", scroll=True)
    press_button("History")

    def edit_button(nodes):
        return next((n.get("label") for n in nodes if n.get("type") == "Button"
                     and (n.get("label") or "").startswith("Edit solids at")), None)

    nodes = wait_for_nodes(edit_button, "Missing edit control for saved solids")
    press_button(edit_button(nodes))
    pose("fold")
    food, note = "Pumpkin", "Duo lunch"
    reveal('id="edit-food"')
    agent("fill", 'id="edit-food"', food)
    # The outer keyboard can cover the next field, even when it is in the accessibility tree.
    agent("keyboard", "return")
    press("Medium Bowl", scroll=True)
    reveal('id="edit-notes"')
    agent("fill", 'id="edit-notes"', note)

    def draft_present(nodes):
        fields = {n.get("identifier"): n.get("value") for n in nodes}
        selected = any(n.get("label") == "Medium Bowl" and "checked" in (n.get("value") or "")
                       and "unchecked" not in n["value"] for n in nodes)
        return fields.get("edit-food") == food and fields.get("edit-notes") == note and selected

    for position in ("unfold", "fold"):
        pose(position)
        nodes = wait_for_nodes(draft_present, f"Food, portion or note changed after {position}")
        screen(f"solids-draft-{position}")
    if any(n.get("type") == "Keyboard" for n in nodes):
        # A multiline keyboard has no Done button. Tap the visible Notes heading
        # inside the sheet to unfocus the editor as a caregiver would.
        rect = next(n["rect"] for n in nodes if n.get("type") == "StaticText" and n.get("label") == "Notes")
        agent("press", str(round(rect["x"] + rect["width"] / 2)), str(round(rect["y"] + rect["height"] / 2)))
        wait_for_nodes(lambda ns: not any(n.get("type") == "Keyboard" for n in ns), "Keyboard still covers Save")
    press("Save changes", scroll=True)
    wait_for_nodes(lambda ns: has_label(ns, food) and edit_button(ns), "Edited meal did not return to History")
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    press("Care handoff", scroll=True)
    wait_for_nodes(lambda ns: has_label(ns, "1 solid feed") and has_label(ns, "Solids · Pumpkin"),
                   "Expected one corrected meal after relaunch")
    screen("solids-relaunch-handoff")
    press("Close handoff")
    press_button("History")
    nodes = wait_for_nodes(lambda ns: has_label(ns, food) and has_label(ns, note)
                           and any((n.get("label") or "").lower() == "medium bowl" for n in ns),
                           "History lost a corrected field")
    assert len({n["identifier"] for n in nodes if (n.get("identifier") or "").startswith("history-feed-")}) == 1
    screen("solids-relaunch-history")
    return "PASS. Food and note survived unfold and refold. One medium bowl of Pumpkin and its note persisted after relaunch."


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
    # The app can already be in the foreground while XCTest is still attaching.
    with suppress(subprocess.TimeoutExpired):
        command("agent-device", "open", BUNDLE, "--platform", "ios", timeout=85)
    wait_for_nodes(lambda ns: any(n.get("identifier") == "feeding-overview" for n in ns),
                   "Home not ready after attaching")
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
    # Select the native button on the lit panel. Its visual centre in landscape
    # can be outside the coordinate range of the simulator's portrait touch surface.
    def landscape_button(label):
        nodes = snapshot("--raw")
        assert any(n.get("type") == "Application" and n.get("label") == "BubbiFeed"
                   and n["rect"]["width"] > n["rect"]["height"] for n in nodes), "Expected landscape outer display"
        agent("press", f'role=button label="{label}"')

    landscape_button("Pause timer")
    wait_for_nodes(lambda ns: has_label(ns, "Paused · Right side") and has_label(ns, "Resume right"),
                   "Right timer did not pause in landscape")
    screen("bedside-landscape-paused")
    landscape_button("Resume right")
    wait_for_nodes(lambda ns: has_label(ns, "Pause timer") and has_label(ns, "Right side"),
                   "Right timer did not resume in landscape")
    landscape_button("Pause timer")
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
    landscape_button("Finish and save")
    wait_for_nodes(lambda n: has_label(n, "Start left timer"), "Timer did not finish")
    agent("open", BUNDLE, "--platform", "ios", "--relaunch")
    agent("press", 'role=button label="History"')
    nodes = wait_for_nodes(lambda n: has_label(n, "L: " + history_duration(left))
                           and has_label(n, "R: " + history_duration(right)),
                           f"Expected saved nursing times {left}s left and {right}s right")
    ids = {n["identifier"] for n in nodes if (n.get("identifier") or "").startswith("history-feed-")}
    assert len(ids) == 1, f"Expected one history entry, found {len(ids)}"
    screen("bedside-history")
    return f"PASS. Both fold axes, outer-landscape pause/resume/save, single nursing entry after relaunch: left {left}s and right {right}s."


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        flow = os.environ.get("DUO_FLOW", "bottle")
        result = {"bottle": verify, "bedside": verify_bedside, "handoff": verify_handoff, "appearance": verify_appearance,
                  "history-edits": verify_history_edits}[flow]()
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
