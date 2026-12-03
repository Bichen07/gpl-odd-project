# GPL-ODD Project

A visual analytics system for exploring existing autonomous-driving scenario data, vehicle behavior, and operational design domains (ODD).

## Start the Dashboard from your laptop

The Dashboard runs on the lab computer. Your laptop browser reaches it through an SSH tunnel.

#### Option A — Development mode (default laptop workflow)

**1. On the lab computer:** In your existing SSH terminal, run:

```bash
cd ~/Downloads/code/LAB/gpl-odd-project/app/dashboard
bun run dev --hostname 127.0.0.1
```

Wait for `Ready` and leave the terminal open. If the Dashboard is already running, use that process; do not start a second development server in the same checkout.

**2. On your laptop:** Open another local terminal and run:

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:13000:127.0.0.1:3000 YOUR_SSH_TARGET
```
```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:13000:127.0.0.1:3000 carlos11@140.113.208.174
```

Replace `YOUR_SSH_TARGET` with the host alias or `user@host` you normally use to SSH to the lab computer. Enter your usual SSH authentication if prompted. The command normally prints nothing and stays open. Keep it open while using the Dashboard; press `Ctrl+C` when finished.

**3. In your laptop browser:** Open [Batch 8](http://127.0.0.1:13000/batch/8).

The tunnel maps **laptop port 13000 → lab server port 3000**. `127.0.0.1` always means the computer where it is used. If Next.js reports a different server port, change the final `3000` in the tunnel command. If laptop port 13000 is busy, change the first `13000` and the browser URL to another free port.

For already-saved data, start with the Dashboard. Running a **new analysis** may also require the Analyzer service and a browser-reachable Analyzer URL; see the [detailed reference](README-reference.md#terminal-1--start-the-analyzer-server).

#### Phase B — Batch 8 Replayer quick check

1. Open **Saves → Payload saves → lab_casestudy3-3.zip**, then choose `3_cluster_s=0.8032` in Clustering.
2. In **Clustering → Medoid**, select **C0: Pass First Safe** (Trial 8026).
3. Wait for motion data to load. In **Replayer**, press **Play** and **Pause**, then move to approximately **9.70 s**.
4. Select the CuttingIn vehicle card to inspect its behavior and evidence. Right-click the Replayer and choose **Ask about this moment**, then ask `What was the selected actor doing here?`.

This evidence question does not need an LLM API key. Model-generated questions use the selected provider and key from **Analysis → Model setup**. Archived motion covers only 3,000 of 3,869 analysis trials and may load slowly; see [Phase B](plan1016-1020/PhaseB.md).

Select **one trial in Parameter Space**, then open **Replayer → Liability attribution**. The local attribution needs no API key. For a cited AI explanation, enter your OpenAI key in **Analysis → Model setup**, then click **Explain with gpt-6-luna**. For the Google fallback, select **gemini-3.1-flash-lite** and enter your Google key in Model setup. The report shows token usage and estimated cost after the request. [Details](plan1016-1020/PhaseB.md#editable-liability-attribution)

For Phase D's approval-based actions, start the Dashboard with the following **instead of** the normal command in step 1; then use the same laptop SSH tunnel:

```bash
cd ~/Downloads/code/LAB/gpl-odd-project/app/dashboard
GPL_REPLAYER_APPROVAL_ENABLED=1 GPL_REPLAYER_APPROVAL_SECRET="$(openssl rand -hex 32)" bun run dev --hostname 127.0.0.1
```

See the [Phase D checklist](plan1016-1020/PhaseD.md) for the actions and confirmation steps.

## What is available

- **Phase A:** single-case collision and capability evidence. Conditional perception and braking profiles are illustrative assumptions; the latest extension is still being validated. [Phase A](plan1016-1020/PhaseA.md)
- **Phase B–D:** vehicle-local Replayer evidence, context-aware Q&A and selected approval-based analysis tools. [Phase B](plan1016-1020/PhaseB.md) · [Phase C](plan1016-1020/PhaseC.md) · [Phase D](plan1016-1020/PhaseD.md)
- **Phase E:** compare the coverage of two archived scenario populations. [Cross-scenario view](http://127.0.0.1:13000/batch/8?section=cross-scenario) · [Phase E](plan1016-1020/PhaseE.md)
- **Phase F:** evaluation and demonstrations are in progress. [Phase F](plan1016-1020/PhaseF.md)

The system does not establish legal responsibility or a certified safety boundary. Historical perception, response and braking data can be unavailable; assumptions remain labelled separately.

## Documentation and research commands

- [Current progress and next steps](plan1016-1020/current_progress.md)
- [Implementation plan](plan1016-1020/1016-1020implement_plan.md) and [meeting notes](plan1016-1020/1016-1020meeting.md)
- [Demo walkthroughs](docs/demos/README.md) and [LLM pipeline](app/llm_pipeline/README.md)
- [Full historical reference](README-reference.md): Analyzer setup, dataset/BEV generation, LLM commands, tests, Payload and troubleshooting. Its old startup and status text may be outdated; use this README and the phase notes first.

## If something does not work

- **Cannot open port 13000:** Check that the lab Dashboard shows `Ready` and the laptop SSH tunnel is still open. If the tunnel reports a port conflict, choose another local port.
- **Port 3000 is already in use on the lab:** Run `ss -ltnp | grep ":3000"` in the lab terminal. Identify the process; if it is the correct Dashboard, use it rather than starting another server.
- **No vehicle motion:** Wait for the loading message to disappear; the archived motion file does not contain every trial.
- **Trial 12152 / six-cluster selection freezes:** This is a known unverified workflow; see [Phase B](plan1016-1020/PhaseB.md) for current status.
- **New analysis reports an Analyzer network error:** Check the Analyzer service and its browser-reachable address using the [detailed reference](README-reference.md#terminal-1--start-the-analyzer-server).
