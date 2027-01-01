"""Optional Chromium smoke test. Uses a temporary profile and a simulated PubMed page."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = "https://pubmed.ncbi.nlm.nih.gov/?term=fictional"
FIXTURE = (ROOT / "tests/fixtures/pubmed-search.html").read_text(encoding="utf-8")


def offline(route):
    if route.request.url == URL:
        route.fulfill(status=200, content_type="text/html", body=FIXTURE)
    else:
        route.abort()


def main():
    if (ROOT / "data/rank-data.json").exists():
        raise SystemExit("Run this demo smoke test from a clean checkout without a custom pack.")
    with TemporaryDirectory() as profile, sync_playwright() as playwright:
        context = playwright.chromium.launch_persistent_context(
            profile, channel="chromium", headless=True, executable_path=os.getenv("CHROMIUM_PATH"),
            args=[f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}"],
        )
        try:
            context.set_default_timeout(10000)
            context.route("https://**/*", offline)
            context.route("http://**/*", offline)
            workers = context.service_workers
            worker = workers[0] if workers else context.wait_for_event("serviceworker")
            popup = context.new_page()
            popup.goto(worker.url.rsplit("/", 1)[0] + "/popup/popup.html")
            popup.locator("#load-status[data-state=ok]").wait_for()
            assert popup.locator("#load-status-text").inner_text() == "示例模式"
            assert popup.locator("#count").inner_text() == "2"
            print("PASS  Extension popup identifies the demo pack")
            page = context.new_page()
            page.goto(URL)
            badge = page.locator(".full-journal-citation + .ljr-badges .ljr-badge").first
            badge.wait_for()
            assert "Q2" in badge.inner_text()
            assert page.locator(".ljr-badges").count() == 1
            print("PASS  A simulated PubMed result shows the fictional alias badge")
            sample = popup.locator("#order-sample")
            default = sample.inner_text()
            for _ in range(3):
                popup.get_by_role("button", name="新銳分區上移").click()
            popup.reload()
            popup.locator("#order-reset").wait_for()
            assert sample.inner_text().startswith("新銳")
            popup.locator("#order-reset").click()
            assert sample.inner_text() == default
            print("PASS  The popup saves and resets the display order")
            popup.locator(".subject-toggle").first.click()
            popup.locator(".subject-search").fill("cartography")
            popup.locator(".subject-add").click()
            popup.reload()
            popup.locator("#order-reset").wait_for()
            popup.locator(".subject-toggle").first.click()
            assert popup.locator(".subject-name").last.inner_text() == "Fictional Cartography"
            print("PASS  The popup adds and keeps a preferred subject")
        finally:
            context.close()


if __name__ == "__main__":
    main()
