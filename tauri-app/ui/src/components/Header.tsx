import { useState, useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { PackagePlus, Coins, PanelLeft, Sun, Moon } from "lucide-react";
import { useAppContext } from "../context/AppContext";

export function Header() {
  const {
    isBlingEnabled,
    setShowRegisterModal,
    handleSyncSales,
    isSyncing,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
  } = useAppContext();

  const [isLight, setIsLight] = useState(() =>
    document.documentElement.classList.contains("light")
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (e: MediaQueryListEvent) => {
      if (localStorage.getItem("fuso-theme")) return;
      document.documentElement.classList.toggle("light", e.matches);
      setIsLight(e.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggleTheme = () => {
    const next = !isLight;
    document.documentElement.classList.toggle("light", next);
    localStorage.setItem("fuso-theme", next ? "light" : "dark");
    setIsLight(next);
  };

  const routerState = useRouterState();
  const path = routerState.location.pathname;

  let pageTitle = "Ponto de Venda";
  if (path === "/catalog") {
    pageTitle = "Catálogo";
  } else if (path === "/dashboard") {
    pageTitle = "Relatórios";
  } else if (path === "/settings") {
    pageTitle = "Configurações";
  } else if (path === "/bling-mapping") {
    pageTitle = "Mapeamento Bling";
  }

  return (
    <header className="h-16 bg-[#141518] border-b border-[#26282d] px-4 flex items-center justify-between relative z-10 shrink-0 select-none">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-[#1f2125] transition-colors cursor-pointer shrink-0"
          title={isSidebarCollapsed ? "Expandir menu" : "Recolher menu"}
          aria-label={isSidebarCollapsed ? "Expandir menu" : "Recolher menu"}
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <span className="w-px h-4 bg-[#26282d]" />
        <h2 className="text-base font-semibold text-zinc-100 tracking-tight">{pageTitle}</h2>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-[#1f2125] border border-[#2e3036] transition-colors cursor-pointer shrink-0"
          title={isLight ? "Ativar modo escuro" : "Ativar modo claro"}
          aria-label={isLight ? "Ativar modo escuro" : "Ativar modo claro"}
        >
          {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        <button
          onClick={() => setShowRegisterModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1e2024] text-zinc-200 border border-[#2e3036] hover:border-primary/50 hover:text-white transition-colors cursor-pointer"
          title="Cadastrar produto (Ctrl+R)"
        >
          <PackagePlus className="w-3.5 h-3.5 text-primary" />
          <span>Novo Produto</span>
          <kbd className="text-[10px] font-mono text-zinc-500 bg-[#141518] px-1.5 py-0.5 rounded border border-[#2a2c31]">
            Ctrl+R
          </kbd>
        </button>

        <button
          onClick={handleSyncSales}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 transition-colors cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada" : "Enviar vendas para o Bling (Ctrl+S)"}
        >
          <Coins className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Enviar Vendas</span>
          <kbd className="text-[10px] font-mono text-white/80 bg-black/20 px-1.5 py-0.5 rounded">
            Ctrl+S
          </kbd>
        </button>
      </div>
    </header>
  );
}

export default Header;
