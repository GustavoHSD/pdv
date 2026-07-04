import React, { createContext, useContext } from "react";
import { Product, DashboardSummaryDto } from "../lib/tauri";

export interface AppContextType {
  // states
  posRightTab: "cart" | "history";
  setPosRightTab: React.Dispatch<React.SetStateAction<"cart" | "history">>;
  showPaymentModal: boolean;
  setShowPaymentModal: React.Dispatch<React.SetStateAction<boolean>>;
  selectedPaymentMethod: "dinheiro" | "pix" | "credito" | "debito";
  setSelectedPaymentMethod: React.Dispatch<React.SetStateAction<"dinheiro" | "pix" | "credito" | "debito">>;
  cashAmountReceived: string;
  setCashAmountReceived: React.Dispatch<React.SetStateAction<string>>;
  expandedSales: Record<string, boolean>;
  setExpandedSales: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  creditCardInstallments: 1 | 2 | 3;
  setCreditCardInstallments: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;

  catalogSearch: string;
  setCatalogSearch: React.Dispatch<React.SetStateAction<string>>;
  editingProduct: Product | null;
  setEditingProduct: React.Dispatch<React.SetStateAction<Product | null>>;
  editName: string;
  setEditName: React.Dispatch<React.SetStateAction<string>>;
  editSku: string;
  setEditSku: React.Dispatch<React.SetStateAction<string>>;
  editPrice: string;
  setEditPrice: React.Dispatch<React.SetStateAction<string>>;
  editBarcode: string;
  setEditBarcode: React.Dispatch<React.SetStateAction<string>>;
  editBlingId: string;
  setEditBlingId: React.Dispatch<React.SetStateAction<string>>;
  editIsActive: boolean;
  setEditIsActive: React.Dispatch<React.SetStateAction<boolean>>;
  selectedLocalProdId: string | null;
  setSelectedLocalProdId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedBlingProdId: string | null;
  setSelectedBlingProdId: React.Dispatch<React.SetStateAction<string | null>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  cart: Array<{ product: Product | null; customName?: string; quantity: number; price: number }>;
  setCart: React.Dispatch<React.SetStateAction<Array<{ product: Product | null; customName?: string; quantity: number; price: number }>>>;
  discountInput: string;
  setDiscountInput: React.Dispatch<React.SetStateAction<string>>;
  discountCents: number;
  localRegisteredProducts: Product[];
  setLocalRegisteredProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  showRegisterModal: boolean;
  setShowRegisterModal: React.Dispatch<React.SetStateAction<boolean>>;
  showSyncSummaryModal: boolean;
  setShowSyncSummaryModal: React.Dispatch<React.SetStateAction<boolean>>;
  syncSummary: any;
  setSyncSummary: React.Dispatch<React.SetStateAction<any>>;
  isSyncing: boolean;
  setIsSyncing: React.Dispatch<React.SetStateAction<boolean>>;
  regName: string;
  setRegName: React.Dispatch<React.SetStateAction<string>>;
  regSku: string;
  setRegSku: React.Dispatch<React.SetStateAction<string>>;
  regPrice: string;
  setRegPrice: React.Dispatch<React.SetStateAction<string>>;
  regBarcode: string;
  setRegBarcode: React.Dispatch<React.SetStateAction<string>>;
  showCustomItemRow: boolean;
  setShowCustomItemRow: React.Dispatch<React.SetStateAction<boolean>>;
  customName: string;
  setCustomName: React.Dispatch<React.SetStateAction<string>>;
  customPrice: string;
  setCustomPrice: React.Dispatch<React.SetStateAction<string>>;
  customQty: number;
  setCustomQty: React.Dispatch<React.SetStateAction<number>>;
  customNameRef: React.RefObject<HTMLInputElement | null>;
  toasts: any[];
  setToasts: React.Dispatch<React.SetStateAction<any[]>>;
  showToast: (message: string, type?: "success" | "error" | "info", detail?: string) => string;
  updateToast: (id: string, updates: { message?: string; progress?: number; type?: "success" | "error" | "info" }) => void;
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  dashboardStartDate: string | null;
  setDashboardStartDate: React.Dispatch<React.SetStateAction<string | null>>;
  dashboardEndDate: string | null;
  setDashboardEndDate: React.Dispatch<React.SetStateAction<string | null>>;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;

  // queries & mutations
  products: Product[];
  isLoadingProducts: boolean;
  saveAllSettingsMutation: any;
  toggleBlingEnabledMutation: any;
  isBlingEnabled: boolean;
  isBlingIntegrated: boolean;
  catalogPagedProducts: Product[];
  isLoadingCatalog: boolean;
  catalogProducts: Product[];
  catalogPage: number;
  setCatalogPage: (page: number) => void;
  toggleStatusMutation: any;
  updateProductMutation: any;
  linkBlingIdMutation: any;
  syncBarcodeToBlingMutation: any;
  syncSingleProductMutation: any;
  todaysSales: any[];
  dashboardSummary: DashboardSummaryDto | undefined;
  hourlyAnalytics: any[];
  topProducts: any[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetching: boolean;
  fetchNextPage: () => void;

  // helpers
  addToCart: (product: Product) => void;
  addCustomToCart: (e: React.FormEvent) => void;
  updateQty: (index: number, delta: number) => void;
  removeFromCart: (index: number) => void;
  clearCart: () => void;
  handleRegisterProduct: (e: React.FormEvent) => void;
  handleSyncProducts: () => void;
  handleSyncSales: () => void;
  handleSyncSingleSale: (saleId: string) => void;
  formatCurrency: (cents: number) => string;
  parentRef: React.RefObject<HTMLDivElement | null>;
  rowVirtualizer: any;
  triggerBlingCatalogPull: () => Promise<void>;
  cartTotals: { totalAmount: number; totalItems: number };
  checkoutMutation: any;
}

export const AppContext = createContext<AppContextType | null>(null);

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppContext must be used within an AppContext.Provider");
  }
  return context;
};
