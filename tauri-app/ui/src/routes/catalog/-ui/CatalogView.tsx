import { Search, RefreshCw, Barcode } from "lucide-react";
import { useMemo, useState } from "react";
import { useAppContext } from "../../../context/AppContext";

export function CatalogView() {
  const {
    catalogSearch,
    setCatalogSearch,
    catalogPagedProducts,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    fetchNextPage,
    formatCurrency,
    toggleStatusMutation,
    setEditingProduct,
    setEditName,
    setEditSku,
    setEditPrice,
    setEditBarcode,
    setEditBlingId,
    setEditIsActive,
    triggerBlingCatalogPull,
    isBlingEnabled,
    showToast,
    syncSingleProductMutation,
  } = useAppContext();

  const [hasBarcodeFilter, setHasBarcodeFilter] = useState(false);

  const filteredProducts = useMemo(() => {
    if (!hasBarcodeFilter) return catalogPagedProducts;
    return catalogPagedProducts.filter((p: any) => p.barcode && p.barcode.trim() !== "");
  }, [catalogPagedProducts, hasBarcodeFilter]);

  return (
    /* Catálogo Tab View */
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6 animate-in fade-in duration-200">
      <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-200">Cadastro & Catálogo de Produtos</h2>
          <p className="text-xs text-slate-400 mt-1">
            Gerencie os produtos do ponto de venda, controle a ativação e veja detalhes de sincronização do ERP.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Buscar SKU ou nome..."
              className="w-full pl-9 pr-4 py-2 bg-white/5 border border-white/10 rounded-xl text-slate-200 text-xs focus:border-primary/60 focus:ring-1 focus:ring-primary/60 transition-all font-medium"
            />
          </div>
          <button
            onClick={() => setHasBarcodeFilter((v) => !v)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              hasBarcodeFilter
                ? "bg-[#fd8b00]/20 text-[#fd8b00] border-[#fd8b00]/40"
                : "bg-white/5 text-slate-400 border-white/10 hover:text-slate-300"
            }`}
            title="Filtrar apenas produtos com código de barras"
          >
            <Barcode className="w-3.5 h-3.5" />
            Cód. Barras
          </button>
          <button
            onClick={() => {
              triggerBlingCatalogPull()
                .then(() => showToast("Sincronização de catálogo iniciada.", "info"))
                .catch((err: any) => showToast(err.message || "Falha ao iniciar sincronização", "error"));
            }}
            disabled={!isBlingEnabled}
            className="flex items-center gap-2 px-4 py-2 bg-[#fd8b00] hover:bg-[#ff9d24] text-white rounded-xl text-xs font-bold shadow-md shadow-orange-955/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
            title={!isBlingEnabled ? "Integração desativada (OFF)" : ""}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Importar Bling
          </button>
        </div>
      </div>

      <div className="flex-1 glass-panel rounded-2xl border border-white/5 overflow-hidden flex flex-col">
        <div 
          className="flex-1 overflow-y-auto"
          onScroll={(e) => {
            const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
            if (scrollHeight - scrollTop - clientHeight < 50) {
              if (hasNextPage && !isFetchingNextPage && !isFetching) {
                fetchNextPage();
              }
            }
          }}
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-[#181919]/80 text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono sticky top-0 z-10">
                <th className="px-6 py-4">SKU</th>
                <th className="px-6 py-4">Cód. Barras</th>
                <th className="px-6 py-4">Nome do Produto</th>
                <th className="px-6 py-4">Preço</th>
                <th className="px-6 py-4">Bling ID</th>
                <th className="px-6 py-4">Último Sincronismo</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm font-medium">
              {filteredProducts.length === 0 && !isFetching ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500 font-mono">
                    Nenhum produto encontrado no catálogo
                  </td>
                </tr>
              ) : (
                <>
                  {filteredProducts.map((prod: any) => (
                    <tr key={prod.id} className={`hover:bg-white/2 transition-all ${!prod.is_active ? "opacity-60 bg-red-950/5" : ""}`}>
                      <td className="px-6 py-4 font-mono text-xs text-primary font-semibold">{prod.sku}</td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-500">{prod.barcode || "—"}</td>
                      <td className="px-6 py-4 text-slate-200">{prod.name}</td>
                      <td className="px-6 py-4 font-mono text-slate-300">{formatCurrency(prod.price)}</td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-400">
                        {prod.bling_id || "—"}
                      </td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-400">
                        {prod.last_bling_sync ? new Date(prod.last_bling_sync).toLocaleString("pt-BR") : "Nunca"}
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => toggleStatusMutation.mutate({ id: prod.id, isActive: !prod.is_active })}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                            prod.is_active
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/15 hover:bg-emerald-500/20"
                              : "bg-red-500/10 text-red-400 border-red-500/15 hover:bg-red-500/20"
                          }`}
                        >
                          {prod.is_active ? "Ativo" : "Inativo"}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right space-x-3">
                        {prod.bling_id && (
                          <button
                            onClick={() => syncSingleProductMutation.mutate(prod.id)}
                            disabled={syncSingleProductMutation.isPending}
                            className="text-xs text-slate-400 hover:text-primary transition-all font-bold cursor-pointer disabled:opacity-40"
                            title="Sincronizar com Bling"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 inline ${syncSingleProductMutation.isPending ? "animate-spin" : ""}`} />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setEditingProduct(prod);
                            setEditName(prod.name);
                            setEditSku(prod.sku);
                            setEditPrice((prod.price / 100).toFixed(2).replace(".", ","));
                            setEditBarcode(prod.barcode || "");
                            setEditBlingId(prod.bling_id || "");
                            setEditIsActive(prod.is_active);
                          }}
                          className="text-xs text-slate-400 hover:text-primary transition-all font-bold cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Tem certeza que deseja desativar o produto ${prod.name}?`)) {
                              toggleStatusMutation.mutate({ id: prod.id, isActive: false });
                            }
                          }}
                          className="text-xs text-slate-500 hover:text-red-400 transition-all font-bold cursor-pointer"
                        >
                          Excluir
                        </button>
                      </td>
                    </tr>
                  ))}

                  {/* Bottom/Initial Loading spinner */}
                  {(isFetching || isFetchingNextPage) && (
                    <tr>
                      <td colSpan={8} className="px-6 py-4 text-center text-slate-400 font-mono text-xs">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                          <span>Carregando produtos...</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default CatalogView;
