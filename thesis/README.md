# Verifying claims about simulated driving encounters

Working thesis title · 17 December 2026 · Study design under discussion

**Can reviewers more accurately distinguish supported, contradicted and unresolved claims when each statement links to the relevant vehicles, time and measurements?**

Start with the [research log](research_log.md) for the next meeting. The [literature notes](literature.md) explain what each source supports. Use the matching keys in [references.bib](references.bib) when drafting.

## Opening argument · draft

An analyst inspecting one simulated encounter can replay a vehicle's motion. Reviewing a cluster introduces another question. Which observations justify a statement about the group? In one archived run, the representative of cluster C0 passed the collision check, while 18 of its 904 members recorded collisions. A reviewer needs to move from the summary to an exception and verify what happened in that specific recording. [Batch 8 cluster count](../results/batch8/3_cluster_s=0.8032/cluster0/trial8026_medoid/processed/context_cluster.md) · [Representative and exception](../plan1016-1020/research/Dashboard_Analysis.md#2-proposed-reading-flow-with-actual-batch-8-data)

We propose to link each claim to its scope, participants, event time and source measurements. Reviewers will judge whether the available evidence supports the claim, contradicts it or leaves it unresolved. Two applications illustrate the distinction. A collision may be visible while the evidence for a particular right-of-way rule remains incomplete. A modeled braking maneuver may prevent contact only under assumptions about how other vehicles continue moving. The study will compare the same claims and evidence with and without direct navigational links.

## Writing plan

| Section | Material ready to use | Evidence still needed |
|---|---|---|
| Introduction and related work | Opening example above, local predecessors and review literature | Check the closest conference paper before claiming novelty |
| Methods | [Source audit](../plan1016-1020/evidence/Batch_Selection.md) and [proposed evidence contract](../plan1016-1020/Research_Roadmap.md) | Document the implemented version, exclusions and decision rules |
| Evaluation | [Study design and scope decisions](../plan1016-1020/Implementation_Plan.md) | Independent labels, pilot, participant allocation and frozen protocol |
| Results and discussion | [Development observations](research_log.md) | Held-out comparison, uncertainty, disagreement and failure cases |
| Conclusion and abstract | Main question above | State the observed effect and its limits after evaluation |

The [project progress page](../plan1016-1020/Current_Progress.md) tracks engineering checks. Keep method decisions in the [roadmap](../plan1016-1020/Research_Roadmap.md) and link the relevant record from the thesis log when a claim, figure or chapter changes.
