import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
    },
  },
});

async function bootstrap() {
  if (import.meta.env.DEV) {
    const { setupDevInvoke } = await import("tauri-plugin-dev-invoke-api");
    const devInvokeUrl =
      import.meta.env.VITE_DEV_INVOKE_URL ||
      `http://${window.location.hostname}:3030`;
    await setupDevInvoke({ url: devInvokeUrl });
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </React.StrictMode>,
  );
}

bootstrap();
