import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import App from "./App.tsx";
import "./index.css";
import { growTextures } from "./paper/textures";

growTextures();

const convex = new ConvexReactClient(
  import.meta.env.VITE_CONVEX_URL as string,
  // A heartbeat on its way as somebody leaves is not something to stop them over.
  { unsavedChangesWarning: false },
);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <ConvexQueryCacheProvider>
        <App />
      </ConvexQueryCacheProvider>
    </ConvexProvider>
  </StrictMode>,
);
