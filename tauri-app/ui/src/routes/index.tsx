import { useAppContext } from "@/context/AppContext";
import { createFileRoute } from "@tanstack/react-router";
import { ProductGrid } from "./pos/-ui/ProductGrid";
import { Clock, ShoppingBag } from "lucide-react";
import { CartPanel } from "./pos/-ui/CartPanel";
import { SalesHistory } from "./pos/-ui/SalesHistory";
import { useState } from "react";

export const Route = createFileRoute("/")({
  component: POSView,
});

type PosTab = "cart" | "history";

export function POSView() {
  const { cartTotals, todaysSales } = useAppContext();
  const [posRightTab, setPosRightTab] = useState<PosTab>("cart");

  return (
    <div className="flex-1 flex overflow-hidden bg-[#111214]">
      <ProductGrid />

      <div className="w-1/2 flex flex-col bg-[#141518] border-l border-[#26282d]">
        {/* Segmented Tab Control */}
        <div className="px-4 py-2.5 border-b border-[#26282d] bg-[#141518]">
          <div className="grid grid-cols-2 p-1 bg-[#1b1c20] rounded-lg border border-[#2a2c31] gap-1">
            <button
              onClick={() => setPosRightTab("cart")}
              className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                posRightTab === "cart"
                  ? "bg-[#26282e] text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-primary" />
              <span>Sacola ({cartTotals.totalItems})</span>
            </button>
            <button
              onClick={() => setPosRightTab("history")}
              className={`py-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                posRightTab === "history"
                  ? "bg-[#26282e] text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              <span>Vendas de Hoje ({todaysSales.length})</span>
            </button>
          </div>
        </div>

        {posRightTab === "cart" ? <CartPanel /> : <SalesHistory />}
      </div>
    </div>
  );
}
