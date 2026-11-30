# Phase B · 事故類型與規則檢索計畫

2026-11-29 · 工作已暫停，先驗收 Batch 8 三群版本的 C2。

## 目前進度與恢復順序

| 項目 | 已確認 | 待完成 |
|---|---|---|
| **C2 medoid · Trial 7342** | 已存正式 YAML，接觸時間為 **10.697 s**。末尾有 `liability_analysis`，目前證據不足以分配比例。API 能讀回已存結果。 [正式 YAML](../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/output/trial7342_medoid_analysis.yaml#L82) | 在 Replayer 開啟已存結果，核對事件時間、理由與規則連結。 |
| **C2 非 medoid · Trial 6991** | 以該筆的 `esmini_9_953.csv` 和回放核對接觸時間 **10.511 s**。本機已驗證可生成該筆的 action、context 和 **15 張 BEV**。 | 自動審核依原先兩筆試跑限制擋下模型呼叫。待明確核准一次替補呼叫後，產出 `cluster2/trial6991/output/trial6991_analysis.yaml`，再核對內容與 Replayer。 |
| **兩張圖的已分析標記** | Parameter space 與 Trajectory projection 預設開啟 **Liability attribution**。三群版的清單 API 回傳 **7021、7342**。18 項測試、TypeScript 檢查與 Python 編譯通過。 | 開啟 `lab_casestudy3-3.zip`，選 `3_cluster_s=0.8032`，確認兩張圖實際畫出 7342 的標記。Chromium 已確認 API 回應，畫面驗收仍待完成。 |

7021 保留為歷史試跑紀錄，已退出這次 C2 先行驗收。等 7342、6991 兩筆確認後，再執行其餘樣本。最近一輪調查的模型呼叫為 **0 次、US$0**。測試命令與其餘待辦見 [Phase B 紀錄](./PhaseB.md#兩筆先行驗收)。

## 分享對話審查與計畫調整

2026-11-29 核對「自駕肇責判斷流程」後，保留現有單次分析和 Replayer。接下來優先讓每項比例成立條件可回查，再衡量多模態輸入對判讀的改善。 [分享對話](https://chatgpt.com/share/6b0c3ab6-6c74-83e8-bc7e-30b981696308?ogimg=plain)

1. **先統一比例驗證。** 已有結構化規則、PDF 原文與圖例、按證據排除矛盾條目，以及 A/B 角色和同一接觸的綁定。目前合併驗證另有一條路徑，能用航向變化和沒有被標為矛盾的模型候選產生條件式比例。這條路徑未逐一確認跨線、追撞部位、適用性等必要條件，也沒有要求唯一符合。下次實作先讓所有比例走同一套條件驗證。逐條核對同一 trial 的證據能否支持條件本身，再核對角色、例外及分支覆核狀態。航向變化留作查證線索。缺任何必要條件時顯示缺項，比例留空。加入「只觀察到轉向」、「有側擦但無前後撞點」與「有多個候選」的拒發比例測試。 [目前捷徑](../app/dashboard/src/app/api/trial-assessment/modelLiability.ts#L253) · [已有的覆核流程](../app/dashboard/src/app/api/trial-assessment/liabilityDecision.ts#L20)
2. **從現有事件資料補足時序關係。** 已有 BEV、action、相對位置與速度、接觸時間及證據 ID，可作時序場景結構的基底。先補跨線前後車道關係、同一接觸的參與角色與撞點，以及證據時間和來源。道路資料不足時保留 `unknown`。現有比例分支使用 A/B；若要擴到三車，先加入多次接觸與 A/B/C 的角色測試。目前的小型規則目錄可繼續逐條篩選。
3. **先驗收，再做對照實驗。** 保留 7342 與 6991 的先行驗收順序。之後在固定模型、trial 與人工覆核答案的條件下，比較 BEV、BEV 加時序事件、以及再加入規則檢索三種輸入。分開記錄事故類型、角色對應、候選命中、引用是否支持判斷，以及證據不足時誤填比例的比例。比例誤差只在有獨立覆核答案的樣本上計算。CISS／SCI 留作事故型態與證據解釋的外部驗證。 [AITP 的多任務評估](https://openaccess.thecvf.com/content/CVPR2026F/html/Zhou_AITP_Traffic_Accident_Responsibility_Allocation_via_Multimodal_Large_Language_Models_CVPRF_2026_paper.html) · [CrashLex 的證據到規則驗證](https://www.sciencedirect.com/science/article/pii/S0001457526004227)
4. **把條件式煞車與 ODD 延伸放在後續。** 現有 Phase A 採固定對方軌跡與簡化煞車，可報告假設下的車身交疊。現階段以封存回放和既有 BEV 為主。跨群集若要比較，可先報告事故型態和證據缺項；有足夠已覆核案例及清楚的樣本分母後，再另行評估比例或可避免性分布。原有 ODD 邊界維持原定義。 [現有煞車模型](../app/analyzer/src/collision_comparison.py#L13) · [LiOScen 的場景生成研究](https://www.sciencedirect.com/science/article/pii/S0164121226001275)

## 決策摘要

1. **一次呼叫，一份檔。** Medoid 與一般 trial 用同一套流程。模型先寫時間軸，再寫短結（車輛互動、碰撞描述、motive summary），最後寫 `liability_analysis`。叢集摘要和參數配對直接讀這份檔，肇責段也讀。
2. **不先刪條目，整份 PDF 一次送出。** 呼叫前不再用航向夾角刪除條目。同一次呼叫附上既有 prompt、context、action、全部 BEV，以及釘選 PDF 的全部 27 頁文字與頁圖。模型依整份表格寫比例、條目、頁碼和原因。程式只檢查接觸雙方、整數百分比合計 100，以及頁碼落在 PDF 頁數內。格式不對則不顯示比例。
3. **分開事故類型與比例。** 可確認的碰撞前行為、接觸型態及證據缺項先顯示。比例由模型依表格填寫，程式不另覆寫。側欄有合計 100 的比例時畫比例條、原因和 PDF 頁碼；沒有可套用的列時顯示未分配和模型寫的原因。叢集命名和配對可以用事故類型與缺項。不用這一筆的比例命名整群，也不把這一筆的比例套到配對的另一筆 trial。VSCC 用於工程假設與測試規格。NHTSA 用於分類設計及外部案例驗證。

## 1. 先核對底層資料

| 使用順序 | 資料 | 用途與邊界 |
|---|---|---|
| 1 | 同一份 trial YAML | 沿用 Trial 7300 的既有欄位、順序與 YAML 序列化方式。已有單筆分析時保留原正文，只在末尾新增或更新 `liability_analysis`。叢集摘要與參數配對可讀取該筆的接觸配置及證據缺項。 [格式參考](../results/batch8/3_cluster_s=0.8032/cluster1/trial7300_medoid/output/trial7300_medoid_analysis.yaml) |
| 2 | `context_trial{id}.md` | 核對相對位置、距離、速度和事件時間。中心距離、車身間距和縱向間距各自保留欄位及單位。 |
| 3 | `action.yaml` | 核對單車加速、減速、停止、轉向與車道變動的起訖時間。車道標籤跳動需要用路段與車道拓樸排除誤判。 |
| 同步對照 | 全部已生成 BEV、軌跡與地圖 | BEV 幫助核對空間和車道。已綁定的軌跡、車身及地圖可支援可重算的幾何判定。資料有缺口時標 `unknown`。 |

閱讀順序從敘事到細節。證據效力由來源與量測決定。同一段軌跡衍生的 context、action、BEV 和敘事保留同一來源關係。用可追溯的 actor ID 在模型輸入、事件與引用間對齊，介面再還原顯示名稱。改名測試也要處理文字和 BEV 上的標籤，避免間接洩漏動作暗示。 [共用單筆流程](../app/llm_pipeline/python/llm_pipeline/selected_medoid_analysis.py#L86) · [Analyzer 車道動作](../app/analyzer/src/labeller.py#L319)

## 2. 規則檢索與合併分析

- **送出整份處理原則。** 產險公會 2014 年 5 月版仍釘 SHA-256。既有 11 條目錄留作索引，不再用來決定附哪些頁。分析讀取全部 27 頁的文字和 120 dpi 頁圖。 [複本 PDF](https://www.rootlaw.com.tw/Attach/L-Doc/B040040001005200-1080412-6000-001.pdf) · [整份讀取](../app/llm_pipeline/python/llm_pipeline/liability_rule_sources.py)
- **呼叫前不刪條目。** 車名和航向夾角都不拿掉法律頁。量到的接觸與轉向仍放進提示，不覆蓋模型寫出的比例或碰撞型態。 [合併請求](../app/dashboard/src/app/api/trial-assessment/route.ts)
- **改用共用 prompt。** 已將 `medoid_trial_prompt.txt` 改名為 `single_trial_analysis_prompt.txt` 並更新程式引用。保留原本的 BEV 指引、6–15 個時間軸事件、車輛互動、碰撞描述、motive summary 與範例。肇責段落接在短結之後，沿用現有肇責 prompt 的角色比對、來源引用和缺項處理。每次分析回傳一份 YAML：時間軸與短結在前，`liability_analysis` 在後。叢集摘要和參數配對的 prompt 寫明：可引用事故類型與缺項；比例只描述這一筆，不能當成群名，也不能套到配對的另一筆。 [共用單筆 prompt](../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) · [合併肇責段落](../app/llm_pipeline/prompt_templates/combined_liability_section.txt)
- **驗證兩組輸出。** `liability_analysis` 描述事故類型、條目、頁碼、比例和理由。模型寫兩個整數百分比，合計 100；沒有可套用的列時比例為空。程式分開檢查時間軸和肇責段。時間軸有效而肇責段格式不對時，保留時間軸和短結，比例留空。
- **呈現與留存。** Dashboard 顯示事故類型、比例條、原因和 PDF 頁碼。事件時間可跳回 Replayer。沒有比例時顯示未分配和模型寫的原因。報告保存批次、run、trial、索引與來源雜湊。舊結果維持可讀。

這 11 條的必要條件就是檢索條件，不另做關鍵字或向量搜尋。整份 PDF 只抽兩三筆 trial 當對照，看模型會不會忽略對的那一頁，不當成正式做法。先以人工指定正確條目，分開計算「短名單沒留下」和「條件判錯」。等條目擴到多份文件，再決定要不要加 BM25、向量搜尋或圖像檢索。 [LegalBench-RAG](https://arxiv.org/abs/2408.10343) · [長文件輸入研究](https://aclanthology.org/2024.tacl-1.9/) · [FEVER 證據判定](https://aclanthology.org/N18-1074/) · [RAGChecker](https://proceedings.neurips.cc/paper_files/paper/2024/hash/27245589131d17368cccdfa990cbf16e-Abstract.html)

## 3. VSCC 型式安全審驗有什麼用？

已核對專案內 **1150626 版《附件100 小型汽車之緊急煞車輔助系統》** 的 DOCX 正文與 VSCC 發布頁。內容包含新車型及各車型的分期適用範圍、車對車／行人／自行車試驗、性能表、警示、緊急煞車、安全評估與錯誤反應情境。適用性需逐案檢查車種、日期、試驗配置與例外。 [VSCC 發布頁](https://www.vscc.org.tw/Home/Content/3505) · [本機附件資料夾](../documents/)

| 條文 | 實際內容 | 專案用途 |
|---|---|---|
| §5.2.1.2、§6.4–6.5 | 車對車規定在系統偵測即將碰撞時，發出至少 **5.0 m/s²** 的煞車減速度**指令**。對應試驗包含直行接近前方靜止或移動目標。 | 可用於 Phase A 的條件式煞車敏感度。若模型把指令值當作達成的減速度，需明標 `assumed`。歷史 trial 的實際能力仍需該車與該次紀錄。 |
| §5.2.1.1、§5.2.1.3 | 在指定車對車條件下，警示原則為緊急煞車前 **0.8 s**，另有無法及時預測時的例外。車對車條文列 **10–60 km/h** 的最低作動速度範圍，受解除規定約束。 | 用於檢查假設與測試場景是否可比。警示到煞車、首次偵測到命令、命令到實際減速要分欄記錄。 |
| §7.3.2.1–7.3.2.3、§7.6 | 要求申請資料說明感測輸入、控制輸出與功能作動界限。也列應評估的誤反應情境。 | 可作未來資料收集清單。向實際系統取得感測範圍、設定版本、警示、煞車指令與車輛回饋；從已核對的試驗場景選擇工程測試案例。 |

**採用方式**　VSCC 放在條件式工程分析的來源卡，列出條號、測試條件、適用性及假設。附件沒有提供適用於所有 ADS 的通用 FOV、偵測距離或偵測延遲。手上的附件是檢測規範，個別車型實際量測值仍需可追溯的試驗報告。車輛切入或側撞也需要先確認與車對車配置是否可比。事故類型與分攤比例使用各自的事故證據和規則來源。 [Phase A 現有假設](./PhaseA.md)

## 4. NHTSA 事故資料可以用在哪裡？

| 來源 | 官方公開資料或調查素材 | 用途與限制 |
|---|---|---|
| **SGO 2021-01** | 公開 ADS、Level 2 ADAS 及 Other 的 CSV。欄位手冊列項目包括通報者、車款、道路情境、碰撞對象、事故敘述，另有主車碰撞前動作（86）、通報速度（90）、接觸或受損區（92–102）及資料可用性指標（103–116）。 | 最適合找 ADS 情境與有缺漏、遮蔽或多次通報的文字案例。接觸區欄位可能含多處損傷，需另查首次接觸。EDR 或遙測可用性是通報指標。公開 CSV 中不能據此取得逐幀遙測。通報可未經驗證或經遮蔽，事故筆數也缺統一曝險分母。 [SGO 下載與限制](https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting) · [欄位手冊](https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Data_Element_Definitions.pdf) |
| **CISS** | 深入調查抽樣。入樣需至少一輛乘用車被拖離現場。調查記錄場景、痕跡、車損和訪談等；公開入口提供去識別資料，部分年份另有可用的 EDR 檔。 | 優先用於有足夠證據的外部分類與解釋測試。核對影像、圖與編碼是否一致。EDR 是否公開、涵蓋多少欄位和多久，需逐案確認。 [CISS 說明](https://www.nhtsa.gov/crash-data-systems/crash-investigation-sampling-system) · [公開檔案與 EDR 更新](https://static.nhtsa.gov/nhtsa/downloads/CISS/Change_log.html) |
| **SCI** | 針對特定安全問題選案。調查可能有現場痕跡、撞點、車損、事故動態、照片、訪談與可用的 EDR。公開材料已去識別。 | 適合拿少量詳細案例檢查「有證據支持的敘事」以及缺項如何呈現。選案方式限制了用它推估事故分布。 [SCI](https://www.nhtsa.gov/research-data/special-crash-investigations-sci) · [NHTSA Crash Viewer](https://crashviewer.nhtsa.dot.gov/) |
| **CRSS／FARS** | CRSS 是美國警察通報事故的機率樣本，含財損、受傷與死亡。FARS 是符合條件、事故後 30 日內致死的美國事故普查。 | 用來檢查常見事故類別是否涵蓋，或觀察事故嚴重度差異。依資料集篩選範圍解讀，分類驗收優先選有完整事件證據的案例。 [CRSS](https://www.nhtsa.gov/crash-data-systems/crash-report-sampling-system) · [FARS](https://www.nhtsa.gov/crash-data-systems/fatality-analysis-reporting-system) |

### 把 NHTSA 用在分類卡、候選檢索與外部評估

1. **從 2024 調查手冊整理分類卡。** 手冊先判大類、再判配置、最後用圖示找細類，並將碰撞前動作與關鍵事件分開。第一版涵蓋同向追撞、同向側擦／斜撞、對向碰撞、轉入或橫越路徑、路口交會、停放車輛及未知。每張卡記錄版本、頁碼、分類定義、要找的證據及易混淆類型。例如同向事故中的 20–33 是追撞配置，46／47 則是側擦／斜撞配置中向右或向左變換車道。車道變換與追撞各自需要證據。細類分不清時輸出較粗層級或未知。2007 年的 37 類研究用於檢查分類覆蓋，編碼以 2024 手冊為準。 [NHTSA 2024 手冊，印刷頁 295–303](https://rosap.ntl.bts.gov/view/dot/88261/dot_88261_DS1.pdf) · [37 類事故前情境研究](https://rosap.ntl.bts.gov/view/dot/6281)
2. **把分類卡放進現有單次分析。** 先用 `action.yaml`、相對位置、道路拓樸和接觸資料預取可能相關的 NHTSA 卡及臺灣候選條目。同一次 LLM 呼叫仍按計畫生成既有時間軸、短結和 `liability_analysis`。肇責段新增可核對的事故描述欄位，分別記錄各 actor 的碰撞前動作、關鍵衝突、接觸配置，以及對應時間與證據 ID。NHTSA 類別可擴大或排序臺灣條目的查詢。映射允許一對多、缺證據和無對應。比例驗證仍由臺灣表列條件及當次 trial 的證據決定。
3. **用 CISS 做有參考答案的外部測試。** 先用官方 2024 CSV 和同年手冊找帶有 `CRASHTYPE` 編碼的案例，再用 Crash Viewer 裡可用的圖、敘事和事件資料做人工覆核。先取最多 20 件、涵蓋上述主要類別的案例作小型測試，優先選能從兩種不同證據核對的案例。保留案例、車輛和事件身分，分開標記原始編碼與人工覆核。模型輸入只用案例中可取得的證據，隱藏編碼答案，按事故切分調整用與留出案例。EDR 有對應版本且能確認時間基準時，可另用來核對速度或煞車資料。 [2024 CSV 下載](https://www.nhtsa.gov/file-downloads?p=nhtsa/downloads/CISS/2024/) · [CISS 案例搜尋](https://crashviewer.nhtsa.dot.gov/CISS/SearchIndex) · [2024 EDR 公開檔](https://www.nhtsa.gov/file-downloads?p=nhtsa/downloads/CISS/CDR+Files/2024/)
4. **用 SGO 測缺資料，用 SCI 補細節。** 取最多 10 件去識別的 ADS 通報，保留報告版本並按事故去重，測試遇到不完整敘事、受損多處、速度不明時能否正確保留未知。選少量有足夠現場資料的 SCI 案例作人工對讀。外部測試依實際資料格式評分。若只有報告和事故圖，就用文字與圖的測試流程，避免把它當成有同步 BEV 的模擬 trial。CRSS／FARS 留作整體分類覆蓋檢查，若要估計比例或分布，依其母體定義及抽樣設計另做分析。 [SGO 欄位手冊](https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Data_Element_Definitions.pdf) · [SCI](https://www.nhtsa.gov/research-data/special-crash-investigations-sci)
5. **測量 NHTSA 帶來的差異。** 固定模型、trial、臺灣索引與驗證條件，對照有／無 NHTSA 分類卡。先看本機 7752、7342、7708 的追撞與側擦區分、候選漏找及未知處理，再看 CISS 留出案例的大類正確率、可核對細類正確率，以及 SGO 中把未知判成已知的次數。費用、延遲和比例誤判分開記錄。保留可重跑的輸入與人工覆核結果，再決定哪些分類卡留在正式 prompt。

本輪已核對 2024 手冊分類流程、編碼範例及官方下載入口。共享對話網址僅取得入口，未讀到正文。個別案件、CSV 內容與模型表現尚待抽樣驗證。

## 5. 實作與驗收順序

- [ ] **索引、證據包與共用 prompt。** 逐項覆核 PDF 條目、圖例與例外。測整批 BEV 傳入、錯誤 trial 或缺 BEV 時停止、證據來源去重。Medoid 與一般 trial 都要驗證每次新分析只呼叫模型一次，輸出順序為時間軸、短結、`liability_analysis`。叢集摘要和參數配對讀到肇責段。未確認接觸仍要有肇責段。驗收時，群名和配對結論若搬用這一筆的比例，視為失敗。時間軸有效而肇責失敗時，時間軸和短結仍可回放。
- [ ] **完成三個既有 run 的整合驗收。** 實作後依下表執行全部 13 筆 medoid 與 14 筆非 medoid 的輸出及 Dashboard 測試。另保留人工案例測兩種追撞方向、側撞、轉彎、未確認接觸、車名替換、缺車道拓樸與缺速限。
- [ ] **檢查短名單。** 固定模型、證據和人工指定的正確條目。記錄正確條目有沒有留在短名單、條件有沒有判錯、引用對不對、有沒有在未覆核時填出比例。整份 PDF 只抽兩三筆，看模型會不會忽略對的頁。比例驗收須拒絕角色對調、跨 trial 引用與必要條件未知。
- [ ] **外部驗證與 Dashboard。** 篩選去識別 CISS／SCI 案例及 SGO 不完整報告，先以人工覆核建立對照題。確認理由時間可跳回 Replayer、規則可跳到原頁、已有時間軸直接重用。各階段將完成與缺項回寫 [PhaseB.md](./PhaseB.md)；既有規則條目與歷史實作參考 [LiabilityAttribution_Plan.md](./LiabilityAttribution_Plan.md)。

### 三個 run 的輸出與 Dashboard 驗收

完整驗收共 **27 筆**，包括 **13 筆 medoid**，以及 **7 個含碰撞群集各選 2 筆非 medoid 碰撞 trial**。每個 run 以自己的 `manifest.json` 和 clustering snapshot 定義 medoid 與群集歸屬。群集是否含碰撞使用封存 `collision` KPI，和後續逐筆幾何是否能確認接觸分開記錄。噪聲組不計入群集。

| Run | 全部 medoid（群集 → trial） | 含碰撞的群集（KPI 筆數 → 兩筆非 medoid） |
|---|---|---|
| [Batch 8 · 3 clusters](../results/batch8/3_cluster_s=0.8032/manifest.json) | C0 → 8026、C1 → 7300、C2 → 7342 | C0（18）→ **7021、11549**。C2（1,343）→ **6991、13038**。 |
| [Batch 9 · 4 clusters](../results/batch9/4_cluster_s=0.7482/manifest.json) | C0 → 9072、C1 → 10144、C2 → 10709、C3 → 10230 | C2（117）→ **8163、11135**。C3（1,117）→ **8156、11165**。 |
| [Batch 8 · 6 clusters](../results/batch8/6_cluster_s=0.5947/manifest.json) | C0 → 12198、C1 → 12152、C2 → 7944、C3 → 7752、C4 → 11905、C5 → 12852 | C1（73）→ **7113、12813**。C2（1,237）→ **6995、13037**。C3（40）→ **7058、11586**。 |

非 medoid 名單已核對群集歸屬、碰撞 KPI、回放 ZIP 有該 trial 及本機原始 CSV 存在。依表列 run、群集順序選最小與最大可用 trial ID，排除 13 筆 medoid 和已選樣本，使 14 筆互不重複。實跑前仍須核對原始錄製、地圖、車輛與回放時鐘是否相符。某筆核對失敗時，在同一 run 和群集按原排序補選並記錄原因。

- [x] **核對 Batch 9 來源。** 所選 trial 已接上 Case Study 2 錄製索引與 `dataset2` 地圖。表列八筆的回放與錄製來源均已核對。全批模型與瀏覽器驗收另見下列項目。
- [ ] **檢查 27 筆新輸出。** 每筆記錄 run、群集、trial ID、medoid 身分、輸出檔案、接觸與肇責狀態、實際模型呼叫次數及費用。檢查同次分析包含時間軸、短結和 `liability_analysis`，以及輸出的車輛、事件和引用皆屬於該筆。接觸未確認或必要條件不足時，檢查缺項是否具體及是否維持未分配比例。
- [ ] **逐筆檢查 Dashboard。** 使用既有 Batch 8／9 saves，在各 run 先依群集選 medoid，再從參數空間選非 medoid。核對選取 ID、碰撞類型、短結與肇責卡。點事件時間確認播放位置和畫面一致，點來源確認 PDF 頁碼與適用條目。可分配比例時核對圖表的車名及數值，缺證據時核對未分配狀態。切換 trial 或從 3 群切到 6 群時，驗證先前的理由、時間點和比例會隨選取更新。重開已分析項目應顯示同筆已存結果。使用既有 saves 完成驗收。
- [ ] **留存驗收證據。** 在 Phase B 紀錄 27 筆各自的輸出及瀏覽器結果，附可重現的選取路徑。每個 run 至少保留一個 medoid、一個非 medoid 的畫面或等效瀏覽器紀錄。任何受阻項目保留具體原因及尚缺的檢查。

### 實作進度

- Batch 9 的單筆分析來源已接上 Case Study 2 的封存索引、錄製驗證與 `dataset2` 地圖。對表列八筆逐筆重讀回放 ZIP 與對應 esmini CSV，均通過車名、尺寸、箱體中心及回放姿態驗證。
- NLIA PDF 讀取器現在核對 SHA-256 後送出全部 27 頁文字和頁圖。實驗室預設位置仍是 `data/liability/nlia-2014-05.pdf`，也可用 `NLIA_RULES_PDF` 指定相同雜湊的副本。 [來源讀取器](../app/llm_pipeline/python/llm_pipeline/liability_rule_sources.py)
- Dashboard 所選 trial 使用同一次模型呼叫產生時間軸及肇責段，送出全數 BEV、結構化 action、回放事實和規則原文、圖例。兩段分開驗證。模型替身確認單次呼叫接收全部測試 BEV 及原始規則頁。Dashboard 肇責單元測試 16 項及 TypeScript 通過。本輪沒有外部模型費用。
- 叢集摘要與參數配對已從既有 medoid YAML 讀取該筆的接觸配置及證據缺項。下游輸入省略責任比例和肇責敘事。已用新格式 7342、舊格式 7300 及帶合成比例的 fixture 驗證。
- 2026-11-30 起，所選 trial 不再用接觸前 1 秒的航向夾角刪除法律頁，也不再用轉向捷徑覆寫比例。模型依整份 PDF 填寫比例。Dashboard 肇責單元測試 6 項通過。Batch 8 三群的 Trial 8036 與 7342 已用正式分析覆寫肇責段，紀錄見 [Phase B](./PhaseB.md#兩筆先行驗收)。
- 先驗收 Batch 8、3 群 C2 的 **7342（medoid）與 6991（非 medoid）**。6991 的回放接觸時間為 10.511 s，模型待核准一次替補呼叫。7021 保留先前的試跑紀錄。待確認兩筆 C2 輸出後再跑其餘樣本。[兩筆輸出與驗收紀錄](./PhaseB.md#兩筆先行驗收)
- 正式 YAML 延續 Trial 7300 的欄位、順序與 Python YAML 序列化方式，只在末尾附加 `liability_analysis`。重跑時保留既有格式的正文。原始 Analyzer 證據與 Dashboard 內部欄位留在雜湊綁定報告。
