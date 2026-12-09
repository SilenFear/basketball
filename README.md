# 景文籃球盃

資通四勤 121271020 周柏睿

- [觀眾頁](https://silenfear.github.io/basketball/)
- [計分台](https://silenfear.github.io/basketball/score.html)
- [規則測試頁](https://silenfear.github.io/basketball/test.html)

計分員帳號為 `scorer@just.example`。請使用老師統一規定的密碼。

## 系統架構

```mermaid
flowchart LR
    SC[計分台] -->|電子郵件與密碼| AUTH[Firebase Authentication]
    AUTH -->|登入狀態| SC
    SC -->|已登入並通過規則，交易寫入| DB[Firebase Realtime Database]
    DB -->|onValue 即時監聽| VIEW[觀眾頁]
    DB -->|onValue 即時監聽| SC
```

GitHub Pages 提供靜態網頁。計分台每記一次得分或結束一節，都以交易寫入事件及重新計算的比賽摘要。觀眾直接收到 Firebase 推送。兩頁都用 `.info/connected` 顯示連線情況，觀眾失去連線時保留最後收到的比分。

## 資料結構

| 路徑 | 內容 |
| --- | --- |
| `/meta` | 賽事名稱、運動、資料版本及最後更新時間 |
| `/teams/{id}` | 四支隊伍與選手名單，均使用假名 |
| `/matches/{id}` | 賽程、隊伍、階段、場地、狀態及比分摘要 |
| `/events/{matchId}/{sequence}` | 依序寫入的計分或節末事件，包含時間 |
| `/courts/{id}` | 兩個場地名稱與占用中的比賽 |

資料庫允許觀眾讀取，寫入需要 Firebase 登入。`database.rules.json` 驗證每場比賽狀態只能是未開始、進行中或已結束。名次和勝敗場數由已結束的循環賽重新計算。排名依勝場、得失分差、總得分，再按隊伍代號排序。

## 計分與驗收

1. 登入計分台，按「重設示範資料」並確認，讓六場循環賽回到未開始。另開一個視窗，在觀眾頁切到「即時分數」。
2. 選一場並指定空閒球場。第一節替主隊加 2 分，按「本節結束」，第二節替主隊加 3 分。確認第一節維持 2 分，第二節為 3 分，總分為 5 分。
3. 讓客隊追平，結束四節。確認觀眾看到 OT1 新欄。延長賽有比分差後結束，確認比賽移入成績頁。重開後復原上一個結束事件，可以回到該節繼續修正。
4. 六場循環賽結束後，按「產生決賽」，確認前兩名列入第七場。計分台也能載入兩場已結束、一場進行中的示範進度。
5. 用手機切換離線及重新連線，確認離線保留原比分，回線後收到最新資料。規則測試頁會自動執行 14 項測試，包含三項必驗收條件。

本機可在儲存庫根目錄執行 `python3 -m http.server 8000`，再由瀏覽器開啟 `http://localhost:8000/test.html`。
