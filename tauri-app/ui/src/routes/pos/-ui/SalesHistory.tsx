import { RefreshCw, ChevronDown, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAppContext } from "../../../context/AppContext";
import { deleteSale } from "../../../lib/tauri";

export function SalesHistory() {
  const queryClient = useQueryClient();
  const {
    todaysSales,
    expandedSales,
    setExpandedSales,
    formatCurrency,
    handleSyncSingleSale,
    isSyncing,
    showToast,
  } = useAppContext();

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      {todaysSales.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center p-8">
          <div className="bg-white/3 p-4 rounded-full border border-white/5 mb-4">
            <RefreshCw className="w-8 h-8 text-slate-700" />
          </div>
          <p className="text-slate-400 font-medium mb-1">Nenhuma Venda Hoje</p>
          <p className="text-xs text-slate-500 max-w-[260px]">
            As vendas concluídas hoje aparecerão listadas aqui em ordem cronológica.
          </p>
        </div>
      ) : (
        todaysSales.map((saleWithItems: any) => {
          const { sale, items } = saleWithItems;
          const isExpanded = !!expandedSales[sale.id];
          const saleTime = sale.created_at
            ? new Date(sale.created_at + "Z").toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            : "Recente";

          return (
            <div
              key={sale.id}
              className="bg-white/2 border border-white/5 rounded-xl overflow-hidden transition-all hover:border-white/10"
            >
              {/* Sale Row Header */}
              <div
                onClick={() =>
                  setExpandedSales((prev: any) => ({
                    ...prev,
                    [sale.id]: !prev[sale.id],
                  }))
                }
                className="p-4 flex items-center justify-between cursor-pointer hover:bg-white/2 transition-all select-none"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-300 font-mono">
                      Venda #{sale.id.slice(0, 8).toUpperCase()}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {saleTime}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {/* Payment Method Badge */}
                    <span className="inline-block text-[9px] font-bold uppercase tracking-wider bg-white/5 border border-white/5 text-slate-400 px-1.5 py-0.5 rounded">
                      {sale.payment_method === "dinheiro"
                        ? "Dinheiro"
                        : sale.payment_method === "pix"
                        ? "PIX"
                        : sale.payment_method === "debito"
                        ? "C. Débito"
                        : sale.payment_method?.startsWith("credito")
                        ? `C. Crédito (${sale.payment_method.replace("credito_", "")})`
                        : "Outro"}
                    </span>
                    {/* Sync Status Badge */}
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                          sale.sync_status === "synchronized"
                            ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
                            : sale.sync_status === "failed"
                            ? "bg-red-500/10 border-red-500/25 text-red-400"
                            : "bg-amber-500/10 border-amber-500/25 text-amber-400"
                        }`}
                      >
                        {sale.sync_status === "synchronized"
                          ? "Bling: Sincronizado"
                          : sale.sync_status === "failed"
                          ? "Bling: Falhou"
                          : "Bling: Pendente"}
                      </span>
                      {(sale.sync_status === "failed" || sale.sync_status === "pending") && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation(); // Avoid expanding/collapsing the sale detail block
                            handleSyncSingleSale(sale.id);
                          }}
                          disabled={isSyncing}
                          className={`flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            sale.sync_status === "failed"
                              ? "border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 hover:text-white"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:text-white"
                          }`}
                          title={sale.sync_status === "failed" ? "Tentar reenviar vendas para o Bling" : "Sincronizar vendas com o Bling"}
                        >
                          <RefreshCw className={`w-2.5 h-2.5 ${isSyncing ? "animate-spin" : ""}`} />
                          <span>{sale.sync_status === "failed" ? "Reenviar" : "Enviar"}</span>
                        </button>
                      )}
                      
                      <button
                        onClick={async (e) => {
                          e.stopPropagation(); // Avoid expanding/collapsing the sale detail block
                          if (window.confirm("Deseja realmente excluir esta venda? Esta ação não pode ser desfeita.")) {
                            try {
                              await deleteSale(sale.id);
                              showToast("Venda excluída com sucesso!");
                              queryClient.invalidateQueries({ queryKey: ["todays-sales"] });
                              queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
                              queryClient.invalidateQueries({ queryKey: ["hourly-analytics"] });
                              queryClient.invalidateQueries({ queryKey: ["top-products"] });
                            } catch (err: any) {
                              showToast("Erro ao excluir venda: " + (err.message || String(err)), "error");
                            }
                          }
                        }}
                        className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-white transition-all cursor-pointer"
                        title="Excluir venda localmente"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold font-mono text-primary">
                    {formatCurrency(sale.total_amount)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </div>

              {/* Collapsible Details */}
              {isExpanded && (
                <div className="border-t border-white/5 bg-black/20 p-4 space-y-2 text-xs">
                  <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold font-mono pb-1 border-b border-white/5">
                    Itens da Venda
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {items.map((item: any) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between text-slate-300 py-0.5"
                      >
                        <div className="min-w-0 flex-1 pr-4">
                          <p className="font-medium text-slate-200 truncate">
                            {item.custom_name || "Produto Registrado"}
                          </p>
                          <span className="text-[9px] text-slate-500 font-mono">
                            {item.quantity}x @ {formatCurrency(item.unit_price)}
                          </span>
                        </div>
                        <span className="font-semibold font-mono text-slate-300">
                          {formatCurrency(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
