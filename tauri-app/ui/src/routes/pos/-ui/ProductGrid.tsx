import { Search, X, Barcode, PenLine, Plus, Link as LinkIcon, Loader2, CloudDownload } from "lucide-react";
import { useAppContext } from "../../../context/AppContext";
import {
  findProductByBarcode,
  findProductByBarcodeInBling,
  lookupGtin,
  searchBlingProductsOnDemand,
} from "../../../lib/tauri";
import { useState, useRef, useEffect, FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isValidGtin } from "../../../helpers/barcode";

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
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSubmittingRef = useRef(false);

  const clearAutoSubmitTimer = () => {
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
  };

  useEffect(() => clearAutoSubmitTimer, []);

  const submitBarcode = async (rawCode: string) => {
    clearAutoSubmitTimer();
    const code = rawCode.trim();
    if (!code || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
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
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleBarcodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitBarcode(barcodeInput);
  };

  const handleBarcodeChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (digits === barcodeInput) return;
    setBarcodeInput(digits);
    clearAutoSubmitTimer();

    if (!isValidGtin(digits)) return;

    if (digits.length === 14) {
      void submitBarcode(digits);
    } else {
      // Short debounce avoids firing early when an 8- or 12-digit prefix of a longer scan happens to pass Mod-10
      autoSubmitTimerRef.current = setTimeout(() => {
        autoSubmitTimerRef.current = null;
        void submitBarcode(digits);
      }, 250);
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
    <div className="w-1/2 flex flex-col bg-[#111214]">
      {/* Barcode Input Bar (primary) */}
      <div className="p-4 border-b border-[#26282d] bg-[#141518]">
        <form onSubmit={handleBarcodeSubmit} className="relative">
          <Barcode className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-primary" />
          <input
            ref={barcodeInputRef}
            autoFocus
            type="text"
            inputMode="numeric"
            value={barcodeInput}
            onChange={(e) => handleBarcodeChange(e.target.value)}
            placeholder="Ler código de barras..."
            className="w-full pl-11 pr-11 py-3.5 bg-[#1b1c20] border border-primary/50 rounded-lg text-zinc-100 placeholder-zinc-500 focus:border-primary transition-colors text-lg font-semibold font-mono tracking-wide"
          />
          {isLookingUpGtin ? (
            <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-primary animate-spin" />
          ) : barcodeInput ? (
            <button
              type="button"
              onClick={() => {
                clearAutoSubmitTimer();
                setBarcodeInput("");
                barcodeInputRef.current?.focus();
              }}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </form>
      </div>

      {/* Search Header Wrapper (secondary) */}
      <div className="px-4 py-2.5 border-b border-[#26282d] bg-[#141518]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar por SKU ou nome..."
            className="w-full pl-9 pr-8 py-2 bg-[#1b1c20] border border-[#2a2c31] rounded-md text-zinc-100 placeholder-zinc-500 focus:border-primary/70 transition-colors text-sm"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interaction Viewport */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {/* Custom Item Inline Form (Ctrl + N) */}
        {showCustomItemRow && (
          <div className="absolute inset-x-0 top-0 bg-[#18191c] border-b border-primary/40 p-4 z-20 shadow-xl">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-xs font-semibold text-primary flex items-center gap-2 uppercase tracking-wider">
                <PenLine className="w-3.5 h-3.5 text-primary" />
                Item Avulso
              </h3>
              <button
                onClick={() => setShowCustomItemRow(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={addCustomToCart} className="grid grid-cols-12 gap-2.5 items-end">
              <div className="col-span-5">
                <label className="text-[10px] text-zinc-400 uppercase tracking-wider block mb-1 font-semibold">
                  Descrição
                </label>
                <input
                  ref={customNameRef}
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#111214] border border-[#2e3036] rounded-md text-zinc-100 text-sm focus:border-primary"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[10px] text-zinc-400 uppercase tracking-wider block mb-1 font-semibold">
                  Preço (R$)
                </label>
                <input
                  type="text"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 bg-[#111214] border border-[#2e3036] rounded-md text-zinc-100 text-sm font-mono text-right focus:border-primary"
                />
              </div>
              <div className="col-span-2">
                <label className="text-[10px] text-zinc-400 uppercase tracking-wider block mb-1 font-semibold">
                  Qtd
                </label>
                <input
                  type="number"
                  value={customQty}
                  onChange={(e) => setCustomQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-3 py-2 bg-[#111214] border border-[#2e3036] rounded-md text-zinc-100 text-sm font-mono text-center focus:border-primary"
                />
              </div>
              <button
                type="submit"
                className="col-span-2 py-2 px-3 bg-primary hover:bg-[#e57e00] text-white rounded-md text-xs font-semibold transition-colors cursor-pointer"
              >
                Adicionar
              </button>
            </form>
          </div>
        )}

        {/* Main list container */}
        {products.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="bg-[#18191c] p-3.5 rounded-lg border border-[#2a2c31] mb-3">
              <Barcode className="w-6 h-6 text-zinc-500" />
            </div>
            <p className="text-zinc-300 text-sm font-medium mb-1">Nenhum produto encontrado</p>
            <p className="text-xs text-zinc-500 max-w-[280px] mb-4">
              Não há correspondência no catálogo local.
            </p>

            <div className="flex flex-wrap justify-center gap-2">
              {isBlingEnabled && isBlingIntegrated && searchQuery.trim().length >= 2 && (
                <button
                  onClick={handleSearchBlingOnDemand}
                  disabled={isSearchingBling}
                  className="px-3.5 py-2 bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 text-xs font-semibold rounded-md border border-emerald-500/30 transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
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
                className="px-3.5 py-2 bg-primary hover:bg-[#e57e00] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
              >
                Item Avulso (Ctrl+N)
              </button>
              <button
                onClick={() => setShowRegisterModal(true)}
                className="px-3.5 py-2 bg-[#1c1e22] hover:bg-[#25282e] text-zinc-200 text-xs font-semibold rounded-md border border-[#2e3036] transition-colors cursor-pointer"
              >
                Cadastrar Novo
              </button>
            </div>
          </div>
        ) : (
          <div ref={parentRef} className="flex-1 overflow-y-auto w-full px-3 py-2">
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
                    className={`absolute left-0 top-0 w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer group select-none ${
                      isSelected
                        ? "bg-primary/10 border-primary/60"
                        : "bg-[#18191c] border-[#26282d] hover:border-[#383b42] hover:bg-[#1e2024]"
                    }`}
                    style={{
                      height: `${virtualRow.size - 6}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`px-2 py-1.5 rounded-md border font-mono text-[11px] font-semibold shrink-0 ${
                          isSelected
                            ? "bg-primary/15 border-primary/40 text-primary"
                            : "bg-[#111214] border-[#2a2c31] text-zinc-400"
                        }`}
                      >
                        {product.sku}
                      </div>
                      <div className="min-w-0">
                        <h4
                          className={`font-medium truncate text-sm ${
                            isSelected ? "text-primary" : "text-zinc-100"
                          }`}
                        >
                          {product.name}
                        </h4>
                        <div className="flex items-center gap-2 mt-0.5">
                          {product.barcode && (
                            <span className="text-[11px] text-zinc-500 font-mono">
                              {product.barcode}
                            </span>
                          )}
                          {product.bling_id && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                              <LinkIcon className="w-2.5 h-2.5" />
                              Bling
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-bold font-mono text-zinc-100">
                        {formatCurrency(product.price)}
                      </span>
                      <div className="p-1.5 rounded-md bg-[#222429] group-hover:bg-primary group-hover:text-white text-zinc-400 transition-colors">
                        <Plus className="w-3.5 h-3.5" />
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
