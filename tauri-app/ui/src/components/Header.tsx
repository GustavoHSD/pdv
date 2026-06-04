import { useRouterState } from "@tanstack/react-router";
import { PackagePlus, RefreshCw, Coins } from "lucide-react";
import { useAppContext } from "../context/AppContext";

export function Header() {
  const {
    isBlingEnabled,
    setShowRegisterModal,
    handleSyncProducts,
    handleSyncSales,
    isSyncing
  } = useAppContext();

  const routerState = useRouterState();
  const path = routerState.location.pathname;

  let pageTitle = "Ponto de Venda";
  if (path === "/catalog") {
    pageTitle = "Catálogo de Produtos";
  } else if (path === "/dashboard") {
    pageTitle = "Dashboard Analytics";
  } else if (path === "/settings") {
    pageTitle = "Configurações";
  } else if (path === "/bling-mapping") {
    pageTitle = "Mapeamento Bling";
  }

  return (
    <header className="h-20 bg-[#1c1d1d]/80 backdrop-blur-md border-b border-white/5 px-6 flex items-center justify-between relative z-10 shrink-0 select-none">
      <div>
        <h2 className="text-lg font-bold text-white tracking-tight">{pageTitle}</h2>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={() => setShowRegisterModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg glass-panel text-primary border border-primary/20 hover:border-primary/50 hover:bg-primary/10 transition-all cursor-pointer"
          title="Atalho: Ctrl + R"
        >
          <PackagePlus className="w-4 h-4" />
          <span>Cadastrar Produto (Ctrl+R)</span>
        </button>

        <button
          onClick={handleSyncProducts}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#fd8b00] hover:bg-[#ff9d24] text-white shadow-md shadow-orange-955/20 disabled:opacity-50 transition-all cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada (OFF)" : "Atalho: Ctrl + P"}
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Sincronizar Produtos (Ctrl+P)</span>
        </button>

        <button
          onClick={handleSyncSales}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-955/20 disabled:opacity-50 transition-all cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada (OFF)" : "Atalho: Ctrl + S"}
        >
          <Coins className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Sincronizar Vendas (Ctrl+S)</span>
        </button>
      </div>
    </header>
  );
}

export default Header;
