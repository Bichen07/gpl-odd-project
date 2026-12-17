# Shen 等人：視覺化自然語言介面調查

筆記對應論文 *Towards Natural Language Interfaces for Data Visualization: A Survey*（Leixian Shen 等人，*IEEE TVCG*, vol. 29, no. 6, 2023；DOI [10.1109/TVCG.2022.3148007](https://doi.org/10.1109/TVCG.2022.3148007)）。PDF 每頁上方印的是期刊頁碼 **3121–3137**。下面的「p.3124」就是這個頁碼。PDF 閱讀器頁數 = 期刊頁碼 − 3120，所以 p.3121 是 PDF 第 1 頁。

引文是論文原句。「本專案」是我們的用法，不是論文的結論。論文沒有碰撞時間、感知時刻、煞車能力或法律責任的算法。

## 快速結論與目前進度

**有幫助，最直接對應 Phase B、C、D。** 會議計畫 §Phase B 的兩個引用各有用途。Shen 等人把自然語言視覺分析分成七個可反覆使用的環節，讓我們能分別設計「畫面如何呈現證據」「下一句如何知道在問哪台車」「哪些操作需要使用者確認」。Tableau Pulse 則提供產品介面的例子：先以已計算的事實產生簡短摘要，再讓人進入帶圖、來源和追問的探索頁。專案採用這種逐層展開細節的方式，碰撞與 ODD 的計算由本專案的 Analyzer 和資料規則提供。 [Shen 等人論文全文](https://arxiv.org/html/2109.03506v2) · [Tableau Pulse 官方文件](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) · [會議計畫的研究依據](../1016-1020meeting_plan.md#152-phase-b--replayer-and-evidence-first-explanation)

| 設計問題 | 目前 Dashboard 的對應 | 驗證到哪裡 |
| --- | --- | --- |
| **Presentation**（§10）怎麼讓文字對準它解釋的圖形？ | Phase B 把短動作標籤放在對應車輛旁。點標籤再看時間、數值、單位、狀態及來源。 | Batch 8 的 9.70 s CuttingIn 標籤可展開，看到由 Analyzer 衍生的 4.45 m 和 2.25 s。 [Phase B](../plan1016-1020/archive/Phase_A-F_History.md#phase-b) |
| **Dialogue management**（§9）「這裡」和「這台車」指什麼？ | Phase C 的 **Ask about this moment** 帶入目前試行與播放時間，已選 actor 則一併傳入。換存檔後清除舊的播放與指稱上下文。 | Chromium 驗過 9.70 s 的固定上下文會失效，新詢問使用 0 s。 [Phase C](../plan1016-1020/archive/Phase_A-F_History.md#phase-c) |
| **Human interaction**（§8）建議和操作怎麼分開？ | Phase C 的文字建議可關閉。Phase D 的 seek、證據報告及碰撞窗走可見預覽與明確確認。 | 已驗證取消、同一瀏覽器、短效一次核准及來源雜湊。這些執行規則是本專案的設計。 [Phase D](../plan1016-1020/archive/Phase_A-F_History.md#phase-d) |
| **Progressive disclosure**（Tableau 產品參考）要先顯示多少？ | Phase E 先列兩個資料群和不能合併邊界的原因，六組 run 的比對藏在 **Run-pair details**，仍可追到各自的原生 JSON。 | Chromium 驗過 Batch 8／9、預設收合及 native 來源雜湊。這是同一個呈現原則的延伸。比對是否能合併取決於本專案的 AVS 來源與取樣證據。 [Phase E](../plan1016-1020/archive/Phase_A-F_History.md#phase-e) |
| **Evaluation**（§11.5）如何證明有幫助？ | Phase F 已建立 40 個固定案例，涵蓋畫面指稱、證據限制、跨情境、權限和對抗問題。其中 32 個模型輸入可重現匯出，8 個屬於程式權限驗證。 | 本機匯出可重現。模型比較、實際操作者的任務表現和語音尚未完成。現有瀏覽器測試能證明功能可操作，使用者是否更快找到正確來源仍待量測。 [Phase F](../plan1016-1020/archive/Phase_A-F_History.md#phase-f) |

寫論文時可用這篇調查來解釋介面的分工，用 Tableau 文件交代呈現模式的來源，再用本專案的驗收結果說明目前做到了什麼。如果要衡量呈現模式是否有幫助，可在同一段重播上比較「原來的群集摘要」與「車旁短標籤加證據面板」，記錄正確辨識 actor、找到來源所需時間，以及把 `derived` 誤認成 `recorded` 的次數。這是建議的評估問題，目前沒有結果。

可放進研究方法的寫法：

> 本系統參考 Shen 等人的視覺化自然語言介面分類，將證據計算、畫面呈現、對話上下文及操作確認分開設計。分析者可在重播畫面先閱讀車旁註記，再查閱量化證據與來源，也可用自然語言詢問所選試行與當前時間點。

這段描述設計來源與已實作流程。若要寫成「縮短找證據的時間」或「降低誤判」，需另附任務評估結果。

## 1. 論文在做什麼

它整理 2000–2021 年「自然語言進去、視覺化出來」的系統，最後留下 57 篇，並用七段管線分類。自然語言是點選介面的補充，不是取代畫面操作。

| 主張 | 頁碼 | 論文原句 |
| --- | --- | --- |
| 定義 | p.3121，摘要與 §1 | “V-NLIs accept the user’s natural language queries (e.g., ‘visualize the distribution of budget as a histogram’) as input and output appropriate visualizations.” |
| 它是補充輸入 | p.3121，§1 | “a complementary input modality to traditional WIMP interaction.” |
| 三個困難 | p.3121，§1 | “the ambiguous and underspecified nature of human language, the complexity of maintaining context in a conversational flow, and the lack of discoverability (communicating to users what the system can do).” |
| 篩選結果 | p.3123，§2.2 | “Finally, we collected 57 papers about V-NLI that accepts natural language as input and outputs visualizations.” |
| 商業例子 | p.3121–3122，§1 | “IBM firstly published their NL-based cognitive service, Watson Analytics, in 2014. Microsoft Power BI’s Q&A and Tableau’s Ask data were announced in 2018 and 2019, respectively.” |
| 七段名稱 | p.3123，Fig. 3 | “(A) Query Interpretation, (B) Data Transformation, (C) Visual Mapping, (D) View Transformation, (E) Human Interaction, (F) Dialogue Management, and (G) Presentation.” |
| 一句話可跨段 | p.3124，§3 末 | “A single utterance can cover multiple stages (e.g., data transformation, visual mapping, and human interaction), and users can iterate over any of these stages. An utterance can also be interpreted contextually.” |

七段的順序是分類用的，不是規定使用者必須先問完才准看圖。同一句可以同時要求算資料、改編碼、改互動；下一句還要看目前畫面。

## 2. 七段各自的內容

### A. Query Interpretation，問句解釋 — §4，p.3124–3127

這一段把一句話變成後續各段能用的結構：任務、資料欄位、篩選條件，以及句子沒說清楚時要不要補預設。

論文把這段拆成四件工作。

1. **語意和句法。** p.3124，§4.1 列出 “tokenization, identifying parts-of-speech (POS) tags, recognizing name entities, removing stop words, performing stemming, creating a dependency tree, generating N-grams.” FlowSense 用 Stanford SEMPRE 把句子畫成 parse tree。多數系統直接接 CoreNLP、NLTK、SpaCy 這類通用工具。p.3124 的討論說這些工具 “are trained on NLP datasets, thus lacking adequate consideration of visualization elements (e.g., mark, visual channel, and encoding property).”
2. **任務推論。** p.3125，§4.2.1 引用 Amar 等人的十個低階任務，例如看分布、找集群、算導出值、看相關、找極端值。p.3126–3127，§4.2.2 說 “Most systems infer the analytic tasks by comparing the query tokens to a pre-defined list of task keywords.” NL4DV 只實作其中五個：“Correlation, Distribution, Derived Value, Trend, and Filter.” 詞表例子是 Correlation 含 “correlate, relationship”，Distribution 含 “range, spread”。
3. **資料欄位。** 欄位可以明講，也可以用別名。p.3127，§4.3：“NL4DV maintains an alias map and allows developers to configure aliases (e.g., GDP for Gross domestic product and investment for production budget).” 它用字面相似和 WordNet 語意相似去對欄位。
4. **含糊句的預設。** p.3127，§4.4 定義：“An input query will be underspecified if it lacks enough information for the system to infer data attributes and perform filtering.” Sentifiers 的例子是使用者說 “where is it unsafe”，系統 “associates ‘unsafe’ with the magnitude attribute. A top N filter of magnitude six and higher is applied.”

調查看到的失敗：

- p.3127，§4.3 Discussion：“most V-NLIs are primarily geared to support specification-oriented queries like examples in their manual … when it comes to underspecified or vague queries (e.g., include synonym, abbreviation, and terminology in different fields), these systems often fail to generate appropriate visualizations.”
- p.3127，§4.4 Discussion：“users’ explicit judgments for the same utterance can differ significantly.” 所以同一句不該只有一個自動預設。
- p.3127，§4.2.2 Discussion：系統裡的任務通常只是那十個低階任務的子集，規則比對占多數。

**對我們的幫助。** 問句先分類，再決定能不能對上已知欄位。對不上就失敗或問人，不把 “unsafe” 這種詞自動變成一個門檻。領域詞要有別名表，不能指望通用剖析器認得 CuttingIn、TTC、`derived`。

**目前實作。** Phase C 已完成，但沒有照 NL4DV 做關鍵詞任務分類。做的是五路範圍：Project evidence、interface/method、general background、analysis proposal、unsupported。伺服器驗證 `analysis_state/v1`，選取的試行、播放時間和點到的 actor 會進上下文。選取證據的回答會先核對 manifest 和註記雜湊，再回傳衍生註記。沒有選到註記時回 unavailable。程式碼沒有呼叫論文裡的 CoreNLP 或詞表。

### B. Data Transformation，資料轉換 — §5，p.3128

這一段在原始資料上做彙總、分箱、分組，得到真正要看的子集或數值。圖是這段結果的一種呈現，不是這段本身。

| 主張 | 頁碼 | 論文原句 |
| --- | --- | --- |
| 目的 | p.3128，§5.1 | “A consensus is that the purpose of visualization is insights, not pictures. A ‘boring’ dataset may become ‘interesting’ after data transformations (e.g., aggregation, binning, and grouping).” |
| 依資料型態 | p.3128，§5.1 | 時間資料做 temporal binning；數值資料做 “count, average, and sum”、binning、grouping。類別資料多半當分組依據。 |
| 不必每題都畫圖 | p.3128，§5.2 | “not all the queries about a dataset need a visualization as a response. … ‘What was the GDP of the USA last year?’ … NLI4DB can directly compute and present values.” |
| 後端先算 | p.3128，§5.2 Discussion | “The back-end engine can directly perform calculations and visualize the results if the data transformation information can be extracted from the user’s NL queries.” |
| 算不出來就很貴 | p.3128 末 | “Otherwise … it remains time-consuming to inspect a dataset and construct a visualization.” 這句在 §5.2 Discussion 後段。 |

論文把 Text-to-SQL 放在這一段旁邊：先變成可執行查詢，再決定要畫圖還是直接給值。p.3128 也說多數 V-NLI 只處理表格；網路圖和地圖系統 “mostly only display the raw data without data transformations.”

**對我們的幫助。** 碰撞時間、速度、距離先由 Analyzer 算出並標上 `recorded` / `derived` / `unavailable`。問答若能直接引用這張卡，就不必再叫模型畫一張圖來「看出」誰有責。

**目前實作。** Phase A 已完成。`action.yaml`、`capability.yaml`、`visibility.yaml` 是這一段的產物。`trial_12152` 的 CuttingIn 接觸是 derived，14.64 秒；結論 `insufficient_data`；第一次看到、視野、視線是 unavailable。Phase D 的 collision-window 也是程式算區間，確認後才跑，模型呼叫數是 0。這些計算沒有使用論文的 Vega-Lite 或 Text-to-SQL。論文只支持「先算再呈現」這個分工。

### C. Visual Mapping，視覺對應 — §6，p.3129–3130

這一段決定資料要畫成什麼：空間、標記、視覺屬性。

p.3123–3124，§3 先定義三個元素。Spatial substrate 是作圖的空間和版面。Graphical elements 是 “points, lines, surfaces, and volumes”。Graphical properties 是 “size, orientation, color, textures, and shapes”。p.3129，§6 開頭重覆這三個名字。

調查裡的系統常常讓使用者直接說軸，例如 “show GDP series at y axis and year at x axis grouped by Country Code”。p.3129，§6.1 接著說：“If the mapping information is not clarified in the query, the search space will be very huge.” Voder 用一張表把欄位組合和任務對到圖種，例如兩個數值加相關就用散點圖。p.3130，§6.3 說現有系統多用顏色、大小、形狀；“color is a tricky choice … unfriendly to those who are color-blind … cultural issues … So color needs to be used with the discretion of color vision deficiencies and cultural meaning.”

**對我們的幫助。** 問句若沒說清楚要改哪一個編碼，不該讓模型在 Heatmap、Parameter Space、Replayer 之間自由重畫。車旁標籤的位置是已知的 actor 座標，不是一次開放的版面搜尋。短字會改變人看到的重點，所以用受控詞。

**目前實作。** Phase B 已完成。Replayer 把註記放到對應車輛旁，有左右避讓和引導線；數值不常駐在畫面上。右上角舊的 cluster 說明改成需要時才開。這是我們自己的 BEV 放置，不是論文 Table 6 的圖種推薦。Phase E 的跨情境面板是另一件事：它保留各自的原生參數空間，並在速度範圍不重疊時標 `not_comparable`。那條規則來自我們的 ODD 計畫，不是這篇論文的圖種表。

### D. View Transformation，畫面變換 — §7，p.3130

視覺結構已經決定之後，這一段才處理看哪裡：定位探查、平移縮放、變形。

p.3130，§7：“Surprisingly, this stage is rarely used in the context of our survey. To our knowledge, there have been few works that focus on natural language interaction for view transformation. It is usually realized through multimodal interaction.” Orko 的例子是使用者說 “Show connection between Ronaldo and Bale”，系統放大節點，同時 “allows users to perform view transformation (e.g., zooming and panning) through a pen or finger.” Valletto、InChorus、Data@Hand、Power BI Q&A、Tableau Ask Data 也支持一般的縮放平移，但是和觸控、筆或滑鼠一起用。

**對我們的幫助。** 「跳到 9.70 秒」是畫面變換，不是問句解釋，也不是資料計算。自然語言適合提出目標時間；真正的 seek 仍要和現有播放器的時間軸一起做。

**目前實作。** Phase D 已完成，而且比論文多一道門。`propose_navigation` 只在單一試行、Time 模式暫停、而且時間能對上已雜湊的 derived 標記時才給預覽。9.70 秒可以，9.71 秒拒絕。確認是同一個瀏覽器、60 秒、一次有效，確認後才移動暫停中的 Replayer。取消不會改播放頭。論文沒有寫這道核准；核准是我們的規則。

### E. Human Interaction，人與介面的互動 — §8，p.3130–3132

這一段是人怎麼改正系統、怎麼知道系統做得到什麼，以及除了打字以外的輸入。

含糊有兩條路。p.3130，§8.1：“One is to generate appropriate defaults by inferring underspecified natural language utterances … The other is to return the decision right to users through ambiguity widgets.” DataTone 走第二條。p.3130–3131，Fig. 7：“DataTone detects data ambiguities about medal, hockey, and skating. Three corresponding ambiguity widgets are presented for users to correct the system choices.” 另外還有顏色和彙總方式的 widget。Eviza、Evizeon、NL4DV 沿用這個做法。

可發現性是另一件獨立的事。p.3131，§8.2：“Discoverability entails awareness: making users aware of what operations the system can perform, and understanding: educating users about how to phrase queries that can be interpreted correctly.” 同頁說現有系統 “pay relatively little attention to system discoverability.” 主要嘗試是自動完成和指令建議。Tableau 和 Power BI “Suggestions will not intrusively appear when the user has formulated a valid query.” Snowy 則 “recommends utterance recommendations … while implicitly making users aware of which input the NLI supports.”

語音在這一段被當成比較難的輸入。p.3132，§8.3 Discussion：“speech has unique challenges from a system design aspect, such as triggering speech input, lack of assistive features like autocompletion, and transcription errors.”

混合主動也出現得更早。p.3127，§4.2.2：“ADE supports the analytic process via task recommendation invoked by inferences about user interactions in mixed-initiative environments. The recommendation is also accompanied by a natural language explanation.”

**對我們的幫助。** 系統猜不準時把選擇還給人。建議可以出現，但人不接受時畫面不能自己變。人要看得到這次問句走了哪一類、用了哪個檔。

**目前實作。** Phase B 的證據對話框是「先給短標籤，點開才看單位、來源、狀態」，對應把細節交還給人；它不是 DataTone 那種欄位歧義下拉。Phase C 有範圍徽章、詞彙表，建議可以填進輸入框或在本地關閉。Chromium 驗過關閉建議不會送出寫入，也不改播放頭。Phase D 的預覽列出輸入、預期輸出、限制，並有 Dismiss 和 Tool trace。還沒做的是 DataTone 式的歧義 widget，以及打字時的自動完成。

### F. Dialogue Management，對話管理 — §9，p.3132–3133

這一段處理下一句如何依賴目前的圖和前面說過的話。

p.3132，§9 開頭：“Given the conversational nature of NLIs, users may frequently pose queries depending on their prior queries.” Eviza 和 Evizeon 是代表。Fig. 10 的例子：先輸入 “measles in the UK”，圖被篩到英國；再輸入 “show me the orange spike”，系統 “understands that this is a reference to visual properties of the line chart.”

Tory 和 Setlur 從 Tableau Ask Data 整理出轉移目標。p.3132，§9.1：“elaborate, adjust/pivot, start new, retry, and undo, which in turn drive user actions. The visualization states (select attributes, transform, filter, and encode) are finally updated.” 他們的重點是 “applying transitions to filters alone is insufficient. The user’s intent around transitions may apply to any aspects of a visualization state.”

代詞在 p.3133，§9.2：“the user usually uses pronouns to refer to certain visual elements.” Table 7 舉 “its → movie’s”。討論說通用指代 “lack detailed modeling of visualization elements.” 滑鼠、筆或手指點到的物件也要能成為下一句的指稱對象：“The follow-up queries can automatically link to related visual elements or data.”

**對我們的幫助。** 「這輛車」「這裡」不能只靠語言模型的代詞能力。必須有一份目前畫面的聲明：哪個檢視、哪些試行、哪個 actor、幾秒、哪個證據檔。切換存檔後，舊的時間和 actor 不能留在下一句。

**目前實作。** Phase C 已把 `analysis_state/v1` 從 Redux 送進既有的 ODD chat。內容包含選取的試行、篩選後數量、播放模式和時間，以及仍被選中的 actor。右鍵 **Ask about this moment** 會帶播放頭。對話歷史按 batch、Ego、run 分開。換存檔會清掉釘住的 9.70 秒和 actor，新問句從 0 秒開始。這對上了「下一句要看目前畫面」。還沒有把 elaborate、adjust、start new、retry、undo 做成五個命名狀態；現在的建議是文字，Phase D 之前不會自己改篩選或選取。論文裡的轉移會直接更新畫面，我們沒有照做。

### G. Presentation，呈現 — §10，p.3133–3135

前面各段可以產生圖或數值。這一段負責怎麼把結果和文字一起給人看。論文把自然語言同時當成輸出。

p.3133，§10：“the vast majority of V-NLI systems accept natural language as input and directly display generated visualizations. … complementing visualizations with natural language.” §10.1：“The systems should generate valuable natural language statements and map the text to a visualization appropriately.” Vis-Annotator，p.3133–3134、Fig. 12，用 Mask R-CNN 找出圖上的元素，“each descriptive sentence is displayed beside the described focal areas as annotations.” Calliope 和 ChartAccent 讓人互動地產生和擺放註記。

圖說會改變理解。p.3135，§10.3：“the takeaways differ when the caption mentions visual features of differing prominence levels.” 同頁承認圖說生成 “can only apply to simple charts (e.g., bar charts, scatterplots, and line charts).”

**對我們的幫助。** 車旁那幾個字會決定讀者以為重點是減速、近錯過還是碰撞。文字要放在該車旁邊，而且只能說註記裡有的詞。看圖再生成句子的做法，不能拿來當我們的事實來源。

**目前實作。** Phase B 已完成並在 2026-11-09 接受。15 份 Batch 8 medoid 註記由 Analyzer 先寫好。Replayer 經唯讀路由讀取，車旁標籤對到 actor。9.70 秒的 CuttingIn 證據顯示 4.45 m、2.25 s 和 `derived`。舊的 cluster 說明仍可另開。這和 Vis-Annotator 的方向相反：他們看圖像素再寫句子；我們不讓模型決定標籤位置、動詞、因果和數字。

## 3. 論文第 11 節的缺口

p.3135，§11 把後續問題分成 “knowledge, model, interaction, presentation, and dataset.”

| 缺口 | 頁碼與原句 | 我們已經用到的部分 | 還沒做 |
| --- | --- | --- | --- |
| 領域知識 | p.3135，§11.1：“none of the systems can recognize that nitrogen dioxide and NO2 have the same meaning, nor can they recognize the relationship between age and birth year.” | Phase C 有 ODD/TTC 詞彙表。證據回答用註記和能力卡，不靠相似詞猜。 | 沒有為 CuttingIn、`derived`、`unavailable` 建論文那種別名嵌入模型。 |
| 可發現性 | p.3136，§11.3.1：“discoverability has received relatively little attention.” | 範圍徽章和詞彙表告訴人這次走哪一類。 | 沒有打字時的問句預覽。 |
| 自然語言同時做輸入和輸出 | p.3136，§11.4：“use NL both as input and output modality.” | 輸入是問句；輸出是車旁標籤、狀態和帶來源的回答。 | 沒有把 Q&A 回答再寫回畫面上的標籤。 |
| 資料集 | p.3137，Table 8 列 Quda、NLV、nvBench。§11.5：“the query types contained are not rich enough” ，而且 “a benchmark or the ground truth of a given dataset is usually unavailable.” | Phase F 已建立 40 個固定案例和可重現的本機匯出。 | 模型評分與使用者評估待完成；八個本機權限案例已執行，詳見 Phase F。 |

## 4. 這篇調查對專案的幫助，以及實作有沒有參考它

幫助是分工，不是一套可抄的感知或肇責程式。實作計畫把這句寫成設計依據：[1016-1020implement_plan.md](../1016-1020implement_plan.md) §2.1 說，先由程式抽出 actor、時間和事件，Replayer 才畫，LLM 只解釋；“It follows the separation of query, transformation, visual mapping, interaction, dialogue, and presentation” ，腳註就是這篇論文。[1016-1020meeting_plan.md](../1016-1020meeting_plan.md) 也在 Phase B、Phase C 的 research basis 引用它：聊天不能只是 Dashboard 上多一個文字框；呈現、對話、互動要分開。

程式本身沒有引用這篇論文；2026-11-10 的階段審查已在 `PhaseA.md` 到 `PhaseF.md` 補上可追溯的設計依據與尚未驗證事項。這是事後整理的設計對應，不代表每個介面當初都直接照該論文實作。`app/` 裡的 TypeScript 和 Python 沒有這篇 DOI，也沒有實作 DataTone、Eviza、NL4DV 或 Vis-Annotator。已完成的功能是照實作計畫做出的對應結構。

| 階段 | 論文被用在哪裡 | 程式現在的狀態 |
| --- | --- | --- |
| A 問句解釋 | 計畫用來要求先有範圍和狀態，再回答 | Phase C 完成。五路範圍、詞彙表、`analysis_state/v1` 已接到 `odd_chat.py`。沒有論文的十任務詞表。 |
| B 資料轉換 | 計畫用來要求事實先於文句 | Phase A 完成。能力卡和動作檔是專案自己的證據格式。Phase D 的碰撞窗計算也不呼叫模型。 |
| C 視覺對應 | 計畫用來拒絕讓 VLM 從 BEV 像素決定標籤 | Phase B 完成。標籤來自 `action_annotations.yaml` 和螢幕座標。 |
| D 畫面變換 | 計畫把它和問答分開 | Phase D 完成。只有核准後的 Replayer seek 會改時間。 |
| E 互動 | 會議計畫的 progressive disclosure 同時引用這篇的分段和 Tableau 的先短後詳 | Phase B 的短標籤加證據框、Phase C 可關閉的建議、Phase D 的預覽都已完成。沒有歧義下拉。 |
| F 對話 | 計畫用來要求回答綁定目前畫面 | Phase C 完成狀態傳遞和換檔失效。五種轉移目標沒有做成獨立狀態。 |
| G 呈現 | 會議計畫用來把車旁文字和右上角摘要分開 | Phase B 完成。文字來自註記，不來自看圖生成。 |

Phase E 已完成核准的 Case Study 2／3 比較範圍。它用相同封存情境模板與明確欄位定義，比較兩批取樣的涵蓋範圍。AVS 版本與執行設定仍未驗證，速度區間也不重疊，因此兩批各保留自己的 native boundary。折疊詳細 run 比對是介面呈現的設計，這些資料判定則依據專案的 ODD 規則。 [Phase E](../plan1016-1020/archive/Phase_A-F_History.md#phase-e)

Phase F 已完成固定案例和離線輸入準備。要評估實際幫助，還需執行模型比較與任務評估。語音仍是後續工作。 [Phase F](../plan1016-1020/archive/Phase_A-F_History.md#phase-f)

## 5. 論文沒有說的事

- 沒有給碰撞時間、第一次偵測、反應時間或煞車上限的算法。
- p.3132 說對話轉移會更新畫面。我們的核准、60 秒一次有效和零模型呼叫是專案自己加的。
- 調查收到 2021 年。它沒有現在這種可呼叫工具的代理程式，也沒有指定 Luna、Gemini 或其他模型。
