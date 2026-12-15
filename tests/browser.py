from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("path", type=Path, nargs="?", default=Path("dist/HoldoutCut.html"))
parser.add_argument("--channel")
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=args.channel)
    page = browser.new_page(offline=True, viewport={"width": 1400, "height": 950})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.goto(args.path.resolve().as_uri())
    loc = page.locator
    page.locator("#list .choice").first.wait_for()
    for width in (1400, 1024, 820, 320, 390):
        page.set_viewport_size({"width":width, "height":844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if args.screens and width in (1400,390):
            args.screens.mkdir(exist_ok=True, parents=True)
            img = "preview.png" if width == 1400 else "mobile.png"
            page.screenshot(path=args.screens / img, full_page=True)
    import base64
    import subprocess
    import sys
    import tempfile
    page.set_viewport_size({"width":1366,"height":900})
    def download():
        with page.expect_download() as dl:
            loc("#export").click()
        return dl.value.path().read_bytes()

    first = download()
    report = json.loads(first)
    assert len(report["input"]["edges"]) == 10
    assert report["proof"]["cost"] == 6
    assert report["proof"]["status"].count("always") == 4
    assert report["quarantine"] and b'data:image' not in first
    if args.screens:
        (args.screens / "sample.json").write_bytes(first + b"\n")
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/"test.json"
        path.write_bytes(first)
        cmd=[sys.executable, "tools/verify.py", str(path)]
        subprocess.run(cmd,check=True)
        report["proof"]["dual"][0]+=1
        path.write_text(json.dumps(report),encoding="utf8")
        assert subprocess.run(cmd,capture_output=True).returncode != 0
    loc("#audit").click()
    assert loc(".cert").count() >= 1
    loc("#proof .close").click()
    loc("[data-view=wipe]").click()
    assert loc("#wipe").is_visible()
    loc("[data-view=diff]").click()
    assert loc("#diff").is_visible()
    loc("#keepTrain").click()
    assert json.loads(download())["quarantine"] != report["quarantine"]
    loc("#reviewed").check()
    assert json.loads(download())["proof"]["cost"] == 0
    loc("#confirm").click()
    assert json.loads(download())["proof"]["cost"] == 1
    loc("#samples input[type=checkbox]").first.check()
    loc("#samples input[type=checkbox]").last.check()
    assert loc("#export").is_disabled()
    loc("#unlock").click()
    loc("#reject").click()
    assert json.loads(download())["proof"]["cost"] == 0
    loc("#reset").click()
    loc("#reviewed").uncheck()
    loc("#valLock").click()
    assert all(x.startswith("train/") for x in json.loads(download())["quarantine"])
    png = base64.b64decode(page.evaluate("drawArt(2,3).toDataURL().split(',')[1]"))
    def picture(name):
        return dict(name=name,mimeType="image/png",buffer=png)
    def import_files(old=None):
        loc("#open").click()
        loc("#train").set_input_files([picture("ground.png"),picture("repeat.png")])
        loc("#val").set_input_files(picture("new.png"))
        if old:
            loc("#report").set_input_files(dict(name="old.json", mimeType="application/json", buffer=old))
        loc("#run").click()
        loc("#importer").wait_for(state="hidden")
    import_files()
    assert "SHA-256" in loc("#evidence").inner_text()
    assert json.loads(download())["quarantine"] == ["val/new.png"]
    loc("#samples input[type=number]").last.fill("4")
    loc("#samples input[type=number]").last.press("Tab")
    loc("#confirm").click()
    saved=download()
    assert json.loads(saved)["proof"]["cost"] == 2
    import_files(saved)
    again=json.loads(download())
    assert again["proof"]["cost"] == 2 and len(again["reviews"]) == 1
    assert not errors, errors
    browser.close()
    print("PASS offline desktop, mobile, interactions and exports")
