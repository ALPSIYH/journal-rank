# Data packs · 資料包

[demo.json](demo.json) is a complete synthetic example. Make a separate `rank-data.json` with your own authorized records. The version string `demo` is reserved for the fictional example.

| Field | Meaning |
| --- | --- |
| `format`, `schemaVersion` | `si-journal-rank` and `1` |
| `dataVersion`, `generatedAt` | Your version label and an ISO 8601 timestamp |
| `recordCount` | Number of dictionary entries, including aliases |
| `records` | Journal names and aliases mapped to ranking fields |

Use uppercase names. Preserve Chinese characters, ASCII letters, numbers and ampersands. Replace other punctuation with a space, collapse runs of spaces and trim. Repeat a record under each abbreviation used by PubMed.

- Supported JCR fields include `sci`, `ssci`, `esci`, `ahci`, `sciif` and per-category arrays such as `sciCats`. A category contains `category` and `quartile`, for example `Q2`.
- Other fields include `xr`, `xrCats`, `xrTop`, `xrWarn`, `cssci`, `pku`, `cscd` and `zhongguokejihexin`.
- Omit unavailable fields. Never place credentials, comments about people or private notes in a pack.

Check the file from the repository root.

```sh
python3 scripts/validate_data_pack.py data/rank-data.json
```

## Optional import tools

`scripts/build_rank_data.py` uses Python 3 and `openpyxl`. It recognizes specific source layouts named `csci_2025_2026.json`, `XR2026-UTF8.csv`, `JCR2025-UTF8.csv` and `official_jcr2025/*.xlsx`. Inspect the expected headers in the script before importing. It skips missing sources, so check the output count before replacing an existing pack.

```sh
python3 scripts/build_rank_data.py --raw-dir data/raw --output data/candidate.json
python3 scripts/validate_data_pack.py data/candidate.json
```

After backing up your files, move the validated candidate to `data/rank-data.json`. Optionally run `python3 scripts/add_nlm_aliases.py --nlm data/raw/J_Medline.txt` to add abbreviated titles. This edits the pack in place and copies it to the Safari resources folder unless you specify `--no-sync`. The alias script downloads the NLM mapping from NCBI when the requested file is missing.

See [Chrome and Safari installation](../README.en.md) or [安裝步驟](../README.md). Ignore rules exclude local rank packs and imports. Always inspect your commits and builds before sharing.
