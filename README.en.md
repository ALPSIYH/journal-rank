# SI Journal Rank

English · [繁體中文](README.md)

See journal rankings alongside PubMed and Google Scholar results and on publisher article pages. Expand a badge to inspect per-category quartiles. Chrome and Safari for macOS share the same lookup and display code.

**Personal research tool, version 1.2.0.** This [MIT-licensed](LICENSE) snapshot has no maintenance schedule. It ships with one fictional journal and its abbreviation for testing. Supply your own authorized data for real lookups. No ranking database or update service is included.

## Chrome

1. Clone or download and extract the source.
2. Open `chrome://extensions`, enable developer mode, select **Load unpacked** and choose the root folder containing `manifest.json`.
3. Open the toolbar popup. It should show `示例模式` (demo) and two entries from [the demo pack](data/demo.json).
4. Put your own pack at `data/rank-data.json`, reload the extension and refresh your search page. The popup shows the version and number of entries.

## Safari for macOS

1. Open `safari/SIJournalRank/SIJournalRank.xcodeproj` in Xcode.
2. Select your signing team and unique bundle IDs for both targets. Append `.Extension` to the app's bundle ID for the extension.
3. For custom data, copy the pack to `safari/SIJournalRank/SIJournalRank Extension/Resources/data/rank-data.json`.
4. Run the `SIJournalRank` scheme on your Mac. Enable the extension in Safari settings and grant access to the sites you need. Rebuild after updating the data.

## Coverage and privacy

Page adapters target PubMed, Google Scholar, ScienceDirect, Springer, Wiley, Taylor & Francis, SAGE, Nature, Oxford Academic, IEEE Xplore and ACM Digital Library. The [data guide](data/README.md) describes supported fields and optional build scripts. A missing badge can mean a changed page layout or missing alias. Check the original source before relying on a match.

When several categories match, badges prioritize political science, international relations and public administration in that order. They otherwise show the highest available quartile. Edit `JCR_PRIORITY` and `XR_PRIORITY` in `content.js` to customize this.

The manifest loads a content script on HTTP and HTTPS pages to cover regional domains and publishers. Lookups run on supported pages using a local index. A truncated, unmatched venue may trigger a citation request to the same Scholar domain. The project runs no server and does not upload browsing history. Sites can see the inserted badges. The data file is not a web-accessible resource, but local builds include your pack. Never distribute a build containing private data.

## Checks

Use Python 3 and Node.js 22 or later. For style tests, set `CHROME_PATH` to the Chrome executable if outside its default macOS location.

```sh
python3 scripts/validate_data_pack.py data/demo.json
for test in tests/*.test.js; do node "$test" || exit 1; done
```

For an optional end-to-end smoke test, install Python Playwright with Chromium and run `python3 tests/browser_smoke.py` from a clean checkout. It uses a temporary profile and a simulated PubMed page.
