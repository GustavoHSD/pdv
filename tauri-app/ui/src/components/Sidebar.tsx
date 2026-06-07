import { useState, useEffect } from "react";
import { Link as RouterLink } from "@tanstack/react-router";
import { ShoppingBag, Barcode, Keyboard, Link as LinkIcon, Settings as SettingsIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { getVersion } from "@tauri-apps/plugin-app";
import { useAppContext } from "../context/AppContext";

function SidebarLink({ to, icon: Icon, label }: { to: string; icon: any; label: string }) {
  const { isSidebarCollapsed } = useAppContext();
  return (
    <RouterLink
      to={to}
      activeProps={{ className: "bg-primary text-white shadow-md shadow-orange-955/20 border-l-4 border-white/40" }}
      inactiveProps={{ className: "text-slate-400 hover:text-white hover:bg-white/5" }}
      className={`flex items-center rounded-xl transition-all duration-200 cursor-pointer ${
        isSidebarCollapsed ? "justify-center p-3" : "gap-3 px-4 py-3 text-sm font-semibold"
      }`}
      title={isSidebarCollapsed ? label : undefined}
    >
      <Icon className="w-5 h-5 shrink-0" />
      {!isSidebarCollapsed && <span>{label}</span>}
    </RouterLink>
  );
}

export function Sidebar() {
  const { isBlingEnabled, isBlingIntegrated, isSidebarCollapsed, setIsSidebarCollapsed } = useAppContext();
  const [appVersion, setAppVersion] = useState("1.0.0");

  useEffect(() => {
    getVersion()
      .then(setAppVersion)
      .catch((err) => console.error("Failed to get app version:", err));
  }, []);

  return (
    <aside 
      className={`h-screen bg-[#141515] border-r border-white/5 flex flex-col relative z-20 select-none shrink-0 transition-all duration-300 ease-in-out ${
        isSidebarCollapsed ? "w-20" : "w-64"
      }`}
    >
      {/* Brand Logo & Name Header */}
      {!isSidebarCollapsed ? (
        <div className="h-20 px-6 flex items-center justify-between border-b border-white/5 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center shrink-0 bg-white/5 border border-white/10 p-1.5">
              <img src="/fuso-icon.png" alt="Fuso Logo" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <h1 className="text-md font-bold tracking-tight text-white truncate">
                Fuso
              </h1>
              <p className="text-[10px] text-primary/80 font-mono tracking-wider">POS</p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarCollapsed(true)}
            className="p-1.5 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 text-slate-400 hover:text-white transition-all cursor-pointer shrink-0"
            title="Recolher Menu"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="h-20 flex items-center justify-center border-b border-white/5 animate-in fade-in duration-200">
          <button
            onClick={() => setIsSidebarCollapsed(false)}
            className="w-10 h-10 bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-center hover:bg-primary/20 transition-all cursor-pointer group"
            title="Expandir Menu"
          >
            <ChevronRight className="w-5 h-5 text-primary group-hover:scale-110 transition-transform" />
          </button>
        </div>
      )}

      {/* Navigation list */}
      <nav className={`flex-1 py-6 space-y-1.5 overflow-y-auto ${isSidebarCollapsed ? "px-3" : "px-4"}`}>
        <SidebarLink to="/" icon={ShoppingBag} label="Ponto de Venda" />
        <SidebarLink to="/catalog" icon={Barcode} label="Catálogo" />
        <SidebarLink to="/dashboard" icon={Keyboard} label="Dashboard Analytics" />
        <SidebarLink to="/bling-mapping" icon={LinkIcon} label="Mapeamento Bling" />
        <SidebarLink to="/settings" icon={SettingsIcon} label="Configurações" />
      </nav>

      {/* Connection Info / Bottom Badge */}
      <div className="p-4 border-t border-white/5 bg-[#0e0f0f]/40 flex flex-col gap-3">
        {!isSidebarCollapsed ? (
          <>
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-white/5 bg-white/2 animate-in fade-in duration-200">
              {!isBlingEnabled ? (
                <>
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-red-400">Bling Offline</p>
                    <p className="text-[9px] text-slate-500 truncate">Integração Desativada</p>
                  </div>
                </>
              ) : isBlingIntegrated ? (
                <>
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-emerald-400">Bling Conectado</p>
                    <p className="text-[9px] text-slate-400 truncate">Conexão Estabelecida</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-amber-400">Bling Pendente</p>
                    <p className="text-[9px] text-slate-400 truncate">Requer Configuração</p>
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-between items-center px-2 text-[10px] text-slate-500 font-mono animate-in fade-in duration-200">
              <span>Versão</span>
              <span>v{appVersion}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-center py-1 animate-in fade-in duration-200">
            {!isBlingEnabled ? (
              <div className="w-3 h-3 rounded-full bg-red-500" title="Bling Offline (Integração Desativada)" />
            ) : isBlingIntegrated ? (
              <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" title="Bling Conectado" />
            ) : (
              <div className="w-3 h-3 rounded-full bg-amber-400 animate-pulse" title="Bling Pendente (Requer Configuração)" />
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
