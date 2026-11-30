"""Verify folding and draft continuity on an Expo iPhone Duo session."""
from contextlib import suppress
import json
import os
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
    deadline = time.monotonic() + 12
    while True:
        nodes = snapshot("--raw")
        if predicate(nodes):
            return nodes
        if time.monotonic() >= deadline:
            raise AssertionError(description)
        time.sleep(0.4)


def has_label(nodes, label):
    return any(label in (node.get("label") or "") for node in nodes)


def press_tab(label):
    # The Duo's native tab rail can overlap the ordinary page in the AX tree.
    # Tap its system button using the frame returned for the current display.
    nodes = snapshot("--raw")
    rect = next(node["rect"] for node in nodes
                if node.get("type") == "Button" and node.get("label") == label)
    agent("press", str(round(rect["x"] + rect["width"] / 2)),
          str(round(rect["y"] + rect["height"] / 2)))


def check_panels(expanded):
    nodes = snapshot("--raw")
    frames = {node.get("identifier"): node["rect"] for node in nodes if node.get("rect")}
    a, b = frames["feeding-overview"], frames["feeding-actions"]
    if expanded:
        assert b["x"] >= a["x"] + a["width"] - 2 and abs(a["y"] - b["y"]) < 3, (a, b)
    else:
        assert b["y"] >= a["y"] + a["height"] - 2, (a, b)
    return [a, b]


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
    wait_for_nodes(lambda nodes: has_label(nodes, "1 bottle · 90 ml"), "Expected exactly one 90 ml bottle")
    screen("duo-saved-once")
    press("Close handoff")
    press_tab("History")
    wait_for_nodes(lambda nodes: has_label(nodes, note) and has_label(nodes, "Edit bottle 90 ml"),
                   "Saved bottle or its original note missing from History")
    screen("duo-history")
    return f"PASS. Closed panels: {closed}. Open panels: {opened}. One 90 ml bottle, original note in History."


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        result = verify()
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
