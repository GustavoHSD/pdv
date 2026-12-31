import { useState, useEffect } from "react";
import { Link as RouterLink } from "@tanstack/react-router";
import {
  ShoppingBag,
  Barcode,
  BarChart3,
  Link as LinkIcon,
  Settings as SettingsIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { getVersion } from "@tauri-apps/plugin-app";
import { useAppContext } from "../context/AppContext";

function SidebarLink({ to, icon: Icon, label }: { to: string; icon: any; label: string }) {
  const { isSidebarCollapsed } = useAppContext();
  return (
    <RouterLink
      to={to}
      activeProps={{
        className: "bg-primary/12 text-primary border border-primary/25",
      }}
      inactiveProps={{
        className: "text-zinc-400 hover:text-zinc-100 hover:bg-[#1f2125] border border-transparent",
      }}
      className={`flex items-center rounded-lg transition-colors cursor-pointer ${
        isSidebarCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5 text-sm font-medium"
      }`}
      title={isSidebarCollapsed ? label : undefined}
    >
      <Icon className="w-4 h-4 shrink-0" />
      {!isSidebarCollapsed && <span className="truncate">{label}</span>}
    </RouterLink>
  );
}

export function Sidebar() {
  const { isBlingEnabled, isBlingIntegrated, isSidebarCollapsed, setIsSidebarCollapsed } =
    useAppContext();
  const [appVersion, setAppVersion] = useState("1.0.0");

  useEffect(() => {
    getVersion()
      .then(setAppVersion)
      .catch((err) => console.error("Failed to get app version:", err));
  }, []);

  return (
    <aside
      className={`h-screen bg-[#141518] border-r border-[#26282d] flex flex-col relative z-20 select-none shrink-0 transition-all duration-200 ${
        isSidebarCollapsed ? "w-16" : "w-60"
      }`}
    >
      {/* Brand Header */}
      {!isSidebarCollapsed ? (
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#26282d]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md overflow-hidden flex items-center justify-center shrink-0 bg-[#1e2024] border border-[#2e3036] p-1">
              <img src="/fuso-icon.png" alt="Fuso Logo" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold tracking-tight text-zinc-100 truncate">Fuso PDV</h1>
              <p className="text-[10px] text-zinc-500 font-mono">v{appVersion}</p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarCollapsed(true)}
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-[#1f2125] transition-colors cursor-pointer shrink-0"
            title="Recolher menu"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="h-16 flex items-center justify-center border-b border-[#26282d]">
          <button
            onClick={() => setIsSidebarCollapsed(false)}
            className="w-9 h-9 rounded-md border border-[#2a2c31] bg-[#1a1c20] flex items-center justify-center text-zinc-400 hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
            title="Expandir menu"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className={`flex-1 py-4 space-y-1 overflow-y-auto ${isSidebarCollapsed ? "px-2" : "px-3"}`}>
        <SidebarLink to="/" icon={ShoppingBag} label="Ponto de Venda" />
        <SidebarLink to="/catalog" icon={Barcode} label="Catálogo" />
        <SidebarLink to="/dashboard" icon={BarChart3} label="Relatórios" />
        <SidebarLink to="/bling-mapping" icon={LinkIcon} label="Mapeamento Bling" />
        <SidebarLink to="/settings" icon={SettingsIcon} label="Configurações" />
      </nav>

      {/* Bling Connection Status */}
      <div className="p-3 border-t border-[#26282d]">
        {!isSidebarCollapsed ? (
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[#26282d] bg-[#18191c]">
            {!isBlingEnabled ? (
              <>
                <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-red-400">Bling Desativado</p>
                  <p className="text-[11px] text-zinc-500 truncate">Modo local</p>
                </div>
              </>
            ) : isBlingIntegrated ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-zinc-200">Bling Conectado</p>
                  <p className="text-[11px] text-zinc-500 truncate">API v3 ativa</p>
                </div>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-amber-400">Bling Pendente</p>
                  <p className="text-[11px] text-zinc-500 truncate">Não configurado</p>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex justify-center py-1">
            {!isBlingEnabled ? (
              <span className="w-2.5 h-2.5 rounded-full bg-red-500" title="Bling Desativado" />
            ) : isBlingIntegrated ? (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" title="Bling Conectado" />
            ) : (
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" title="Bling Pendente" />
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
