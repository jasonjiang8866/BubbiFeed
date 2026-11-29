"""Verify folding and draft continuity on an Expo iPhone Duo session."""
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
        raise AssertionError(f"{program} {args[0]} failed (exit {result.returncode})")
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


def label(text):
    return f"label={json.dumps(text)}"


def press(text, *, scroll=False):
    print(f"Press {text}", flush=True)
    selector = label(text)
    if scroll:
        agent("scroll", "down", "--until", selector, "--max-passes", "5")
    agent("press", selector)


def check_panels(expanded):
    report = json.loads(agent("snapshot", "--raw", "--json"))
    nodes = report["data"]["nodes"]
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
    field = label("Feeding notes")
    note = "Duo fold test"
    agent("scroll", "down", "--until", field, "--max-passes", "5")
    agent("fill", field, note)
    pose("fold")
    agent("wait", f"value={json.dumps(note)}", "5000")
    screen("duo-folded-draft")
    press("SAVE FEEDING SESSION", scroll=True)
    press("Home")
    closed = check_panels(False)
    press("Care handoff", scroll=True)
    agent("wait", "text", "1 bottle · 90 ml", "5000")
    screen("duo-saved-once")
    press("Close handoff")
    press("History")
    agent("wait", "text", f'"{note}"', "5000")
    return f"PASS. Closed panels: {closed}. Open panels: {opened}. One 90 ml bottle, original note in History."


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        result = verify()
    except Exception as exc:
        result = f"FAIL: {exc}" if isinstance(exc, (AssertionError, KeyError)) else f"FAIL: {type(exc).__name__}"
        (OUT / "results.txt").write_text(result + "\n")
        raise SystemExit(result)
    (OUT / "results.txt").write_text(result + "\n")
    print(result, flush=True)
