import { createRouter, createRoute, createRootRoute } from "@tanstack/react-router";
import RootLayout from "./components/RootLayout";
import POSView from "./routes/pos/index";
import CatalogView from "./routes/catalog/index";
import DashboardView from "./routes/dashboard/index";
import SettingsView from "./routes/settings/index";
import BlingMappingView from "./routes/bling-mapping/index";

const rootRoute = createRootRoute({
  component: RootLayout,
});

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: POSView,
});

const catalogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/catalog",
  component: CatalogView,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: DashboardView,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsView,
});

const blingMappingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/bling-mapping",
  component: BlingMappingView,
});

const routeTree = rootRoute.addChildren([
  posRoute,
  catalogRoute,
  dashboardRoute,
  blingMappingRoute,
  settingsRoute,
]);

export const router = createRouter({
  routeTree,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
