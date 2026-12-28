"""Build first. Optional with Playwright and Chromium. Set BROWSER_CHANNEL=chrome to use local Chrome."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
ex = root / "examples"
with sync_playwright() as p, TemporaryDirectory() as folder:
    browser = p.chromium.launch(headless=True, channel=os.getenv("BROWSER_CHANNEL") or None)
    page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="en", offline=True)
    page.set_default_timeout(5000)
    problems = []
    page.on("pageerror", lambda err: problems.append(str(err)))
    page.on("request", lambda req: problems.append(req.url) if req.url.startswith("http") else None)
    page.goto((root / "dist/index.html").as_uri(), wait_until="networkidle")
    expect(page.locator(".source")).to_have_attribute("href", "https://github.com/kongyu080808/tofutrace")
    expect(page.locator("meta[property='og:image']")).to_have_attribute("content", "https://kongyu080808.github.io/tofutrace/share.png")
    expect(page.locator(".tile")).to_have_count(65)
    expect(page.locator(".missing.tile")).to_have_count(6)
    expect(page.locator(".ref")).to_have_count(3)
    expect(page.locator(".heading strong")).to_have_text("90.8%")
    page.click("#export")
    with page.expect_download() as file:
        page.click("#dl0")
    report = json.loads(file.value.path().read_text(encoding="utf-8"))
    file.value.save_as(Path(folder) / "old.json")
    assert report["counts"]["missing"] == 6
    assert "灯塔" not in json.dumps(report, ensure_ascii=False)
    page.click("#lean")
    page.click("#trim")
    expect(page.locator("#fonts .row")).to_have_count(2)
    page.click("#fix")
    expect(page.locator(".missing.tile")).to_have_count(0)
    expect(page.locator(".heading strong")).to_have_text("100.0%")
    page.set_input_files("#baselineFile", Path(folder) / "old.json")
    expect(page.locator("#fresh")).to_contain_text("0")
    page.locator('[data-action="font"][data-id="1"]').click()
    expect(page.locator("#fresh")).to_contain_text("36")
    page.click("#fresh")
    expect(page.locator(".tile")).to_have_count(36)
    page.click("#demo")
    expect(page.locator(".tile")).to_have_count(65)
    page.click("#fix")
    page.click("#fix")
    page.click("#tabs .missing")
    expect(page.locator(".tile")).to_have_count(6)
    page.fill("#search", "U+9BE8")
    expect(page.locator(".tile")).to_have_count(1)
    expect(page.locator("#detail")).to_contain_text("/ja/notice")
    page.click("#lang")
    expect(page.locator("h1")).to_have_text("字符覆盖率")
    page.set_input_files("#fontFile", ex / "Manrope.woff2")
    expect(page.locator("#fonts .row")).to_have_count(1)
    expect(page.locator("#texts .row")).to_have_count(0)
    page.set_input_files("#textFile", ex / "harbor.json")
    expect(page.locator(".missing.tile")).to_have_count(42)
    page.set_input_files("#fontFile", [ex / "Harbor-Core.woff2", ex / "Harbor-Extra.woff2"])
    expect(page.locator(".missing.tile")).to_have_count(0)
    page.click("#clear")
    page.click("#paste")
    page.fill("#sample", "Aa啊")
    page.click("#addSample")
    page.set_input_files("#fontFile", ex / "Manrope.woff2")
    expect(page.locator(".missing.tile")).to_have_count(1)
    fake = Path(folder) / "错误字体.ttf"
    fake.write_bytes(b"not-a-font")
    page.set_input_files("#fontFile", fake)
    expect(page.locator("#error")).to_be_visible()
    expect(page.locator(".missing.tile")).to_have_count(1)
    page.click("#demo")
    expect(page.locator(".tile")).to_have_count(65)
    for width in [320, 390, 768, 980, 1366, 1600]:
        page.set_viewport_size({"width": width, "height": 860})
        assert page.evaluate("document.body.scrollWidth <= innerWidth"), width
    assert not problems, problems
    browser.close()
    print("Offline browser checks passed")
