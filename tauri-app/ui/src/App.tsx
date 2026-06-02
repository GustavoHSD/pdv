import React, { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import {
  Search,
  Plus,
  Trash2,
  PackagePlus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Link as LinkIcon,
  Barcode,
  Keyboard,
  Info,
  CheckCircle2,
  X,
  PlusCircle,
  MinusCircle,
  ChevronDown,
  CreditCard,
  Coins,
  Settings as SettingsIcon,
  Monitor,
  Copy,
  Check,
  Smartphone,
  Share2
} from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { onOpenUrl, getCurrent } from "@tauri-apps/plugin-deep-link";
import {
  searchProducts,
  quickRegisterProduct,
  processSale,
  triggerBlingProductsSync,
  triggerBlingSalesSync,
  triggerSingleSaleSync,
  getDashboardSummary,
  getHourlyAnalytics,
  getTopProducts,
  updateProduct,
  toggleProductStatus,
  fetchCatalogTable,
  fetchCatalogPage,
  triggerBlingCatalogPull,
  linkBlingId,
  checkBlingIntegration,
  getIntegrationEnabled,
  setIntegrationEnabled,
  getTodaysSales,
  getSetting,
  setSetting,
  exchangeBlingCode,
  Product,
  SaleItemInput
} from "./lib/tauri";
import { openUrl } from "@tauri-apps/plugin-opener";
import QRCode from "qrcode";
import {
  Outlet,
  RouterProvider,
  Link as RouterLink,
  createRouter,
  createRoute,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";

// Custom Toast System
interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info";
  detail?: string;
}

function crc16(str: string): string {
  let crc = 0xFFFF;
  for (let c = 0; c < str.length; c++) {
    crc ^= str.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
    }
  }
  let hex = (crc & 0xFFFF).toString(16).toUpperCase();
  return hex.padStart(4, "0");
}

export function generatePixPayload(key: string, name: string, city: string, amount: number): string {
  // Tag 00: Payload Format Indicator (01)
  let payload = "000201";
  
  // Tag 26: Merchant Account Info (Pix)
  // Sub-tag 00: GUI (br.gov.bcb.pix)
  let sub00 = "0014br.gov.bcb.pix";
  // Sub-tag 01: Pix Key
  let sub01 = `01${key.length.toString().padStart(2, "0")}${key}`;
  let merchantInfo = `${sub00}${sub01}`;
  payload += `26${merchantInfo.length.toString().padStart(2, "0")}${merchantInfo}`;
  
  // Tag 52: Merchant Category Code (0000)
  payload += "52040000";
  
  // Tag 53: Currency BRL (986)
  payload += "5303986";
  
  // Tag 54: Amount (e.g., "12.34")
  let amountStr = (amount / 100).toFixed(2);
  payload += `54${amountStr.length.toString().padStart(2, "0")}${amountStr}`;
  
  // Tag 58: Country Code (BR)
  payload += "5802BR";
  
  // Tag 59: Merchant Name
  let nameClean = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 25);
  payload += `59${nameClean.length.toString().padStart(2, "0")}${nameClean}`;
  
  // Tag 60: Merchant City
  let cityClean = city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 15);
  payload += `60${cityClean.length.toString().padStart(2, "0")}${cityClean}`;
  
  // Tag 62: Additional Data Field Template
  let sub05 = "0507FUSOPOS";
  payload += `62${sub05.length.toString().padStart(2, "0")}${sub05}`;
  
  let checksum = crc16(payload);
  return payload + checksum;
}

// React Context for shared state
const AppContext = React.createContext<any>(null);

function Sidebar() {
  const { isBlingEnabled, isBlingIntegrated } = React.useContext(AppContext);

  return (
    <aside className="w-64 h-screen bg-[#141515] border-r border-white/5 flex flex-col relative z-20 select-none shrink-0">
      {/* Brand Logo & Name */}
      <div className="h-20 px-6 flex items-center gap-3 border-b border-white/5">
        <div className="w-10 h-10 bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-center">
          <Monitor className="w-5 h-5 text-primary animate-pulse" />
        </div>
        <div>
          <h1 className="text-md font-bold tracking-tight text-white">
            Fuso Ferramentas
          </h1>
          <p className="text-[10px] text-primary/80 font-mono tracking-wider">SISTEMA POS PDV</p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
        <SidebarLink to="/" icon={ShoppingBag} label="Ponto de Venda" />
        <SidebarLink to="/catalog" icon={Barcode} label="Catálogo" />
        <SidebarLink to="/dashboard" icon={Keyboard} label="Dashboard Analytics" />
        <SidebarLink to="/settings" icon={SettingsIcon} label="Configurações" />
      </nav>

      {/* Connection Info / Bottom Badge */}
      <div className="p-4 border-t border-white/5 bg-[#0e0f0f]/40">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-white/5 bg-white/2">
          {!isBlingEnabled ? (
            <>
              <div className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-red-400">Bling Offline</p>
                <p className="text-[9px] text-slate-500 truncate">Integração Desativada</p>
              </div>
            </>
          ) : isBlingIntegrated ? (
            <>
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-emerald-400">Bling Conectado</p>
                <p className="text-[9px] text-slate-400 truncate">Conexão Estabelecida</p>
              </div>
            </>
          ) : (
            <>
              <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-amber-400">Bling Pendente</p>
                <p className="text-[9px] text-slate-400 truncate">Requer Configuração</p>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

function SidebarLink({ to, icon: Icon, label }: { to: string; icon: any; label: string }) {
  return (
    <RouterLink
      to={to}
      activeProps={{ className: "bg-primary text-white shadow-md shadow-orange-955/20 border-l-4 border-white/40" }}
      inactiveProps={{ className: "text-slate-400 hover:text-white hover:bg-white/5" }}
      className="flex items-center gap-3 px-4 py-3 text-sm font-semibold rounded-xl transition-all cursor-pointer"
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span>{label}</span>
    </RouterLink>
  );
}

function Header() {
  const {
    isBlingEnabled,
    isBlingIntegrated,
    setShowRegisterModal,
    handleSyncProducts,
    handleSyncSales,
    isSyncing
  } = React.useContext(AppContext);

  const routerState = useRouterState();
  const path = routerState.location.pathname;

  let pageTitle = "Ponto de Venda";
  if (path === "/catalog") {
    pageTitle = "Catálogo de Produtos";
  } else if (path === "/dashboard") {
    pageTitle = "Dashboard Analytics";
  } else if (path === "/settings") {
    pageTitle = "Configurações";
  }

  return (
    <header className="h-20 bg-[#1c1d1d]/80 backdrop-blur-md border-b border-white/5 px-6 flex items-center justify-between relative z-10 shrink-0 select-none">
      <div>
        <h2 className="text-lg font-bold text-white tracking-tight">{pageTitle}</h2>
      </div>

      <div className="flex items-center gap-3">
        {!isBlingEnabled ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            Integração Desativada (OFF)
          </span>
        ) : isBlingIntegrated ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Bling Conectado
          </span>
        ) : (
          <span 
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold"
            title="Integração ativada, mas aguardando configuração das credenciais e autorização."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            Aguardando Configuração (ON)
          </span>
        )}

        <button
          onClick={() => setShowRegisterModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg glass-panel text-primary border border-primary/20 hover:border-primary/50 hover:bg-primary/10 transition-all cursor-pointer"
          title="Atalho: Ctrl + R"
        >
          <PackagePlus className="w-4 h-4" />
          <span>Cadastrar Produto (Ctrl+R)</span>
        </button>

        <button
          onClick={handleSyncProducts}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#fd8b00] hover:bg-[#ff9d24] text-white shadow-md shadow-orange-950/20 disabled:opacity-50 transition-all cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada (OFF)" : "Atalho: Ctrl + P"}
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Sincronizar Produtos (Ctrl+P)</span>
        </button>

        <button
          onClick={handleSyncSales}
          disabled={isSyncing || !isBlingEnabled}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/20 disabled:opacity-50 transition-all cursor-pointer"
          title={!isBlingEnabled ? "Integração desativada (OFF)" : "Atalho: Ctrl + S"}
        >
          <Coins className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          <span>Sincronizar Vendas (Ctrl+S)</span>
        </button>
      </div>
    </header>
  );
}

function POSView() {
  const {
    searchInputRef,
    searchQuery,
    setSearchQuery,
    selectedIndex,
    products,
    addToCart,
    cart,
    removeFromCart,
    updateQty,
    posRightTab,
    setPosRightTab,
    showCustomItemRow,
    setShowCustomItemRow,
    customName,
    setCustomName,
    customPrice,
    setCustomPrice,
    customQty,
    setCustomQty,
    customNameRef,
    todaysSales,
    expandedSales,
    setExpandedSales,
    formatCurrency,
    setShowPaymentModal,
    cartTotals,
    checkoutMutation,
    addCustomToCart,
    parentRef,
    rowVirtualizer,
    clearCart,
    setShowRegisterModal,
    handleSyncSingleSale,
    isSyncing,
  } = React.useContext(AppContext);

  return (
    /* POS Layout: Left (Interaction & Search results) and Right (Cart & Checkout) */
    <div className="flex-1 flex overflow-hidden">
      {/* Left Panel: Auto-focusing search bar + Virtualized results */}
      <div className="w-1/2 flex flex-col border-r border-white/5 bg-[#181919]/40">
        
        {/* Search Header Wrapper */}
        <div className="p-4 border-b border-white/5 bg-[#1c1d1d]/60 space-y-3">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar por SKU ou Nome do produto..."
              className="w-full pl-12 pr-4 py-3.5 bg-white/5 border border-white/10 rounded-xl text-slate-100 placeholder-slate-500 focus:border-primary/60 focus:ring-1 focus:ring-primary/60 transition-all text-lg font-medium"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex justify-between items-center text-xs text-slate-400 font-mono">
            <span className="flex items-center gap-1.5">
              <Barcode className="w-3.5 h-3.5 text-primary" />
              Filtro FTS ativado
            </span>
            <span className="flex items-center gap-1">
              <Keyboard className="w-3.5 h-3.5 text-primary" />
              Use setas ↑↓ e Enter no grid
            </span>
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

              <div className="flex gap-2">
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
                          {product.bling_id && (
                            <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] text-emerald-400 font-semibold uppercase tracking-wider">
                              <LinkIcon className="w-2.5 h-2.5" />
                              Bling ID: {product.bling_id}
                            </span>
                          )}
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

      {/* Right Panel: Transaction Table & Cart Matrix / History */}
      <div className="w-1/2 flex flex-col bg-[#1c1d1d]/60 border-l border-white/5">
        
        {/* Tab Switcher for Right Panel */}
        <div className="flex border-b border-white/5 bg-[#181919]/45 p-2.5 gap-2.5">
          <button
            onClick={() => setPosRightTab("cart")}
            className={`flex-1 py-3 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
              posRightTab === "cart"
                ? "bg-primary text-white shadow-md shadow-orange-950/20"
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
                ? "bg-primary text-white shadow-md shadow-orange-950/20"
                : "text-slate-400 hover:text-white bg-white/2 hover:bg-white/5 border border-white/5"
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Histórico de Hoje ({todaysSales.length})</span>
          </button>
        </div>

        {posRightTab === "cart" ? (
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
                <div className="flex justify-between items-end">
                  <span className="text-sm font-semibold text-slate-300">Valor Total</span>
                  <span className="text-3xl font-extrabold text-white font-mono tracking-tight">
                    {formatCurrency(cartTotals.totalAmount)}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setShowPaymentModal(true)}
                disabled={cart.length === 0 || checkoutMutation.isPending}
                className="w-full py-4 text-center text-base font-bold text-white rounded-xl shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-primary to-[#d97706] hover:from-[#ff9d24] hover:to-[#fd8b00] shadow-orange-950/20 active:translate-y-0.5 cursor-pointer"
              >
                {checkoutMutation.isPending ? "FINALIZANDO VENDA..." : "FINALIZAR COMPRA (F12)"}
              </button>
            </div>
          </>
        ) : (
          /* Today's Sales History List */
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
        )}
      </div>
    </div>
  );
}

function CatalogView() {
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
    setEditBlingId,
    setEditIsActive,
    triggerBlingCatalogPull,
    isBlingEnabled,
    showToast,
  } = React.useContext(AppContext);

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
                <th className="px-6 py-4">Nome do Produto</th>
                <th className="px-6 py-4">Preço</th>
                <th className="px-6 py-4">Bling ID</th>
                <th className="px-6 py-4">Último Sincronismo</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm font-medium">
              {catalogPagedProducts.length === 0 && !isFetching ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-500 font-mono">
                    Nenhum produto encontrado no catálogo
                  </td>
                </tr>
              ) : (
                <>
                  {catalogPagedProducts.map((prod: any) => (
                    <tr key={prod.id} className={`hover:bg-white/2 transition-all ${!prod.is_active ? "opacity-60 bg-red-950/5" : ""}`}>
                      <td className="px-6 py-4 font-mono text-xs text-primary font-semibold">{prod.sku}</td>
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
                        <button
                          onClick={() => {
                            setEditingProduct(prod);
                            setEditName(prod.name);
                            setEditSku(prod.sku);
                            setEditPrice((prod.price / 100).toFixed(2).replace(".", ","));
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
                      <td colSpan={7} className="px-6 py-4 text-center text-slate-400 font-mono text-xs">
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
  } = React.useContext(AppContext);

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
                  {[
                    { id: "bling_m1", sku: "MOCK001", name: "Guaraná Antarctica 350ml" },
                    { id: "bling_m2", sku: "MOCK002", name: "Batata Chips Ruffles 100g" },
                    { id: "bling_m3", sku: "MOCK003", name: "Chocolate Barra Lacta 90g" },
                    { id: "bling_m4", sku: "FUSO-ALICATE", name: "Alicate Universal Profissional Fuso" },
                    { id: "bling_m5", sku: "FUSO-CHAVE", name: "Chave Ajustável Fuso Chrome Vanadium" },
                    { id: "bling_m6", sku: "FUSO-TRENA", name: "Trena Métrica Emborrachada 5m" },
                  ].find(b => b.id === selectedBlingProdId)?.name}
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
              {[
                { id: "bling_m1", sku: "MOCK001", name: "Guaraná Antarctica 350ml" },
                { id: "bling_m2", sku: "MOCK002", name: "Batata Chips Ruffles 100g" },
                { id: "bling_m3", sku: "MOCK003", name: "Chocolate Barra Lacta 90g" },
                { id: "bling_m4", sku: "FUSO-ALICATE", name: "Alicate Universal Profissional Fuso" },
                { id: "bling_m5", sku: "FUSO-CHAVE", name: "Chave Ajustável Fuso Chrome Vanadium" },
                { id: "bling_m6", sku: "FUSO-TRENA", name: "Trena Métrica Emborrachada 5m" },
              ].filter(bp => !catalogProducts.some((lp: any) => lp.bling_id === bp.id)).length} itens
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
                {[
                  { id: "bling_m1", sku: "MOCK001", name: "Guaraná Antarctica 350ml" },
                  { id: "bling_m2", sku: "MOCK002", name: "Batata Chips Ruffles 100g" },
                  { id: "bling_m3", sku: "MOCK003", name: "Chocolate Barra Lacta 90g" },
                  { id: "bling_m4", sku: "FUSO-ALICATE", name: "Alicate Universal Profissional Fuso" },
                  { id: "bling_m5", sku: "FUSO-CHAVE", name: "Chave Ajustável Fuso Chrome Vanadium" },
                  { id: "bling_m6", sku: "FUSO-TRENA", name: "Trena Métrica Emborrachada 5m" },
                ].filter(bp => !catalogProducts.some((lp: any) => lp.bling_id === bp.id)).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-500 font-mono">
                      Todos os produtos do ERP vinculados
                    </td>
                  </tr>
                ) : (
                  [
                    { id: "bling_m1", sku: "MOCK001", name: "Guaraná Antarctica 350ml" },
                    { id: "bling_m2", sku: "MOCK002", name: "Batata Chips Ruffles 100g" },
                    { id: "bling_m3", sku: "MOCK003", name: "Chocolate Barra Lacta 90g" },
                    { id: "bling_m4", sku: "FUSO-ALICATE", name: "Alicate Universal Profissional Fuso" },
                    { id: "bling_m5", sku: "FUSO-CHAVE", name: "Chave Ajustável Fuso Chrome Vanadium" },
                    { id: "bling_m6", sku: "FUSO-TRENA", name: "Trena Métrica Emborrachada 5m" },
                  ]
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

function DashboardView() {
  const {
    dashboardSummary,
    hourlyAnalytics,
    topProducts,
    formatCurrency,
  } = React.useContext(AppContext);

  return (
    /* Dashboard analytics panel */
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6">
      
      {/* Top Grid: Metric Cards */}
      <div className="grid grid-cols-4 gap-6 shrink-0">
        
        {/* Card 1: Today's Revenue */}
        <div className="glass-panel p-5 rounded-2xl border border-white/5 space-y-2 relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Receita do Dia</p>
              <h3 className="text-2xl font-black tracking-tight text-white mt-1.5 font-mono">
                {formatCurrency(dashboardSummary?.today_revenue ?? 0)}
              </h3>
            </div>
            <div className="p-3 bg-primary/10 rounded-xl border border-primary/20 text-primary">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>
          <div className="text-[9px] text-slate-500 font-mono tracking-wider uppercase">
            Faturamento bruto de hoje
          </div>
        </div>

        {/* Card 2: Transactions & AOV */}
        <div className="glass-panel p-5 rounded-2xl border border-white/5 space-y-2 relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Transações & Ticket Médio</p>
              <h3 className="text-2xl font-black tracking-tight text-white mt-1.5 font-mono">
                {dashboardSummary?.today_transactions ?? 0} <span className="text-xs font-sans text-slate-400 font-semibold">vendas</span>
              </h3>
            </div>
            <div className="p-3 bg-primary/10 rounded-xl border border-primary/20 text-primary">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-300 font-medium">
            Ticket Médio: <span className="font-bold font-mono text-primary">{formatCurrency(dashboardSummary?.today_aov ?? 0)}</span>
          </div>
        </div>

        {/* Card 3: System Sync Health */}
        <div className="glass-panel p-5 rounded-2xl border border-white/5 space-y-2 relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Sync Fila ERP</p>
              <h3 className={`text-2xl font-black tracking-tight mt-1.5 font-mono ${
                (dashboardSummary?.pending_syncs ?? 0) > 0 || (dashboardSummary?.failed_syncs ?? 0) > 0
                  ? "text-orange-500"
                  : "text-emerald-400"
              }`}>
                {dashboardSummary?.pending_syncs ?? 0} P / {dashboardSummary?.failed_syncs ?? 0} F
              </h3>
            </div>
            <div className={`p-3 rounded-xl border ${
              (dashboardSummary?.pending_syncs ?? 0) > 0 || (dashboardSummary?.failed_syncs ?? 0) > 0
                ? "bg-orange-500/10 border-orange-500/20 text-orange-400"
                : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
            }`}>
              <RefreshCw className={`w-5 h-5 ${(dashboardSummary?.pending_syncs ?? 0) > 0 ? "animate-spin" : ""}`} />
            </div>
          </div>
          <div className="text-xs font-semibold">
            {((dashboardSummary?.pending_syncs ?? 0) === 0 && (dashboardSummary?.failed_syncs ?? 0) === 0) ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> 100% Sincronizado
              </span>
            ) : (
              <span className="text-orange-400">Ações pendentes de envio</span>
            )}
          </div>
        </div>

        {/* Card 4: Catalog Sales Ratio */}
        <div className="glass-panel p-5 rounded-2xl border border-white/5 space-y-2 relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Vendas Avulsas</p>
              <h3 className="text-2xl font-black tracking-tight text-white mt-1.5 font-mono">
                {((dashboardSummary?.unregistered_ratio ?? 0) * 100).toFixed(1)}%
              </h3>
            </div>
            <div className="p-3 bg-primary/10 rounded-xl border border-primary/20 text-primary">
              <Barcode className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-400">
            Relação de itens avulsos s/ cadastro.
          </div>
        </div>

      </div>

      {/* Bottom Section: Chart and Top Products */}
      <div className="flex-1 flex gap-6 min-h-0">
        
        {/* Left Side: Hourly chart timeline */}
        <div className="flex-1 glass-panel rounded-2xl border border-white/5 p-5 flex flex-col min-h-0">
          <div className="mb-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Distribuição Horária de Vendas</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Histórico de faturamento bruto e transações hoje</p>
          </div>
          
          <div className="flex-1 min-h-0 w-full font-mono text-xs">
            {hourlyAnalytics.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-500">
                Nenhuma venda registrada hoje ainda
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={hourlyAnalytics}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#fd8b00" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#fd8b00" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.03)" vertical={false} />
                  <XAxis 
                    dataKey="hour" 
                    stroke="rgba(255, 255, 255, 0.3)" 
                    tickLine={false}
                    tickFormatter={(h) => `${h}:00`}
                  />
                  <YAxis 
                    stroke="rgba(255, 255, 255, 0.3)" 
                    tickLine={false}
                    tickFormatter={(val) => `R$${val / 100}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#2d2d2d",
                      borderColor: "rgba(255,255,255,0.08)",
                      borderRadius: "8px",
                      color: "#fff",
                      fontFamily: "monospace"
                    }}
                    formatter={(value: any, name: any) => {
                      if (name === "revenue") {
                        return [formatCurrency(value), "Receita"];
                      }
                      return [value, "Transações"];
                    }}
                    labelFormatter={(label) => `Horário: ${label}:00`}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="revenue" 
                    stroke="#fd8b00" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorRevenue)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Right Side: Top selling Products */}
        <div className="w-[380px] glass-panel rounded-2xl border border-white/5 p-5 flex flex-col min-h-0">
          <div className="mb-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Produtos Mais Vendidos</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Top 5 itens ordenados por quantidade hoje</p>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 min-h-0 pr-1">
            {topProducts.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
                Nenhum item vendido hoje
              </div>
            ) : (
              topProducts.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 bg-white/2 border border-white/5 rounded-xl"
                >
                  <div className="min-w-0 pr-3">
                    <h4 className="font-semibold text-xs text-slate-200 truncate">{item.name}</h4>
                    <span className={`inline-block text-[9px] font-semibold font-mono uppercase tracking-wider mt-1 px-1.5 py-0.5 rounded border ${
                      item.is_unregistered 
                        ? "bg-amber-500/10 border-amber-500/25 text-amber-400" 
                        : "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
                    }`}>
                      {item.is_unregistered ? "Avulso" : "Catálogo"}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-bold font-mono text-sm text-primary">{item.quantity}</span>
                    <p className="text-[9px] text-slate-500 font-mono">UNIDADES</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

    </div>
  );
}

function SettingsView() {
  const {
    isBlingEnabled,
    toggleBlingEnabledMutation,
    configBlingClientId,
    setConfigBlingClientId,
    configBlingClientSecret,
    setConfigBlingClientSecret,
    configBlingRedirectUri,
    setConfigBlingRedirectUri,
    configBlingAuthCode,
    setConfigBlingAuthCode,
    isBlingIntegrated,
    saveAllSettingsMutation,
    configPixKey,
    setConfigPixKey,
    configPixName,
    setConfigPixName,
    configPixCity,
    setConfigPixCity,
  } = React.useContext(AppContext);

  return (
    /* Configurações Tab View */
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6 animate-in fade-in duration-255">
      <div className="glass-panel rounded-2xl p-6 border border-white/5">
        <h2 className="text-lg font-bold text-slate-200">Configurações Gerais do Sistema</h2>
        <p className="text-xs text-slate-400 mt-1">
          Configure os parâmetros de funcionamento do ponto de venda e as chaves de integração ERP.
        </p>
      </div>

      <div className="flex-1 grid grid-cols-12 gap-6 min-h-0">
        
        {/* Left Panel: Integration settings form */}
        <div className="col-span-8 glass-panel rounded-2xl border border-white/5 p-6 flex flex-col space-y-6 overflow-y-auto">
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-primary uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-primary" />
              Parâmetros do Bling ERP
            </h3>

            {/* Integration Toggle Switch */}
            <div className="bg-white/2 border border-white/5 rounded-xl p-4 flex items-center justify-between">
              <div>
                <h4 className="font-semibold text-slate-200 text-sm">Status da Sincronização</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ativa ou desativa completamente o envio de vendas e a atualização de catálogo com o Bling ERP.
                </p>
              </div>
              <div className="flex items-center gap-3">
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
            </div>

            {/* Config Fields */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveAllSettingsMutation.mutate({
                  clientId: configBlingClientId.trim(),
                  clientSecret: configBlingClientSecret.trim(),
                  redirectUri: configBlingRedirectUri.trim(),
                  authCode: configBlingAuthCode.trim(),
                  pixKey: configPixKey.trim(),
                  pixName: configPixName.trim(),
                  pixCity: configPixCity.trim(),
                });
              }}
              className="space-y-4"
            >
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Monitor className="w-4.5 h-4.5 text-primary" />
                  Credenciais da API (Bling v3)
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Client ID</label>
                    <input
                      type="text"
                      required
                      value={configBlingClientId}
                      onChange={(e) => setConfigBlingClientId(e.target.value)}
                      placeholder="Identificador do aplicativo Bling"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Client Secret</label>
                    <input
                      type="password"
                      required
                      value={configBlingClientSecret}
                      onChange={(e) => setConfigBlingClientSecret(e.target.value)}
                      placeholder="Chave secreta do aplicativo Bling"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">URI de Redirecionamento (Callback)</label>
                  <input
                    type="text"
                    required
                    value={configBlingRedirectUri}
                    onChange={(e) => setConfigBlingRedirectUri(e.target.value)}
                    placeholder="Ex: pdv://oauth-callback ou http://localhost"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
              </div>

              {/* OAuth flow actions */}
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4.5 h-4.5 text-primary" />
                  Fluxo de Autorização Integrada
                </h4>
                
                <div className="flex gap-3 items-end">
                  <div className="flex-1 space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-semibold">1. Link para autorizar (Etapa Externa)</span>
                    <button
                      type="button"
                      disabled={!configBlingClientId.trim()}
                      onClick={() => {
                        const deepLinkUrl = "pdv://oauth-callback";
                        const url = `https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=${configBlingClientId.trim()}&state=${encodeURIComponent(deepLinkUrl)}`;
                        openUrl(url).catch(err => console.error("Falha ao abrir navegador:", err));
                      }}
                      className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-lg text-xs font-bold border border-white/10 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      🔗 Abrir Link de Consentimento no Bling
                    </button>
                  </div>
                </div>
                <p className="text-[9px] text-slate-500 leading-relaxed font-sans">
                  Acesse o link acima, autorize o aplicativo, copie o código gerado na URL de redirecionamento (o parâmetro `?code=`) e cole-o no campo abaixo.
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">2. Código de Autorização (Uso único)</label>
                  <input
                    type="text"
                    value={configBlingAuthCode}
                    onChange={(e) => setConfigBlingAuthCode(e.target.value)}
                    placeholder="Insira o Código retornado na URL de redirecionamento"
                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
              </div>

              <p className="text-[10px] text-slate-500 leading-relaxed">
                {!configBlingClientId.trim() || !configBlingClientSecret.trim() ? (
                  <span className="text-amber-400 font-medium">⚠️ Configuração incompleta: Insira o Client ID e Client Secret para iniciar a integração com o Bling.</span>
                ) : isBlingIntegrated ? (
                  <span className="text-emerald-400 font-medium">✅ Integrado: Conexão ativa estabelecida com o Bling ERP v3.</span>
                ) : (
                  <span className="text-amber-500 font-medium">⚠️ Ação Necessária: Credenciais salvas, mas é preciso colar um novo código de autorização e salvar para gerar os tokens de acesso.</span>
                )}
              </p>

              {/* PIX Config Box */}
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Coins className="w-4.5 h-4.5 text-primary" />
                  Geração de QR Code PIX
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5 col-span-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Chave PIX</label>
                    <input
                      type="text"
                      required
                      value={configPixKey}
                      onChange={(e) => setConfigPixKey(e.target.value)}
                      placeholder="CPF, CNPJ, Email ou Chave PIX"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1.5 col-span-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Nome Beneficiário</label>
                    <input
                      type="text"
                      required
                      value={configPixName}
                      onChange={(e) => setConfigPixName(e.target.value.slice(0, 25))}
                      placeholder="Nome para o QR Code (Max 25)"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs"
                    />
                  </div>
                  <div className="space-y-1.5 col-span-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Cidade Beneficiário</label>
                    <input
                      type="text"
                      required
                      value={configPixCity}
                      onChange={(e) => setConfigPixCity(e.target.value.slice(0, 15))}
                      placeholder="Cidade para o QR Code (Max 15)"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs"
                    />
                  </div>
                </div>
                <p className="text-[9px] text-slate-500 leading-relaxed font-sans">
                  ℹ️ Estes parâmetros são codificados de forma compatível com a especificação oficial do Banco Central do Brasil para geração de QR Codes estáticos em transferências do PIX.
                </p>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saveAllSettingsMutation.isPending}
                  className="px-5 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-xl text-xs font-bold shadow-md shadow-black/30 transition-all cursor-pointer disabled:opacity-50"
                >
                  {saveAllSettingsMutation.isPending ? "Salvando..." : "Salvar Configurações"}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right Panel: System info */}
        <div className="col-span-4 glass-panel rounded-2xl border border-white/5 p-6 flex flex-col space-y-4 overflow-y-auto font-mono text-xs">
          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider font-sans">Info do Sistema</h3>
          
          <div className="space-y-3 divide-y divide-white/5">
            <div className="pt-2 flex justify-between">
              <span className="text-slate-500">Banco de Dados</span>
              <span className="text-slate-300">SQLite (Local-first)</span>
            </div>
            <div className="pt-3 flex justify-between">
              <span className="text-slate-500">Busca Textual</span>
              <span className="text-slate-300">FTS5 Engine</span>
            </div>
            <div className="pt-3 flex justify-between">
              <span className="text-slate-500">Modo WAL</span>
              <span className="text-emerald-400 font-bold">Ativado</span>
            </div>
            <div className="pt-3 flex justify-between">
              <span className="text-slate-500">Frontend UI</span>
              <span className="text-slate-300">React 19 + Vite</span>
            </div>
            <div className="pt-3 flex justify-between">
              <span className="text-slate-500">Tauri Host</span>
              <span className="text-slate-300">Rust (v2)</span>
            </div>
            <div className="pt-3 flex justify-between">
              <span className="text-slate-500">Estado Conexão</span>
              {!isBlingEnabled ? (
                <span className="text-red-400 font-bold">OFF (Desativada)</span>
              ) : isBlingIntegrated ? (
                <span className="text-emerald-400 font-bold">Bling Online</span>
              ) : (
                <span className="text-amber-400 font-bold">Não Configurado</span>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}

function RootLayout() {
  const queryClient = useQueryClient();

  // POS Right Panel Tab ("cart" or "history")
  const [posRightTab, setPosRightTab] = useState<"cart" | "history">("cart");

  // Payment Selection Modal States
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<"dinheiro" | "pix" | "credito" | "debito">("dinheiro");
  const [cashAmountReceived, setCashAmountReceived] = useState("");

  // Expanded Sales mapping for collapsible history list
  const [expandedSales, setExpandedSales] = useState<Record<string, boolean>>({});

  // Credit Card Installments selection (1x, 2x, 3x)
  const [creditCardInstallments, setCreditCardInstallments] = useState<1 | 2 | 3>(1);

  // PIX Settings States
  const [configPixKey, setConfigPixKey] = useState("");
  const [configPixName, setConfigPixName] = useState("FUSO FERRAMENTAS");
  const [configPixCity, setConfigPixCity] = useState("CURITIBA");

  const [configBlingClientId, setConfigBlingClientId] = useState("");
  const [configBlingClientSecret, setConfigBlingClientSecret] = useState("");
  const [configBlingRedirectUri, setConfigBlingRedirectUri] = useState("http://localhost");
  const [configBlingAuthCode, setConfigBlingAuthCode] = useState("");

  // Catalog Table State
  const [catalogSearch, setCatalogSearch] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  // Edit Form States
  const [editName, setEditName] = useState("");
  const [editSku, setEditSku] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editBlingId, setEditBlingId] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);

  // Split view selection in Bling ERP Matrix tab
  const [selectedLocalProdId, setSelectedLocalProdId] = useState<string | null>(null);
  const [selectedBlingProdId, setSelectedBlingProdId] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phoneQrCanvasRef = useRef<HTMLCanvasElement>(null);
  const [currentPixPayload, setCurrentPixPayload] = useState("");
  const [copiedPix, setCopiedPix] = useState(false);
  const [showPhoneQr, setShowPhoneQr] = useState(false);
  
  // Cart state
  const [cart, setCart] = useState<Array<{
    product: Product | null;
    customName?: string;
    quantity: number;
    price: number; // in cents
  }>>([]);

  // Newly registered products to prepend locally for zero latency
  const [localRegisteredProducts, setLocalRegisteredProducts] = useState<Product[]>([]);
  
  // Dialog / Modal States
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showSyncSummaryModal, setShowSyncSummaryModal] = useState(false);
  const [syncSummary, setSyncSummary] = useState<any>(null);
  const [syncSummaryType, setSyncSummaryType] = useState<"products" | "sales" | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorModalTitle, setErrorModalTitle] = useState("");
  const [errorModalContent, setErrorModalContent] = useState("");

  // Quick Register Form fields
  const [regName, setRegName] = useState("");
  const [regSku, setRegSku] = useState("");
  const [regPrice, setRegPrice] = useState("");

  // Custom Item Form states (Frictionless Entry)
  const [showCustomItemRow, setShowCustomItemRow] = useState(false);
  const [customName, setCustomName] = useState("Produto Avulso");
  const [customPrice, setCustomPrice] = useState("");
  const [customQty, setCustomQty] = useState(1);
  const customNameRef = useRef<HTMLInputElement>(null);

  // Toasts
  const [toasts, setToasts] = useState<Toast[]>([]);
  const showToast = (message: string, type: "success" | "error" | "info" = "success", detail?: string) => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts((prev) => [...prev, { id, message, type, detail }]);
    const duration = detail ? 10000 : 4000;
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  };

  // Keyboard navigation for search results
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Router path
  const routerState = useRouterState();
  const path = routerState.location.pathname;

  // Query products from Tauri FTS
  const { data: remoteProducts = [] } = useQuery({
    queryKey: ["products", searchQuery],
    queryFn: () => searchProducts(searchQuery),
    staleTime: 500, // Debounce cache
  });

  // Query products from Catalog
  const { data: catalogProducts = [] } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: fetchCatalogTable,
    staleTime: 5000,
  });

  // Debounce state for Catalog Search
  const [debouncedCatalogSearch, setDebouncedCatalogSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCatalogSearch(catalogSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [catalogSearch]);

  // Query products from Catalog (Paged with Infinite Scroll)
  const PAGE_LIMIT = 50;
  const {
    data: catalogPagedData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
  } = useInfiniteQuery({
    queryKey: ["catalog-products-paged", debouncedCatalogSearch],
    queryFn: ({ pageParam = 0 }) => fetchCatalogPage(PAGE_LIMIT, pageParam as number, debouncedCatalogSearch),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.length < PAGE_LIMIT ? undefined : allPages.length * PAGE_LIMIT;
    },
    staleTime: 5000,
    enabled: path === "/catalog",
  });

  const catalogPagedProducts = useMemo(() => {
    return catalogPagedData?.pages.flat() || [];
  }, [catalogPagedData]);

  // Query Bling integration status
  const { data: isBlingIntegrated = false } = useQuery({
    queryKey: ["bling-integration-status"],
    queryFn: checkBlingIntegration,
  });

  // Query today's sales history
  const { data: todaysSales = [] } = useQuery({
    queryKey: ["todays-sales"],
    queryFn: getTodaysSales,
    staleTime: 5000,
  });

  // Query Bling integration enabled setting
  const { data: isBlingEnabled = true } = useQuery({
    queryKey: ["bling-integration-enabled"],
    queryFn: getIntegrationEnabled,
  });

  // Toggle integration enabled mutation
  const toggleBlingEnabledMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      await setIntegrationEnabled(enabled);
    },
    onSuccess: (_, enabled) => {
      showToast(enabled ? "Integração Bling ativada." : "Integração Bling desativada (OFF).");
      queryClient.invalidateQueries({ queryKey: ["bling-integration-enabled"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao alterar configuração da integração", "error");
    }
  });

  // Query Bling Client ID setting
  const { data: dbBlingClientId = "" } = useQuery({
    queryKey: ["bling-client-id-setting"],
    queryFn: () => getSetting("bling_client_id"),
  });

  // Query Bling Client Secret setting
  const { data: dbBlingClientSecret = "" } = useQuery({
    queryKey: ["bling-client-secret-setting"],
    queryFn: () => getSetting("bling_client_secret"),
  });

  // Query Bling Redirect URI setting
  const { data: dbBlingRedirectUri = "http://localhost" } = useQuery({
    queryKey: ["bling-redirect-uri-setting"],
    queryFn: () => getSetting("bling_redirect_uri"),
  });

  // Query PIX settings
  const { data: dbPixKey = "" } = useQuery({
    queryKey: ["pix-key-setting"],
    queryFn: () => getSetting("pix_key"),
  });

  const { data: dbPixName = "" } = useQuery({
    queryKey: ["pix-name-setting"],
    queryFn: () => getSetting("pix_merchant_name"),
  });

  const { data: dbPixCity = "" } = useQuery({
    queryKey: ["pix-city-setting"],
    queryFn: () => getSetting("pix_merchant_city"),
  });

  // Mutation for saving ALL Settings (Bling + PIX)
  const saveAllSettingsMutation = useMutation({
    mutationFn: async (payload: {
      clientId: string;
      clientSecret: string;
      redirectUri: string;
      authCode: string;
      pixKey: string;
      pixName: string;
      pixCity: string;
    }) => {
      await setSetting("bling_client_id", payload.clientId);
      await setSetting("bling_client_secret", payload.clientSecret);
      await setSetting("bling_redirect_uri", payload.redirectUri);
      
      if (payload.authCode.trim().length > 0) {
        await exchangeBlingCode(payload.authCode.trim());
      }
      
      await setSetting("pix_key", payload.pixKey);
      await setSetting("pix_merchant_name", payload.pixName);
      await setSetting("pix_merchant_city", payload.pixCity);
    },
    onSuccess: () => {
      showToast("Configurações salvas com sucesso!");
      setConfigBlingAuthCode("");
      queryClient.invalidateQueries({ queryKey: ["bling-client-id-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-client-secret-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-redirect-uri-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-integration-status"] });
      queryClient.invalidateQueries({ queryKey: ["pix-key-setting"] });
      queryClient.invalidateQueries({ queryKey: ["pix-name-setting"] });
      queryClient.invalidateQueries({ queryKey: ["pix-city-setting"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Falha ao salvar configurações", "error");
    }
  });

  // Sync settings database values to local view states
  useEffect(() => {
    if (dbBlingClientId) {
      setConfigBlingClientId(dbBlingClientId);
    }
  }, [dbBlingClientId]);

  useEffect(() => {
    if (dbBlingClientSecret) {
      setConfigBlingClientSecret(dbBlingClientSecret);
    }
  }, [dbBlingClientSecret]);

  useEffect(() => {
    if (dbBlingRedirectUri) {
      setConfigBlingRedirectUri(dbBlingRedirectUri);
    }
  }, [dbBlingRedirectUri]);

  useEffect(() => {
    if (dbPixKey) {
      setConfigPixKey(dbPixKey);
    }
  }, [dbPixKey]);

  useEffect(() => {
    if (dbPixName) {
      setConfigPixName(dbPixName);
    }
  }, [dbPixName]);

  useEffect(() => {
    if (dbPixCity) {
      setConfigPixCity(dbPixCity);
    }
  }, [dbPixCity]);

  // Toggle Status Mutation
  const toggleStatusMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      await toggleProductStatus(id, isActive);
    },
    onSuccess: () => {
      showToast("Status do produto atualizado.");
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao atualizar status", "error");
    }
  });

  // Update Product Mutation
  const updateProductMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      sku: string;
      name: string;
      price: number;
      bling_id: string | null;
      is_active: boolean;
    }) => {
      await updateProduct(payload);
    },
    onSuccess: () => {
      showToast("Produto atualizado com sucesso.");
      setEditingProduct(null);
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao atualizar produto", "error");
    }
  });

  // Link Bling ID Mutation
  const linkBlingIdMutation = useMutation({
    mutationFn: async ({ productId, blingId }: { productId: string; blingId: string }) => {
      await linkBlingId(productId, blingId);
    },
    onSuccess: () => {
      showToast("Vínculo efetuado com sucesso!");
      setSelectedLocalProdId(null);
      setSelectedBlingProdId(null);
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao efetuar vínculo", "error");
    }
  });

  // Background catalog pull listener
  useEffect(() => {
    let unlistenFn: (() => void) | undefined;
    
    listen("bling-sync-progress", (event: any) => {
      const payload = event.payload as { status: string; progress: number; message: string };
      if (payload.status === "started") {
        showToast(payload.message, "info");
      } else if (payload.status === "processing") {
        showToast(payload.message, "info");
      } else if (payload.status === "completed") {
        showToast(payload.message, "success");
        queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
        queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
        queryClient.invalidateQueries({ queryKey: ["products"] });
      } else if (payload.status === "failed") {
        showToast(payload.message, "error");
      }
    }).then((fn) => {
      unlistenFn = fn;
    });

    return () => {
      if (unlistenFn) {
        unlistenFn();
      }
    };
  }, [queryClient]);

  // Keep latest settings in a Ref to prevent re-subscribing the deep link listener on keystrokes
  const latestSettingsRef = useRef({
    clientId: configBlingClientId,
    clientSecret: configBlingClientSecret,
    redirectUri: configBlingRedirectUri,
    pixKey: configPixKey,
    pixName: configPixName,
    pixCity: configPixCity,
  });

  useEffect(() => {
    latestSettingsRef.current = {
      clientId: configBlingClientId,
      clientSecret: configBlingClientSecret,
      redirectUri: configBlingRedirectUri,
      pixKey: configPixKey,
      pixName: configPixName,
      pixCity: configPixCity,
    };
  }, [
    configBlingClientId,
    configBlingClientSecret,
    configBlingRedirectUri,
    configPixKey,
    configPixName,
    configPixCity,
  ]);

  // Deep link listener for automatic Bling authorization callback
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    const handleDeepLinks = (urls: string[]) => {
      for (const urlStr of urls) {
        try {
          const urlObj = new URL(urlStr);
          if (urlObj.protocol === "pdv:" && urlObj.host === "oauth-callback") {
            const code = urlObj.searchParams.get("code");
            if (code) {
              showToast("Código de autorização recebido!", "success");
              setConfigBlingAuthCode(code);
              router.navigate({ to: '/settings' });
              
              // Automatically trigger settings save and token exchange
              saveAllSettingsMutation.mutate({
                clientId: latestSettingsRef.current.clientId,
                clientSecret: latestSettingsRef.current.clientSecret,
                redirectUri: latestSettingsRef.current.redirectUri,
                authCode: code,
                pixKey: latestSettingsRef.current.pixKey,
                pixName: latestSettingsRef.current.pixName,
                pixCity: latestSettingsRef.current.pixCity,
              });
            }
          }
        } catch (err) {
          console.error("Erro ao processar URL do deep link:", err);
        }
      }
    };

    onOpenUrl((urls: string[]) => {
      handleDeepLinks(urls);
    }).then((unsub: () => void) => {
      unsubscribe = unsub;
    }).catch((err: any) => {
      console.error("Erro ao registrar listener de deep link:", err);
    });

    getCurrent().then((urls: string[] | null) => {
      if (urls && urls.length > 0) {
        handleDeepLinks(urls);
      }
    }).catch((err: any) => {
      console.error("Erro ao obter deep link de inicialização:", err);
    });

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [saveAllSettingsMutation]);

  // Analytics Queries
  const { data: dashboardSummary } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: getDashboardSummary,
    staleTime: 10000,
    enabled: path === "/dashboard",
  });

  const { data: hourlyAnalytics = [] } = useQuery({
    queryKey: ["hourly-analytics"],
    queryFn: getHourlyAnalytics,
    staleTime: 10000,
    enabled: path === "/dashboard",
  });

  const { data: topProducts = [] } = useQuery({
    queryKey: ["top-products"],
    queryFn: getTopProducts,
    staleTime: 10000,
    enabled: path === "/dashboard",
  });

  // Merge database search results with newly registered products matching query
  const products = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) {
      return [...localRegisteredProducts, ...remoteProducts];
    }
    const filteredLocal = localRegisteredProducts.filter(
      (p) => p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query)
    );
    const remoteFiltered = remoteProducts.filter(
      (rp) => !filteredLocal.some((lp) => lp.sku === rp.sku)
    );
    return [...filteredLocal, ...remoteFiltered];
  }, [remoteProducts, localRegisteredProducts, searchQuery]);

  // Virtualization Setup
  const parentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: products.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 72,
    overscan: 10,
  });

  // Calculate cart aggregates
  const cartTotals = useMemo(() => {
    const totalAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    return { totalAmount, totalItems };
  }, [cart]);

  // Auto-focus search on boot
  useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, []);

  // Generate and draw PIX QR Code when PIX option is selected in the payment modal
  useEffect(() => {
    if (selectedPaymentMethod === "pix" && showPaymentModal) {
      const pixKey = dbPixKey || "123455678909";
      const pixName = dbPixName || "FUSO FERRAMENTAS";
      const pixCity = dbPixCity || "CURITIBA";
      const payload = generatePixPayload(pixKey, pixName, pixCity, cartTotals.totalAmount);
      setCurrentPixPayload(payload);
      
      if (canvasRef.current) {
        QRCode.toCanvas(
          canvasRef.current,
          payload,
          {
            width: 180,
            margin: 1,
            color: {
              dark: "#000000",
              light: "#ffffff",
            },
          },
          (error) => {
            if (error) console.error("Error generating PIX QR Code:", error);
          }
        );
      }
    } else {
      setCurrentPixPayload("");
      setShowPhoneQr(false);
    }
  }, [
    selectedPaymentMethod,
    showPaymentModal,
    dbPixKey,
    dbPixName,
    dbPixCity,
    cartTotals.totalAmount
  ]);

  // Generate and draw Phone Sharing QR Code when showPhoneQr is true and phoneQrCanvasRef is available
  useEffect(() => {
    if (showPhoneQr && currentPixPayload && phoneQrCanvasRef.current) {
      const shareUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(currentPixPayload)}`;
      QRCode.toCanvas(
        phoneQrCanvasRef.current,
        shareUrl,
        {
          width: 180,
          margin: 1,
          color: {
            dark: "#000000",
            light: "#ffffff",
          },
        },
        (error) => {
          if (error) console.error("Error generating Phone Share QR Code:", error);
        }
      );
    }
  }, [showPhoneQr, currentPixPayload]);

  // Keyboard Event Handlers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") {
        e.preventDefault();
        setShowRegisterModal(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setShowCustomItemRow((prev) => !prev);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        handleSyncProducts();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSyncSales();
      }
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") || (e.altKey && e.key.toLowerCase() === "f")) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowCustomItemRow(false);
      }
      if (e.key === "F12") {
        e.preventDefault();
        if (cart.length > 0) {
          setShowPaymentModal(true);
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (showPaymentModal) {
          const canConfirm = !(selectedPaymentMethod === "dinheiro" &&
                               cashAmountReceived.trim() !== "" &&
                               (parseFloat(cashAmountReceived.replace(",", ".")) * 100) < cartTotals.totalAmount);
          if (canConfirm) {
            const pMethod = selectedPaymentMethod === "credito" 
              ? `credito_${creditCardInstallments}x` 
              : selectedPaymentMethod;
            checkoutMutation.mutate(pMethod);
          }
        } else if (path === "/" && cart.length > 0) {
          setShowPaymentModal(true);
        }
      }
      if (e.key === "Escape") {
        setShowRegisterModal(false);
        setShowSyncSummaryModal(false);
        setShowCustomItemRow(false);
        setShowPaymentModal(false);
      }

      if (showPaymentModal) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setSelectedPaymentMethod((prev) => {
            if (prev === "dinheiro") return "pix";
            if (prev === "credito") return "debito";
            return prev;
          });
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          setSelectedPaymentMethod((prev) => {
            if (prev === "pix") return "dinheiro";
            if (prev === "debito") return "credito";
            return prev;
          });
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedPaymentMethod((prev) => {
            if (prev === "dinheiro") return "credito";
            if (prev === "pix") return "debito";
            return prev;
          });
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedPaymentMethod((prev) => {
            if (prev === "credito") return "dinheiro";
            if (prev === "debito") return "pix";
            return prev;
          });
        }
      }

      if (document.activeElement === searchInputRef.current && products.length > 0 && !showPaymentModal) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIndex((prev) => Math.min(products.length - 1, prev + 1));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIndex((prev) => Math.max(0, prev - 1));
        } else if (e.key === "Enter") {
          e.preventDefault();
          const selectedProduct = products[selectedIndex];
          if (selectedProduct) {
            addToCart(selectedProduct);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    products,
    selectedIndex,
    cart,
    showPaymentModal,
    selectedPaymentMethod,
    cashAmountReceived,
    creditCardInstallments,
    cartTotals,
    path
  ]);

  // Scroll to selected virtual item
  useEffect(() => {
    if (products.length > 0) {
      rowVirtualizer.scrollToIndex(selectedIndex, { align: "auto" });
    }
  }, [selectedIndex]);

  // Focus custom input when bypass starts
  useEffect(() => {
    if (showCustomItemRow && customNameRef.current) {
      setTimeout(() => {
        customNameRef.current?.focus();
        customNameRef.current?.select();
      }, 50);
    }
  }, [showCustomItemRow]);

  // Reset selected index on query change
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  // Cart Operations
  const addToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product?.id === product.id);
      if (idx > -1) {
        const copy = [...prev];
        copy[idx].quantity += 1;
        return copy;
      } else {
        return [...prev, { product, quantity: 1, price: product.price }];
      }
    });
    showToast(`${product.name} adicionado.`);
  };

  const addCustomToCart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      showToast("Insira o nome do item avulso.", "error");
      return;
    }
    const parsedPrice = Math.round(parseFloat(customPrice.replace(",", ".")) * 100);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      showToast("Preço inválido.", "error");
      return;
    }

    setCart((prev) => [
      ...prev,
      {
        product: null,
        customName: customName.trim(),
        quantity: customQty,
        price: parsedPrice,
      },
    ]);

    showToast("Item avulso adicionado.");
    setShowCustomItemRow(false);
    setCustomName("Produto Avulso");
    setCustomPrice("");
    setCustomQty(1);
    searchInputRef.current?.focus();
  };

  const updateQty = (index: number, delta: number) => {
    setCart((prev) => {
      const copy = [...prev];
      const newQty = copy[index].quantity + delta;
      if (newQty <= 0) {
        copy.splice(index, 1);
      } else {
        copy[index].quantity = newQty;
      }
      return copy;
    });
  };

  const removeFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
    showToast("Item removido do carrinho.", "info");
  };

  const clearCart = () => {
    setCart([]);
    showToast("Carrinho limpo.", "info");
  };

  // Perform checkout transaction
  const checkoutMutation = useMutation({
    mutationFn: async (paymentMethod: string) => {
      const payload: SaleItemInput[] = cart.map((item) => ({
        product_id: item.product ? item.product.id : null,
        custom_name: item.product ? null : item.customName || "Produto Avulso",
        quantity: item.quantity,
        unit_price: item.price,
      }));
      await processSale(payload, paymentMethod);
    },
    onSuccess: () => {
      showToast("Venda processada com sucesso!", "success");
      setCart([]);
      setSearchQuery("");
      setShowPaymentModal(false);
      setCashAmountReceived("");
      searchInputRef.current?.focus();
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["hourly-analytics"] });
      queryClient.invalidateQueries({ queryKey: ["top-products"] });
      queryClient.invalidateQueries({ queryKey: ["todays-sales"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro no checkout", "error");
    },
  });

  // Handle Quick Register Form
  const handleRegisterProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regSku.trim()) {
      showToast("Preencha todos os campos obrigatórios.", "error");
      return;
    }
    const parsedPrice = Math.round(parseFloat(regPrice.replace(",", ".")) * 100);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      showToast("Preço inválido.", "error");
      return;
    }

    try {
      const newProduct = await quickRegisterProduct(regName, regSku, parsedPrice);
      setLocalRegisteredProducts((prev) => [newProduct, ...prev]);
      showToast(`${newProduct.name} cadastrado com sucesso.`);
      setShowRegisterModal(false);
      
      setRegName("");
      setRegSku("");
      setRegPrice("");

      addToCart(newProduct);
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
    } catch (err: any) {
      showToast(err.message || "Erro ao cadastrar produto", "error");
    }
  };

  // Trigger ERP Bling Products Synchronization
  const handleSyncProducts = async () => {
    setIsSyncing(true);
    showToast("Importando produtos do Bling ERP...", "info");
    try {
      const res = await triggerBlingProductsSync();
      setSyncSummary(res);
      setSyncSummaryType("products");
      setShowSyncSummaryModal(true);
      showToast("Produtos importados com sucesso!");
      
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
    } catch (err: any) {
      showToast("Erro ao sincronizar produtos", "error", err.message || String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  // Trigger ERP Bling Sales Synchronization
  const handleSyncSales = async () => {
    setIsSyncing(true);
    showToast("Sincronizando vendas com Bling ERP...", "info");
    try {
      const res = await triggerBlingSalesSync();
      setSyncSummary(res);
      setSyncSummaryType("sales");
      setShowSyncSummaryModal(true);
      showToast("Vendas sincronizadas com sucesso!");
      
      queryClient.invalidateQueries({ queryKey: ["todays-sales"] });
    } catch (err: any) {
      showToast("Erro ao sincronizar vendas", "error", err.message || String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  // Trigger ERP Bling Single Sale Synchronization
  const handleSyncSingleSale = async (saleId: string) => {
    setIsSyncing(true);
    showToast(`Sincronizando venda ${saleId.slice(0, 8)}...`, "info");
    try {
      const res = await triggerSingleSaleSync(saleId);
      setSyncSummary(res);
      setSyncSummaryType("sales");
      setShowSyncSummaryModal(true);
      showToast("Venda sincronizada com sucesso!");
      
      queryClient.invalidateQueries({ queryKey: ["todays-sales"] });
    } catch (err: any) {
      showToast("Erro ao sincronizar venda", "error", err.message || String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  // Helper formatter for BRL cents
  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(cents / 100);
  };

  const contextValue = {
    // states
    posRightTab,
    setPosRightTab,
    showPaymentModal,
    setShowPaymentModal,
    selectedPaymentMethod,
    setSelectedPaymentMethod,
    cashAmountReceived,
    setCashAmountReceived,
    expandedSales,
    setExpandedSales,
    creditCardInstallments,
    setCreditCardInstallments,
    configPixKey,
    setConfigPixKey,
    configPixName,
    setConfigPixName,
    configPixCity,
    setConfigPixCity,
    configBlingClientId,
    setConfigBlingClientId,
    configBlingClientSecret,
    setConfigBlingClientSecret,
    configBlingRedirectUri,
    setConfigBlingRedirectUri,
    configBlingAuthCode,
    setConfigBlingAuthCode,
    catalogSearch,
    setCatalogSearch,
    editingProduct,
    setEditingProduct,
    editName,
    setEditName,
    editSku,
    setEditSku,
    editPrice,
    setEditPrice,
    editBlingId,
    setEditBlingId,
    editIsActive,
    setEditIsActive,
    selectedLocalProdId,
    setSelectedLocalProdId,
    selectedBlingProdId,
    setSelectedBlingProdId,
    searchQuery,
    setSearchQuery,
    searchInputRef,
    canvasRef,
    cart,
    setCart,
    localRegisteredProducts,
    setLocalRegisteredProducts,
    showRegisterModal,
    setShowRegisterModal,
    showSyncSummaryModal,
    setShowSyncSummaryModal,
    syncSummary,
    setSyncSummary,
    isSyncing,
    setIsSyncing,
    regName,
    setRegName,
    regSku,
    setRegSku,
    regPrice,
    setRegPrice,
    showCustomItemRow,
    setShowCustomItemRow,
    customName,
    setCustomName,
    customPrice,
    setCustomPrice,
    customQty,
    setCustomQty,
    customNameRef,
    toasts,
    setToasts,
    showToast,
    selectedIndex,
    setSelectedIndex,

    // queries & mutations
    products,
    isLoadingProducts: false,
    saveAllSettingsMutation,
    toggleBlingEnabledMutation,
    isBlingEnabled,
    isBlingIntegrated,
    catalogPagedProducts,
    isLoadingCatalog: isFetching,
    catalogProducts,
    catalogPage: 0,
    setCatalogPage: () => {},
    toggleStatusMutation,
    updateProductMutation,
    linkBlingIdMutation,
    todaysSales,
    dashboardSummary,
    hourlyAnalytics,
    topProducts,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    fetchNextPage,
    
    // helpers
    addToCart,
    addCustomToCart,
    updateQty,
    removeFromCart,
    clearCart,
    handleRegisterProduct,
    handleSyncProducts,
    handleSyncSales,
    handleSyncSingleSale,
    formatCurrency,
    parentRef,
    rowVirtualizer,
    triggerBlingCatalogPull,
    cartTotals,
    checkoutMutation,
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="flex h-screen w-screen bg-[#0e0f0f] text-slate-100 font-sans select-none overflow-hidden relative">
        {/* Background Decorative Gradients */}
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#fd8b00]/5 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-amber-900/5 rounded-full blur-[120px] pointer-events-none" />

        {/* Sidebar Nav */}
        <Sidebar />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          <Header />
          <main className="flex-1 flex overflow-hidden relative z-10 min-h-0">
            <Outlet />
          </main>
        </div>

        {/* QUICK REGISTER PRODUCT DIALOG/MODAL */}
        {showRegisterModal && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
            <div className="glass-panel w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <PackagePlus className="w-5 h-5 text-primary animate-bounce-once" />
                  Cadastro Rápido de Produto
                </h3>
                <button
                  onClick={() => setShowRegisterModal(false)}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleRegisterProduct} className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Nome Comercial</label>
                  <input
                    required
                    type="text"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="EX: Chave Fenda 1/4x6 Vanadium"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SKU (Código Interno)</label>
                    <input
                      required
                      type="text"
                      value={regSku}
                      onChange={(e) => setRegSku(e.target.value)}
                      placeholder="EX: CAD12345"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Preço (R$)</label>
                    <input
                      required
                      type="text"
                      value={regPrice}
                      onChange={(e) => setRegPrice(e.target.value)}
                      placeholder="0,00"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm font-mono text-right focus:border-primary focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowRegisterModal(false)}
                    className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-lg text-xs font-semibold transition-all border border-white/5 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-semibold shadow-md shadow-black/20 transition-all cursor-pointer"
                  >
                    Gravar Registro
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT PRODUCT DIALOG/MODAL */}
        {editingProduct && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
            <div className="glass-panel w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <PackagePlus className="w-5 h-5 text-primary" />
                  Editar Produto
                </h3>
                <button
                  onClick={() => setEditingProduct(null)}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editName.trim() || !editSku.trim()) {
                    showToast("Preencha todos os campos obrigatórios.", "error");
                    return;
                  }
                  const parsedPrice = Math.round(parseFloat(editPrice.replace(",", ".")) * 100);
                  if (isNaN(parsedPrice) || parsedPrice < 0) {
                    showToast("Preço inválido.", "error");
                    return;
                  }
                  updateProductMutation.mutate({
                    id: editingProduct.id,
                    name: editName.trim(),
                    sku: editSku.trim(),
                    price: parsedPrice,
                    bling_id: editBlingId.trim() || null,
                    is_active: editIsActive,
                  });
                }}
                className="p-6 space-y-4"
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SKU / Código de Barras</label>
                  <input
                    required
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Nome Comercial</label>
                  <input
                    required
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Preço de Venda (R$)</label>
                  <input
                    required
                    type="text"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm font-mono focus:border-primary text-right focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Bling ID (ERP Link)</label>
                  <input
                    type="text"
                    value={editBlingId}
                    onChange={(e) => setEditBlingId(e.target.value)}
                    placeholder="EX: 123456789 (opcional)"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm font-mono focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="flex items-center gap-2 py-2">
                  <input
                    type="checkbox"
                    id="editIsActive"
                    checked={editIsActive}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="w-4 h-4 rounded bg-white/5 border border-white/10 text-primary focus:ring-primary"
                  />
                  <label htmlFor="editIsActive" className="text-xs font-semibold text-slate-300 uppercase tracking-wider cursor-pointer select-none">Produto Ativo no Catálogo</label>
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-lg text-xs font-semibold transition-all border border-white/5 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={updateProductMutation.isPending}
                    className="flex-1 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-semibold shadow-md shadow-black/20 transition-all cursor-pointer"
                  >
                    {updateProductMutation.isPending ? "Salvando..." : "Salvar Alterações"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SYNC SUMMARY MODAL */}
        {showSyncSummaryModal && syncSummary && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-panel w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  Sincronismo Concluído
                </h3>
                <button
                  onClick={() => setShowSyncSummaryModal(false)}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-center">
                <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto mb-2 text-emerald-400">
                  <Sparkles className="w-8 h-8 animate-pulse" />
                </div>
                <div>
                  <p className="text-slate-300 text-sm font-semibold">Bling ERP Sync concluído!</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono uppercase">Status: 100% Sincronizado</p>
                </div>

                 <div className="border border-white/5 bg-white/1 rounded-xl p-4 divide-y divide-white/5 text-sm font-semibold text-slate-300">
                  {syncSummaryType === "products" ? (
                    <div className="flex justify-between py-2">
                      <span className="text-slate-500">Produtos Importados</span>
                      <span className="font-mono">{syncSummary.imported_products}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between py-2">
                        <span className="text-slate-500">Vendas Sincronizadas</span>
                        <span className="font-mono">{syncSummary.synchronized_sales}</span>
                      </div>
                      <div className="flex justify-between py-2">
                        <span className="text-slate-500">Total Faturado</span>
                        <span className="font-mono text-emerald-400">{formatCurrency(syncSummary.total_amount_synced)}</span>
                      </div>
                    </>
                  )}
                </div>

                <button
                  onClick={() => setShowSyncSummaryModal(false)}
                  className="w-full py-2.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-semibold shadow-md shadow-black/20 transition-all cursor-pointer"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ERROR DETAILS MODAL */}
        {showErrorModal && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-panel w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Info className="w-5 h-5 text-red-400" />
                  Detalhes do Erro
                </h3>
                <button
                  onClick={() => setShowErrorModal(false)}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="bg-red-950/20 border border-red-500/20 rounded-xl p-4">
                  <p className="text-red-400 text-sm font-semibold mb-2">Mensagem do Sistema:</p>
                  <p className="text-slate-300 text-sm">{errorModalTitle}</p>
                </div>

                <div className="bg-black/50 border border-white/5 rounded-xl p-4">
                  <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider mb-2">Log de Erro Detalhado:</p>
                  <pre className="text-slate-300 text-xs font-mono whitespace-pre-wrap overflow-y-auto max-h-60 selection:bg-red-500/30">
                    {errorModalContent}
                  </pre>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(errorModalContent);
                      showToast("Log copiado para a área de transferência!");
                    }}
                    className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                  >
                    Copiar Log
                  </button>
                  <button
                    onClick={() => setShowErrorModal(false)}
                    className="flex-1 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-semibold shadow-md shadow-black/20 transition-all cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAYMENT METHOD SELECTION MODAL */}
        {showPaymentModal && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-panel w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                  Finalizar Venda - Pagamento
                </h3>
                <button
                  onClick={() => {
                    setShowPaymentModal(false);
                    setCashAmountReceived("");
                  }}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex justify-between items-center bg-white/2 p-4 rounded-xl border border-white/5">
                  <span className="text-sm font-semibold text-slate-400">Total a Pagar</span>
                  <span className="text-2xl font-black text-white font-mono">{formatCurrency(cartTotals.totalAmount)}</span>
                </div>

                {/* Grid selection of payment types */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: "dinheiro", label: "Dinheiro (F1)", icon: Coins },
                    { id: "pix", label: "PIX (F2)", icon: Sparkles },
                    { id: "credito", label: "Crédito (F3)", icon: CreditCard },
                    { id: "debito", label: "Débito (F4)", icon: CreditCard },
                  ].map((method) => {
                    const isSelected = selectedPaymentMethod === method.id;
                    const Icon = method.icon;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => {
                          setSelectedPaymentMethod(method.id as any);
                          setCashAmountReceived("");
                        }}
                        className={`flex items-center gap-3 p-4 rounded-xl border text-sm font-bold transition-all text-left cursor-pointer ${
                          isSelected
                            ? "bg-primary/10 border-primary text-white shadow-md shadow-orange-955/10"
                            : "bg-white/2 border-white/5 text-slate-400 hover:text-slate-200 hover:bg-white/4"
                        }`}
                      >
                        <div className={`p-2 rounded-lg ${isSelected ? "bg-primary/20 text-primary" : "bg-white/5 text-slate-500"}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <span>{method.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Sub-panels for selected payment methods */}
                {selectedPaymentMethod === "dinheiro" && (
                  <div className="space-y-3 bg-white/2 border border-white/5 rounded-xl p-4 animate-in slide-in-from-top-2 duration-150">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Valor Recebido (R$)</label>
                      <input
                        autoFocus
                        type="text"
                        value={cashAmountReceived}
                        onChange={(e) => setCashAmountReceived(e.target.value)}
                        placeholder="0,00 (Deixe vazio para valor exato)"
                        className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 font-mono text-right text-base focus:border-primary"
                      />
                    </div>
                    {(() => {
                      const received = parseFloat(cashAmountReceived.replace(",", ".")) * 100;
                      if (!isNaN(received) && received >= cartTotals.totalAmount) {
                        const change = received - cartTotals.totalAmount;
                        return (
                          <div className="flex justify-between items-center text-xs font-bold text-slate-300 pt-2 border-t border-white/5">
                            <span>Troco a devolver</span>
                            <span className="text-emerald-400 font-mono text-sm">{formatCurrency(change)}</span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}

                {selectedPaymentMethod === "credito" && (
                  <div className="space-y-3 bg-white/2 border border-white/5 rounded-xl p-4 animate-in slide-in-from-top-2 duration-150">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Parcelamento</label>
                    <div className="grid grid-cols-3 gap-2">
                      {([1, 2, 3] as const).map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setCreditCardInstallments(num)}
                          className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                            creditCardInstallments === num
                              ? "bg-primary/20 border-primary text-primary"
                              : "bg-white/5 border-white/5 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {num}x {num > 1 ? `de ${formatCurrency(Math.round(cartTotals.totalAmount / num))}` : "sem juros"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedPaymentMethod === "pix" && (
                  <div className="flex flex-col items-center justify-center space-y-3 bg-white/2 border border-white/5 rounded-xl p-4 animate-in slide-in-from-top-2 duration-150">
                    {!showPhoneQr ? (
                      <>
                        <div className="bg-white p-2 rounded-xl border border-white/10 shadow-lg">
                          <canvas ref={canvasRef} className="w-[180px] h-[180px]" />
                        </div>
                        <div className="text-center">
                          <span className="text-[10px] font-bold text-primary uppercase tracking-wider">QR Code PIX Estático</span>
                          <p className="text-[9px] text-slate-500 mt-1 max-w-[280px]">
                            Aponte a câmera do aplicativo do banco para o QR code acima. O valor de <strong className="text-slate-300">{formatCurrency(cartTotals.totalAmount)}</strong> já está embutido.
                          </p>
                        </div>
                        
                        {/* Pix Sharing Actions */}
                        <div className="grid grid-cols-3 gap-2 w-full pt-2 border-t border-white/5">
                          <button
                            type="button"
                            onClick={() => {
                              if (currentPixPayload) {
                                navigator.clipboard.writeText(currentPixPayload);
                                setCopiedPix(true);
                                setTimeout(() => setCopiedPix(false), 2000);
                              }
                            }}
                            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
                          >
                            {copiedPix ? (
                              <>
                                <Check className="w-4 h-4 text-emerald-400 animate-bounce" />
                                <span className="text-[8px] font-bold text-emerald-400">Copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 text-slate-400" />
                                <span className="text-[8px] font-bold">Copiar Pix</span>
                              </>
                            )}
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => setShowPhoneQr(true)}
                            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
                          >
                            <Smartphone className="w-4 h-4 text-slate-400" />
                            <span className="text-[8px] font-bold">No Celular</span>
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => {
                              if (currentPixPayload) {
                                const text = `Olá! Segue o Pix Copia e Cola para pagamento no valor de ${formatCurrency(cartTotals.totalAmount)}:\n\n${currentPixPayload}`;
                                openUrl(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`);
                              }
                            }}
                            className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
                          >
                            <Share2 className="w-4 h-4 text-slate-400" />
                            <span className="text-[8px] font-bold">WhatsApp</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="bg-white p-2 rounded-xl border border-white/10 shadow-lg">
                          <canvas ref={phoneQrCanvasRef} className="w-[180px] h-[180px]" />
                        </div>
                        <div className="text-center">
                          <span className="text-[10px] font-bold text-amber-500 uppercase tracking-wider flex items-center justify-center gap-1">
                            <Smartphone className="w-3.5 h-3.5" /> Transferir QR Code
                          </span>
                          <p className="text-[9px] text-slate-400 mt-1 max-w-[280px]">
                            Abra a câmera do <strong>seu celular</strong> e escaneie o código acima para carregar o Pix no seu aparelho e mostrá-lo ao cliente.
                          </p>
                        </div>
                        
                        <button
                          type="button"
                          onClick={() => setShowPhoneQr(false)}
                          className="w-full py-2 bg-primary/10 border border-primary/20 hover:bg-primary/20 text-primary hover:text-white rounded-lg text-[10px] font-bold transition-all cursor-pointer"
                        >
                          Voltar ao QR Code de Pagamento
                        </button>
                      </>
                    )}
                  </div>
                )}

                {selectedPaymentMethod === "debito" && (
                  <div className="text-center p-4 bg-white/2 border border-white/5 rounded-xl text-slate-400 text-xs animate-in slide-in-from-top-2 duration-150">
                    Insira ou aproxime o cartão de débito do cliente no terminal (maquininha).
                  </div>
                )}

                {/* Modal actions */}
                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPaymentModal(false);
                      setCashAmountReceived("");
                    }}
                    className="flex-1 py-3 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-xl text-xs font-bold border border-white/5 transition-all cursor-pointer"
                  >
                    Voltar à Sacola
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const pMethod = selectedPaymentMethod === "credito" 
                        ? `credito_${creditCardInstallments}x` 
                        : selectedPaymentMethod;
                      checkoutMutation.mutate(pMethod);
                    }}
                    disabled={
                      checkoutMutation.isPending || 
                      (selectedPaymentMethod === "dinheiro" &&
                       cashAmountReceived.trim() !== "" &&
                       (parseFloat(cashAmountReceived.replace(",", ".")) * 100) < cartTotals.totalAmount)
                    }
                    className="flex-1 py-3 bg-gradient-to-r from-primary to-[#d97706] hover:from-[#ff9d24] hover:to-[#fd8b00] text-white rounded-xl text-xs font-bold shadow-lg shadow-orange-955/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    {checkoutMutation.isPending ? "COMPLETANDO..." : "CONFIRMAR PAGAMENTO (Ctrl+Enter)"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification Container */}
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center justify-between gap-3 animate-in slide-in-from-right duration-250 ${
                toast.type === "success"
                  ? "bg-emerald-950/95 border-emerald-500/30 text-emerald-200"
                  : toast.type === "error"
                  ? "bg-red-950/95 border-red-500/30 text-red-200"
                  : "bg-slate-900/95 border-slate-700/50 text-slate-200"
              }`}
            >
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                <span>{toast.message}</span>
                {toast.detail && (
                  <button
                    onClick={() => {
                      setErrorModalTitle(toast.message);
                      setErrorModalContent(toast.detail || "");
                      setShowErrorModal(true);
                      // Auto-close this toast
                      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="self-start text-[10px] underline hover:text-white text-red-300 font-semibold cursor-pointer transition-all mt-0.5"
                  >
                    Ver Detalhes do Erro
                  </button>
                )}
              </div>
              <button
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </AppContext.Provider>
  );
}

// Router & Route Declarations
const rootRoute = createRootRoute({
  component: RootLayout,
});

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: POSView,
});

const catalogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/catalog",
  component: CatalogView,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: DashboardView,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsView,
});

const routeTree = rootRoute.addChildren([
  posRoute,
  catalogRoute,
  dashboardRoute,
  settingsRoute,
]);

const router = createRouter({
  routeTree,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return <RouterProvider router={router} />;
}
