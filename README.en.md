<p align="center"><img src="icons/icon128.png" width="82" alt=""></p>
<h1 align="center">SI Journal Rank</h1>
<p align="center"><strong>A browser extension that displays journal quartiles in academic search results and on publisher websites.</strong></p>
<p align="center"><a href="https://github.com/ALPSIYH/journal-rank/releases/download/v1.5.0/journal-rank-1.5.0-chrome.zip">Chrome ZIP</a>　·　<a href="https://github.com/ALPSIYH/journal-rank/releases/download/v1.5.0/journal-rank-1.5.0-safari.zip">Safari trial ZIP</a>　·　<a href="data/README.md">Data format</a>　·　<a href="README.md">繁體中文</a></p>

SI Journal Rank reads journal titles on PubMed, Google Scholar and supported publisher sites. It matches the titles or abbreviations against a local file and adds one line of small text next to the journal name, such as `SSCI Q1 · IF 3.8 · 新銳 1区`. Click the line to see the quartile for each subject category.

**You supply the ranking data.** The download includes one fictional journal listed under its full name and abbreviation.

![An expanded rating line with different quartiles by category](docs/categories.png)

<sub>Actual Chrome extension on a simulated article page with fictional data prepared for this screenshot.</sub>

## Matching and display

The extension normalizes capitalization, punctuation and spacing before looking up a name. It can also match an incomplete name when the prefix identifies a single entry.

For journals with multiple categories, the line by default prioritizes political science, international relations and public administration in that order. If none match, it shows the best available quartile. You can add, remove or reorder the preferred subjects for JCR and 新銳 separately from the toolbar popup. Equal SSCI and SCI quartiles share one item, and only Q1 and 1区 use an accent color. Click the toolbar icon to change the order of JCR quartiles, impact factor, Chinese core lists and 新銳 zones. Open pages update immediately, and these settings are kept in local browser storage. The toolbar also shows the data version and entry count. Replace the file to update the rankings.

## Install and check

**Chrome**　Extract the [Chrome ZIP](https://github.com/ALPSIYH/journal-rank/releases/download/v1.5.0/journal-rank-1.5.0-chrome.zip). Open `chrome://extensions`, turn on developer mode, select **Load unpacked** and choose the folder containing `manifest.json`.

**Safari on macOS**　Download the [Safari ZIP](https://github.com/ALPSIYH/journal-rank/releases/download/v1.5.0/journal-rank-1.5.0-safari.zip). Under Safari → Settings → Advanced, enable features for web developers. Under Developer, choose **Add Temporary Extension…** and select the ZIP or extracted folder. Safari removes [temporary extensions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) after 24 hours or when you quit, whichever happens first.

Open the toolbar popup. In demo mode it shows **示例模式** with two entries for the same fictional journal. To use your own data, place your authorized pack at `data/rank-data.json` in the extracted folder, replacing the Safari sample if present. Reload the extension and refresh the page. If you loaded a ZIP directly, load the updated folder instead.

## Build your own Safari app

1. Open `safari/SIJournalRank/SIJournalRank.xcodeproj` in Xcode.
2. Select your signing team and unique bundle IDs for both targets. Append `.Extension` to the app's bundle ID for the extension.
3. For custom data, copy the pack to `safari/SIJournalRank/SIJournalRank Extension/Resources/data/rank-data.json`.
4. Run the `SIJournalRank` scheme on your Mac. Enable the extension in Safari settings and grant access to the sites you need. Rebuild after updating the data.

## Coverage and privacy

Page adapters target PubMed, Google Scholar, ScienceDirect, Springer, Wiley, Taylor & Francis, SAGE, Nature, Oxford Academic, IEEE Xplore and ACM Digital Library. The [data guide](data/README.md) describes supported fields and optional build scripts. A missing rating can mean a changed page layout or missing alias. Check the original source before relying on a match.

To change the category order, click the toolbar icon and expand JCR or 新銳.

The manifest loads a content script on HTTP and HTTPS pages to cover regional domains and publishers. Lookups run on supported pages using a local index. A truncated, unmatched venue may trigger a citation request to the same Scholar domain. The project runs no server and does not upload browsing history. Sites can see the inserted text. The data file is not a web-accessible resource, but local builds include your pack. Never distribute a build containing private data.

## Checks

Use Python 3 and Node.js 22 or later. For style tests, set `CHROME_PATH` to the Chrome executable if outside its default macOS location.

```sh
python3 scripts/validate_data_pack.py data/demo.json
for test in tests/*.test.js; do node "$test" || exit 1; done
```

For an optional end-to-end smoke test, install Python Playwright with Chromium and run `python3 tests/browser_smoke.py` from a clean checkout. It uses a temporary profile and a simulated PubMed page.

## License

Personal research tool, version 1.5.0. [MIT](LICENSE). Updates follow personal use without a fixed schedule.

[Translate DS](https://github.com/ALPSIYH/translate-ds) for bilingual webpages · [Paper Reader](https://github.com/ALPSIYH/paper-reader) for research projects, literature reviews and bilingual reading
