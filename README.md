<p align="center"><img src="icons/icon128.png" width="82" alt=""></p>
<h1 align="center">SI Journal Rank</h1>
<p align="center"><strong>這本期刊是 Q1。在哪個學科？</strong></p>
<p align="center"><a href="https://github.com/ALPSIYH/journal-rank/releases/download/v1.2.0/journal-rank-1.2.0-chrome.zip">下載 Chrome 版</a>　·　<a href="https://github.com/ALPSIYH/journal-rank/releases/download/v1.2.0/journal-rank-1.2.0-safari.zip">下載 Safari 試用包</a>　·　<a href="data/README.md">資料格式</a>　·　<a href="README.en.md">English</a></p>

在 PubMed、Google Scholar 和出版社網頁上，直接看期刊分區。同一本期刊，在地理學可能是 Q1，在都市研究卻是 Q2。點開「分類詳情」，兩個答案都在。

![模擬文章頁顯示 SSCI、新銳分區、影響因子與依學科展開的分區詳情](docs/categories.png)

<sub>Chrome 擴充功能實測。文章頁、期刊和分區均為虛構示例，圖中使用額外的示範資料。</sub>

## 用自己的資料看期刊

- **在搜尋結果裡看。** 在 PubMed 和 Google Scholar 掃過一排題名時，期刊旁就有分區。進入支援的出版社文章頁，也能查看標籤。
- **展開學科差異。** 同時有多個分區時，先顯示政治學、國際關係、公共行政中優先命中的分區。都不符合才取最高分區。可在 `content.js` 修改 `JCR_PRIORITY` 和 `XR_PRIORITY`。
- **決定採用哪一年的資料。** 使用本機資料包，工具列會顯示版本與筆數。可以把全名和 PubMed 縮寫指向同一筆期刊資訊。

**實際查詢須自備有權使用的期刊資料。** 下載包僅附一份虛構範例，包含一個刊名及其縮寫，方便驗證載入。專案不提供排名資料庫或自動更新服務。

## 安裝與試用

**Chrome**　[下載 ZIP](https://github.com/ALPSIYH/journal-rank/releases/download/v1.2.0/journal-rank-1.2.0-chrome.zip) 並解壓。在 `chrome://extensions` 開啟開發人員模式，選「載入未封裝項目」，指定含有 `manifest.json` 的資料夾。

**Mac 上的 Safari**　[下載 Safari ZIP](https://github.com/ALPSIYH/journal-rank/releases/download/v1.2.0/journal-rank-1.2.0-safari.zip)。在 Safari「設定 → 進階」開啟網頁開發者功能，再到「設定 → 開發者 → 加入暫時性延伸功能」，依照系統提示選擇 ZIP 或解壓後的資料夾。

[Apple 的暫時性延伸功能](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)會在結束 Safari 或滿 24 小時後移除，以較早者為準。這是測試包，需要自行簽署的使用者可參考下方的 Xcode 說明。

**驗證安裝**　點工具列的書本圖示，應看到「示例模式」和 2 筆資料。這兩筆是 [同一期刊的全名和縮寫](data/demo.json)。

**換成自己的資料**　解壓後將資料存到 `data/rank-data.json`，Safari 試用包可直接替換該檔案中的範例。重新載入擴充功能並重新整理網頁。Safari 若先前載入的是 ZIP，請改為載入修改後的資料夾。

## 支援範圍

- PubMed 搜尋和文章頁、Google Scholar 搜尋和個人頁，包含部分地區網域。
- ScienceDirect、Springer、Wiley、Taylor & Francis、SAGE、Nature、Oxford Academic、IEEE Xplore、ACM Digital Library 的常見文章頁。
- 可讀取 JCR、新銳分區、CSSCI、北大核心、CSCD 和科技核心欄位。顯示內容由本機檔案決定。參閱[資料格式與建置工具](data/README.md)。

網站改版、縮寫缺漏或同名期刊都會影響比對。未顯示標籤時，請回到原始資料確認。

## 資料與權限

內容腳本在 HTTP 和 HTTPS 網頁載入，以涵蓋地區網域及出版社網站。僅在支援的頁面比對期刊名。背景程式共用本機索引，沒有專案伺服器或瀏覽紀錄上傳功能。當 Scholar 搜尋結果的刊名被截斷且無法比對時，腳本可能向同一個 Scholar 網域要求該篇的引文資訊。

頁面可以看到插入的標籤。資料檔未列為網頁可直接讀取的資源，但會包含在你自行製作的安裝包中。不要公開含有私人資料的安裝包。

<details>
<summary><strong>在 Xcode 自行簽署 Safari 版</strong></summary>

1. 使用 Xcode 開啟 `safari/SIJournalRank/SIJournalRank.xcodeproj`。
2. 在 App 和 Extension 兩個 target 選擇自己的簽署團隊及唯一的 Bundle ID。擴充功能的 ID 必須是 App ID 加上 `.Extension`。
3. 如要套用自己的資料，先將資料檔複製到 `safari/SIJournalRank/SIJournalRank Extension/Resources/data/rank-data.json`。
4. 選擇 `SIJournalRank` scheme，在 Mac 上執行。在 Safari 設定中啟用擴充功能，允許需要查詢的網站。更新資料後需重新建置。

</details>

<details>
<summary><strong>驗證資料與執行測試</strong></summary>

使用 Python 3 和 Node.js 22 以上。樣式測試需要 Chrome，若不在 macOS 預設位置，可用 `CHROME_PATH` 指定執行檔。

```sh
python3 scripts/validate_data_pack.py data/demo.json
for test in tests/*.test.js; do node "$test" || exit 1; done
```

可另用 Python Playwright 和 Chromium 執行 `python3 tests/browser_smoke.py`。該測試使用臨時瀏覽器設定檔與模擬的 PubMed 頁面，請在未放入私人資料的乾淨副本執行。

</details>

## 專案與授權

SI Journal Rank 1.2.0 是個人研究工具，採用 [MIT](LICENSE) 授權，依自用需求更新，沒有固定維護計畫。

---

**同系列**　[Translate DS](https://github.com/ALPSIYH/translate-ds) 在網頁上讀雙語原文　·　[Paper Reader](https://github.com/ALPSIYH/paper-reader) 讀論文、聽朗讀、做筆記
