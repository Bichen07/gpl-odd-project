"use client";

import { useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, TextField, Typography } from "@mui/material";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { batchSlice } from "../../redux/slices/batch";

export default function TrialSearchDialog({ onClose }: { onClose: () => void }) {
  const dispatch = useAppDispatch();
  const analysis = useAppSelector((state) => state.batch.trajectoryAnalysis);
  const trials = useAppSelector((state) => state.batch.trials);
  const selected = useAppSelector((state) => state.batch.selectedTrialIds.value);
  const [query, setQuery] = useState("");
  const match = /^(?:trial\s*)?#?\s*(\d{1,15})$/i.exec(query.trim());
  const trialId = match ? String(Number(match[1])) : null;
  const egos = trialId == null ? [] : analysis != null
    ? Object.entries(analysis).filter(([, run]) => Object.hasOwn(run.trials, trialId)).map(([ego]) => ego)
    : Object.entries(trials).filter(([, runs]) => runs.some((trial) => String(trial?.id) === trialId)).map(([ego]) => ego);
  const isSelected = trialId != null && selected.includes(trialId);

  function changeSelection(value: string[]) {
    dispatch(batchSlice.actions.setSelectedTrialIds({ by: "trialSearch", value }));
    dispatch(batchSlice.actions.setSelectedTrialId(value.length === 1 ? value[0] : null));
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="trial-search-title">
      <DialogTitle id="trial-search-title">Search trials</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <TextField autoFocus fullWidth size="small" label="Trial ID" placeholder="e.g. 12827"
            value={query} onChange={(event) => setQuery(event.target.value)} />
          {egos.length > 0 && trialId ? (
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                <Stack>
                  <Typography fontWeight={600}>Trial {trialId}</Typography>
                  <Typography variant="body2" color="text.secondary">{egos.join(", ")} · {analysis ? "Saved analysis" : "Current batch"}</Typography>
                </Stack>
                <Button size="small" variant={isSelected ? "outlined" : "contained"} onClick={() =>
                  changeSelection(isSelected ? selected.filter((id) => id !== trialId) : [...selected, trialId])
                }>{isSelected ? "Remove" : "Add to Replayer"}</Button>
              </Stack>
            </Paper>
          ) : query.trim() && (
            <Typography variant="body2" role="status" color="text.secondary">
              {trialId ? `Trial ${trialId} was not found in the ${analysis ? "loaded analysis" : "current batch"}.` : "Enter a trial ID."}
            </Typography>
          )}
          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Replayer selection ({selected.length})</Typography>
            <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ maxHeight: 125, overflowY: "auto" }}>
              {selected.map((id) => (
                <Chip key={id} size="small" label={`Trial ${id}`}
                  onDelete={() => changeSelection(selected.filter((item) => item !== id))}
                  slotProps={{ deleteIcon: { "aria-label": `Remove Trial ${id}` } }} />
              ))}
            </Stack>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}
