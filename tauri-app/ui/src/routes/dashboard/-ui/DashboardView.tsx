import { useState } from "react";
import { DollarSign, ShoppingBag, RefreshCw, CheckCircle2, Barcode, Calendar } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import { useAppContext } from "../../../context/AppContext";

export function DashboardView() {
  const {
    dashboardSummary,
    hourlyAnalytics,
    topProducts,
    formatCurrency,
    dashboardStartDate,
    setDashboardStartDate,
    dashboardEndDate,
    setDashboardEndDate,
  } = useAppContext();

  const [preset, setPreset] = useState<string>("today");

  const formatDate = (date: Date): string => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const handlePresetChange = (value: string) => {
    setPreset(value);
    const today = new Date();
    if (value === "today") {
      setDashboardStartDate(null);
      setDashboardEndDate(null);
    } else if (value === "yesterday") {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const ds = formatDate(d);
      setDashboardStartDate(ds);
      setDashboardEndDate(ds);
    } else if (value === "7days") {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      setDashboardStartDate(formatDate(d));
      setDashboardEndDate(formatDate(today));
    } else if (value === "30days") {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      setDashboardStartDate(formatDate(d));
      setDashboardEndDate(formatDate(today));
    } else if (value === "thisMonth") {
      const d = new Date(today.getFullYear(), today.getMonth(), 1);
      setDashboardStartDate(formatDate(d));
      setDashboardEndDate(formatDate(today));
    } else if (value === "custom") {
      if (!dashboardStartDate) setDashboardStartDate(formatDate(today));
      if (!dashboardEndDate) setDashboardEndDate(formatDate(today));
    }
  };

  const periodLabel = preset === "today" ? "hoje" : "no período";
  const revenueLabel = preset === "today" ? "Receita do Dia" : "Receita do Período";
  const revenueSublabel = preset === "today" ? "Faturamento bruto de hoje" : "Faturamento bruto no período";
  const transactionsLabel = preset === "today" ? "Transações & Ticket Médio" : "Transações & Ticket Médio (Período)";
  const unregisteredLabel = preset === "today" ? "Relação de itens avulsos s/ cadastro." : "Itens avulsos s/ cadastro no período.";
  const topProductsSublabel = preset === "today" ? "Top 5 itens ordenados por quantidade hoje" : "Top 5 itens ordenados por quantidade no período";

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#111214] p-6 space-y-5">
      {/* Date Filter Row */}
      <div className="flex items-center justify-between bg-[#18191c] border border-[#2a2c31] px-4 py-3 rounded-lg shrink-0 select-none">
        <div className="flex items-center gap-2.5">
          <Calendar className="w-4 h-4 text-primary shrink-0" />
          <h4 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">Período</h4>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Preset Selector */}
          <select
            value={preset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="bg-[#111214] border border-[#2a2c31] rounded-md px-3 py-1.5 text-xs text-zinc-200 font-medium focus:border-primary outline-none cursor-pointer"
          >
            <option value="today" className="bg-[#18191c] text-zinc-200">Hoje</option>
            <option value="yesterday" className="bg-[#18191c] text-zinc-200">Ontem</option>
            <option value="7days" className="bg-[#18191c] text-zinc-200">Últimos 7 dias</option>
            <option value="30days" className="bg-[#18191c] text-zinc-200">Últimos 30 dias</option>
            <option value="thisMonth" className="bg-[#18191c] text-zinc-200">Este Mês</option>
            <option value="custom" className="bg-[#18191c] text-zinc-200">Personalizado</option>
          </select>

          {/* Custom Date Inputs */}
          {preset === "custom" && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dashboardStartDate || formatDate(new Date())}
                onChange={(e) => setDashboardStartDate(e.target.value)}
                className="bg-[#111214] border border-[#2a2c31] rounded-md px-2.5 py-1.5 text-xs text-zinc-200 font-mono focus:border-primary outline-none"
              />
              <span className="text-zinc-500 text-xs">até</span>
              <input
                type="date"
                value={dashboardEndDate || formatDate(new Date())}
                onChange={(e) => setDashboardEndDate(e.target.value)}
                className="bg-[#111214] border border-[#2a2c31] rounded-md px-2.5 py-1.5 text-xs text-zinc-200 font-mono focus:border-primary outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Top Grid: Metric Cards */}
      <div className="grid grid-cols-4 gap-4 shrink-0">
        {/* Card 1: Revenue */}
        <div className="bg-[#18191c] p-4 rounded-lg border border-[#2a2c31] space-y-2">
          <div className="flex justify-between items-center">
            <p className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">{revenueLabel}</p>
            <DollarSign className="w-4 h-4 text-primary" />
          </div>
          <h3 className="text-2xl font-bold tracking-tight text-white font-mono">
            {formatCurrency(dashboardSummary?.today_revenue ?? 0)}
          </h3>
          <div className="text-[11px] text-zinc-500">
            {revenueSublabel}
          </div>
        </div>

        {/* Card 2: Transactions & AOV */}
        <div className="bg-[#18191c] p-4 rounded-lg border border-[#2a2c31] space-y-2">
          <div className="flex justify-between items-center">
            <p className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">{transactionsLabel}</p>
            <ShoppingBag className="w-4 h-4 text-zinc-400" />
          </div>
          <h3 className="text-2xl font-bold tracking-tight text-white font-mono">
            {dashboardSummary?.today_transactions ?? 0}{" "}
            <span className="text-xs font-sans text-zinc-400 font-medium">vendas</span>
          </h3>
          <div className="text-xs text-zinc-400">
            Ticket médio: <span className="font-semibold font-mono text-zinc-200">{formatCurrency(dashboardSummary?.today_aov ?? 0)}</span>
          </div>
        </div>

        {/* Card 3: System Sync Health */}
        <div className="bg-[#18191c] p-4 rounded-lg border border-[#2a2c31] space-y-2">
          <div className="flex justify-between items-center">
            <p className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">Fila Bling</p>
            <RefreshCw
              className={`w-4 h-4 ${
                (dashboardSummary?.pending_syncs ?? 0) > 0 || (dashboardSummary?.failed_syncs ?? 0) > 0
                  ? "text-amber-400"
                  : "text-emerald-400"
              }`}
            />
          </div>
          <h3
            className={`text-2xl font-bold tracking-tight font-mono ${
              (dashboardSummary?.pending_syncs ?? 0) > 0 || (dashboardSummary?.failed_syncs ?? 0) > 0
                ? "text-amber-400"
                : "text-emerald-400"
            }`}
          >
            {dashboardSummary?.pending_syncs ?? 0} P / {dashboardSummary?.failed_syncs ?? 0} F
          </h3>
          <div className="text-xs font-medium">
            {(dashboardSummary?.pending_syncs ?? 0) === 0 && (dashboardSummary?.failed_syncs ?? 0) === 0 ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Sincronizado
              </span>
            ) : (
              <span className="text-amber-400">Pendente de envio</span>
            )}
          </div>
        </div>

        {/* Card 4: Catalog Sales Ratio */}
        <div className="bg-[#18191c] p-4 rounded-lg border border-[#2a2c31] space-y-2">
          <div className="flex justify-between items-center">
            <p className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">Vendas Avulsas</p>
            <Barcode className="w-4 h-4 text-zinc-400" />
          </div>
          <h3 className="text-2xl font-bold tracking-tight text-white font-mono">
            {((dashboardSummary?.unregistered_ratio ?? 0) * 100).toFixed(1)}%
          </h3>
          <div className="text-xs text-zinc-500">
            {unregisteredLabel}
          </div>
        </div>
      </div>

      {/* Bottom Section: Chart and Top Products */}
      <div className="flex-1 flex gap-4 min-h-0">
        {/* Left Side: Hourly chart timeline */}
        <div className="flex-1 bg-[#18191c] rounded-lg border border-[#2a2c31] p-5 flex flex-col min-h-0">
          <div className="mb-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Distribuição Horária de Vendas</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Histórico de faturamento bruto e transações {periodLabel}</p>
          </div>
          
          <div className="flex-1 min-h-0 w-full font-mono text-xs">
            {hourlyAnalytics.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-500">
                Nenhuma venda registrada {periodLabel} ainda
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={hourlyAnalytics}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fd8b00" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#fd8b00" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis 
                    dataKey="hour" 
                    stroke="var(--muted-foreground)" 
                    tickLine={false}
                    tickFormatter={(h) => `${h}:00`}
                  />
                  <YAxis 
                    stroke="var(--muted-foreground)" 
                    tickLine={false}
                    tickFormatter={(val) => `R$${val / 100}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--popover)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      color: "var(--popover-foreground)",
                      fontFamily: "monospace"
                    }}
                    formatter={(value: any, name: any) => {
                      if (name === "revenue") {
                        return [formatCurrency(value), "Receita"];
                      }
                      return [value, "Transações"];
                    }}
                    labelFormatter={(label) => `Horário: ${label}:00`}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="revenue" 
                    stroke="#fd8b00" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorRevenue)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Right Side: Top selling Products */}
        <div className="w-[360px] bg-[#18191c] rounded-lg border border-[#2a2c31] p-5 flex flex-col min-h-0">
          <div className="mb-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Produtos Mais Vendidos</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">{topProductsSublabel}</p>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 min-h-0 pr-1">
            {topProducts.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
                Nenhum item vendido {periodLabel}
              </div>
            ) : (
              topProducts.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 bg-white/2 border border-white/5 rounded-xl"
                >
                  <div className="min-w-0 pr-3">
                    <h4 className="font-semibold text-xs text-slate-200 truncate">{item.name}</h4>
                    <span className={`inline-block text-[9px] font-semibold font-mono uppercase tracking-wider mt-1 px-1.5 py-0.5 rounded border ${
                      item.is_unregistered 
                        ? "bg-amber-500/10 border-amber-500/25 text-amber-400" 
                        : "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
                    }`}>
                      {item.is_unregistered ? "Avulso" : "Catálogo"}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-bold font-mono text-sm text-primary">{item.quantity}</span>
                    <p className="text-[9px] text-slate-500 font-mono">UNIDADES</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

    </div>
  );
}

export default DashboardView;
