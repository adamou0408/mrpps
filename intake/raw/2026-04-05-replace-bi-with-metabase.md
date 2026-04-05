# 💡 我有一個想法

**我是誰**：大數據部門

**我想要**：
有關 dashboard 與 BI 的功能，可以直接使用 Metabase 的功能，並且修改程式碼符合目前的專案，包含權限與登入的部分。

**為什麼**：
與其自己從零開發 BI 報表和 Dashboard 功能，不如直接整合 Metabase（開源 BI 工具），它已經有完整的圖表製作、Dashboard 組合、SQL 查詢、報表分享等功能。這樣可以大幅減少開發工作量，同時獲得更成熟的 BI 體驗。但需要修改程式碼讓 Metabase 整合到目前的專案中，包含：
- 統一登入（AD 整合，用戶不需要額外註冊 Metabase 帳號）
- 權限同步（RBAC 角色對應到 Metabase 的 Group/Permission）
- 資料來源共用（用同一個 platform DB 的同步副本）

**補充**：
- 這是對現有 `specs/etl-bi-dashboard` 的架構變更：用 Metabase 取代自建的 BI 報表和 Dashboard 功能
- ETL Pipeline 功能保留（Metabase 不做 ETL）
- Metabase 是開源免費的（Community Edition）
- 可以用 Docker 部署，跟現有的 docker-compose 整合
