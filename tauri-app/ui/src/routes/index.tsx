import { useAppContext } from "@/context/AppContext";
import { createFileRoute } from "@tanstack/react-router";
import { ProductGrid } from "./pos/-ui/ProductGrid";
import { RefreshCw, ShoppingBag } from "lucide-react";
import { CartPanel } from "./pos/-ui/CartPanel";
import { SalesHistory } from "./pos/-ui/SalesHistory";
import { useState } from "react";

export const Route = createFileRoute("/")({
  component: POSView,
});

type PosTab = "cart" | "history";

export function POSView() {
  const {
    cartTotals,
    todaysSales,
  } = useAppContext();

  const [posRightTab, setPosRightTab] = useState<PosTab>("cart");

  return (
    <div className="flex-1 flex overflow-hidden">
      <ProductGrid />

      <div className="w-1/2 flex flex-col bg-[#1c1d1d]/60 border-l border-white/5">
        
        <div className="flex border-b border-white/5 bg-[#181919]/45 p-2.5 gap-2.5">
          <button
            onClick={() => setPosRightTab("cart")}
            className={`flex-1 py-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
              posRightTab === "cart"
                ? "bg-primary text-white shadow-md shadow-orange-955/20"
                : "text-slate-400 hover:text-white bg-white/2 hover:bg-white/5 border border-white/5"
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Sacola ({cartTotals.totalItems})</span>
          </button>
          <button
            onClick={() => setPosRightTab("history")}
            className={`flex-1 py-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
              posRightTab === "history"
                ? "bg-primary text-white shadow-md shadow-orange-955/20"
                : "text-slate-400 hover:text-white bg-white/2 hover:bg-white/5 border border-white/5"
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Histórico de Hoje ({todaysSales.length})</span>
          </button>
        </div>

        {posRightTab === "cart" ? <CartPanel /> : <SalesHistory />}
      </div>
    </div>
  );
}

