import { SVGScene } from "@pixi-essentials/svg";
import { Assets, Container, Graphics, RendererType, Sprite, Texture, type Application } from "pixi.js";
import { Viewport } from "pixi-viewport";

export async function createReplayerScene(app: Application, cancelled: () => boolean) {
  const [egoTexture, map] = await Promise.all([
    Assets.load<Texture>("/car.png"),
    SVGScene.from("/map.svg"),
  ]);
  if (cancelled()) {
    map.destroy({ children: true });
    return null;
  }
  if (app.renderer.type === RendererType.CANVAS) {
    // Canvas ignores a lineWidth of zero and can reuse the previous stroke width.
    // Omit invisible SVG strokes before rendering the map with that backend.
    const pending: Container[] = [map];
    for (let i = 0; i < pending.length; i++) {
      const node = pending[i];
      if (node instanceof Graphics) {
        node.context.instructions = node.context.instructions.filter(
          (instruction) => instruction.action !== "stroke" || instruction.data.style.width > 0,
        );
      }
      pending.push(...node.children);
    }
  }
  const sceneNode = new Container();
  sceneNode.scale.y = -1;
  const bounds = map.getLocalBounds();
  sceneNode.addChild(map);
  const viewport = new Viewport({
    screenWidth: app.screen.width,
    screenHeight: app.screen.height,
    worldWidth: bounds.width,
    worldHeight: bounds.height,
    events: app.renderer.events,
    passiveWheel: false,
    stopPropagation: true,
  });
  viewport.drag().pinch().wheel();
  app.stage.addChild(viewport);
  viewport.addChild(sceneNode);
  return { app, viewport, sceneNode, egoTexture };
}

export function createReplayerVehicle(texture: Texture | null, tint: string, length: number, width: number, alpha = 1) {
  const sprite = new Sprite(texture ?? Texture.WHITE);
  sprite.width = texture ? length : width;
  sprite.height = texture ? width : length;
  sprite.tint = tint;
  sprite.alpha = alpha;
  sprite.anchor.set(0.5);
  return sprite;
}

export function setReplayerVehiclePose(sprite: Sprite, x: number, y: number, heading: number, ego: boolean) {
  sprite.position.set(x, y);
  sprite.rotation = heading + (ego ? 3.14 : 3.14 / 2);
}
