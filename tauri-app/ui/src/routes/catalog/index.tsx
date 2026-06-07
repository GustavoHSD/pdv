import { createFileRoute } from "@tanstack/react-router";
import { CatalogView } from "./-ui/CatalogView";

export const Route = createFileRoute("/catalog/")({
  component: CatalogView,
});
