import { Search, X, Barcode, Sparkles, Plus, Link as LinkIcon, Loader2, CloudDownload } from "lucide-react";
import { useAppContext } from "../../../context/AppContext";
import {
  findProductByBarcode,
  findProductByBarcodeInBling,
  lookupGtin,
  searchBlingProductsOnDemand,
} from "../../../lib/tauri";
import { useState, useRef, FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

export function ProductGrid() {
  const queryClient = useQueryClient();
  const {
    searchInputRef,
    searchQuery,
    setSearchQuery,
    selectedIndex,
    products,
    addToCart,
    showCustomItemRow,
    setShowCustomItemRow,
    customName,
    setCustomName,
    customPrice,
    setCustomPrice,
    customQty,
    setCustomQty,
    customNameRef,
    formatCurrency,
    addCustomToCart,
    parentRef,
    rowVirtualizer,
    setShowRegisterModal,
    setRegName,
    setRegSku,
    setRegPrice,
    setRegBarcode,
    isBlingEnabled,
    isBlingIntegrated,
    showToast,
  } = useAppContext();

  const [barcodeInput, setBarcodeInput] = useState("");
  const [isLookingUpGtin, setIsLookingUpGtin] = useState(false);
  const [isSearchingBling, setIsSearchingBling] = useState(false);
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const handleBarcodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code || isLookingUpGtin) return;
    try {
      const product = await findProductByBarcode(code);
      if (product) {
        addToCart(product);
        setBarcodeInput("");
        barcodeInputRef.current?.focus();
        return;
      }

      // 1. Local SQLite miss: try Bling ERP by GTIN (gtins[]) first to get real SKU, price, and bling_id
      setIsLookingUpGtin(true);
      try {
        if (isBlingEnabled && isBlingIntegrated) {
          try {
            const blingProduct = await findProductByBarcodeInBling(code);
            if (blingProduct) {
              addToCart(blingProduct);
              setBarcodeInput("");
              barcodeInputRef.current?.focus();
              showToast(`${blingProduct.name} importado do Bling e adicionado.`, "info");
              queryClient.invalidateQueries({ queryKey: ["products"] });
              queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
              queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
              return;
            }
          } catch {
            // Bling offline/rate-limited: continue to external GTIN lookup fallback
          }
        }

        // 2. Bling miss: attempt external GTIN lookup (gtin_cache → ML → UPCitemdb → Open Facts)
        const gtinProduct = await lookupGtin(code);
        if (gtinProduct) {
          const desc = gtinProduct.description.trim();
          const brand = gtinProduct.brand?.trim();
          const fullName =
            brand && !desc.toLowerCase().includes(brand.toLowerCase())
              ? `${desc} - ${brand}`
              : desc;

          setRegName(fullName);
          setRegSku(gtinProduct.gtin);
          setRegBarcode(gtinProduct.gtin);
          setRegPrice("");
          setShowRegisterModal(true);
          setBarcodeInput("");
          showToast(
            `Produto encontrado via GTIN (${gtinProduct.source}). Informe o preço para cadastrar.`,
            "info"
          );
        } else {
          showToast(`Produto com código ${code} não encontrado no banco local, Bling ou base GTIN.`, "error");
        }
      } catch {
        showToast(`Produto com código ${code} não encontrado.`, "error");
      } finally {
        setIsLookingUpGtin(false);
      }
    } catch {
      showToast("Erro ao buscar produto.", "error");
    }
  };

  const handleSearchBlingOnDemand = async () => {
    const q = searchQuery.trim();
    if (q.length < 2 || isSearchingBling) return;
    setIsSearchingBling(true);
    try {
      const imported = await searchBlingProductsOnDemand(q);
      if (imported.length > 0) {
        showToast(`${imported.length} produto(s) encontrado(s) no Bling e salvo(s) localmente.`);
        queryClient.invalidateQueries({ queryKey: ["products"] });
        queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
        queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      } else {
        showToast(`Nenhum produto encontrado no Bling para "${q}".`, "info");
      }
    } catch (err: any) {
      showToast(err?.message || "Erro ao buscar produtos no Bling.", "error");
    } finally {
      setIsSearchingBling(false);
    }
  };

  return (
    <div className="w-1/2 flex flex-col border-r border-white/5 bg-[#181919]/40">
      
      {/* Barcode Input Bar (primary) */}
      <div className="p-4 border-b-2 border-b-primary/30 bg-[#1c1d1d]/60">
        <form onSubmit={handleBarcodeSubmit} className="relative">
          <Barcode className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-primary" />
          <input
            ref={barcodeInputRef}
            autoFocus
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder="Ler código de barras..."
            className="w-full pl-12 pr-12 py-4 bg-white/5 border-2 border-primary/40 rounded-xl text-slate-100 placeholder-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all text-xl font-bold tracking-wider"
          />
          {isLookingUpGtin ? (
            <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-primary animate-spin" />
          ) : barcodeInput ? (
            <button
              type="button"
              onClick={() => { setBarcodeInput(""); barcodeInputRef.current?.focus(); }}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          ) : null}
        </form>
      </div>

      {/* Search Header Wrapper (secondary) */}
      <div className="px-4 py-2 border-b border-white/5 bg-[#181919]/30">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar por SKU ou Nome..."
            className="w-full pl-9 pr-3 py-2 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary/50 focus:ring-1 focus:ring-primary/50 transition-all text-sm"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interaction Viewport: Result listing or bypass inline form */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        
        {/* Frictionless Entry bypass Form (Ctrl + N) */}
        {showCustomItemRow && (
          <div className="absolute inset-x-0 top-0 bg-[#2d2d2d]/95 backdrop-blur-md border-b border-primary/30 p-4 z-20 shadow-xl transition-all">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-sm font-semibold text-primary flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                Produto Não Registrado (Bypass Ativo)
              </h3>
              <button onClick={() => setShowCustomItemRow(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={addCustomToCart} className="grid grid-cols-12 gap-3 items-end">
              <div className="col-span-5">
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1 font-semibold">Descrição</label>
                <input
                  ref={customNameRef}
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2 bg-white/5 border border-primary/20 rounded-lg text-slate-100 text-sm focus:border-primary"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1 font-semibold">Preço (R$)</label>
                <input
                  type="text"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 bg-white/5 border border-primary/20 rounded-lg text-slate-100 text-sm font-mono text-right focus:border-primary"
                />
              </div>
              <div className="col-span-2">
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1 font-semibold">Qtd</label>
                <input
                  type="number"
                  value={customQty}
                  onChange={(e) => setCustomQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-3 py-2 bg-white/5 border border-primary/20 rounded-lg text-slate-100 text-sm text-center focus:border-primary"
                />
              </div>
              <button type="submit" className="col-span-2 py-2 px-3 bg-primary hover:bg-primary/95 text-white rounded-lg text-xs font-semibold shadow-md shadow-black/40 transition-all cursor-pointer">
                Adicionar
              </button>
            </form>
          </div>
        )}

        {/* Main list container */}
        {products.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="bg-white/5 p-4 rounded-full border border-white/5 mb-4">
              <Barcode className="w-8 h-8 text-slate-600" />
            </div>
            <p className="text-slate-400 font-medium mb-1">Nenhum produto correspondente</p>
            <p className="text-xs text-slate-500 max-w-[280px] mb-4">
              O produto que você procura não está no banco local. Use o atalho de bypass ou registre-o rapidamente.
            </p>

            <div className="flex flex-wrap justify-center gap-2">
              {isBlingEnabled && isBlingIntegrated && searchQuery.trim().length >= 2 && (
                <button
                  onClick={handleSearchBlingOnDemand}
                  disabled={isSearchingBling}
                  className="px-4 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 hover:text-emerald-200 text-xs font-semibold rounded-lg border border-emerald-500/30 transition-all cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSearchingBling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudDownload className="w-3.5 h-3.5" />
                  )}
                  Buscar no Bling
                </button>
              )}
              <button
                onClick={() => setShowCustomItemRow(true)}
                className="px-4 py-2 bg-primary hover:bg-primary/95 text-white text-xs font-semibold rounded-lg shadow-lg shadow-orange-955/20 transition-all cursor-pointer"
              >
                Item Avulso (Ctrl+N)
              </button>
              <button
                onClick={() => setShowRegisterModal(true)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-semibold rounded-lg border border-white/10 transition-all cursor-pointer"
              >
                Cadastrar Novo
              </button>
            </div>
          </div>
        ) : (
          <div ref={parentRef} className="flex-1 overflow-y-auto w-full px-4 py-2">
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: "100%",
                position: "relative",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow: any) => {
                const product = products[virtualRow.index];
                const isSelected = virtualRow.index === selectedIndex;
                return (
                  <div
                    key={virtualRow.index}
                    onClick={() => addToCart(product)}
                    className={`absolute left-0 top-0 w-full flex items-center justify-between p-3.5 rounded-xl border transition-all cursor-pointer group select-none ${
                      isSelected
                        ? "bg-primary/10 border-primary/50 shadow-md shadow-black/20"
                        : "bg-white/2 border-white/5 hover:bg-white/5"
                    }`}
                    style={{
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`p-2.5 rounded-lg border font-mono text-xs font-semibold ${
                        isSelected ? "bg-primary/20 border-primary/40 text-primary" : "bg-white/5 border-white/5 text-slate-400"
                      }`}>
                        {product.sku}
                      </div>
                      <div className="min-w-0">
                        <h4 className={`font-semibold truncate text-sm transition-all ${
                          isSelected ? "text-primary" : "text-slate-200 group-hover:text-slate-100"
                        }`}>
                          {product.name}
                        </h4>
                        <div className="flex items-center gap-2 mt-0.5">
                          {product.barcode && (
                            <span className="text-[10px] text-slate-500 font-mono">
                              {product.barcode}
                            </span>
                          )}
                          {product.bling_id && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold uppercase tracking-wider">
                              <LinkIcon className="w-2.5 h-2.5" />
                              Bling ID: {product.bling_id}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-base font-bold font-mono text-slate-100">
                        {formatCurrency(product.price)}
                      </span>
                      <div className="p-1.5 rounded-lg bg-white/5 group-hover:bg-primary group-hover:text-white transition-all">
                        <Plus className="w-4 h-4 text-slate-400 group-hover:text-white" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
