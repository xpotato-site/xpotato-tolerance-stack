# 独立確認

- `node build.mjs`、`node --test tests/model.test.mjs`。
- Node.js（グローバル WebSocket が使用可能な版）と Chromium がある場合、`TOL_BROWSER_BIN` にブラウザーの実行ファイルを指定し、`node tests/browser.mjs`。
- Chromium 320、390、1120 CSS pxで、2つの合成例、すきまと一般式の区別、0 / 負値、符号と公差、10.000001 − 10 の厳密な小数、無効入力時に過去の結果を隠すこと、長い数値や日本語名で幅が伸びないこと、寸法の追加とリセットを確認。Web通信が不要なことと、配布版が `file:` で動くことも検査する。iOS Safari 実機は未検証。
- 段差の積み上げ（10±0.10 mm と 5−0.02/+0.04 mm）：基準 15 mm、下限 14.88 mm、上限 15.14 mm。
- 穴と軸（穴 10+0.02/+0.08 mm、軸 10−0.04/+0.06 mm）：下限 10.02 − 10.06 = −0.04 mm、上限 10.08 − 9.96 = +0.12 mm。干渉の可能性を示すが、発生確率や実寸法は示さない。

参考：[NASA RP 1358 §4.3・寸法公差の分析](https://ntrs.nasa.gov/api/citations/19950012517/downloads/19950012517.pdf#page=137)。
