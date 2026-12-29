# 日麻 Online・四人立直麻將

純前端、可放在 GitHub Pages 的四人連線日本麻將。

- **建立房間**：產生 5 碼房間代碼與邀請連結，朋友輸入代碼即可加入；人不夠按「開始」由電腦補位。
- **單人練習**：直接對 3 個電腦。
- 連線方式：PeerJS（WebRTC 點對點），房主的瀏覽器負責所有遊戲運算，其他人只收到自己能看到的資訊（看不到別人的手牌）。
- 斷線：玩家斷線由電腦代打；用同一個名字重新加入即可接回座位。房主關閉網頁則整場結束。

## 異能模式
12 種異能，玩法靈感來自「能力麻將」類作品，名稱與數值為本作原創。資料與規則都在 `js/abilities.js`，數值集中在 `T`。
每種異能都受同一組限制：靠機率發動（單次上限 60%）、每局「氣」有限、領先者發動率下降而落後者上升、只調動牌山裡未翻開的牌、不能阻止別人榮和。
改數值後要跑 `node tools/balance.mjs 300 2`（半莊）與 `node tools/balance.mjs 340 1`（東風）。目前電腦對打的第一名率：一人有異能對三位普通人約 26～41%，四人都有異能約 19～34%（平均值 25%）。

## 聲音與素材
- 配音：VOICEVOX:四国めたん、VOICEVOX:九州そら、VOICEVOX:ずんだもん（`tools/make_voice.py`，需先開本機引擎）。語音檔再利用時須遵守各角色規約並標示出處。
- 背景音樂：ACE-Step 本機產生的原創曲（`tools/make_bgm.py`）。
- 字型：Zen Maru Gothic、LXGW WenKai TC（皆 OFL），只含用到的字；改了文字要重跑 `tools/make_fonts.py`。
- 牌桌：立體電動麻將桌，全部用 CSS 3D 畫（`css/table.css`，尺寸由 `js/main.js` 的 `fitBoard` 計算）；每局開始播一次擲骰與升牌山（`dealAnim`，骰子僅為裝飾）。
- 樣式在 `css/` 修改，改完要跑 `python tools/build.py`：樣式會寫進 `index.html`，程式檔加上版本碼，避免手機只載到一半或新舊混用。
- 主視覺與紋樣：`tools/make_art.py` 產生的 SVG。

## 規則
136 張含 3 張赤五、一翻縛、有食斷後付、一發、裏寶牌、槓寶牌、搶槓、嶺上開花、振聽（捨牌／同巡／立直後）、食替禁止、頭跳（不採一炮多響）。
不採用途中流局與流局滿貫。東風戰或半莊戰，25000 點起，被擊飛即終局。

## 檔案
| 檔案 | 內容 |
|---|---|
| `js/tiles.js` | 牌的編碼、寶牌指示 |
| `js/rules.js` | 和牌形、聽牌、向聽、役與符、點數 |
| `js/engine.js` | 對局狀態機（摸打、鳴牌、立直、振聽、結算、局數推進） |
| `js/abilities.js` | 異能模式的資料與規則 |
| `js/audio.js`、`js/sound.js` | 背景音樂與配音、即時合成音效 |
| `js/bot.js` | 電腦玩家（牌效＋簡單防守） |
| `js/room.js` | 房主端房間：座位、電腦代打、計時、送出各家視角 |
| `js/ui.js`, `js/main.js` | 畫面與 PeerJS 連線 |

## 極限畫面展示
網址加 `?demo=1`（可加 `&scene=N`）：用假資料排出最擠的狀況（四家各 4 槓、河 24 張、長名字、按鈕全開、役一大串、多倍役滿、四家聽牌流局、終局、AI 面板塞滿），用來檢查版面。

## 測試
```
node test/engine.test.mjs
node test/ability.test.mjs
```
規則單元測試＋電腦自動對戰 60 場半莊，檢查牌數與點數守恆、和牌形合法。

## 已知限制
- 部分公司／學校網路會擋 WebRTC 點對點連線（沒有架 TURN 中繼伺服器），這時會連不上房間。
- 連線訊號交換用 PeerJS 的免費公用伺服器。

## 電腦玩家與託管（js/bot.js）
- 每種打法估「期望得分」：和牌率 × 打點 − 放銃率 × 損失，再和自我對局學來的小模型（js/brain.js）以 2：8 混合，選最高的。只看公開資訊與自己的手牌。
- `node tools/duel.mjs 400 ab`：和舊版（tools/bot_old.mjs）對打；`node tools/calib.mjs`：比對預估與實際。
- 重新訓練：`node tools/selfplay.mjs 秒數 資料夾` → `python tools/train.py js/brain.js 秒數 資料夾`。改 `features()` 的欄位後一定要重新訓練。
- 改 AI 後要跑 `node tools/balance.mjs`，確認沒有必勝的異能。
