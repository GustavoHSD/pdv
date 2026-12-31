import { useState, useEffect } from "react";
import { Link as RouterLink } from "@tanstack/react-router";
import {
  ShoppingBag,
  Barcode,
  BarChart3,
  Link as LinkIcon,
  Settings as SettingsIcon,
} from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { version as packageVersion } from "../../package.json";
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
  const { isSidebarCollapsed } = useAppContext();
  const [appVersion, setAppVersion] = useState(packageVersion);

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
      <div
        className={`h-16 flex items-center border-b border-[#26282d] ${
          isSidebarCollapsed ? "justify-center px-2" : "px-4"
        }`}
      >
        <div
          className="flex items-center gap-2.5 min-w-0"
          title={isSidebarCollapsed ? `Fuso PDV v${appVersion}` : undefined}
        >
          <div className="brand-badge w-8 h-8 rounded-md overflow-hidden flex items-center justify-center shrink-0 bg-[#1e2024] border border-[#2e3036] p-1">
            <img src="/fuso-symbol-on-dark.svg" alt="Fuso PDV" className="w-full h-full object-contain" />
          </div>
          {!isSidebarCollapsed && (
            <div className="min-w-0">
              <h1 className="text-sm font-bold tracking-tight text-zinc-100 truncate">Fuso PDV</h1>
              <p className="text-[10px] text-zinc-500 font-mono">v{appVersion}</p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className={`flex-1 py-4 space-y-1 overflow-y-auto ${isSidebarCollapsed ? "px-2" : "px-3"}`}>
        <SidebarLink to="/" icon={ShoppingBag} label="Ponto de Venda" />
        <SidebarLink to="/catalog" icon={Barcode} label="Catálogo" />
        <SidebarLink to="/dashboard" icon={BarChart3} label="Relatórios" />
        <SidebarLink to="/bling-mapping" icon={LinkIcon} label="Mapeamento Bling" />
        <SidebarLink to="/settings" icon={SettingsIcon} label="Configurações" />
      </nav>
    </aside>
  );
}

export default Sidebar;
