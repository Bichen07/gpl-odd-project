from __future__ import annotations

import argparse
import json as _json
from pathlib import Path


def _source_path() -> Path:
    return Path(__file__).resolve()


def main() -> None:
    parser = argparse.ArgumentParser(description="GPL-ODD LLM pipeline CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    # cluster-interpret runs on the builder layout:
    # results/batch<id>/<k>_cluster_s=.../cluster<N>/ (via --results-dir).
    ci = sub.add_parser("cluster-interpret")
    ci.add_argument("--results-dir", required=True,
                    help="results/batch<id>/<k>_cluster_s=.../ (builder layout)")
    ci.add_argument("--batch-id", type=int, default=None,
                    help="Payload batch id (resolves dataset via dataset_config). Preferred.")
    ci.add_argument("--dataset", help="Internal alias dataset1|dataset2|dataset3 (else manifest)")
    ci.add_argument(
        "--model",
        nargs="+",
        default=["gpt-6-luna"],
        help="LLM model (default gpt-6-luna; OPENAI_API_KEY for gpt-*)",
    )
    ci.add_argument(
        "--products",
        default="medoid",
        help="Comma list: medoid[,summary][,parameter-space-pairs][,label-review]. "
             "Default is medoid only (one YAML: output/trial<ID>_medoid_analysis.yaml). label-review runs "
             "once per invocation after all cluster_summary.yaml exist and renames "
             "same or near-same labels whose cards show different behavior. "
             "Use 'all' for all products.",
    )
    ci.add_argument("--api-key", default=None, help="API key (overrides env; ephemeral)")
    ci.add_argument("--clusters", default=None,
                    help="Comma list of cluster ids to run (default: all)")
    ci.add_argument(
        "--pairs",
        default=None,
        help="Comma list of Parameter-space pair folder names to run (e.g. c0-c4,c1-c2). "
             "When set, only these packs are LLM'd (overrides cluster-touch filter).",
    )
    ci.add_argument("--prompts-json", default=None,
                    help="Path to JSON with prompt overrides (system|common_sense|interaction|reviewer)")
    ci.add_argument("--images-json", default=None,
                    help="Path to JSON mapping cluster id -> [snapshot file names]")
    ci.add_argument("--temperature", type=float, default=0.1)
    ci.add_argument("--max-llm-snapshots", type=int, default=None,
                    help="BEV frame cap without a manual selection (default: 6 for single-trial analysis, 0: all)")
    ci.add_argument(
        "--dry-run",
        action="store_true",
        help="Write stub YAML without calling the LLM",
    )

    # label-review: one LLM call reviewing ALL cluster_summary.yaml labels in a
    # run (same or near-same names) — renames in place where justified.
    lr = sub.add_parser("label-review", help="Review + rename cluster_summary.yaml labels across one run")
    lr.add_argument("--run-dir", required=True,
                    help="results/batch<id>/<k>_cluster_s=.../ directory to review")
    lr.add_argument("--model", default="gpt-6-luna")
    lr.add_argument("--api-key", default=None)
    lr.add_argument("--temperature", type=float, default=0.1)
    lr.add_argument("--dry-run", action="store_true")

    # odd-export (S2 Python twin): deterministic, no LLM. Needs network (saved
    # analysis zip) unless --analysis-zip is a local file.
    oe = sub.add_parser("odd-export", help="S2 — write odd_boundary_export.json + odd_all_trials.json")
    oe.add_argument("--run-dir", required=True, help="results/batch<id>[_<ego>]/<k>_cluster_s=.../")
    oe.add_argument("--kNN", type=int, default=10)
    oe.add_argument("--ego-name", default=None, help="Override check for the Ego encoded in the run directory")
    oe.add_argument("--duration-mode", default="full")
    oe.add_argument("--save-doc-id", type=int, default=None,
                     help="Specific savedTrajectoryAnalysis doc id (default: latest)")
    oe.add_argument("--analysis-zip", default=None, help="Local zip path instead of Payload download")

    # odd-rules (S3): deterministic, no LLM, no network.
    orl = sub.add_parser("odd-rules", help="S3 — shallow CART -> odd_parameter_rules.json")
    orl.add_argument("--run-dir", required=True)
    orl.add_argument("--max-depth", type=int, default=3)
    orl.add_argument("--min-samples-leaf", type=int, default=10)
    orl.add_argument("--cv-folds", type=int, default=5)

    # odd-briefing (S5 part 1): deterministic, no LLM, no network.
    ob = sub.add_parser("odd-briefing", help="S5 — assemble odd_chat_briefing.json")
    ob.add_argument("--run-dir", required=True)

    # odd-chat (S5 part 2): one grounded Q&A turn. Needs an LLM call unless --dry-run.
    oc = sub.add_parser("odd-chat", help="S5 — ask one grounded question over odd_chat_briefing.json")
    oc.add_argument("--run-dir", required=True)
    oc.add_argument("--question", required=True)
    oc.add_argument("--model", default="gpt-6-luna")
    oc.add_argument("--api-key", default=None)
    oc.add_argument("--temperature", type=float, default=0.1)
    oc.add_argument("--history-json", default=None,
                     help="Path to a JSON list of {role, content} turns (role: user|assistant)")
    oc.add_argument("--conversation-id", default="default",
                    help="Conversation id used to partition the persisted chat log")
    oc.add_argument("--dry-run", action="store_true")
    oc.add_argument("--no-log", action="store_true", help="Do not append to odd_chat_log.jsonl")
    oc.add_argument("--attachment-json", default=None,
                    help="JSON {trial_ids, source} for a plot selection")
    oc.add_argument("--analysis-state-json", default=None,
                    help="Validated analysis_state/v1 Dashboard context")

    ct = sub.add_parser(
        "conversation-trials",
        help="Look up or render frames for a sampled set of trials",
    )
    ct.add_argument("--run-dir", required=True)
    ct.add_argument("--trial-ids", required=True, help="Comma-separated payload trial ids")
    ct.add_argument("--build", action="store_true")
    ct.add_argument("--sample-only", action="store_true", help="Return the selection label without building context")
    ct.add_argument("--source", default="filter")
    ct.add_argument("--batch-id", type=int, default=None)

    # odd-chat-check: ask the saved questions and score the answers against the files.
    ocheck = sub.add_parser(
        "odd-chat-check",
        help="Ask the ground-truth questions and score the answers",
    )
    ocheck.add_argument("--run-dir", required=True)
    ocheck.add_argument("--questions", default=None, help="JSON file of questions and expected facts")
    ocheck.add_argument("--model", default="gpt-6-luna")
    ocheck.add_argument("--api-key", default=None)

    args = parser.parse_args()
    source = _source_path()
    if args.cmd == "label-review":
        from .cluster_label_reviewer import review_run_dir

        result_path = review_run_dir(
            Path(args.run_dir),
            model=getattr(args, "model", "gpt-6-luna"),
            temperature=getattr(args, "temperature", 0.1),
            api_key=getattr(args, "api_key", None),
            dry_run=getattr(args, "dry_run", False),
        )
        out = (
            f"cluster_label_review written to {result_path}"
            if result_path
            else "label-review skipped (fewer than 2 labeled clusters)"
        )
    elif args.cmd == "odd-export":
        from .odd_export import export_run_dir

        summary = export_run_dir(
            Path(args.run_dir),
            kNN=args.kNN,
            ego_name=args.ego_name,
            duration_mode=args.duration_mode,
            save_doc_id=args.save_doc_id,
            analysis_zip=args.analysis_zip,
        )
        out = _json.dumps(summary, indent=2)
    elif args.cmd == "odd-rules":
        from .odd_rules import train_rules

        summary = train_rules(
            Path(args.run_dir),
            max_depth=args.max_depth,
            min_samples_leaf=args.min_samples_leaf,
            cv_folds=args.cv_folds,
        )
        out = _json.dumps(summary, indent=2)
    elif args.cmd == "odd-briefing":
        from .odd_briefing import build_briefing
        from .paths import run_artifact_path

        doc = build_briefing(Path(args.run_dir))
        out = _json.dumps(
            {
                "briefing_path": str(
                    run_artifact_path(Path(args.run_dir), "odd_briefing")
                ),
                "n_clusters": len(doc.get("clusters") or []),
                "n_pairs": len(doc.get("pairs") or []),
                "n_rules": len(doc.get("rules") or []),
                "missing": doc.get("missing"),
            },
            indent=2,
        )
    elif args.cmd == "odd-chat":
        from .odd_chat import answer

        history = None
        if args.history_json and Path(args.history_json).is_file():
            history = _json.loads(Path(args.history_json).read_text(encoding="utf-8"))
        attachment = None
        if args.attachment_json and Path(args.attachment_json).is_file():
            attachment = _json.loads(Path(args.attachment_json).read_text(encoding="utf-8"))
        analysis_state = (
            _json.loads(Path(args.analysis_state_json).read_text(encoding="utf-8"))
            if args.analysis_state_json else None
        )
        result = answer(
            Path(args.run_dir),
            args.question,
            model=args.model,
            api_key=args.api_key,
            temperature=args.temperature,
            history=history,
            conversation_id=args.conversation_id,
            dry_run=args.dry_run,
            log=not args.no_log,
            attachment=attachment,
            analysis_state=analysis_state,
        )
        out = _json.dumps(result, indent=2)
    elif args.cmd == "conversation-trials":
        from .conversation_trials import build_trials, describe_selection, selection_label

        ids = [part.strip() for part in str(args.trial_ids).split(",") if part.strip()]
        if args.sample_only:
            result = {"label": selection_label(Path(args.run_dir), ids, str(args.source or "filter"))}
        elif args.build:
            result = build_trials(Path(args.run_dir), ids, batch_id=args.batch_id)
        else:
            result = describe_selection(Path(args.run_dir), ids)
        out = _json.dumps(result, indent=2)
    elif args.cmd == "odd-chat-check":
        from .odd_chat_check import default_questions_path, run_check

        questions = Path(args.questions) if args.questions else default_questions_path()
        report = run_check(
            Path(args.run_dir),
            questions,
            model=args.model,
            api_key=args.api_key,
        )
        out = f"passed {report['passed']}/{report['passed'] + report['failed']}"
    elif args.cmd == "cluster-interpret":
        model = " ".join(getattr(args, "model", ["gpt-6-luna"]))
        dataset = getattr(args, "dataset", None)
        batch_id = getattr(args, "batch_id", None)
        if not dataset and batch_id is not None:
            import sys as _sys
            _sys.path.insert(0, str(source.parents[3] / "analyzer" / "src"))
            try:
                from dataset_config import dataset_for_batch_id
                dataset = dataset_for_batch_id(batch_id)
            except Exception:
                dataset = None

        # Builder layout: results/batch<id>/<k>_cluster_s=.../cluster<N>/
        from .split_analysis import run_split_analysis

        prompt_overrides = None
        pj = getattr(args, "prompts_json", None)
        if pj and Path(pj).is_file():
            prompt_overrides = _json.loads(Path(pj).read_text(encoding="utf-8"))
        images_by_cluster = None
        ij = getattr(args, "images_json", None)
        if ij and Path(ij).is_file():
            images_by_cluster = _json.loads(Path(ij).read_text(encoding="utf-8"))
        clusters = None
        cl = getattr(args, "clusters", None)
        if cl:
            clusters = [int(x) for x in str(cl).split(",") if x.strip() != ""]
        pairs = None
        pr = getattr(args, "pairs", None)
        if pr:
            pairs = [x.strip() for x in str(pr).split(",") if x.strip()]
        max_snaps = getattr(args, "max_llm_snapshots", 0)
        products = getattr(args, "products", "medoid")
        result = run_split_analysis(
            Path(args.results_dir),
            batch_id=batch_id,
            dataset=dataset,
            model=model,
            api_key=getattr(args, "api_key", None),
            products=products,
            clusters=clusters,
            pairs=pairs,
            dry_run=getattr(args, "dry_run", False),
            temperature=getattr(args, "temperature", 0.1),
            max_llm_snapshots=max_snaps if max_snaps is not None and max_snaps >= 0 else None,
            images_by_cluster=images_by_cluster,
        )
        out = (
            f"Split analysis done: clusters={list((result.get('clusters') or {}).keys())} "
            f"parameter_space_pairs={len(result.get('parameter_space_pairs') or [])}"
        )
    else:
        parser.error(f"unknown command: {args.cmd}")  # type: ignore[unreachable]
    print(out)


if __name__ == "__main__":
    main()
