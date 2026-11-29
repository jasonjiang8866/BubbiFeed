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
    if text in ("Home", "History"):
        selector = "role=button " + selector
    if scroll:
        reveal(selector)
    agent("press", selector)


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
        agent("keyboard", "dismiss")
    with suppress(AssertionError):
        agent("scroll", "bottom")
    press("SAVE FEEDING SESSION")
    press("History")
    agent("wait", "text", f'"{note}"', "5000")
    press("Home")
    closed = check_panels(False)
    press("Care handoff", scroll=True)
    agent("wait", "text", "1 bottle · 90 ml", "5000")
    screen("duo-saved-once")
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
