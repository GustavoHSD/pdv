import { RefreshCw, Link as LinkIcon, Info, Bug } from "lucide-react";
import { useAppContext } from "../../../context/AppContext";
import { testChannel } from "../../../lib/tauri";

export function BlingView() {
  const {
    isBlingEnabled,
    triggerBlingCatalogPull,
    showToast,
    selectedLocalProdId,
    setSelectedLocalProdId,
    selectedBlingProdId,
    setSelectedBlingProdId,
    catalogProducts,
    linkBlingIdMutation,
    formatCurrency,
    toggleBlingEnabledMutation,
  } = useAppContext();

  const blingProductsMock = [
    { id: "bling_m1", sku: "MOCK001", name: "Guaraná Antarctica 350ml" },
    { id: "bling_m2", sku: "MOCK002", name: "Batata Chips Ruffles 100g" },
    { id: "bling_m3", sku: "MOCK003", name: "Chocolate Barra Lacta 90g" },
    { id: "bling_m4", sku: "FUSO-ALICATE", name: "Alicate Universal Profissional Fuso" },
    { id: "bling_m5", sku: "FUSO-CHAVE", name: "Chave Ajustável Fuso Chrome Vanadium" },
    { id: "bling_m6", sku: "FUSO-TRENA", name: "Trena Métrica Emborrachada 5m" },
  ];

  return (
    /* Bling ERP Mapping matrix Tab */
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6 animate-in fade-in duration-200">
      <div className="glass-panel rounded-2xl p-6 border border-white/5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-200">Alinhamento de Catálogo ERP</h2>
            <p className="text-xs text-slate-400 mt-1">
              Vincule manualmente os seus produtos locais aos produtos correspondentes cadastrados no Bling ERP.
            </p>
          </div>
          <div className="flex items-center gap-4">
            {/* ON/OFF Switch */}
            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-4 py-2">
              <span className="text-xs font-bold text-slate-300">Integração Bling:</span>
              <button
                onClick={() => toggleBlingEnabledMutation.mutate(!isBlingEnabled)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none cursor-pointer ${
                  isBlingEnabled ? 'bg-primary' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    isBlingEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className={`text-xs font-bold font-mono ${isBlingEnabled ? 'text-primary' : 'text-slate-500'}`}>
                {isBlingEnabled ? 'ON' : 'OFF'}
              </span>
            </div>

            <button
              onClick={() => {
                triggerBlingCatalogPull()
                  .then(() => showToast("Sincronização de catálogo iniciada.", "info"))
                  .catch((err: any) => showToast(err.message || "Falha ao iniciar sincronização", "error"));
              }}
              disabled={!isBlingEnabled}
              className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/95 text-white rounded-xl text-xs font-bold shadow-md shadow-orange-955/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              title={!isBlingEnabled ? "Integração desativada (OFF)" : ""}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar Bling ERP
            </button>
            <button
              onClick={() => testChannel((progress) => {
                showToast(`[${progress.status}] ${progress.message}`, "info");
              })}
              className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-bold transition-all cursor-pointer border border-white/10"
              title="Test Channel"
            >
              <Bug className="w-3.5 h-3.5" />
              Test Channel
            </button>
          </div>
        </div>

        {/* Selection Summary Panel */}
        {selectedLocalProdId && selectedBlingProdId ? (
          <div className="bg-primary/10 border border-primary/40 p-4 rounded-xl flex items-center justify-between animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-4 text-xs font-semibold">
              <div className="p-2 bg-primary/20 rounded-lg text-primary">
                <LinkIcon className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <span className="text-primary uppercase tracking-wider block font-bold text-[10px]">Pronto para vincular</span>
                <div className="text-slate-200 text-sm mt-0.5">
                  {catalogProducts.find((p: any) => p.id === selectedLocalProdId)?.name} 
                  <span className="text-slate-400 font-mono mx-2">⇆</span>
                  {blingProductsMock.find(b => b.id === selectedBlingProdId)?.name}
                </div>
              </div>
            </div>
            <button
              onClick={() => linkBlingIdMutation.mutate({ productId: selectedLocalProdId, blingId: selectedBlingProdId })}
              disabled={linkBlingIdMutation.isPending || !isBlingEnabled}
              className="px-5 py-2.5 bg-gradient-to-r from-primary to-[#d97706] hover:from-[#ff9d24] hover:to-[#fd8b00] text-white rounded-xl text-xs font-bold shadow-lg shadow-orange-955/25 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              title={!isBlingEnabled ? "Integração desativada (OFF)" : ""}
            >
              {linkBlingIdMutation.isPending ? "Vinculando..." : "Confirmar Vínculo"}
            </button>
          </div>
        ) : (
          <div className="bg-primary/5 border border-primary/10 p-4 rounded-xl flex items-start gap-3">
            <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 space-y-1">
              <span className="font-bold text-primary">Como vincular produtos?</span>
              <p>
                Selecione um produto local na tabela da esquerda e o respectivo produto do Bling ERP na tabela da direita, depois clique em <strong>Confirmar Vínculo</strong> para salvá-los no banco local.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Split Grid */}
      <div className="flex-1 grid grid-cols-2 gap-6 min-h-0">
        
        {/* Left Side: Local Unlinked Products */}
        <div className="glass-panel rounded-2xl border border-white/5 flex flex-col min-h-0 overflow-hidden">
          <div className="p-4 bg-[#1c1d1d]/80 border-b border-white/5 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Produtos Locais (Unlinked)</h3>
            <span className="bg-white/5 px-2 py-0.5 rounded text-[10px] font-mono text-slate-400">
              {catalogProducts.filter((p: any) => !p.bling_id && p.is_active).length} itens
            </span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/5 bg-[#181919]/60 text-[9px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Preço</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs font-medium">
                {catalogProducts.filter((p: any) => !p.bling_id && p.is_active).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-500 font-mono">
                      Nenhum produto local sem vínculo
                    </td>
                  </tr>
                ) : (
                  catalogProducts.filter((p: any) => !p.bling_id && p.is_active).map((prod: any) => {
                    const isSelected = selectedLocalProdId === prod.id;
                    return (
                      <tr
                        key={prod.id}
                        onClick={() => setSelectedLocalProdId(isSelected ? null : prod.id)}
                        className={`hover:bg-white/3 transition-all cursor-pointer ${
                          isSelected ? "bg-primary/10 border-l-2 border-primary" : ""
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-primary font-semibold">{prod.sku}</td>
                        <td className="px-4 py-3 text-slate-200">{prod.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-300">{formatCurrency(prod.price)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Side: Bling Unlinked Products */}
        <div className="glass-panel rounded-2xl border border-white/5 flex flex-col min-h-0 overflow-hidden">
          <div className="p-4 bg-[#1c1d1d]/80 border-b border-white/5 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Bling ERP Products (Unlinked)</h3>
            <span className="bg-white/5 px-2 py-0.5 rounded text-[10px] font-mono text-slate-400">
              {blingProductsMock.filter(bp => !catalogProducts.some((lp: any) => lp.bling_id === bp.id)).length} itens
            </span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/5 bg-[#181919]/60 text-[9px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                  <th className="px-4 py-3">Bling ID</th>
                  <th className="px-4 py-3">SKU ERP</th>
                  <th className="px-4 py-3">Nome no Bling</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs font-medium">
                {blingProductsMock.filter(bp => !catalogProducts.some((lp: any) => lp.bling_id === bp.id)).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-500 font-mono">
                      Todos os produtos do ERP vinculados
                    </td>
                  </tr>
                ) : (
                  blingProductsMock
                    .filter(bp => !catalogProducts.some((lp: any) => lp.bling_id === bp.id))
                    .map((bp) => {
                      const isSelected = selectedBlingProdId === bp.id;
                      return (
                        <tr
                          key={bp.id}
                          onClick={() => setSelectedBlingProdId(isSelected ? null : bp.id)}
                          className={`hover:bg-white/3 transition-all cursor-pointer ${
                            isSelected ? "bg-primary/10 border-l-2 border-primary" : ""
                          }`}
                        >
                          <td className="px-4 py-3 font-mono text-emerald-400 font-semibold">{bp.id}</td>
                          <td className="px-4 py-3 font-mono text-slate-400">{bp.sku}</td>
                          <td className="px-4 py-3 text-slate-200">{bp.name}</td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
}

export default BlingView;
