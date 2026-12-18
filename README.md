# SI Journal Rank

[English](README.en.md) · 繁體中文

在 PubMed、Google Scholar 搜尋結果與出版社文章頁直接查看期刊分區。點選「分類詳情」可查看同一期刊在不同學科的分區。Chrome 和 macOS Safari 共用一套查詢和顯示程式。

**這是 1.2.0 的個人研究工具快照，沒有固定維護計畫。** 程式碼採用 [MIT](LICENSE) 授權。套件只附一筆虛構期刊及它的縮寫，方便驗證安裝。真實期刊查詢需要自備有權使用的資料，專案不提供排名資料庫或更新服務。

## 先試用

### Chrome

1. 下載 [Chrome 試用包](https://github.com/ALPSIYH/journal-rank/releases/download/v1.2.0/journal-rank-1.2.0-chrome.zip) 並解壓，或下載完整原始碼。
2. 前往 `chrome://extensions`，開啟「開發人員模式」，點選「載入未封裝項目」，選取包含 `manifest.json` 的根目錄。
3. 點選工具列的 SI Journal Rank 圖示。看到「示例模式」及 2 筆期刊／別名，即表示已載入 [虛構範例](data/demo.json)。
4. 將自己的資料放到 `data/rank-data.json`，在擴充功能頁重新載入，再重新整理搜尋頁。工具列會顯示資料版本和筆數。

### Safari

1. 使用 Xcode 開啟 `safari/SIJournalRank/SIJournalRank.xcodeproj`。
2. 在 App 和 Extension 兩個 target 選擇自己的簽署團隊及唯一的 Bundle ID。擴充功能的 ID 必須是 App ID 加上 `.Extension`。
3. 如要套用自己的資料，先將資料檔複製到 `safari/SIJournalRank/SIJournalRank Extension/Resources/data/rank-data.json`。
4. 選擇 `SIJournalRank` scheme，在 Mac 上執行。在 Safari 設定中啟用擴充功能，允許需要查詢的網站。更新資料後需重新建置。

## 支援範圍

- PubMed 搜尋和文章頁、Google Scholar 搜尋和個人頁，包含部分地區網域。
- ScienceDirect、Springer、Wiley、Taylor & Francis、SAGE、Nature、Oxford Academic、IEEE Xplore、ACM Digital Library 的常見文章頁。
- 可讀取 JCR、新銳分區、CSSCI、北大核心、CSCD 和科技核心欄位。顯示內容由本機檔案決定。參閱[資料格式與建置工具](data/README.md)。

期刊有多個學科分區時，標籤依序優先顯示政治學、國際關係、公共管理。都未命中時，顯示可用分區中最高的一項。其他學科可在 `content.js` 調整 `JCR_PRIORITY` 和 `XR_PRIORITY`。

網站更改排版、期刊縮寫缺漏及同名刊物都會影響比對。沒有標籤不代表期刊未被收錄。請以來源資料為準。

## 資料與權限

內容腳本在 HTTP 和 HTTPS 網頁載入，以涵蓋地區網域及出版社網站。僅在支援的頁面比對期刊名。背景程式共用本機索引，沒有專案伺服器或瀏覽紀錄上傳功能。當 Scholar 搜尋結果的刊名被截斷且無法比對時，腳本可能向同一個 Scholar 網域要求該篇的引文資訊。

頁面可以看到插入的標籤。資料檔未列為網頁可直接讀取的資源，但會包含在你自行製作的安裝包中。不要公開含有私人資料的安裝包。

## 驗證

使用 Python 3 和 Node.js 22 以上。樣式測試需要 Chrome，若不在 macOS 預設位置，可用 `CHROME_PATH` 指定執行檔。

```sh
python3 scripts/validate_data_pack.py data/demo.json
for test in tests/*.test.js; do node "$test" || exit 1; done
```

可另用 Python Playwright 和 Chromium 執行 `python3 tests/browser_smoke.py`。該測試使用臨時瀏覽器設定檔與模擬的 PubMed 頁面，請在未放入私人資料的乾淨副本執行。
