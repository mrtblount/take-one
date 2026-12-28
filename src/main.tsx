import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache";
import { ConvexProvider } from "convex/react";
import App from "./App.tsx";
import { convex } from "./data/convex";
import "./index.css";
import { growTextures } from "./paper/textures";

growTextures();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <ConvexQueryCacheProvider>
        <App />
      </ConvexQueryCacheProvider>
    </ConvexProvider>
  </StrictMode>,
);
