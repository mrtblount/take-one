import type { Grown } from "./textures.worker";

/**
 * Grows the textures off the main thread and hands each to the stylesheet as it is ready. Until
 * then, and in a browser that cannot do it, the pole and paper are plain flat colour.
 */
export function growTextures(): void {
  if (typeof OffscreenCanvas === "undefined") return;
  const worker = new Worker(new URL("./textures.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.addEventListener("message", ({ data }: MessageEvent<Grown>) => {
    document.documentElement.style.setProperty(
      data.name,
      `url(${URL.createObjectURL(data.image)})`,
    );
  });
}
