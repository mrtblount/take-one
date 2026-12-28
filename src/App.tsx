import {
  createBrowserRouter,
  Outlet,
  redirect,
  ScrollRestoration,
  type LoaderFunctionArgs,
} from "react-router";
import { RouterProvider } from "react-router/dom";
import { CongressPole } from "./congress/CongressPole";
import { CongressVotes } from "./congress/CongressVotes";
import { MemberPage } from "./congress/MemberPage";
import { shownFirstAt, WAIT, whenHere } from "./data/ahead";
import { convex } from "./data/convex";
import { useAskAhead } from "./data/hooks";
import { Ask } from "./pages/Ask";
import { How } from "./pages/How";
import { Landing } from "./pages/Landing";
import { Nothing } from "./pages/Nothing";
import { PolePage } from "./pages/PolePage";
import { Street } from "./pages/Street";
import { TabPage } from "./pages/TabPage";
import { Votes } from "./pages/Votes";
import { Pocket } from "./pocket/Pocket";
import { Ground } from "./scene/Ground";
import { SignBar } from "./signs/SignBar";
import { Going } from "./street/Going";
import { EVERY_STATE } from "./street/street";
import { TearProvider } from "./tear/TearProvider";

/** Where the router keeps how far down each page was left. */
const PLACES = "take-one/places";

// Going back, or reloading, returns to that place. A page opened afresh starts at its top, but to the
// router it looks the same, so what it remembers from before is forgotten here.
const [opened] = performance.getEntriesByType(
  "navigation",
) as PerformanceNavigationTiming[];
if (opened?.type === "navigate") {
  try {
    sessionStorage.removeItem(PLACES);
  } catch {
    // Nothing is kept in this browser, so there is nothing to forget.
  }
}

/** What every page shares: the street around the pole, the tab in the visitor's hand, and their pocket. */
function Frame() {
  useAskAhead();
  return (
    <TearProvider>
      <SignBar />
      <main>
        <Outlet />
      </main>
      <Ground />
      <Pocket />
      <ScrollRestoration storageKey={PLACES} />
      <Going />
    </TearProvider>
  );
}

/** Whether the first page is up. Until it is, there is no page to leave in front of the visitor meanwhile. */
let begun = false;

/**
 * A move to a pole waits for what hangs on it, so that the pole arrives with its paper and the paper is
 * seen to come. It does not wait long (WAIT in ahead.ts). This holds for back and forward as it does for a
 * press, and it never holds up the page the site opens on.
 */
const whole = ({ request }: LoaderFunctionArgs) =>
  whenHere(convex, shownFirstAt(new URL(request.url).pathname), {
    limit: begun ? WAIT : 0,
    signal: request.signal,
  });

// For checking the layout against data the fixture does not have. The built site leaves these out.
const DEV_PAGES = import.meta.env.DEV
  ? [
      { path: "/dev/many", lazy: () => import("./dev/Many") },
      { path: "/dev/tabs", lazy: () => import("./dev/Tabs") },
      { path: "/dev/going-up", lazy: () => import("./dev/GoingUp") },
      { path: "/dev/statements", lazy: () => import("./dev/Statements") },
      { path: "/dev/votes", lazy: () => import("./dev/Votes") },
      { path: "/dev/time", lazy: () => import("./dev/Time") },
      { path: "/dev/street", lazy: () => import("./dev/Street") },
    ]
  : [];
const SHARE_PICTURE = import.meta.env.DEV
  ? [{ path: "/dev/share", lazy: () => import("./dev/Share") }]
  : [];

const router = createBrowserRouter([
  {
    element: <Frame />,
    hydrateFallbackElement: <></>,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/state/:state", element: <Street /> },
      { path: "/pole/:key", element: <PolePage />, loader: whole },
      { path: "/tab/:id", element: <TabPage /> },
      // The backend answers /t/<id> first when it can. This is for when it is not in front.
      { path: "/t/:id", loader: ({ params }) => redirect(`/tab/${params.id}`) },
      { path: "/votes/:city", element: <Votes /> },
      { path: "/congress", loader: () => redirect(EVERY_STATE) },
      { path: "/congress/:state/votes", element: <CongressVotes /> },
      {
        path: "/congress/:state/:day?",
        element: <CongressPole />,
        loader: whole,
      },
      { path: "/congress/:state/:key/:who", element: <MemberPage /> },
      { path: "/how", element: <How /> },
      { path: "/ask", element: <Ask /> },
      ...DEV_PAGES,
      {
        path: "*",
        element: <Nothing title="There is nothing stapled here." />,
      },
    ],
  },
  ...SHARE_PICTURE,
]);
begun = router.state.initialized;
router.subscribe(({ initialized }) => {
  begun ||= initialized;
});

export default function App() {
  return <RouterProvider router={router} />;
}
