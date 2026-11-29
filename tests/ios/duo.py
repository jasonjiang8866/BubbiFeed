"""Check the real Duo simulator's home layout and an unsaved bottle across folds."""
import json
import os
import subprocess
import sys
import time

from appium import webdriver
from appium.options.ios import XCUITestOptions
from appium.webdriver.common.appiumby import AppiumBy

from feeding import BUNDLE, FeedingDevice


def pose(value):
    subprocess.run(["eas", "simulator:control", "hinge.set", value], check=True, timeout=35,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def panels(driver, expanded):
    for _ in range(16):
        overview = driver.find_elements(AppiumBy.ACCESSIBILITY_ID, "feeding-overview")
        actions = driver.find_elements(AppiumBy.ACCESSIBILITY_ID, "feeding-actions")
        if overview and actions:
            a, b = overview[0].rect, actions[0].rect
            if expanded and b["x"] >= a["x"] + a["width"] - 2 and abs(a["y"] - b["y"]) < 3:
                return a, b
            if not expanded and b["y"] >= a["y"] + a["height"] - 2:
                return a, b
        time.sleep(0.3)
    raise AssertionError(f"Home panels did not settle in {'two columns' if expanded else 'one column'}")


def verify(device):
    driver = device.driver
    device.checkpoint("fold to the outer display")
    pose("fold")
    device.find("Little Sweetheart", prefix=True)
    closed = panels(driver, False)
    device.screen("duo-closed")
    device.checkpoint("unfold to the inner display")
    pose("unfold")
    opened = panels(driver, True)
    device.screen("duo-open")
    device.press("Log Manual Feed", scroll=True)
    device.press("BOTTLE")
    device.press("90 ml", scroll=True)
    note = "Duo fold test"
    device.checkpoint("enter a note on the inner display")
    field = device.find("Feeding notes", scroll=True)
    field.click()
    field.send_keys(note)
    device.checkpoint("fold the open draft")
    pose("fold")
    device.find(note, scroll=True)
    device.screen("duo-folded-draft")
    device.press("SAVE FEEDING SESSION", scroll=True)
    device.tab("Home")
    device.press("Care handoff", scroll=True)
    device.find("1 bottle · 90 ml")
    device.screen("duo-saved-once")
    device.press("Close handoff", scroll=True, direction="down")
    device.tab("History")
    device.find(f'"{note}"', scroll=True)
    device.results.append(f"Closed panels {closed}; open panels {opened}. Draft saved once after folding.")


def main():
    options = XCUITestOptions().load_capabilities(json.loads(os.environ["APPIUM_CAPS"]))
    options.set_capability("appium:bundleId", BUNDLE)
    options.set_capability("appium:waitForIdleTimeout", 1)
    driver = webdriver.Remote(os.environ["APPIUM_URL"], options=options)
    try:
        driver.activate_app(BUNDLE)
        device = FeedingDevice(driver)
        return 0 if device.run_flow("duo-fold", lambda: verify(device)) else 1
    finally:
        driver.quit()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.exit(f"Duo session failed: {type(exc).__name__}")
