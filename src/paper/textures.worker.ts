import { growPaper, growToner, growWood } from "./grow";
import { drawLitter } from "./litter";

/** One texture as it leaves the worker: the custom property it fills, and the image. */
export type Grown = { name: `--tx-${string}`; image: Blob };

const send = (name: Grown["name"], image: Blob) =>
  postMessage({ name, image } satisfies Grown);

async function grow() {
  send(
    "--tx-litter",
    new Blob([drawLitter(720, 1500)], { type: "image/svg+xml" }),
  );
  send("--tx-wood", await growWood(840, 1500).convertToBlob());
  send("--tx-paper", await growPaper(480).convertToBlob());
  send("--tx-toner", await growToner(420, 40, 0.12).convertToBlob());
  send("--tx-stamp", await growToner(420, 60, 0.34).convertToBlob());
}

void grow();
