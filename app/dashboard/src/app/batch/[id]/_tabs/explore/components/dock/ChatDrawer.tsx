"use client";

import { useEffect, useRef, useState } from "react";
import { Box, ClickAwayListener, Fab, IconButton, Paper, Stack, MenuItem, MenuList, TextField, Typography } from "@mui/material";
import { Apps, Chat, Key, Search } from "@mui/icons-material";
import { ANALYSIS_MODELS } from "@/app/_shared/utils/analysisModels";
import { useAnalysisModel } from "../../../../analyze/modelSettings";
import OddQA from "../../../../analyze/panels/OddQA";
import { TRIAL_DRAG_TYPE, useChatUi, type TrialAttachment } from "./chatContext";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { batchSlice } from "../../redux/slices/batch";
import { store } from "../../redux/store";
import { buildAnalysisState } from "@/app/_shared/utils/analysisState";
import { readReplayerActor, readReplayerTime, wasReplayFrameDrawn } from "@/app/_shared/utils/replayerClock";
import TrialSearchDialog from "./TrialSearchDialog";

type Corner = "br" | "bl" | "tr" | "tl";

const FRAME_KEY = "gpl-odd-chat-frame";
const MIN_W = 280;
const MIN_H = 320;

function snapCorner(x: number, y: number): Corner {
  const right = x > window.innerWidth / 2;
  const bottom = y > window.innerHeight / 2;
  if (bottom && right) return "br";
  if (bottom) return "bl";
  if (right) return "tr";
  return "tl";
}

function cornerSx(corner: Corner, offset: number) {
  const edge = 24;
  if (corner === "br") return { right: edge, bottom: offset, left: "auto", top: "auto" };
  if (corner === "bl") return { left: edge, bottom: offset, right: "auto", top: "auto" };
  if (corner === "tr") return { right: edge, top: offset, left: "auto", bottom: "auto" };
  return { left: edge, top: offset, right: "auto", bottom: "auto" };
}

export default function ChatDrawer({
  batchId,
  egoName,
  folder,
}: {
  batchId: string;
  egoName: string;
  folder: string | null;
}) {
  const chat = useChatUi();
  const dispatch = useAppDispatch();
  const trialIds = useAppSelector((state) => state.batch.selectedTrialIds.value);
  const filteredCount = useAppSelector((state) => state.batch.filteredTrialIds.length);
  const mode = useAppSelector((state) => state.batch.timeOrS);
  const paused = useAppSelector((state) => state.batch.clipPaused);
  const sourceRevision = useAppSelector((state) => state.batch.replaySourceRevision);
  const grouping = useAppSelector((state) => state.batch.viewerMode);
  const metricId = useAppSelector((state) => state.batch.selectedMetric?.kpi.id ?? null);
  const fullHeatmap = useAppSelector((state) => state.batch.showFullHeatmap);
  const { model, setModel, provider, apiKey, setApiKey } = useAnalysisModel();
  const [showKey, setShowKey] = useState(false);
  const [over, setOver] = useState(false);
  const [corner, setCorner] = useState<Corner>("br");
  const [size, setSize] = useState({ w: 380, h: 520 });
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [functionsOpen, setFunctionsOpen] = useState(false);
  const [focusFunctions, setFocusFunctions] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const functionButton = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });
  const suppressClick = useRef(false);

  useEffect(() => {
    const read = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FRAME_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { corner?: Corner; w?: number; h?: number };
        if (saved.corner === "br" || saved.corner === "bl" || saved.corner === "tr" || saved.corner === "tl") {
          setCorner(saved.corner);
        }
        if (typeof saved.w === "number" && typeof saved.h === "number") {
          setSize({ w: Math.max(MIN_W, saved.w), h: Math.max(MIN_H, saved.h) });
        }
      }
    } catch {
      /* keep the bottom-right default */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(FRAME_KEY, JSON.stringify({ corner, w: size.w, h: size.h }));
  }, [ready, corner, size]);

  const takeDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const raw = event.dataTransfer.getData(TRIAL_DRAG_TYPE);
    setOver(false);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as TrialAttachment;
      if (Array.isArray(parsed.trialIds) && parsed.trialIds.length > 0) {
        chat.setAttachment(parsed);
        chat.setOpen(true);
      }
    } catch {
      /* not a selection chip */
    }
  };

  const dragButton = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 4) {
        moved = true;
        setFunctionsOpen(false);
      }
      if (moved) setDragPos({ x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (moved) {
        suppressClick.current = true;
        setCorner(snapCorner(e.clientX, e.clientY));
        setDragPos(null);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startResize = (event: React.PointerEvent, axis: "x" | "y" | "xy") => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const startW = size.w;
    const startH = size.h;
    const growLeft = corner === "br" || corner === "tr";
    const growUp = corner === "br" || corner === "bl";
    const move = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      setSize({
        w: axis === "y"
          ? startW
          : Math.min(window.innerWidth - 48, Math.max(MIN_W, growLeft ? startW - dx : startW + dx)),
        h: axis === "x"
          ? startH
          : Math.min(window.innerHeight - 120, Math.max(MIN_H, growUp ? startH - dy : startH + dy)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const widthEdge = corner === "br" || corner === "tr" ? "left" : "right";
  const heightEdge = corner === "br" || corner === "bl" ? "top" : "bottom";
  const boxW = Math.min(size.w, Math.max(MIN_W, viewport.w - 48));
  const boxH = Math.min(size.h, Math.max(MIN_H, viewport.h - 120));
  const anchoredBelowButton = corner === "tl" || corner === "tr";
  const closeFunctions = () => {
    setFunctionsOpen(false);
    setFocusFunctions(false);
  };

  return (
    <>
      <ClickAwayListener onClickAway={closeFunctions}>
        <Box
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse" && !dragPos) setFunctionsOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse" && !focusFunctions) closeFunctions();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && functionsOpen) {
              event.stopPropagation();
              closeFunctions();
              functionButton.current?.focus();
            }
          }}
          sx={{
            position: "fixed",
            zIndex: (theme) => theme.zIndex.modal - 1,
            ...(dragPos
              ? { left: dragPos.x - 28, top: dragPos.y - 28, right: "auto", bottom: "auto" }
              : cornerSx(corner, 24)),
          }}
        >
          <Fab ref={functionButton} color="primary" aria-label="Dashboard functions"
            aria-haspopup="menu" aria-expanded={functionsOpen}
            onPointerDown={dragButton}
            onClick={(event) => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              if (chat.open) {
                chat.setOpen(false);
                closeFunctions();
                return;
              }
              setFocusFunctions(event.detail === 0);
              setFunctionsOpen(true);
            }}
            sx={{ cursor: "grab" }}
          >
            <Apps />
          </Fab>
          {functionsOpen && (
            <Box sx={{
              position: "absolute",
              ...(anchoredBelowButton ? { top: "100%", pt: 0.5 } : { bottom: "100%", pb: 0.5 }),
              ...(widthEdge === "left" ? { right: 0 } : { left: 0 }),
              minWidth: 188,
            }}>
              <Paper elevation={6}>
                <MenuList aria-label="Dashboard functions" autoFocusItem={focusFunctions}>
                  <MenuItem onClick={() => {
                    closeFunctions();
                    chat.setOpen(!chat.open);
                    functionButton.current?.focus();
                  }}><Chat fontSize="small" sx={{ mr: 1 }} />Conversation</MenuItem>
                  <MenuItem onClick={() => {
                    closeFunctions();
                    functionButton.current?.focus();
                    setSearchOpen(true);
                  }}><Search fontSize="small" sx={{ mr: 1 }} />Search trials</MenuItem>
                </MenuList>
              </Paper>
            </Box>
          )}
        </Box>
      </ClickAwayListener>
      {searchOpen && <TrialSearchDialog onClose={() => setSearchOpen(false)} />}
      {chat.open && (
        <Paper
          elevation={8}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={takeDrop}
          sx={{
            position: "fixed",
            ...cornerSx(corner, 88),
            width: boxW,
            height: boxH,
            maxWidth: "calc(100vw - 32px)",
            // Keep the launcher menu and portal-based dialogs above the chat.
            zIndex: (theme) => theme.zIndex.modal - 2,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            outline: over ? "2px solid" : "none",
            outlineColor: "primary.main",
          }}
        >
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ px: 1.5, py: 0.75, borderBottom: "1px solid", borderColor: "divider" }}>
            <Typography variant="subtitle2" sx={{ flex: 1 }}>
              Conversation
            </Typography>
            {folder && <Typography variant="caption" color="text.secondary">Ego {egoName}</Typography>}
            <Typography variant="caption">{model} · {provider}</Typography>
            <IconButton size="small" aria-label="Model and API key" onClick={() => setShowKey((open) => !open)}>
              <Key fontSize="small" />
            </IconButton>
          </Stack>
          {showKey && (
            <Stack spacing={1} sx={{ m: 1 }}>
              <TextField id="conversation-model" select size="small" label="Model" value={model}
                onChange={(event) => setModel(event.target.value)}>
                {ANALYSIS_MODELS.map(({ id, provider }) => <MenuItem key={id} value={id}>{id} · {provider}</MenuItem>)}
              </TextField>
              <TextField
                size="small"
                type="password"
                label={`${provider} API key`}
                helperText="Shared with Model setup on this page. Replayer evidence does not require a key."
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                autoComplete="off"
              />
            </Stack>
          )}
          <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", px: 1, pb: 1 }}>
            {folder ? (
              <OddQA
                key={`${batchId}|${egoName}|${folder}`}
                batchId={batchId}
                egoName={egoName}
                folder={folder}
                apiKey={apiKey}
                model={model}
                onOpenSetup={() => setShowKey(true)}
                attachment={chat.attachment}
                onClearAttachment={() => chat.setAttachment(null)}
                captureAnalysisState={() => buildAnalysisState({
                  batchId, egoName, run: folder, trialIds, filteredCount, mode, paused,
                  seconds: readReplayerTime(batchId),
                  actor: readReplayerActor(batchId, folder, egoName),
                  view: { grouping, metricId, fullHeatmap },
                })}
                replayerPrompt={chat.replayerPrompt?.batchId === batchId &&
                  chat.replayerPrompt.sourceRevision === sourceRevision &&
                  (!chat.replayerPrompt.egoName || chat.replayerPrompt.egoName === egoName) ? chat.replayerPrompt : null}
                onClearReplayerPrompt={() => chat.setReplayerPrompt(null)}
                replayNavigation={{
                  capture: () => {
                    const live = store.getState().batch;
                    const run = live.clusterAnalysisByEgo?.[egoName]?.folder === folder ? folder : "";
                    return {
                      sourceRevision: live.replaySourceRevision,
                      state: buildAnalysisState({
                        batchId, egoName, run, trialIds: live.selectedTrialIds.value, filteredCount: live.filteredTrialIds.length,
                        mode: live.timeOrS, paused: live.clipPaused, seconds: readReplayerTime(batchId),
                        actor: readReplayerActor(batchId, run, egoName),
                        view: { grouping: live.viewerMode, metricId: live.selectedMetric?.kpi.id ?? null,
                          fullHeatmap: live.showFullHeatmap },
                      }),
                    };
                  },
                  apply: (seconds) => {
                    dispatch(batchSlice.actions.setClipPaused(true));
                    dispatch(batchSlice.actions.setClipTimeManualOverride(seconds));
                    return store.getState().batch.clipSeekRevision;
                  },
                  observed: (trialId, seconds, revision) => store.getState().batch.clipSeekRevision === revision &&
                    wasReplayFrameDrawn(batchId, trialId, seconds, revision, egoName),
                }}
                compact
              />
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
                Select a clustering to open its conversation.
              </Typography>
            )}
          </Box>
          <Box
            onPointerDown={(event) => startResize(event, "x")}
            sx={{
              position: "absolute",
              top: 0,
              bottom: 0,
              width: 8,
              cursor: "ew-resize",
              ...(widthEdge === "left" ? { left: 0 } : { right: 0 }),
            }}
          />
          <Box
            onPointerDown={(event) => startResize(event, "y")}
            sx={{
              position: "absolute",
              left: 0,
              right: 0,
              height: 8,
              cursor: "ns-resize",
              ...(heightEdge === "top" ? { top: 0 } : { bottom: 0 }),
            }}
          />
          <Box
            onPointerDown={(event) => startResize(event, "xy")}
            sx={{
              position: "absolute",
              width: 14,
              height: 14,
              cursor: corner === "br" || corner === "tl" ? "nesw-resize" : "nwse-resize",
              ...(widthEdge === "left" ? { left: 0 } : { right: 0 }),
              ...(heightEdge === "top" ? { top: 0 } : { bottom: 0 }),
            }}
          />
        </Paper>
      )}
    </>
  );
}
