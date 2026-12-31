import { ShoppingBag, Trash2, Minus, Plus } from "lucide-react";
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
      <div className="px-4 py-3 border-b border-[#26282d] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-zinc-200 text-xs uppercase tracking-wider">Sacola</h2>
          <span className="bg-[#222429] text-zinc-300 text-[11px] px-2 py-0.5 rounded font-mono">
            {cartTotals.totalItems} {cartTotals.totalItems === 1 ? "item" : "itens"}
          </span>
        </div>
        {cart.length > 0 && (
          <button
            onClick={() => clearCart()}
            className="text-xs text-zinc-500 hover:text-red-400 transition-colors font-medium flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar
          </button>
        )}
      </div>

      {/* Cart List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8">
            <div className="bg-[#18191c] p-3.5 rounded-lg border border-[#2a2c31] mb-3">
              <ShoppingBag className="w-6 h-6 text-zinc-600" />
            </div>
            <p className="text-zinc-300 text-sm font-medium mb-1">Sacola vazia</p>
            <p className="text-xs text-zinc-500 max-w-[240px]">
              Leia um código de barras ou selecione um produto à esquerda.
            </p>
          </div>
        ) : (
          cart.map((item: any, index: number) => (
            <div
              key={index}
              className="flex items-center justify-between px-3.5 py-2.5 bg-[#18191c] border border-[#26282d] rounded-lg hover:border-[#34373e] transition-colors group"
            >
              <div className="min-w-0 flex-1 pr-3">
                <h4 className="font-medium text-sm text-zinc-100 truncate">
                  {item.product ? item.product.name : item.customName}
                </h4>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-zinc-400 font-mono bg-[#111214] px-1.5 py-0.5 rounded border border-[#2a2c31]">
                    {item.product ? item.product.sku : "AVULSO"}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">
                    {formatCurrency(item.price)}
                  </span>
                </div>
              </div>

              {/* Item controls */}
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center bg-[#111214] rounded-md border border-[#2a2c31]">
                  <button
                    onClick={() => updateQty(index, -1)}
                    className="p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center text-xs font-semibold font-mono text-zinc-100">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => updateQty(index, 1)}
                    className="p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <span className="w-20 text-right font-semibold font-mono text-sm text-zinc-100">
                  {formatCurrency(item.price * item.quantity)}
                </span>

                <button
                  onClick={() => removeFromCart(index)}
                  className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                  title="Remover item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Cart Footer & Checkout */}
      <div className="p-5 border-t border-[#26282d] bg-[#18191c] space-y-3.5">
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-zinc-400">
            <span>Itens</span>
            <span className="font-mono font-medium text-zinc-200">{cartTotals.totalItems}</span>
          </div>

          {discountCents > 0 && (
            <>
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(cartTotals.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-xs text-red-400">
                <span>Desconto</span>
                <span className="font-mono font-medium">- {formatCurrency(discountCents)}</span>
              </div>
            </>
          )}

          <div className="flex justify-between items-baseline border-t border-[#26282d] pt-2.5">
            <span className="text-sm font-semibold text-zinc-300">
              {discountCents > 0 ? "Total a Pagar" : "Total"}
            </span>
            <span className="text-3xl font-bold text-white font-mono tracking-tight">
              {formatCurrency(Math.max(0, cartTotals.totalAmount - discountCents))}
            </span>
          </div>
        </div>

        {/* Discount Input */}
        <div className="flex items-center gap-2.5 bg-[#111214] border border-[#2a2c31] rounded-md px-3 py-1.5">
          <span className="text-xs font-medium text-zinc-400">Desconto (R$)</span>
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
            className="flex-1 bg-transparent px-2 py-1 text-right text-xs font-semibold font-mono text-white focus:outline-none"
          />
        </div>

        <button
          onClick={() => setShowPaymentModal(true)}
          disabled={cart.length === 0 || checkoutMutation.isPending}
          className="w-full py-3.5 px-4 text-sm font-bold text-[#111214] rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-primary hover:bg-[#e57e00] cursor-pointer flex items-center justify-center gap-2"
        >
          <span>{checkoutMutation.isPending ? "Finalizando..." : "Finalizar Venda"}</span>
          {!checkoutMutation.isPending && (
            <kbd className="text-[11px] font-mono bg-black/15 px-1.5 py-0.5 rounded">F12</kbd>
          )}
        </button>
      </div>
    </>
  );
}
