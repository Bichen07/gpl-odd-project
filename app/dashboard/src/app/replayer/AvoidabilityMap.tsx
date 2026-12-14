"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Box } from "@mui/material";
import { Application, Container, Graphics, Text, type Sprite } from "pixi.js";
import type { ComparisonTrace } from "./AvoidabilityCharts";
import { angle, poseAt, type Frame } from "./avoidabilitySeries";
import { createReplayerScene, createReplayerVehicle, setReplayerVehiclePose } from "./replayerScene";
import { ReplayerFrameBorder } from "./ReplayerChrome";

type MapPoint = { x: number; y: number };
type MapProps = {
  traces: ComparisonTrace[];
  focus: Frame[];
  original: Frame[];
  traffic: Record<string, Frame[]>;
  conflictActor: string;
  time: number;
  intervention: number;
  borderColor: string;
  drawing?: boolean;
  stroke?: MapPoint[];
  onDrawPoint?: (point: MapPoint) => void;
};

type ComparisonScene = NonNullable<Awaited<ReturnType<typeof createReplayerScene>>> & {
  paths: Graphics;
  vehicles: Container;
  marks: Container;
  drawn: Map<string, Sprite>;
};

export default function AvoidabilityMap({ traces, focus, original, traffic, conflictActor, time, intervention, borderColor, drawing = false, stroke = [], onDrawPoint }: MapProps) {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<ComparisonScene>();
  const [backend, setBackend] = useState<"webgl" | "canvas">("webgl");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!container.current || !canvas.current) return;
    const element = container.current;
    const target = canvas.current;
    let cancelled = false;
    let initialized = false;
    let observer: ResizeObserver | undefined;
    const app = new Application();
    const recover = () => {
      if (cancelled) return;
      if (initialized) app.stop();
      setScene(undefined);
      if (backend === "webgl") setBackend("canvas");
      else setFailed(true);
    };
    target.addEventListener("webglcontextlost", recover);
    async function initialize() {
      await app.init({
        canvas: target, width: element.clientWidth, height: element.clientHeight,
        backgroundColor: "white", antialias: true, autoDensity: true, autoStart: false,
        preference: [backend],
      });
      initialized = true;
      if (cancelled) {
        app.destroy(false, { children: true });
        return;
      }
      const replayer = await createReplayerScene(app, () => cancelled);
      if (!replayer) return;
      const { viewport, sceneNode } = replayer;
      const paths = sceneNode.addChild(new Graphics());
      const vehicles = sceneNode.addChild(new Container());
      const marks = sceneNode.addChild(new Container());
      viewport.setZoom(5, true);
      observer = new ResizeObserver(() => {
        const width = element.clientWidth;
        const height = element.clientHeight;
        if (!width || !height || cancelled || (app.screen.width === width && app.screen.height === height)) return;
        const { x, y } = viewport.center;
        app.renderer.resize(width, height);
        viewport.resize(width, height);
        viewport.moveCenter(x, y);
      });
      observer.observe(element);
      setScene({ ...replayer, paths, vehicles, marks, drawn: new Map() });
    }
    void initialize().catch(recover);
    return () => {
      cancelled = true;
      observer?.disconnect();
      target.removeEventListener("webglcontextlost", recover);
      if (initialized) app.destroy(false, { children: true });
    };
  }, [backend]);

  useEffect(() => {
    if (!scene || scene.viewport.destroyed) return;
    const { app, viewport, sceneNode, paths, vehicles, marks, drawn, egoTexture } = scene;
    const anchor = poseAt(original, intervention);
    const current = poseAt(focus, time);
    sceneNode.rotation = original[0][3] - Math.PI / 2;
    sceneNode.pivot.set(current[1], current[2]);
    sceneNode.position.set(0, 0);
    viewport.moveCenter(0, 0);

    paths.clear();
    const visible = traces.filter((trace) => trace.visible);
    const earliest = Math.min(intervention, ...visible.map((trace) => trace.intervention ?? intervention));
    for (const trace of visible) {
      const end = Math.min(trace.frames[trace.frames.length - 1][0], time);
      const start = Math.min(end, trace.intervention ?? earliest);
      const a = poseAt(trace.frames, start);
      const b = poseAt(trace.frames, end);
      paths.moveTo(a[1], a[2]);
      for (const frame of trace.frames) if (frame[0] > start && frame[0] < end) paths.lineTo(frame[1], frame[2]);
      paths.lineTo(b[1], b[2]).stroke({ color: trace.color, width: 0.25, alpha: 0.85 });
    }
    for (const child of marks.removeChildren()) child.destroy();
    if (stroke.length > 0) {
      if (stroke.length > 1) {
        paths.moveTo(stroke[0].x, stroke[0].y);
        for (const point of stroke.slice(1)) paths.lineTo(point.x, point.y);
        paths.stroke({ color: "#111111", width: 0.28 });
      }
      for (const point of stroke) paths.circle(point.x, point.y, 0.85).fill("#ffffff").stroke({ color: "#111111", width: 0.12 });
      stroke.forEach((point, index) => {
        const label = new Text({
          text: String(index + 1),
          style: { fontSize: 42, fill: "#111111", fontWeight: "700", align: "center" },
        });
        label.anchor.set(0.5);
        label.position.set(point.x, point.y);
        label.rotation = sceneNode.rotation;
        label.scale.set(0.045, -0.045);
        marks.addChild(label);
      });
    }
    paths.circle(anchor[1], anchor[2], 0.65).fill("#a16815").stroke({ color: "#ffffff", width: 0.3 });
    for (const vehicle of drawn.values()) vehicle.visible = false;

    function draw(id: string, frame: Frame, color: string, ego: boolean) {
      let vehicle = drawn.get(id);
      if (!vehicle) {
        vehicle = createReplayerVehicle(ego ? egoTexture : null, color, frame[5], frame[6]);
        vehicles.addChild(vehicle);
        drawn.set(id, vehicle);
      }
      vehicle.visible = true;
      vehicle.alpha = id === "original" ? 0.7 : 1;
      vehicle.tint = color;
      setReplayerVehiclePose(vehicle, frame[1], frame[2], frame[3], ego);
    }

    for (const [actor, frames] of Object.entries(traffic)) {
      if (frames.length && time <= frames[frames.length - 1][0]) {
        draw("actor:" + actor, poseAt(frames, time), actor === conflictActor ? "#9a5600" : "#596b81", false);
      }
    }
    const egoPoses: Frame[] = [];
    for (const trace of visible) {
      if (time > trace.frames[trace.frames.length - 1][0]) continue;
      const frame = poseAt(trace.frames, time);
      if (egoPoses.some((other) => Math.hypot(other[1] - frame[1], other[2] - frame[2]) < 0.02
        && Math.abs(angle(other[3], frame[3])) < 0.02)) continue;
      egoPoses.push(frame);
      draw(trace.id, frame, trace.color, true);
    }

    if (!app.ticker.started) {
      try {
        app.render();
        app.start();
      } catch {
        setScene(undefined);
        if (backend === "webgl") setBackend("canvas");
        else setFailed(true);
        return;
      }
    }
  }, [backend, conflictActor, focus, intervention, original, scene, stroke, time, traces, traffic]);

  useEffect(() => {
    if (!scene || scene.viewport.destroyed) return;
    const drag = scene.viewport.plugins.get("drag") as { mouse?: boolean[]; resume?: () => void } | null;
    if (drag?.mouse) drag.mouse = drawing ? [false, true, false] : [true, true, true];
    const target = canvas.current;
    if (!drawing || !target || !onDrawPoint) return;
    const place = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const local = scene.sceneNode.toLocal(scene.viewport.toWorld(event.offsetX, event.offsetY), scene.viewport);
      if (!Number.isFinite(local.x) || !Number.isFinite(local.y)) return;
      onDrawPoint({ x: local.x, y: local.y });
    };
    const keepMiddleDrag = (event: Event) => {
      if ("button" in event && event.button === 1) event.preventDefault();
    };
    target.addEventListener("pointerdown", place);
    target.addEventListener("pointerdown", keepMiddleDrag);
    target.addEventListener("auxclick", keepMiddleDrag);
    return () => {
      if (drag?.mouse) drag.mouse = [true, true, true];
      target.removeEventListener("pointerdown", place);
      target.removeEventListener("pointerdown", keepMiddleDrag);
      target.removeEventListener("auxclick", keepMiddleDrag);
    };
  }, [drawing, onDrawPoint, scene]);

  return <Box ref={container} sx={{
    position: "relative", isolation: "isolate",
    height: "clamp(220px, 40dvh, 460px)", overflow: "hidden",
  }}>
    <canvas key={backend} ref={canvas} aria-label="Overlay of recorded and updated Ego trajectories"
      data-replay-renderer={scene ? "pixi" : undefined} data-replay-backend={backend} style={{ display: "block" }} />
    <ReplayerFrameBorder color={borderColor} />
    {failed && <Alert severity="error" sx={{ position: "absolute", top: 0, insetInline: 0 }}>
      The Replayer map could not load.
    </Alert>}
  </Box>;
}
