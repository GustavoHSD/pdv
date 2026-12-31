import { useRouterState } from "@tanstack/react-router";
import { PackagePlus, RefreshCw, Coins } from "lucide-react";
import { useAppContext } from "../context/AppContext";

export function Header() {
  const {
    isBlingEnabled,
    setShowRegisterModal,
    handleSyncProducts,
    handleSyncSales,
    isSyncing,
  } = useAppContext();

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
    <header className="h-16 bg-[#141518] border-b border-[#26282d] px-6 flex items-center justify-between relative z-10 shrink-0 select-none">
      <h2 className="text-base font-semibold text-zinc-100 tracking-tight">{pageTitle}</h2>

      <div className="flex items-center gap-2">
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
          onClick={handleSyncProducts}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md bg-primary hover:bg-[#e57e00] text-[#111214] disabled:opacity-40 transition-colors cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada" : "Sincronizar produtos (Ctrl+P)"}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Produtos</span>
          <kbd className="text-[10px] font-mono text-[#111214]/70 bg-black/10 px-1.5 py-0.5 rounded">
            Ctrl+P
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
