import { ShoppingBag, Trash2, MinusCircle, PlusCircle } from "lucide-react";
import { useAppContext } from "../../../context/AppContext";

export function CartPanel() {
  const {
    cart,
    removeFromCart,
    updateQty,
    formatCurrency,
    setShowPaymentModal,
    cartTotals,
    checkoutMutation,
    clearCart,
    discountInput,
    setDiscountInput,
    discountCents,
  } = useAppContext();

  return (
    <>
      {/* Cart Header */}
      <div className="p-4 border-b border-white/5 bg-[#1c1d1d]/60 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-slate-200 text-sm">Sacola de Venda</h2>
          <span className="bg-primary/15 text-primary text-xs px-2 py-0.5 rounded-full border border-primary/20 font-bold">
            {cartTotals.totalItems} {cartTotals.totalItems === 1 ? "item" : "itens"}
          </span>
        </div>
        {cart.length > 0 && (
          <button
            onClick={() => {
              clearCart();
            }}
            className="text-xs text-slate-500 hover:text-red-400 transition-all font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar
          </button>
        )}
      </div>

      {/* Cart Grid / List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8">
            <div className="bg-white/3 p-4 rounded-full border border-white/5 mb-4">
              <ShoppingBag className="w-8 h-8 text-slate-700" />
            </div>
            <p className="text-slate-400 font-medium mb-1">Carrinho Vazio</p>
            <p className="text-xs text-slate-500 max-w-[260px]">
              Selecione itens no grid da esquerda ou bip o leitor de código de barras para começar.
            </p>
          </div>
        ) : (
          cart.map((item: any, index: number) => (
            <div
              key={index}
              className="flex items-center justify-between p-3 bg-white/2 border border-white/5 rounded-xl transition-all hover:bg-white/4 group"
            >
              <div className="min-w-0 flex-1 pr-4">
                <h4 className="font-semibold text-sm text-slate-200 truncate">
                  {item.product ? item.product.name : item.customName}
                </h4>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-slate-400 font-semibold font-mono bg-white/5 px-1.5 py-0.5 rounded border border-white/5">
                    {item.product ? `SKU: ${item.product.sku}` : "AVULSO"}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">
                    {formatCurrency(item.price)}
                  </span>
                </div>
              </div>

              {/* Item controls */}
              <div className="flex items-center gap-4">
                {/* Quantity Counter */}
                <div className="flex items-center bg-white/5 rounded-lg border border-white/5 p-0.5">
                  <button
                    onClick={() => updateQty(index, -1)}
                    className="p-1 hover:text-white text-slate-400 transition-all cursor-pointer"
                  >
                    <MinusCircle className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold font-mono text-slate-200">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => updateQty(index, 1)}
                    className="p-1 hover:text-white text-slate-400 transition-all cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                  </button>
                </div>

                {/* Subtotal */}
                <span className="w-20 text-right font-bold font-mono text-sm text-slate-100">
                  {formatCurrency(item.price * item.quantity)}
                </span>

                <button
                  onClick={() => removeFromCart(index)}
                  className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Cart Footer Aggregate & Checkout */}
      <div className="p-6 border-t border-white/5 bg-[#1c1d1d]/80 space-y-4">
        <div className="space-y-2">
          <div className="flex justify-between text-xs text-slate-400">
            <span>Itens agregados</span>
            <span className="font-bold">{cartTotals.totalItems}</span>
          </div>

          {discountCents > 0 && (
            <>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Subtotal</span>
                <span className="font-semibold font-mono">{formatCurrency(cartTotals.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-xs text-red-400">
                <span>Desconto</span>
                <span className="font-bold font-mono">- {formatCurrency(discountCents)}</span>
              </div>
            </>
          )}

          <div className="flex justify-between items-end border-t border-white/5 pt-2">
            <span className="text-sm font-semibold text-slate-300 font-bold">
              {discountCents > 0 ? "Total a Pagar" : "Valor Total"}
            </span>
            <span className="text-3xl font-extrabold text-white font-mono tracking-tight">
              {formatCurrency(Math.max(0, cartTotals.totalAmount - discountCents))}
            </span>
          </div>
        </div>

        {/* Discount Input Field */}
        <div className="flex items-center gap-2.5 bg-white/2 border border-white/5 rounded-xl px-3 py-2">
          <span className="text-xs font-bold text-slate-400">Desconto (R$)</span>
          <input
            type="text"
            placeholder="0,00"
            value={discountInput}
            onChange={(e) => {
              const val = e.target.value;
              if (/^[0-9.,]*$/.test(val)) {
                setDiscountInput(val);
              }
            }}
            className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-right text-xs font-bold font-mono text-white focus:outline-none focus:border-primary"
          />
        </div>

        <button
          onClick={() => setShowPaymentModal(true)}
          disabled={cart.length === 0 || checkoutMutation.isPending}
          className="w-full py-4 text-center text-base font-bold text-white rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-primary to-[#d97706] hover:from-[#ff9d24] hover:to-[#fd8b00] shadow-orange-955/20 active:translate-y-0.5 cursor-pointer"
        >
          {checkoutMutation.isPending ? "FINALIZANDO VENDA..." : "FINALIZAR COMPRA (F12)"}
        </button>
      </div>
    </>
  );
}
