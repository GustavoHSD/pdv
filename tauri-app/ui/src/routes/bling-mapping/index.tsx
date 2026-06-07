import { createFileRoute } from "@tanstack/react-router";
import { BlingMappingView } from "./-ui/BlingMappingView";

export const Route = createFileRoute("/bling-mapping/")({
  component: BlingMappingView,
});
