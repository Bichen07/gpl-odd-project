"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";

type Member = {
  batch_id: number;
  ego_name: string;
  run: string;
  cohort_sha256: string;
  actor_count: number;
  actor_roles: Record<string, string>;
  native_parameter_units: Record<string, string>;
  population: { n_trials: number; n_collision: number };
  sampled_coverage: { oncoming_speed_mps: number[]; oncoming_start_delay_s: number[] };
  native_boundary: { kNN: number | null; metric: string | null };
  sources: { analyzer_manifest: { path: string; sha256: string }; native_boundary: { path: string; sha256: string } };
  topology: { status: string };
  runtime_map: { status: string };
  simulator_and_vehicle_configuration: { status: string };
};

type Pair = { members: string[]; status: string; reasons: string[]; common_sampled_ranges: Record<string, number[] | null> };
type Data = { archetype: { id: string; description: string; actor_roles: Record<string, string>; actor_count: number; native_parameters: Record<string, string>; collision_kpi: { name: string; unit: string } }; summary: { scope: string; unique_cohorts: number; members: Member[]; pairs: Pair[]; limitations: string[] } };

function range(values?: number[]) {
  if (!values || values.length !== 2) return "unavailable";
  return `${values[0].toFixed(2)}–${values[1].toFixed(2)}`;
}

function nativeExportUrl(member: Member) {
  const query = new URLSearchParams({
    batchId: String(member.batch_id),
    egoName: member.ego_name,
    folder: member.run,
    sha256: member.sources.native_boundary.sha256,
  });
  return `/api/odd-boundary-export?${query}`;
}

function nativeRunUrl(member: Member) {
  const [k, silhouette] = member.run.split("_cluster_s=");
  const query = new URLSearchParams({ ego: member.ego_name, k, s: silhouette });
  return `/batch/${member.batch_id}?${query}`;
}

export default function ScenarioComparison() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/scenario-comparison", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
        return body as Data;
      })
      .then((body) => { if (active) setData(body); })
      .catch((reason) => { if (active) setError(String(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <Stack alignItems="center" sx={{ py: 6 }}><CircularProgress /><Typography sx={{ mt: 1 }}>Verifying comparison artifacts…</Typography></Stack>;
  if (error || !data) return <Alert severity="warning">Cross-scenario comparison is unavailable: {error ?? "No indexed comparison output was found."}</Alert>;

  const cohorts = new Map<string, Member>();
  const membersByRun = new Map(data.summary.members.map((member) => [`batch${member.batch_id}/${member.run}`, member]));
  for (const member of data.summary.members) if (!cohorts.has(member.cohort_sha256)) cohorts.set(member.cohort_sha256, member);
  const alternateRuns = new Map<string, string[]>();
  for (const member of data.summary.members) {
    alternateRuns.set(member.cohort_sha256, [...(alternateRuns.get(member.cohort_sha256) ?? []), `${member.batch_id}/${member.run}`]);
  }

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
        <Typography variant="h5">Cross-scenario comparison</Typography>
        <Chip size="small" color="warning" label="Exploratory native coverage" />
      </Stack>
      <Typography color="text.secondary">
        Archetype {data.archetype.id}: {data.archetype.description} The canonical fields align parameter meaning and units; they do not combine the native ODD spaces.
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Configured actors ({data.archetype.actor_count}): {Object.entries(data.archetype.actor_roles).map(([name, role]) => `${name} (${role})`).join(", ")}. Recorded inputs: {Object.entries(data.archetype.native_parameters).map(([name, unit]) => `${name} [${unit}]`).join(", ")}; recorded outcome: {data.archetype.collision_kpi.name} [{data.archetype.collision_kpi.unit}]. Displayed coverage ranges are derived min/max summaries of these recorded values.
      </Typography>
      <Alert severity="info">
        {data.summary.unique_cohorts} distinct trial populations. Identical Batch 8 clusterings count once. Batch 8 and Batch 9 have no overlapping sampled OncomingSpeed range, so a matched-region comparison is unavailable.
      </Alert>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>Distinct populations</Typography>
        <Table size="small" aria-label="Distinct archived scenario populations">
          <TableHead><TableRow><TableCell>Batch / case</TableCell><TableCell>Trials</TableCell><TableCell>Collisions</TableCell><TableCell>Oncoming speed (m/s)</TableCell><TableCell>Start delay (s)</TableCell><TableCell>Native source</TableCell></TableRow></TableHead>
          <TableBody>{[...cohorts.values()].map((member) => (
            <TableRow key={member.cohort_sha256}>
              <TableCell><Link href={nativeRunUrl(member)} prefetch={false}>Batch {member.batch_id} · Case Study {member.batch_id === 8 ? 3 : 2}</Link><Typography variant="caption" display="block">{alternateRuns.get(member.cohort_sha256)?.length} registered run(s), one population</Typography></TableCell>
              <TableCell>{member.population.n_trials.toLocaleString()}</TableCell>
              <TableCell>{member.population.n_collision.toLocaleString()}</TableCell>
              <TableCell>{range(member.sampled_coverage.oncoming_speed_mps)}</TableCell>
              <TableCell>{range(member.sampled_coverage.oncoming_start_delay_s)}</TableCell>
              <TableCell>
                <Link href={nativeExportUrl(member)} target="_blank" rel="noreferrer">Open native boundary JSON</Link>
                <Typography variant="caption" display="block" title={member.sources.native_boundary.sha256}>SHA-256: {member.sources.native_boundary.sha256.slice(0, 12)}…</Typography>
                <Typography variant="caption" display="block" title={member.native_boundary.metric ?? undefined}>Native kNN: {member.native_boundary.kNN ?? "unavailable"}</Typography>
              </TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>Run-pair decisions</Typography>
        <Table size="small" aria-label="Pairwise scenario comparability">
          <TableHead><TableRow><TableCell>Run pair</TableCell><TableCell>Decision</TableCell><TableCell>Reason</TableCell><TableCell>Common sampled speed (m/s)</TableCell></TableRow></TableHead>
          <TableBody>{data.summary.pairs.map((pair) => (
            <TableRow key={pair.members.join("|" )}>
              <TableCell>{pair.members.map((item) => {
                const member = membersByRun.get(item);
                return <Typography variant="caption" display="block" key={item}>
                  {member ? <>
                    <Link href={nativeRunUrl(member)} prefetch={false}>{item}</Link>{" · "}
                    <Link href={nativeExportUrl(member)} target="_blank" rel="noreferrer" aria-label={`Native boundary JSON for ${item}`}>JSON</Link>
                  </> : item}
                </Typography>;
              })}</TableCell>
              <TableCell><Chip size="small" color="warning" label={pair.status} /></TableCell>
              <TableCell>{pair.reasons.join(", ")}</TableCell>
              <TableCell>{range(pair.common_sampled_ranges.oncoming_speed_mps ?? undefined)}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>Evidence limits</Typography>
        <Box component="ul" sx={{ my: 0, pl: 3 }}>{data.summary.limitations.map((item) => <li key={item}>{item}</li>)}</Box>
        <Typography variant="body2" sx={{ mt: 1 }}>
          Runtime map, road topology, and simulator/vehicle configuration are unavailable. Boundary results are exploratory and apply to their individual runs. Collision counts describe the archived trials.
        </Typography>
      </Paper>
    </Stack>
  );
}
