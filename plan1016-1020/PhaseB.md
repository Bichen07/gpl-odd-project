# Phase B — Evidence-first Replayer

**Status** · Complete, user accepted 2026-11-09 · Commit `5043b30` · R01–R03, R24 · [Plan](1016-1020implement_plan.md#4-phase-b--actor-local-replayer-explanation)

**Follow-up · 2026-11-26** · The six-cluster switch reused canvases while replacing their Pixi renderers. Chromium reproduced the hang during initialization of a reused canvas. Recreating the canvases when their layout or timeline mode changes lets Replayer complete the switch.

## At a glance

- **Goal** · At the scrubbed time, the card names the actor, the action, and the evidence.
- **Delivered** · 15 Batch 8 medoid annotation files. Replayer reads them through a same-origin read-only route. Cards support Auto/Left/Right placement. Point events stay visible for 1.8 s. **Cluster summary** still opens the old caption. **Vehicle cards** toggles overlays.
- **Verified** · Case Study 3, **C0: Pass First Safe**, Trial 8026. At 9.70 s, CuttingIn evidence is **4.45 m**, **2.25 s**, `derived`. The canvas showed Ego **Decelerating** and CuttingIn **Near miss** and **Cut-in conflict**. Play advanced and Pause held after motion was ready.
- **Open** · Motion covers **3000/3869** trials and can take about 50 s to download. The archived-demo Heatmap rendered in Chromium. The separate Payload-save laptop check is still open. `external_evidence` is not displayed.

## What you need to check

| Action | Expected result |
| --- | --- |
| Saves → **lab_casestudy3-3.zip** → `3_cluster_s=0.8032` → C0 → **9.70 s** | CuttingIn card, 4.45 m, 2.25 s, `derived`. Play moves the clock; Pause holds it. |
| Load **lab_casestudy3-3.zip** with Heatmap enabled in **Time** mode | Verify the Heatmap renders for the selected clustering. |
| **Manage saves** | Payload `lab_casestudy3-3.zip` is document 208. Document 210 is its cache and appears in Manage saves. **Done** returns to the compact list. |
| Select one trial in Parameter Space, then click **Liability attribution** in Replayer | The side panel opens for the selected trial and gives a short reason with links to the replay and sources. |

- [x] Accepted 2026-11-09. Changed clustering or annotation bytes return HTTP 409; intact archives return HTTP 200.
- [ ] Payload-save Heatmap crops and the laptop zoom check remain optional visual reviews.
- [ ] Six-cluster click timeout and the aborted motion-stream error (`Controller is already closed`) are separate open investigations.

Laptop entry: [README Option A](../README.md#option-a--development-mode-default-laptop-workflow), then [Batch 8](http://127.0.0.1:13000/batch/8). Do not start a second `bun run dev` in this checkout.

## Editable liability attribution

1. From your laptop with the SSH tunnel open, open [Batch 8](http://127.0.0.1:13000/batch/8). Under **Saves → Payload saves**, click **lab_casestudy3-3.zip**. In Clustering, choose `3_cluster_s=0.8032`.
2. Click **Clustering → Medoid → C2: CuttingIn Side-swipe Ego**. Click **Liability attribution** in Replayer to open the report for Trial 7342.
3. Confirm **No share assigned**, the linked replay time, and the candidate sources. The original Analysis medoid card remains available for the full movement description.
4. Select **C0: Pass First Safe** alone. Trial 8026 replaces the C2 result and displays the near miss at **9.70 s**.


Case Study 2 in [Batch 9](http://127.0.0.1:13000/batch/9) provides two more contact cases when its clustering and replay motion are loaded. Open Trial 10230 (C3 medoid) for the converging-path contact. Trial 10709 (C2 medoid) shows contact with Parking. The archive index backfill command is in the [verification record](CollisionAssessment_Review.md#stage-8--dashboard-and-archive-implementation).

### Six-cluster collision check

1. Open [Batch 8](http://127.0.0.1:13000/batch/8) and load **Payload saves → lab_casestudy3-3.zip**.
2. Select **`6_cluster_s=0.5947`** in **Clustering**. The save also lists another six-cluster run, `6_cluster_s=0.6113`, so use the silhouette shown in the row.
3. Select only **C1 medoid (Trial 12152)**. Open **Replayer → Liability attribution**. The indexed contact is **CuttingIn ↔ Ego at 14.64 s**, and **Source** opens the annotation for that exact run and trial.

When the full replay is still loading, the assessment can extract just the selected indexed medoid from the verified motion ZIP. It checks the ZIP’s SHA-256 and compares the extracted poses to the manifest-linked CSV. Trial 12152 matched `esmini_9_3054.csv` and reproduced the contact. The fixed braking grid prevented modeled contact in **4 of 4** changes to CuttingIn and **0 of 4** changes to Ego. Those counts measure the modeled alternatives. The Phase A historical verdict remains `insufficient_data`.

Chromium selected `6_cluster_s=0.5947` from the real Payload save, verified the **100% / 0%** bars for Trial 12152 and opened its source link with HTTP 200. It then selected `6_cluster_s=0.6113` in the same session. The local API also verified C2 / Trial 7944 in the 0.5947 run, with contact at **10.56 s** and **4 of 4** versus **2 of 4** successful tests. These checks used no model key.

## Liability attribution workflow diagram

事故類型檢索與單次模型分析正在依新計畫實作。已核對 Batch 9 八筆的錄製與回放來源。Dashboard 選定 trial 的新分析已接入 NLIA 原文、圖例及共用 prompt。下方描述所選 trial 路徑。叢集 Medoid 入口、27 筆模型與瀏覽器驗收待執行。 [實作進度與驗收名單](./CollisionTypeRetrieval_Plan.md)

### 兩筆先行驗收

驗收改用 C2 的 Trial 7342（medoid）和 Trial 6991（非 medoid）。6991 已核對 archive 的碰撞旗標、`esmini_9_953.csv` 的車身中心座標，以及回放在 **10.511 s** 的接觸。下表保留先前 7021 的試跑紀錄，7021 不列入這次 C2 驗收。6991 的模型呼叫因先前兩筆付費試跑的限制被自動審核拒絕。本輪模型呼叫 0 次，費用 US$0。

- [x] 兩張圖的 **Liability attribution** 預設開啟，由目前選中的 clustering 觸發已儲存清單查詢。Batch 8 三群的清單確認回傳 7021、7342。
- [x] 6991 本機產生 `action.yaml`、單筆 context 與 15 張 BEV。Context 在 9.70 s 標示近失，獨立驗證的接觸在 10.511 s。合併 prompt 保留兩個事件並以已驗證接觸為最終結果。
- [x] 在 `app/dashboard` 執行 `bun test src/app/api/trial-assessment src/app/api/collision-assessments`，18 項通過。TypeScript 檢查及 Python 編譯通過。
- [ ] 開啟 Batch 8 三群，確認兩張圖的 **Liability attribution (2)** 與 7342 標記。Chromium 可存取清單 API，載入保存檔的瀏覽器操作仍逾時。
- [ ] 核准以 6991 為替補執行一次模型呼叫，確認正式 `cluster2/trial6991/output/trial6991_analysis.yaml` 和 Dashboard 結果。

依使用者要求，這輪只生成 Batch 8、`3_cluster_s=0.8032` 的兩筆正式 YAML。其餘案例留待確認。使用既有 Dashboard 分析入口與 GPT-6 Luna。Medoid 的新分析現在寫回該筆的 medoid YAML，Dashboard 已存結果讀取也會優先使用此路徑。

| Trial | 正式輸出 | 核對結果 |
|---|---|---|
| 7342 · C2 medoid | [trial7342_medoid_analysis.yaml](../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/output/trial7342_medoid_analysis.yaml) | 7 個時間軸事件、12 張 BEV。已確認接觸 10.697 s。模型分類為同向擦撞，分攤條件證據不足。YAML 的肇責段通過驗證，Dashboard 讀取 API 回傳同一份正式檔。 |
| 7021 · C0 非 medoid | [trial7021_analysis.yaml](../results/batch8/3_cluster_s=0.8032/cluster0/trial7021/output/trial7021_analysis.yaml) | 8 個時間軸事件、22 張 BEV。已確認接觸 19.450 s，接觸方式未知。保留已核對的肇責摘要，三個候選條件未通過驗證，沒有分配比例。 |

兩筆 YAML 依 Trial 7300 的既有欄位順序輸出，末尾新增 `liability_analysis`。原始 facts、markers、clock 與 identity 保留在 Dashboard 的雜湊綁定 JSON。現有舊格式檔案的內容可原樣保留並附加肇責段。7342 的舊檔曾被前一版寫入覆蓋，因此本次從保存下來的模型輸出與原有 metadata 重建欄位，無法確認等同最初的文字。7021 則從其試驗資料補入既有格式的 conflict metrics。修正格式未再次呼叫模型。

先行驗收已有五次可計費用的請求回應，估計合計 **US$0.049974**，另一次未回傳用量。兩筆正式 YAML 與結果讀取已驗證。Chromium 開到 Batch 8 頁面，但既有 demo 的按鈕定位逾時，畫面操作驗收待處理。其餘 25 筆等使用者確認後再跑。

已用既有 7342 與 7300 YAML 核對叢集摘要和參數配對的共同讀取層。下游只取得單筆的接觸配置與證據缺項；比例留在原本的 trial。規則預取另加入由回放確認的同向／對向矛盾檢查。這兩項只跑本機測試，先行 YAML 和模型用量沒有變更。

選取一筆 trial 時，Dashboard 會先查詢已儲存的結果。點 **Liability attribution → Analyze liability attribution** 才會開始新的分析。一次請求只呼叫一次模型，回傳一份 YAML。

```mermaid
flowchart TD
    Click["選一筆 trial，點 Analyze liability attribution"] --> Post["POST /api/trial-assessment<br/>workflow = selected_trial"]
    Post --> Pack["pack 已齊就重用<br/>否則產生 BEV、action.yaml、context"]
    Post --> Measure["程式先量好<br/>接觸方位、前後與快慢、橫向速度、變換車道是否進行中"]
    Pack --> Call["一次模型呼叫"]
    Measure --> Call
    Index["107 列索引 rows"] --> Call
    Pdf["PDF 全文與 27 張頁圖"] --> Call
    Call --> Yaml["一份 YAML<br/>時間軸 6–15 個事件、行為短結<br/>liability_analysis 只含原因、missing、A/B、比例、所選列"]
    Yaml --> Clock["時間軸的秒數落在這筆回放裡"]
    Clock --> Match["查表比對列號、項次、頁碼、接觸車輛與比例<br/>目前只驗證與所選列一致"]
    Match --> Save["output/trialID_analysis.yaml"]
    Save --> Screen["Replayer 時間軸<br/>側欄比例、原因、PDF 頁碼"]
```

| 送給模型 | 從哪來 | 模型用來做什麼 |
|---|---|---|
| `single_trial_analysis_prompt.txt` | 共用時間軸提示；這次呼叫改兩句，改成同一份 YAML 後面要接肇責 | 寫 6–15 個時間軸事件與行為短結 |
| `combined_liability_section.txt` | 只加在這次肇責呼叫後面 | 規定怎麼選列，以及肇責段只留哪幾個欄位 |
| `context_trial{id}.md`、全部 BEV | 該筆 pack | 看車輛怎麼動、何時接近 |
| `action.yaml` | 該筆 pack | 動作標註。肇責段不再抄一份動作 |
| 接觸與航向變化線索 | 回放座標 | 提示詞用這些線索引導模型選列。航向差無法確認跨線，橫向速度也無法單獨確認未保持安全間隔 |
| `rows`：107 列 | `data/liability/nlia-2014-05-index.json` | 選單。每列是印在 PDF 上的一個結果，百分比已經寫死 |
| PDF 全文與 27 張頁圖 | 釘選的 `nlia-2014-05.pdf` | 核對所選那一句 |

模型回一份 YAML。時間軸要有 6–15 個事件，秒數落在這筆回放裡。肇責段只留 `reason`、`missing`、`roles`、`shares`、`allocation`。`reason` 寫所選列和時間軸上已有的秒數。

檢查器不替模型選列。它只收下和所選列完全相同的結果：`allocation.id`、項次、頁碼都要等於那一列，A、B 要對到這次接觸的兩輛車，百分比要等於該列印出的數字。印成 100/0 的列不能改成 50/50。對不上就整段不採用。沒有任何一列蓋得住時，`shares` 留空。

索引進模型的方式是 JSON 裡的 `rows`。一列包含 `id`、路段、印出的項次、PDF 頁碼、`倘` 的條件、整句、百分比與 PDF 印出的法條引用。`statute` 保存引用的條號。模型選一個 `id`，寫明誰是 A、誰是 B。這個路徑已移除舊規則代號、`candidates` 與原始 `fact_ids`。歷史 YAML 的欄位依各次執行版本保留。

Medoid 與一般 trial 都使用 **Single trial analysis**。Medoid 分析產物為 `trial{id}_medoid_analysis.yaml`。Liability attribution 儲存的單筆時間軸為所選 trial 目錄下的 `output/trial{id}_analysis.yaml`。兩者都可提供同一筆 trial 的 Replayer 時間軸。儲存前只檢查時間軸秒數，以及肇責段是否和所選索引列一致。

所選 trial 的新分析使用該筆 Analyzer 產生的全部 BEV 快照。重新開啟已分析 trial 會讀取已存結果，按下重新分析才呼叫模型。

合併請求使用 [single_trial_analysis_prompt.txt](../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) 和 [肇責段落](../app/llm_pipeline/prompt_templates/combined_liability_section.txt)，回傳一份 YAML。呼叫附上全部 BEV、context、action 和整份 27 頁 PDF。肇責段只寫所選列、A/B、比例、頁碼，以及時間軸上已有的秒數。程式只在這一列對得上時顯示比例。

2026-11-30 以 Batch 8、`3_cluster_s=0.8032` 重跑兩筆。提示先讓 8036 漏填比例、7342 誤用追撞列，調整後各再跑一次。留下的請求用量是 8036 輸入 102,607、輸出 8,529、估計 US$0.014525，7342 輸入 97,069、輸出 4,870、估計 US$0.012142。

| Trial | 正式輸出 | 核對結果 |
|---|---|---|
| 8036 · C2 非 medoid | [trial8036_analysis.yaml](../results/batch8/3_cluster_s=0.8032/cluster2/trial8036/output/trial8036_analysis.yaml) | 同向變換車道尚未完成就接觸。III.I.3、PDF 第 6 頁。CuttingIn 100% / Ego 0%。原因寫明 A 變換車道未注意安全距離追撞 B。 |
| 7342 · C2 medoid | [trial7342_medoid_analysis.yaml](../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/output/trial7342_medoid_analysis.yaml) | 同向側擦，沒有改判成追撞。比例空白。原因寫明沒有表格列對上這次側向接觸。Dashboard 側欄顯示 Trial 7342、No share assigned 和同一段原因。 |

已用本機 Trial 7944 的既有 medoid YAML 確認可重用 8 個時間軸事件。模型替身測試確認兩個新分析步驟收到相同的全部 9 張測試 BEV，重用時跳過時間軸呼叫。Dashboard 肇責測試 15 項通過，TypeScript 檢查通過。本輪未使用 API key，也未呼叫外部模型。

### 全文與 107 列索引檢視

已核對本機 PDF 的 SHA-256 與索引一致，並確認所選 trial 的入口把全文轉成文字、27 張頁圖和全部 107 列，與同一筆 BEV、context、action 及接觸線索放進一次模型請求。Dashboard 的 TypeScript 驗證器以第一筆雙車接觸核對角色所用車輛，再核對列號、項次、頁碼及表列比例。三車情境雖在索引中，這條驗證路徑以雙車為範圍。 [PDF 讀取器](../app/llm_pipeline/python/llm_pipeline/liability_rule_sources.py#L62) · [模型請求](../app/llm_pipeline/python/llm_pipeline/selected_medoid_analysis.py#L190) · [驗證器](../app/dashboard/src/app/api/trial-assessment/modelLiability.ts#L149)

**先補規則適用性。** 本機合成測試輸入「同向側擦」線索和正確抄寫的追撞分支 `路段同向事故-(三)-1`，驗證器回傳 `assigned`。同一筆改錯 PDF 頁碼則被拒。提示詞也會把航向變化當成尚未完成的變換車道，並以雙方橫向靠近推定雙方未保持安全間隔，即使缺跨線或碰撞面證據也要求填比例。優先調整這些規則：讓模型提議分支與角色，為每個必要條件及例外附時間與證據參照。只用可驗證的物理量排除矛盾，量測不足就保留未知。待唯一分支的適用條件有支持後，由程式用列號填入頁碼、項次與比例。適用性有疑問時仍保留時間軸及候選理由。 [現行提示詞](../app/llm_pipeline/prompt_templates/combined_liability_section.txt#L10)

**全文保留當基準，獨立測索引是否需要全部輸入。** 程式端持續使用同一份索引核對。固定模型版本、trial、BEV、輸出規格與後驗驗證，先比較「完整 PDF 圖文」與「完整 PDF 圖文加 107 列」，以衡量結構化索引的增益。PDF-only 組用章節、項次、頁碼與可辨認的原文分支對回索引，無法唯一對應就列入失敗或未知。再比較「精簡的完整索引加相關頁圖」，保留總則、同項次所有分支和例外，衡量是否能減少輸入而維持候選召回。現階段維持一次呼叫，第二次模型檢查只在有額外證據可提供時另行評估。

**先建立獨立答案。** 7342 和 8036 已用於調整提示詞，作為開發與回歸案例。現有 7342 YAML 顯示第 9 頁 50/50，8036 顯示第 6 頁 100/0，兩份 YAML 的 `allocation` 都缺新流程要求的 `id`。前面的 7342「比例空白」是較早一次執行的紀錄。正式評估另外留出未參與調提示詞的案例，由人工依原始回放與 PDF 記錄適用列、角色及未知條件，包含無匹配與證據不足。分開報告選列正確率、A/B 角色正確率、引用支持率、候選召回、錯配但發布比例率、覆蓋率、耗時和費用。本次本機核對通過 Dashboard 14 項與索引 1 項測試，未呼叫模型。

#### 逐篇原文核對

**Chain of Logic 的適用範圍。** §3 將規則、事實、問題分開，拆必要條件、建立邏輯式、逐條回答，再代回判定。§4 的八個 LegalBench 題型屬三種規則（個人管轄、六組多元管轄、J.Crew Blocker）。每題已提供規則和文字事實，答「是／否」。表 1 的四模型彙總平均為 79.3%，一般零樣本提示為 75.4%。表 2 的消融只測 GPT-3.5 的個人管轄任務。原實驗在答案含糊時會追問一次。這些結果支持測試逐條件判定，尚未測 BEV、從 107 列找規則、缺證據三態或事故分攤。 [正式版 §3–5](https://aclanthology.org/2024.findings-acl.159.pdf)

**在本案的最小落地。** 保留單次模型呼叫與既有時間軸。先人工覆核常混淆的同向 `(三)-1`、`(十三)-1`、`(十三)-2`，為各列定義必要條件、角色、分支及例外。模型回傳候選列和 `predicate_id / status / evidence_refs`。程式依已覆核的邏輯組合條件，並依通過的唯一列查表填比率。例：`(三)-1` 分開驗證 A 實際跨線、A 追撞 B、以及安全距離不足；只量到航向變化時，跨線留 `unknown`。`(十三)-2` 須分別核對 A 與 B 的安全間隔，雙方的橫向速度只是量測線索。對其餘尚無條件定義的列，保留為待覆核候選。核對結果適合在 Replayer 顯示成可點時間的條件表。 [索引](../data/liability/nlia-2014-05-index.json) · [現行提示詞](../app/llm_pipeline/prompt_templates/combined_liability_section.txt#L7)

下表涵蓋可從分享對話辨識的 24 篇論文。實測任務和建議套用方式分欄，所有建議仍需在我們的案例上驗證。

| 原文 | 實際測量 | 可以採用的調整 |
|---|---|---|
| [Chain of Logic（2024）](https://aclanthology.org/2024.findings-acl.159/) | 已知複合規則的是非題，八個 LegalBench 題型 | 逐條判定並核對 AND／OR／例外，優先處理常混淆分支 |
| [Connecting Symbolic Statutory Reasoning with Legal Information Extraction（2023）](https://aclanthology.org/2023.nllp-1.12/) | SARA 美國聯邦稅法案例的事實擷取與 Prolog 判定 | 分開測回放事實與規則運算，缺資料時維持未知，避免把缺資料當否定 |
| [ContractNLI（2021）](https://aclanthology.org/2021.findings-emnlp.164/) | 合約主張的支持、矛盾、未提及，以及支持片段定位 | 每項條件以三態和證據時間呈現，單獨測例外與證據是否足夠 |
| [Faithful Chain-of-Thought Reasoning（2023）](https://arxiv.org/abs/2301.13379) | 數學、規劃、多跳問答、關係推理，模型產生符號表示、程式求解 | 把查表與條件組合交給程式，另外驗證模型提取的條件 |
| [Grammar-Constrained Decoding（2023）](https://aclanthology.org/2023.emnlp-main.674/) | 資訊擷取、實體消歧和句法解析 | 可測限制輸出為合法列號或明確拒答，另算選列正確率 |
| [JSONSchemaBench（2025）](https://arxiv.org/abs/2501.10868) | 真實 JSON Schema 上的約束支援、效率與輸出品質 | 若採結構化輸出，檢查實際部署的模型是否支援所用約束 |
| [StructureBench（2026）](https://ijcai.org/proceedings/2026/267) | 小型裝置端模型的格式合法性與語意準確度 | 分開量格式通過率和語意正確率，模型規模與任務不同 |
| [GopherCite（2022）](https://arxiv.org/abs/2203.11147) | Natural Questions／ELI5 的引文與答案支持度，人評與拒答 | 確認引用在原文存在，再另外檢查它是否支持這筆 trial |
| [ALCE（2023）](https://aclanthology.org/2023.emnlp-main.398/) | 引用生成的答案正確性與引用支持度 | 為理由中的每個關鍵主張評估支持度與遺漏 |
| [Hallucination-Free?（2024）](https://arxiv.org/abs/2405.20362) | 商用美國法律研究工具的正確性、來源支持及拒答 | 對有效出處但結論無支持的案例獨立計錯 |
| [Table Meets LLM（2024）](https://www.microsoft.com/en-us/research/uploads/prod/2023/12/wsdm24-SUC.pdf) | 七種表格結構理解任務，測序列化與提示影響 | 測 PDF 附上結構化索引值不值得，固定其他輸入 |
| [DocVQA（2021）](https://arxiv.org/abs/2007.00398) | 文件影像問答，涵蓋文字與版面結構 | 對照原頁圖是否改善角色與條件理解，分開測文本效果 |
| [DATER（2023）](https://arxiv.org/abs/2301.13808) | 表格問答、TabFact 事實核對與 FeTaQA 長答案 | 試縮小表格範圍並分開測候選召回，保留同項次的例外 |
| [Chain-of-Table（2024）](https://arxiv.org/abs/2401.04398) | WikiTQ、TabFact 等任務中的逐步表格操作 | 可先由程式關聯同頁分支，現階段維持一次模型呼叫 |
| [LegalBench-RAG（2024）](https://arxiv.org/abs/2408.10343) | 人工標註法律原文片段的檢索 | 以可回查的完整規則分支為單位，候選召回與選列正確率分報 |
| [Lost in the Middle（2023 預印本）](https://arxiv.org/abs/2307.03172) | 多文件問答與鍵值檢索的證據位置效應 | 測固定資料下交換列順序會不會改變結果 |
| [Retrieval Augmented Generation or Long-Context LLMs?（2024）](https://arxiv.org/abs/2407.16833) | 公開問答及摘要上的表現與推理成本 | 把全文當配對基準，同時量效能與費用 |
| [Long Context vs. RAG: An Evaluation and Revisits（2025）](https://arxiv.org/abs/2501.01880) | 重檢問答資料與檢索方式，含排除不需外文證據的題目 | 讓測試題必須依賴 PDF 或情境證據，避免只看熟悉車名就答對 |
| [Loong（2024）](https://aclanthology.org/2024.emnlp-main.322/) | 跨文件找證據、比較、分組與推理 | 篩選時保留總則與例外，另算被漏掉的有效分支 |
| [Large Language Models Are Not Robust Multiple Choice Selectors（2024）](https://arxiv.org/abs/2309.03882) | 多選題的選項位置及選項識別碼偏誤 | 用固定列號、反轉列順序、交換車輛標籤做穩定性測試 |
| [Large Language Models Cannot Self-Correct Reasoning Yet（2024）](https://arxiv.org/abs/2310.01798) | 無外部回饋的推理自我修正 | 先維持一次呼叫，避免把普通重試當成驗證 |
| [CRITIC（2024）](https://arxiv.org/abs/2305.11738) | 外部工具回饋下的問答、數學程式與有害文字修正 | 日後測第二次呼叫時只提供具體矛盾與新證據 |
| [LLMs Cannot Find Reasoning Errors, but Can Correct Them Given the Error Location（2024）](https://aclanthology.org/2024.findings-acl.826/) | 推理錯誤定位與已知錯誤位置後的修正 | 若測重試，給出失敗條件 ID 與可核對證據，分開評估定位和改正 |
| [Selective Question Answering under Domain Shift（2020）](https://aclanthology.org/2020.acl-main.503/) | 問答領域轉移下的拒答、風險與覆蓋率 | 同時報告發布比例的覆蓋率、已發布正確率和錯誤發布數 |

## Liability attribution at a glance

The following notes document the earlier **Explain** workflow.

The local Analyzer measures which actor’s sideways movement produced the contact. The LLM, after **Explain**, states that finding in words. It does not assign a 50% / 50% or 70/30 share, and it does not write a police, insurance, or court finding. These two saved files have `explanation: null` because Explain was not clicked. The braking-test share is still computed and stored, and the screen does not show it.

```mermaid
flowchart LR
    Full["Full data"] --> Analyzer["trial_assessment.py<br/>collision_comparison.py"]
    Processed["Processed data<br/>medoid only"] --> Analyzer
    Analyzer --> File["trials/7752.json<br/>trials/7708.json"]
    Analyzer --> Screen["Dialog draws this response"]
    File -.->|"same bytes, written after the response"| Screen
    Screen -->|"Explain, only if an indexed contact exists"| LLM["Prompt + short evidence list"]
```

The dialog does not open the JSON file to draw the page. It POSTs `/api/trial-assessment`, draws that response, and the API writes the same JSON into `results/batch8/collision-assessments/trials/<trial>.json`. [index.json](../results/batch8/collision-assessments/index.json) only lists which trials have a file. The list is the same for the 3-cluster result and the 6-cluster result.

| | Trial 7752, medoid of cluster 3 | Trial 7708, other member of cluster 3 |
| --- | --- | --- |
| **Full data** | Membership, manifest, motion ZIP, `esmini_9_1775.csv`, `cluster3/raw/` | Motion ZIP only. No CSV and no raw cluster row of its own |
| **Processed data** | `cluster3/processed/` and `cluster3/trial_7752/processed/` | None |
| **Analyzer output** | [7752.json](../results/batch8/collision-assessments/trials/7752.json): contact at 12.12 s. CuttingIn’s sideways movement produces the overlap. The stored 4 of 4 / 4 of 4 share is not shown | [7708.json](../results/batch8/collision-assessments/trials/7708.json): lateral approach at 11.10 s, no contact, so no attribution |
| **Prompt** | The prompt is in the code. This saved run did not call it. **Explain** would send that prompt plus the short list below | The prompt is in the code. This trial has no indexed contact, so **Explain** stays off and the prompt is not called |
| **On screen** | Overview and Evidence. Overview names whose motion produced the contact | Overview and Evidence. No contact, so no attribution sentence |

Opening the dialog while the 3-cluster result is selected still binds `6_cluster_s=0.5947` for Trial 7752, because that is the run that indexes the trial. Trial 7708 is not a row in any run, so nothing is bound for it. The same handoff applies to the three-cluster C2 case, where Trial 7342 binds `esmini_9_1328.csv`.

### Full data

These files already exist. The dialog reads them and does not rewrite them.

| What | Folder | Trial 7752 | Trial 7708 |
| --- | --- | --- | --- |
| Which cluster the trial is in | `results/batch8/6_cluster_s=0.5947/clustering/` | [selectedClusteringResult.json](../results/batch8/6_cluster_s=0.5947/clustering/selectedClusteringResult.json), label 3 | Same file, label 3 |
| Medoid id, annotation hash, esmini index | `results/batch8/6_cluster_s=0.5947/` | [manifest.json](../results/batch8/6_cluster_s=0.5947/manifest.json), trial index 1775 | Not a row |
| Replay poses | `data/paper_casestudies/case3/` | [trajectories-249.zip](../data/paper_casestudies/case3/trajectories-249.zip) key `7752`. ZIP SHA-256 `83c3f04321c5a842476283c65805108170103ea0a9c42704bad60f5bfbb8a6ac` | Same ZIP, key `7708` |
| Box center, width, length | `simulation/ros/.cache/scenario_search/records/` | [esmini_9_1775.csv](../simulation/ros/.cache/scenario_search/records/esmini_9_1775.csv). SHA-256 `ae232a64e03826f8d29f51f5e40d0d6a6f528e0235eee682a38b14cc400d4d83` | No file |
| Cluster export | `results/batch8/6_cluster_s=0.5947/cluster3/raw/` | [cluster.json](../results/batch8/6_cluster_s=0.5947/cluster3/raw/cluster.json), [trajectory.csv](../results/batch8/6_cluster_s=0.5947/cluster3/raw/trajectory.csv) | Not written for this trial |

### Processed data

The dataset builder and labeller write these once, for the medoid. They are the process input to the assessment. Trial 7708 has no processed folder.

| What | Folder | File |
| --- | --- | --- |
| Actions, annotations, timeline | `results/batch8/6_cluster_s=0.5947/cluster3/processed/` | [action.yaml](../results/batch8/6_cluster_s=0.5947/cluster3/processed/action.yaml), [action_annotations.yaml](../results/batch8/6_cluster_s=0.5947/cluster3/processed/action_annotations.yaml), [context_medoid.md](../results/batch8/6_cluster_s=0.5947/cluster3/processed/context_medoid.md) |
| Nested copy of the same medoid | `results/batch8/6_cluster_s=0.5947/cluster3/trial_7752/processed/` | [action.yaml](../results/batch8/6_cluster_s=0.5947/cluster3/trial_7752/processed/action.yaml), [context.md](../results/batch8/6_cluster_s=0.5947/cluster3/trial_7752/processed/context.md) |

### Analyzer output

Stored in `results/batch8/collision-assessments/trials/`. The screen shows this content because the POST returns it. The file is the saved copy.

**[7752.json](../results/batch8/collision-assessments/trials/7752.json).** Geometry check `verified`, `box_center`, 11 indexed annotations. Ego **5.17 × 2.20 m**, CuttingIn **5.04 × 2.20 m**, Parking **6.04 × 2.50 m**. Contact reproduced at **12.120 s**. From **9.70 s** to **12.12 s**, lateral separation goes from **3.54 m** to **1.75 m**. CuttingIn closes **1.933 m**. Ego’s lateral movement is **−0.144 m**. Center gap goes from **4.48 m** to **5.16 m**. Holding CuttingIn’s lateral path removes the sampled contact. Holding Ego’s leaves a sampled contact at **11.5 s**. Context SHA-256 `c3d0d78a6a493b1d72f516324dd239e3434ea7f0587f301ee469490a0cd4fddd`. Motion SHA-256 `63117bb39066d93c4cd9c24d901b41688913c9630ab98ab6c79a42f80e40d129`.

Reference sensor **120° / 40 m**, delay **0.5 s**, brake **5.0 m/s²**: CuttingIn never enters the sensor envelope. Ego trigger **8.70 s**, response **9.20 s**, stopping distance **2.11 m**, no sampled overlap. Fixed grid **0.5 s and 1.0 s** by **5.0 and 8.2 m/s²**: CuttingIn **4 of 4**, Ego **4 of 4**, share **50% / 50%**. Parking is outside the pair. The archived timeline: Ego slows at **8.10 s** with **3.9 m** body clearance, near miss at **11.00 s** with **0.2 m**, contact at **12.12 s** with Ego **0.2 m/s** and CuttingIn **2.81 m/s**. [context_medoid.md](../results/batch8/6_cluster_s=0.5947/cluster3/processed/context_medoid.md)

**[7708.json](../results/batch8/collision-assessments/trials/7708.json).** `indexed_annotations: 0`, no geometry check, no baseline. Motion **0.00–11.64 s**. Closest center gap **3.29 m** at **11.10 s** (lateral **−2.87 m**, longitudinal **−1.61 m** relative to CuttingIn). Assumed **4.50 × 1.80 m** boxes do not overlap. The cluster export still marks the trial failed. That flag is not a geometry result. Motion SHA-256 `ce8a6328d7e11c1cb3490fb8cb845d934efcaa7114ff33b37da10c071c982d84`. `model_status` is `insufficient_evidence`.

### Prompt

The earlier Explain prompt, `liability_attribution_prompt.txt`, and the earlier Share prompt, `liability_share_prompt.txt`, were removed. Analyze liability attribution does not load them. [trial_assessment_explanation.py](../app/llm_pipeline/python/llm_pipeline/trial_assessment_explanation.py) still names the old Explain file; that path is not the selected-trial call. The old prompt was sent only when **Explain** was clicked and the trial had an indexed contact. The user message is one line, `Use this JSON evidence and return JSON only.`, plus a short evidence list built by `explanationContext()` in [evidence.ts](../app/dashboard/src/app/api/trial-assessment/evidence.ts). Raw tracks, the CSV, images, source URLs, and the braking-test rows stay on the server. The model must return three fields and cite at most three evidence ids each. `conditional` stays null. The prose must not contain digits or a percentage split.

| Returned field | What it may say |
| --- | --- |
| `observed` | Contact or near miss, citing that event |
| `interpretation` | Names one actor only when a cited row says holding that actor’s path removes the contact and holding the other leaves it. Otherwise it says the measurement does not single out one actor |
| `conditional` | Always `null` |

For Trial 7752, Explain was not clicked. If it were, the evidence list would be the contact, the nearby actions and clearances, and the lateral-closing row. It would not include the raw poses or the braking-grid rows.

| Id | Kind | Text the model would see |
| --- | --- | --- |
| `e1` | contact | CuttingIn ↔ Ego at 12.12 s |
| `e5` | contributor | Lateral approach at 11 s, center gap 3.44 m |
| `e8` | motion | Ego decelerating, 10.5–12.12 s |
| `e10` | archived action | Ego began slowing at 8.1 s, body clearance 3.9 m |
| `e11`–`e13`, `e15`–`e20` | archived geometry | Body clearance from 1.70 m at 9.3 s down to 0.00 m at 12.12 s |
| `e14` | archived action | Ego slowing again at 10.5 s, body clearance 0.5 m |
| `e21` | contributor | Lateral separation 3.54 m to 1.75 m, CuttingIn the larger movement |

Trial 7708 has no contact and no indexed interaction, so `explanationContext()` returns an empty list and the API never calls the model.

`interpretReview()` drops a sentence that cites a missing id, cites a response row as an observation, or uses a forbidden word such as fault or liability. A valid id does not prove every clause follows from the source. The Analyzer measures whose movement produced the contact. The model states that measurement. [Design sources](CollisionAssessment_Review.md#stage-7--design-and-archive-audit)

### How the Analyzer uses those files

| Stage | What the code uses and does | Why |
| --- | --- | --- |
| **Resolve the medoid** | `dataset_builder.py` gets the medoid and trial metadata from the saved analysis. `csv_roadid_loader.py` reads the local CSV for the manifest’s esmini batch and trial index. `sim_labeller.py` turns sampled observations and map context into `raw/trajectory.csv` and temporary labeller metadata. | Dashboard IDs and esmini file IDs serve different purposes. In the six-cluster run, Trial 7752 maps to `esmini_9_1775.csv`. In the three-cluster demo, Trial 7342 maps to `esmini_9_1328.csv`. The manifest supplies that mapping. The assessment request reuses these artifacts and does not trigger a simulator run. [Dataset builder](../app/analyzer/src/dataset_builder.py#L1830) · [Six-cluster manifest](../results/batch8/6_cluster_s=0.5947/manifest.json) · [C2 manifest](../results/batch8/3_cluster_s=0.8032/manifest.json) |
| **Build the action and context artifacts** | `labeller.py` labels actions and interactions. `collision_vehicle.py` prefers a usable trial collision event and falls back to polygon-based inference. `action_annotations.py` turns the resulting `action.yaml` into trial-bound actor intervals and indexes the annotation SHA-256. `conflict_frame_selector.py` formats selected times, speed, relative position, body clearance and optional frame references for `context_medoid.md`. | The exported outcome can flag a failure. The action artifacts describe which actors were involved, what they did and when. “Slowing” is derived from vehicle motion and leaves the actual brake command unknown. [Event resolver](../app/analyzer/src/collision_vehicle.py#L300) · [Annotation builder](../app/analyzer/src/action_annotations.py) · [Timeline formatter](../app/analyzer/src/conflict_frame_selector.py#L1526) |
| **Bind the replay to its evidence** | Replayer sends the selected trial’s `[time, x, y, yaw]` samples. The API uses the open clustering when that run indexes the trial, otherwise another run in the batch that does. Trial 7752 binds `6_cluster_s=0.5947`. Trial 7708 binds nothing. The response is what the dialog draws, and the same JSON is then written under `results/batch8/collision-assessments/trials/`. | The dialog does not read the saved file to paint the screen. Looking up the indexing run is what keeps Trial 7752 visible when the 3-cluster result is selected. [Dialog](../app/dashboard/src/app/batch/%5Bid%5D/_components/TrialAssessment.tsx) · [Route](../app/dashboard/src/app/api/trial-assessment/route.ts) · [Binding](../app/dashboard/src/app/api/trial-assessment/evidence.ts) |
| **Check contact and coverage** | `trial_assessment.py` deduplicates contact by actor pair and time, then checks oriented vehicle footprints at shared timestamps. A verified baseline requires matching footprints, sufficient synchronized coverage and reproduced overlap within one replay sample of the indexed contact. Approximate overlap can still appear as supporting evidence with its status. | A pass/fail marker or overlap using assumed dimensions cannot by itself qualify a collision for the braking chart. This gate also keeps a near miss separate from contact. [Local Analyzer](../app/analyzer/src/trial_assessment.py) |
| **Evaluate different braking responses** | `collision_comparison.py` estimates speed from consecutive replay positions in this assessment path. It projects constant-speed, fixed-heading motion over 2 seconds in 0.1-second steps to find a possible conflict. It adds the assumed response delay, starts at the next synchronized sample before contact, and applies fixed-heading constant deceleration. The other vehicle follows its archived track. Overlap is checked at replay samples through the original contact time. | Changing one vehicle at a time makes the model comparison inspectable. It evaluates specific braking alternatives. Historical detection, steering feasibility and how the other driver would react require more evidence. [Response model](../app/analyzer/src/collision_comparison.py) |

Earlier saved reports retain the historical braking grid. New assessment reports omit it. The examples below record what the earlier prototype calculated.

### Cases for discussion

| Case | What the current pipeline can explain |
| --- | --- |
| **Batch 8 · C2 / 7342** | At **5.40 s**, Ego began accelerating at **6.5 m/s**. CuttingIn was **16.4 m ahead**, with **12.1 m** between the vehicle bodies. Ego began slowing at **8.20 s** with **3.6 m** of body clearance. Contact was at **10.70 s**. Changing CuttingIn alone prevented modeled contact in **4 of 4** tests and changing Ego alone did so in **2 of 4**. Of the six successes, CuttingIn accounts for **66.7%** and Ego for **33.3%**. Parking was outside this contact pair. |
| **Batch 8 · C0 / 8026** | Near miss at **9.70 s**. The explanation uses Ego’s slowing and the observed approach. No braking chart is shown. |
| **Batch 9 · C3 / 10230** | Verified converging-path contact between Ego and Opposite at **18.94 s**. Each vehicle prevented modeled contact in **4 of 4** tests, giving **50% each**. |
| **Batch 9 · C2 / 10709** | Verified contact with Parking at **14.08 s**. The action intervals show Ego slowing and Parking stopped through contact. Neither vehicle had an evaluable braking response, so the chart is unavailable. |

On the verified C2 report, an earlier Explain cited `e8` and `e10` for the sequence and `e15` for zero clearance. The current prompt no longer receives the braking-grid rows. For C2, use **What happened before contact** to verify the archived action sequence. The attribution sentence names the actor whose measured movement produced the overlap. A cited insurance-table share is the next step in [Cited liability share](#cited-liability-share). [C2 medoid context](../results/batch8/3_cluster_s=0.8032/cluster2/processed/context_medoid.md) · [Case results and API costs](CollisionAssessment_Review.md#stage-10--final-acceptance)

## 避碰比較的實作提案

### Latest tested start in Replayer

Collision Avoidability checks recorded start samples from latest to earliest for brake-and-hold at **3.5** and **5.0 m/s²** along Ego’s recorded route. For an eligible rear approach it also checks **1.25 m/s²** acceleration toward the lower of the recorded Ego peak speed and the other actor’s final speed plus **1.25 m/s**. The Replayer shows the passing start, lead time, conservative body gap at the start, and the next later test. Click a time to show its trace. CSV and JSON report downloads use the selected profile. Trace deduplication happens after the checks.

The **5.0 m/s²** setting is an assumed achieved deceleration. VSCC Attachment 100 §5.2.1.2 specifies a minimum AEBS command for the stated test conditions. The explanation links to page 4 of the attachment and the official download is available from the [VSCC publication](https://www.vscc.org.tw/Home/Content/3505).

- [x] **Trial 7342 conditional check** · The original `scenario_1328.xosc` is missing. In Replayer, select **Generate avoidance trajectories**, then **Compare with saved traffic**. With the same saved continuation from Trial 11671, **3.5 m/s²** passed at **9.300 s** with a **1.91 m** gap bound, and **5.0 m/s²** passed at **9.600 s** with a **1.38 m** gap bound. The next later tests failed at **9.400 s** and **9.700 s**, respectively. Some later samples remain unresolved. Both searches evaluate through **16.60 s**, including modeled traffic after contact.
- [x] **Acceleration regression** · A synthetic rear-approach case passed at **2.300 s** and failed at **2.400 s**. Adding a parked vehicle ahead removed the passing acceleration.
- [ ] **Live Trial 7342 scenario verification** · Restore the matching filled scenario to test whether the original traffic remains valid for each intervention.

**先前的鄰近案例比較提案。** Phase A 的 Analyzer 計算條件式結果，Phase B 在同一個 Replayer 顯示原回放、鄰近對照與重算路徑。肇責欄仍使用自己的證據。第一筆驗收用 Batch 8 C2 / Trial 7342，其原始接觸已以對應的 esmini 車身資料重現於 10.697 s。「7 s 加速 0.2 m/s」是待測假設。

```mermaid
flowchart LR
    A["選取一筆碰撞 trial"] --> B["重現基準接觸"]
    A --> C["找同場景未碰撞對照"]
    C --> D["從差異提出候選應對"]
    B --> E["在原 trial 掃描應對及介入時點"]
    D --> E
    E --> F["檢查全程間距、車輛限制與敏感度"]
    F --> G["Replayer 同步顯示原回放與方案"]
```

| 步驟 | 具體做法 |
| --- | --- |
| **1. 確認基準** | 綁定 batch、run、trial、車輛、軌跡和車身尺寸。重現接觸車對與時間，容差沿用一個原始取樣間隔。確認從介入前到原接觸後都有同步軌跡，定義何時算衝突已解除。基準無法重現時，保留已錄對照，可避免性顯示資料不足。 |
| **2. 找鄰近未碰撞案例** | 重用 closest-pair 的標準化參數距離和配對視覺，新增以選取 trial 為中心的檢索。先比場景、道路、角色及可驗證的 ADS 版本，再依來車速度、啟動延遲及碰撞前的相對姿態逐欄設門檻。起步保留最多三個符合門檻的對照，顯示每欄差值。以可在兩筆辨識的物理事件對齊，例如進入合流區。碰撞後的投影和結果只供回顧。只有整段投影或版本未知時標示探索性。沒有鄰居時照測預先定義的應對。 [現有配對工具](../app/analyzer/src/parameter_space_pair_packs.py) |
| **3. 定義可執行的 Ego 應對** | 從原 trial 的位置、速度和航向連續起算。初版先測維持原行為、提前鬆油門讓行、延遲後制動、以及小幅調高或降低目標速度。以 7 s 為例，將該時刻基準速度加 0.2 m/s 作目標，依加速度與加加速度上限逐步到達，先固定維持 1 s，再依同樣限制回到參考速度。分開記錄決策時點、假設延遲和實際開始改變的時點。只有可核對路界、車道與轉向限制時才加入橫向應對。 |
| **4. 掃描時點與能力** | Python 從有可用資訊的時點到接觸前，先每 0.5 s 掃描，再在結果轉換區間依資料解析度細查。先測 0.5、1.0 s 反應延遲及至少兩個煞車能力值，並擾動時間與車身尺寸。VSCC 5.0 m/s² 可當一組假設可達的減速度，另記來源所載為指定試驗的煞車指令。第一版保留其他車的原軌跡。提早禮讓必須能由當時可用的資訊觸發。歷史感知不明時，觸發條件標為假設。 [既有縱向模型](../app/analyzer/src/collision_comparison.py) · [VSCC 適用性與限制](ExternalEvidence_ResearchReview.md#2-台灣車輛安全檢測基準1150626-版) |
| **5. 判定和保存** | 每組檢查 Ego 與所有覆蓋車輛的車身最小間距、第一次接觸、道路邊界，以及原接觸後是否出現新衝突。對最小間距附近加密取樣，未收斂或覆蓋不足時回報未知。輸出「測試條件下未接觸」「仍有接觸」「在已檢查區間僅延後接觸」或「資料不足」。找出連續有效的介入時間窗，優先呈現對參數擾動仍有餘裕的方案。沒有方案過關時回報「本次所測方案皆未證實避開」。建議在選取 trial 的 `processed/avoidance_comparison/` 依輸入與設定雜湊保存結果及可回放軌跡。 |

**Replayer 操作。** 選取 trial → **Avoidance comparison** → 切換 **Archived comparison** 或 **Tested response**。前者顯示兩筆 trial ID、對齊事件及兩邊各自的實際時間，後者保留原回放並加上重算的 Ego 路徑。側欄只先顯示策略、介入時間窗、最小間距與結果。點時間跳到分歧、最近距離或接觸，再展開控制設定與來源。畫面用線型和文字區別原始與重算路徑。

**研究比較。** 已錄鄰居可找出人能理解的策略線索，但有 NPC 差異。只用停車距離公式可作靜止障礙物基準，處理不了多車側擦和追撞。建議先用確定性軌跡重算，並用「只有預設策略」當對照組，檢查鄰居是否增加可行方案、拓寬介入時間窗，或只增加計算。可達集分析有機會判定給定狀態及能力下的可行性，需要經驗證的動力、道路及其他車行為範圍。閉迴路重跑可查其他車是否因 Ego 介入而改變行為，需要對應的場景與控制版本。後兩者留待前述資料具備。LLM 可整理已計算的方案與來源，軌跡和結果由 Python 決定。 [Waymo 反事實事故重建](https://waymo.com/research/collision-avoidance-effectiveness-of-an-automated/) · [FHWA 衝突評估方法](https://www.fhwa.dot.gov/publications/research/safety/08051/02.cfm)

### 驗收清單

- [ ] **Batch 8 C2 / 7342** · 先重現 10.697 s 接觸。分開檢查提早讓行與晚期改速，包含 7 s / +0.2 m/s；記錄哪些條件通過、失敗或資料不足。用同一批設定比較有無鄰居提供方案的差異。
- [ ] **Batch 9 / 10709（Parking）與 Ego 被追撞案例** · 停車案例檢查前方可用距離與制動；被追撞先用有接觸真值的合成案例，檢查 Ego 煞車是否反而減少後方間距，以及加速是否造成前方新衝突。補入身分和車身已核對的真實回放再比較。
- [ ] **防止錯判** · 涵蓋近失、接觸延後、其他車新接觸、時間窗不連續、取樣間接觸、座標偏移或回放太早結束。資料不足時不顯示成功。
- [ ] **瀏覽器** · 點三種事件時間確認雙畫面同步。切換 trial 後檢查方案、來源與路徑一併更新。確認推估只在所列假設及覆蓋範圍內有效。

## Cited liability share

The latest **Analyze liability attribution** workflow writes a fresh `trial_ID_analysis.yaml` and displays its own replay markers. Use the [updated workflow, BEV plan and tests](SelectedTrial_BEV_Plan.md). The following retained notes describe the earlier Share flow and archive verification.

The Replayer side panel now opens for the selected trial and shows **Liability split**, **Why this result?**, and **Sources**. The selected-trial YAML retains the supporting facts. The Share model uses a short slice of those facts and the existing medoid timeline as background. Any split uses a verified May 2014 NLIA table branch. The model identifies evidence and actor roles. The server validates the result and supplies the published percentages.

Use **Saves → Payload saves → lab_casestudy3-3.zip** on [Batch 8](http://127.0.0.1:13000/batch/8), then choose `6_cluster_s=0.5947` → **C3 medoid** → **Liability attribution**. This opens Trial 7752.

- In `6_cluster_s=0.5947`, Trial 7752 is the C3 medoid. Its selected analysis is [medoid_analysis.yaml](../results/batch8/6_cluster_s=0.5947/cluster3/output/medoid_analysis.yaml). The older narrative is [medoid_trial.yaml](../results/batch8/6_cluster_s=0.5947/cluster3/output/medoid_trial.yaml).
- In `3_cluster_s=0.8032`, the same trial is a regular member. Its file is [trial_7752_analysis.yaml](../results/batch8/3_cluster_s=0.8032/selected_trials/trial_7752/output/trial_7752_analysis.yaml). The six-cluster sources agree on the simulator recording and annotation bytes, so the three-cluster view can reuse that evidence and still maintain its own report.
- The model receives verified contact, nearby replay facts and markers, and a separately labelled excerpt of the archived medoid timeline on eligible Share requests. Only reviewed condition evidence can support a share. Trial 7752 shows contact at **12.12 s** with **No share assigned** in either view.

- [x] The selected-trial route writes separate medoid and non-medoid evidence files and keeps the legacy medoid file readable.
- [x] Offline with the existing archives, Trial 7752 verified contact at **12.12 s**. The route also returned the **8.10 s** and **11.00 s** legacy review markers and the candidate Article 98(1)(6) and NLIA page 7 links. The result was **No share assigned**, since lane entry, spacing, impact direction and road rules still need verification.
- [x] Trial 7708 produced its own assessment with contact unavailable. Scoped storage tests rejected a damaged report and a failed write.
- [x] Chromium used the existing Batch 8 Payload save and selected `6_cluster_s=0.5947` → **C3 medoid**. In **Liability attribution**, Trial 7752 showed **No share assigned**. Keyboard activation moved the clock to **8.10**, **11.00** and **12.12 s** with the panel open.
- [x] The tested browser showed the highlighted candidate row on PDF page 7 and the official lane-change clause links. The wide side panel and narrow stacked panel both rendered. Returning to the three-cluster run and selecting 7342 cleared the 7752 result.
- [x] Both Batch 8 browser passes verified Trial 7708 as contact unavailable, with the 7752 contact and sources cleared.
- [x] Gemini returned a valid **100% / 0%** split for the controlled synthetic case. Chromium rendered that response with both actor labels, the bar, the linked reason and the cited article. The real trial stayed unassigned.
- [x] Both browser passes on **lab_casestudy1_twoAVs-1.zip** (Batch 7) and **lab_casestudy2-3.zip** (Batch 9) retained the selected-trial result. Batch 7 has no verified contact for 2952 or 2951. Batch 9 verified contacts for 10230 at **18.94 s** and 10709 at **14.077 s**. Trial 9072 has no verified contact. Each case showed **No share assigned**.

[Build record and remaining acceptance cases](LiabilityAttribution_Plan.md#progress-record)

## Appendix

Annotations are written by `action_annotations.py` and [build_phase_b_annotations.py](../scripts/build_phase_b_annotations.py). Example: [cluster0 annotations](../results/batch8/3_cluster_s=0.8032/cluster0/processed/action_annotations.yaml). Nested Phase A cards require a matching trajectory hash. Legacy medoid YAML and saved ZIPs stay readable. `actor_narrative.yaml` is not the live label source.

Motion ZIP `data/paper_casestudies/case3/trajectories-249.zip` has exactly 3,000 trial keys, including 8026. SHA-256 `83c3f04321c5a842476283c65805108170103ea0a9c42704bad60f5bfbb8a6ac`. Heatmap ZIP SHA-256 `72bfaf92591136e2edda20fd5837d44245241c34cfb7b5c39a23a83e8c77e3db`. The unused Heatmap `GetBatchImages` fetch was removed; Payload crop PNGs 22250–22257 matched pairwise and returned HTTP 200. Crop appearance still needs a look.

| Source | Entry | ZIP SHA-256 |
| --- | --- | --- |
| Local `casestudy3.zip` | `sc1_please-1.json` | `bdd797072ddad6e81439cae15a5da519622c162acecbe45fd77dc85a15a24ad8` |
| Payload 208, `lab_casestudy3-3.zip` | `sc1_please-1.json` | `85fe9f0c096b3896489db3a6133236e24cabd80ca19839295967da3bdee88292` |
| Payload 210, uniqueness cache | `trajectories.json` | `f1be4edade9306a5ecd7a7259230bbfc5a5a77cf959577c7996ac2a173d0ddac` |

The demo pins clustering entry 415 and `3_cluster_s=0.8032`. Uploaded ZIPs have no `selected.json`. They share the ITRI trial list and 488 full-mode clustering entries, but 208 differs in `fullHeatmaps` and 210 differs in three `mfpca` fields. The picker uses 210 when valid and falls back to 208. Legacy motion and heatmap ZIP document IDs 22249 and 22248 returned 404 on the configured host; audited local copies matched the old URLs byte for byte. The Heatmap panel reads the separate PNG documents. The archived loader preserves those references and resolves them against the configured Payload server, where all eight matched the documented digests.

| PNG | SHA-256 |
| --- | --- |
| 22250 | `a367af2b6cf482a193d413f5da8bd0416d057db8ca5e7bf0be47b209071dc004` |
| 22251 | `191b240589228f06210d364b241da174a17de73c5b4ba7930e02888f8e82a6f4` |
| 22252 | `731a8293bf068a4e59cd8522b6f54b27a02a2dd78dae082e9d4c18f72cf01b97` |
| 22253 | `788285718d483e756812252509cd68731bf06e5d40c9b20a0d707c56b9d24da5` |
| 22254 | `125260320645990c7399d7bd0db79970688bcc44961a64c98ef6c34e4e7d3090` |
| 22255 | `287416ec3c8573a6c5223d34ec8a8218fb39376ab6352e26cb32d408c4d072eb` |
| 22256 | `fbb2e811851b7f8742d82aee107ef001750abc0e299c8117323a583ede263ec6` |
| 22257 | `de7666d9755fd7c5b7bd909b378ff3ab8d87003ee8664fc2665116bcea431dd2` |

A rounded-silhouette rebuild uses `--output-variant NAME` and must not overwrite the demo. Phase C may read these annotations and their status fields.
