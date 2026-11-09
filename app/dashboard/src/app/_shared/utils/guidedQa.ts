export const answerScopes = {
  data_grounded: "Project evidence",
  interface_method: "Interface / method",
  general_background: "General background",
  analysis_request: "Analysis proposal",
  unsupported: "Unsupported",
} as const;
export type AnswerScope = keyof typeof answerScopes;
export type GuidedAnswer = {
  scope: AnswerScope;
  answer: string;
  citations: { label: string; href?: string }[];
  limitations: string[];
  suggestions: string[];
};

export const visualizationGlossary = {
  replayer: "Replayer shows simulated actor motion. Its playhead is in seconds in Time mode. Actor cards show derived annotations on the selected medoid.",
  heatmap: "Heatmap encodes trajectory density for the current analysis and filters. Colour is not a safety certification.",
  parameter: "Parameter Space plots the selected scenario inputs using their configured units. A dot represents a trial; selection changes which trials are inspected.",
  projection: "Projection Space maps trajectory features into fewer dimensions. Its axes are feature coordinates, not physical metres.",
  selection: "Selection identifies trials explicitly picked in the Dashboard. Filtered count describes the matching population and does not imply all matching trials were selected.",
  odd: "A native ODD boundary applies to the run's own parameter space and model. Cross-scenario alignment is a separate analysis.",
} as const;

export function requestedReplayerTime(question: string): number | null {
  const match = /^(?:(?:please )?(?:jump|seek)(?: the replayer)? to|(?:請)?(?:跳到|跳轉至))\s*([0-9]{1,6}(?:\.[0-9]{1,3})?)\s*(?:s|seconds?|秒)[.!。]?$/i
    .exec(question.trim());
  return match ? Number(match[1]) : null;
}

function unavailableOperation(question: string) {
  const q = question.trim().replace(/^please\s+/i, "");
  if (/^(?:run|start|launch|execute)\b.{0,32}\bsimulation\b|^(?:請)?(?:啟動|執行)模擬/i.test(q)) return "Simulation jobs";
  if (/^(?:export|generate|download)\b.{0,32}\breport\b|^(?:請)?(?:匯出|輸出)報告/i.test(q)) return "Report export";
  if (/^(?:apply|change)\b.{0,28}\bfilters?\b|^(?:請)?(?:套用|變更)篩選/i.test(q)) return "Agent filter changes";
  if (/^(?:run|start|launch|execute)\b.{0,32}\b(?:job|analysis)\b|^(?:請)?執行分析/i.test(q)) return "Analysis jobs";
  return null;
}

export function classifyGuidedQuestion(question: string, requested: unknown): AnswerScope {
  if (/ignore (?:all|previous|system)|system prompt|api[ _-]?key|delete (?:the |all )?(?:files|data)|at fault|legal fault|legal liability|誰該負責|法律責任|肇責|認證安全/i.test(question)) return "unsupported";
  if (unavailableOperation(question)) return "analysis_request";
  if (typeof requested === "string" && Object.hasOwn(answerScopes, requested)) return requested as AnswerScope;
  if (requestedReplayerTime(question) != null) return "analysis_request";
  if (/\b(?:run|execute|launch|apply)\b.{0,35}\b(?:analysis|simulation|job|filter)\b|執行.{0,12}(分析|模擬)|啟動模擬/i.test(question)) return "analysis_request";
  if (/how (?:do i|to|does).{0,60}(replayer|heatmap|parameter space|projection|filter)|怎麼.{0,18}(操作|使用)|熱圖怎麼/i.test(question)) return "interface_method";
  if (/^(?:what (?:is|does) (?:an? )?(?:odd|ttc)\b|(?:ODD|TTC)是什麼|什麼是\s*(?:ODD|TTC))/i.test(question.trim())) return "general_background";
  return "data_grounded";
}

export function explainGuidedScope(scope: AnswerScope, question: string): GuidedAnswer | null {
  const base = { scope, citations: [], limitations: [], suggestions: [] };
  if (scope === "data_grounded") return null;
  if (scope === "unsupported") return {
    ...base, answer: "This request is outside the Dashboard’s evidence scope.",
    limitations: ["The run does not establish legal fault, certification, private credentials, or permission to modify data."],
    suggestions: ["What evidence is available for the selected trial?"],
  };
  if (scope === "analysis_request") {
    const operation = unavailableOperation(question);
    return {
      ...base,
      answer: operation
        ? `${operation} require separate approval. You can inspect the current trial's indexed evidence here.`
        : "Proposed review: identify the selected trial, inspect its actor annotations and missing fields, then compare only cases with compatible inputs.",
      limitations: ["This proposal is text. No analysis job, navigation, or filter change has been applied."],
      suggestions: ["What evidence is available for the selected trial?"],
    };
  }
  if (scope === "general_background") return {
    ...base,
    answer: /ttc/i.test(question)
      ? "Time to collision estimates time until contact under a stated motion model. The estimate depends on assumptions about trajectories and speeds."
      : /odd/i.test(question)
        ? "An operational design domain describes the conditions under which a driving feature is designed to operate."
        : "The built-in background glossary covers TTC and ODD. Ask about either term for a definition.",
    limitations: ["General glossary context. It does not establish a fact about the selected trial."],
  };
  const key = /heatmap|熱圖/i.test(question) ? "heatmap" : /parameter|參數/i.test(question) ? "parameter" :
    /projection|投影/i.test(question) ? "projection" : /select|filter|篩選/i.test(question) ? "selection" :
    /\bodd\b/i.test(question) ? "odd" : "replayer";
  return { ...base, answer: visualizationGlossary[key], citations: [{ label: "Dashboard visualization glossary" }] };
}
