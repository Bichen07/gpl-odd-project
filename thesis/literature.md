# Literature for the thesis

[Writing plan](README.md) · [BibTeX](references.bib) · Updated 17 December 2026

**Working gap.** Prior work gives analysts ways to extract interactions, group simulated trajectories and read explanations. Our question concerns a reviewer who must trace a particular sentence back to its recording and decide whether the evidence warrants it. The proposed comparison holds wording fixed so that differences in what reviewers read do not confound the effect of links.

## Closest work in the lab

| Citation key and source | What to cite | Boundary of the claim |
|---|---|---|
| `lin2026thesis` · [Lin, NYCU master's thesis, 2026, local review](../plan1016-1020/research/Trajectory_Descriptions.md) | Rule-based action extraction and bird's-eye views feed interaction descriptions. The thesis evaluates subject, counterpart and interaction type on 38 selected clips. | Interaction matching leaves open whether readers can recognize an unsupported claim or check the onset time. |
| `lin2026iros` · [Lin et al., IROS 2026](https://ir.lib.nycu.edu.tw/handle/11536/197529/full) | NYCU confirms the publication metadata, pages and DOI. | **Bibliographic record only.** Compare the conference methods and evaluation with the thesis before making a novelty claim. Treat these as one research line. |
| `chiuBehaviorCentric` · [Chiu et al., local manuscript](../_IEEE_ITS_2026__Behavior_Centric_Visual_Analytics_for_Scenario_Based_Safety_Evaluation_of_Autonomous_Vehicles.txt) | The existing workflow connects trajectory clusters, parameter space, heatmaps and replay. Cite it when describing inherited components. | Check publication status and permission to cite the manuscript before submission. The proposed study asks whether readers can verify the scope of an explanation. |

## What guides the main experiment?

| Citation key and source | Evidence from the paper | Decision for this thesis |
|---|---|---|
| `munzner2009nested` · [Munzner, TVCG 2009](https://www.cs.ubc.ca/labs/imager/tr/2009/NestedModel/) | The framework distinguishes domain tasks, abstractions, visual design and algorithms. Errors at one level can affect later stages. | Check source identity and event preservation before using reviewer accuracy to evaluate the display. The paper provides a design rationale. |
| `stokes2023balance` · [Stokes et al., TVCG 2023](https://vis.csail.mit.edu/pubs/vis-text-balance/) | In a study of 302 participants, annotation content influenced the comparisons readers reported from line charts. | Keep text identical across display conditions. Test whether the result extends to a moving replay. |
| `bucinca2021trust` · [Buçinca et al., CSCW 2021](https://arxiv.org/pdf/2102.09692) | In a food-choice study with 199 participants, interventions encouraging independent reasoning reduced reliance on incorrect AI suggestions in some conditions. | Include plausible incorrect claims. Measure confident errors separately. The task and intervention differ from evidence links in driving simulations. |
| `kim2018textual` · [Kim et al., ECCV 2018](https://www.ecva.net/papers/eccv_2018/papers_ECCV/papers/Jinkyu_Kim_Textual_Explanations_for_ECCV_2018_paper.pdf) | The BDD-X work separates descriptions of vehicle motion from justifications. | Score an observable slowdown separately from an inferred motive. A reviewer may support the first while leaving the second unresolved. |

## Application cases

| Citation key and source | Transfer to this project | Limit |
|---|---|---|
| `shen2025cadd` · [Shen and Wu, CADD preprint, §3](https://arxiv.org/html/2511.11715v1#S3) | The authors report independent annotation and arbitration for behavior, responsibility and statute matching. Preserve disagreements and distinguish role assignment from rule applicability. | The dataset uses Chinese statutes and binary responsibility labels. A Taiwan insurance-table split needs its own reference assessment. |
| `westhofen2023criticality` · [Westhofen et al., 2023](https://doi.org/10.1007/s11831-022-09788-7) · [Time to Brake definition](https://criticality-metrics.readthedocs.io/en/latest/time-scale/TTB.html) | Specify the reference instant, motion model, vehicle geometry and braking action. Explain what the latest passing sample means in the recorded encounter. | Time to Brake expresses time remaining from a specified state under a model. Our replay returns a sampled start on the trial clock. Later unresolved attempts can limit the claim. |

## What to read next

1. Compare the full Lin IROS paper with the thesis. Record which reviewer tasks, if any, it already tests.
2. Check the final citation status of the Chiu manuscript. Keep the inherited Dashboard contribution explicit.
3. Use the [visualization review](../plan1016-1020/research/Dashboard_Analysis.md), [application sources](../plan1016-1020/research/Evidence_and_Liability.md) and [earlier reading list](../paper_reference.md) for supporting detail. Add a bibliography entry when a source changes a concrete design decision, supports a paragraph or challenges the stated gap.
