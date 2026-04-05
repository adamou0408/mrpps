# 💡 我有一個想法

**我是誰**：大數據部門

**我想要**：
ETL 工具可以挑選軟體業界常用的 repo，目標是把多個類型的資料庫（MySQL、MSSQL、PostgreSQL、Oracle）抄寫進 PostgreSQL（Pigsty repo）。

**為什麼**：
目前自建的 ETL Pipeline 功能雖然可用，但不如業界成熟的 ETL 工具穩定和功能豐富。希望採用業界標準的開源 ETL 工具來處理多種資料庫的資料同步，目標統一寫入 PostgreSQL（使用 Pigsty 發行版來管理 PostgreSQL）。

**補充**：
- 資料來源：MySQL、MSSQL、PostgreSQL、Oracle（Tiptop）
- 目標資料庫：PostgreSQL（Pigsty repo — 包含豐富的 PG 擴展和管理工具）
- 需要挑選業界常用的開源 ETL 工具（例如：Airbyte、Apache NiFi、Debezium、Singer/Meltano 等）
- 這是對現有 ETL Pipeline 功能的架構變更
