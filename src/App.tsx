import {
  createBrowserRouter,
  Outlet,
  redirect,
  ScrollRestoration,
} from "react-router";
import { RouterProvider } from "react-router/dom";
import { Ask } from "./pages/Ask";
import { How } from "./pages/How";
import { Nothing } from "./pages/Nothing";
import { PolePage } from "./pages/PolePage";
import { Street } from "./pages/Street";
import { TabPage } from "./pages/TabPage";
import { Pocket } from "./pocket/Pocket";
import { Ground } from "./scene/Ground";
import { Masthead } from "./scene/Masthead";
import { TearProvider } from "./tear/TearProvider";

/** What every page shares: the street around the pole, the tab in the visitor's hand, and their pocket. */
function Frame() {
  return (
    <TearProvider>
      <Masthead />
      <main>
        <Outlet />
      </main>
      <Ground />
      <Pocket />
      <ScrollRestoration />
    </TearProvider>
  );
}

// For checking the layout against data the fixture does not have. The built site leaves these out.
const DEV_PAGES = import.meta.env.DEV
  ? [
      { path: "/dev/many", lazy: () => import("./dev/Many") },
      { path: "/dev/tabs", lazy: () => import("./dev/Tabs") },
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
      { path: "/", element: <Street /> },
      { path: "/pole/:key", element: <PolePage /> },
      { path: "/tab/:id", element: <TabPage /> },
      // The backend answers /t/<id> first when it can. This is for when it is not in front.
      { path: "/t/:id", loader: ({ params }) => redirect(`/tab/${params.id}`) },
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

export default function App() {
  return <RouterProvider router={router} />;
}
