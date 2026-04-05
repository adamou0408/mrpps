# 💡 需求變更（合併）

**我是誰**：大數據部門

---

## 需求一：ETL 用 Airbyte + Pigsty 取代自建

**我想要**：
ETL 工具選用 Airbyte（含 CDC 功能），目標資料庫用 Pigsty（PostgreSQL），Docker 部署。自建的 ETL Pipeline 和 CDC/Batch Sync 全部移除，由 Airbyte 統一處理。

**補充**：
- Airbyte 支援 CDC：Oracle (LogMiner)、MySQL (Binlog)、PostgreSQL (Logical Replication)、MSSQL (Change Tracking)
- Airbyte 也支援 Batch（Full Refresh / Incremental）
- 自建 ETL + CDC + Batch 全部移除
- Connector Manager (Schema Explorer) 保留
- Docker 部署 Airbyte + Pigsty

---

## 需求二：Python 排程 Parser

**我想要**：
給使用者一個功能，可以在網頁上撰寫 Python 排程腳本（Parser），讓使用者能自訂資料處理邏輯。Airbyte 負責資料搬運（EL），Python Parser 負責資料轉換和自訂邏輯（T）。

**為什麼**：
Airbyte 擅長的是 EL（Extract + Load），但有些轉換邏輯是業務特有的（例如：群聯的 BOM 展開邏輯、Flash 價格計算、良率統計公式），這些不是通用 ETL 工具能做的。需要讓有能力的使用者（大數據、MIS）自己寫 Python 腳本排程執行。

**補充**：
- 網頁上的 Python 編輯器（含語法高亮）
- 可設定排程（cron）
- 可手動執行
- 執行紀錄和日誌
- 安全：沙箱執行（限制 import、限制資源）
- 權限：只有 big_data 和 mis 角色可以建立和執行
