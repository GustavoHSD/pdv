import React, { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRouterState, Outlet, useRouter } from "@tanstack/react-router";
import QRCode from "qrcode";
import {
  PackagePlus,
  X,
  Info,
  CheckCircle2,
  Coins,
  CreditCard,
  Smartphone,
  Share2,
  Copy,
  Check,
  Sparkles,
  AlertTriangle,
  Loader2,
  Search
} from "lucide-react";
import { onOpenUrl, getCurrent } from "@tauri-apps/plugin-deep-link";
import { openUrl } from "@tauri-apps/plugin-opener";

import {
  searchProducts,
  lookupGtin,
  quickRegisterProduct,
  processSale,
  triggerBlingProductsSync,
  triggerBlingSalesSync,
  triggerSingleSaleSync,
  getTodaysSales,
  getPendingSales,
  getIntegrationEnabled,
  setIntegrationEnabled,
  getSetting,
  setSetting,
  exchangeBlingCode,
  fetchCatalogTable,
  fetchCatalogPage,
  toggleProductStatus,
  updateProduct,
  linkBlingId,
  checkBlingIntegration,
  syncBarcodeToBling,
  syncSingleCatalogProduct,
  Product,
  SaleItemInput,
  getDashboardSummary,
  getHourlyAnalytics,
  getTopProducts,
  triggerBlingCatalogPull,
  DashboardSummaryDto,
  HourlySalesDto,
  TopProductDto,
  SaleWithItems,
  SyncMode
} from "../lib/tauri";

import { AppContext } from "../context/AppContext";
import { generatePixPayload } from "../helpers/pix";
import Sidebar from "./Sidebar";
import Header from "./Header";

interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info";
  detail?: string;
  progress?: number;
}

export function RootLayout() {
  const queryClient = useQueryClient();
  const router = useRouter();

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
  const [selectedCardBrand, setSelectedCardBrand] = useState<"mastercard" | "visa" | "elo" | "hipercard" | "outros">("mastercard");
  // Catalog Table State
  const [catalogSearch, setCatalogSearch] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  // Edit Form States
  const [editName, setEditName] = useState("");
  const [editSku, setEditSku] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  const [editBlingId, setEditBlingId] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);

  // Split view selection in Bling ERP Matrix tab
  const [selectedLocalProdId, setSelectedLocalProdId] = useState<string | null>(null);
  const [selectedBlingProdId, setSelectedBlingProdId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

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

  // Discount state
  const [discountInput, setDiscountInput] = useState<string>("");
  const discountCents = useMemo(() => {
    const val = parseFloat(discountInput.replace(",", "."));
    return isNaN(val) ? 0 : Math.round(val * 100);
  }, [discountInput]);
  
  // Dialog / Modal States
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showSyncSummaryModal, setShowSyncSummaryModal] = useState(false);
  const [syncSummary, setSyncSummary] = useState<any>(null);
  const [syncSummaryType, setSyncSummaryType] = useState<"products" | "sales" | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  
  // Sales sync confirmation dialog states
  const [showSyncSalesConfirmModal, setShowSyncSalesConfirmModal] = useState(false);
  const [pendingSales, setPendingSales] = useState<SaleWithItems[]>([]);
  const [selectedSaleIds, setSelectedSaleIds] = useState<Set<string>>(new Set());
  const [isLoadingPendingSales, setIsLoadingPendingSales] = useState(false);
  const [syncMode, setSyncMode] = useState<SyncMode>("caixa");
  
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorModalTitle, setErrorModalTitle] = useState("");
  const [errorModalContent, setErrorModalContent] = useState("");

  // Quick Register Form fields
  const [regName, setRegName] = useState("");
  const [regSku, setRegSku] = useState("");
  const [regPrice, setRegPrice] = useState("");
  const [regBarcode, setRegBarcode] = useState("");
  const [isLookingUpRegGtin, setIsLookingUpRegGtin] = useState(false);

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
    if (!detail) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    }
    return id;
  };

  const updateToast = (id: string, updates: { message?: string; progress?: number; type?: "success" | "error" | "info" }) => {
    setToasts((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, ...updates } : t
      )
    );
    if (updates.progress !== undefined && updates.progress >= 1) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2000);
    }
  };

  // Keyboard navigation for search results
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Dashboard date range filter
  const [dashboardStartDate, setDashboardStartDate] = useState<string | null>(null);
  const [dashboardEndDate, setDashboardEndDate] = useState<string | null>(null);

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

  // Query Card Fees settings
  const { data: cardFeesSettings = {} } = useQuery({
    queryKey: ["card-fees-settings"],
    queryFn: async () => {
      const brands = ["mastercard", "visa", "elo", "hipercard", "outros"];
      const columns = ["debito", "credito_1x", "credito_2x", "credito_3x"];
      const loaded: Record<string, number> = {};
      for (const brand of brands) {
        for (const col of columns) {
          const key = `fee_${col}_${brand}`;
          try {
            const val = await getSetting(key);
            loaded[key] = parseFloat(val) || 0;
          } catch {
            loaded[key] = 0;
          }
        }
      }
      return loaded;
    }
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
      queryClient.invalidateQueries({ queryKey: ["bling-client-id-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-client-secret-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-redirect-uri-setting"] });
      queryClient.invalidateQueries({ queryKey: ["bling-integration-status"] });
      queryClient.invalidateQueries({ queryKey: ["pix-key-setting"] });
      queryClient.invalidateQueries({ queryKey: ["pix-name-setting"] });
      queryClient.invalidateQueries({ queryKey: ["pix-city-setting"] });
      queryClient.invalidateQueries({ queryKey: ["card-fees-settings"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Falha ao salvar configurações", "error");
    }
  });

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

  const syncSingleProductMutation = useMutation({
    mutationFn: async (productId: string) => {
      await syncSingleCatalogProduct(productId);
    },
    onSuccess: () => {
      showToast("Produto sincronizado com Bling.");
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao sincronizar produto", "error");
    }
  });

  // Update Product Mutation
  const updateProductMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      sku: string;
      name: string;
      price: number;
      barcode: string | null;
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

  // Sync Barcode to Bling Mutation
  const syncBarcodeToBlingMutation = useMutation({
    mutationFn: async ({ productId, barcode }: { productId: string; barcode: string | null }) => {
      await syncBarcodeToBling(productId, barcode);
    },
    onSuccess: () => {
      showToast("Código de barras enviado para o Bling com sucesso.");
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
      queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao enviar código de barras para o Bling", "error");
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

  // Ref to track if the initial launch deep link has already been processed
  const initialLinkProcessedRef = useRef(false);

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
              router.navigate({ to: '/settings', search: { code } });
            }
          } else if (urlObj.protocol === "pdv:" && urlObj.host === "stalwart-callback") {
            const stalwartCode = urlObj.searchParams.get("code");
            const directState = urlObj.searchParams.get("state");
            const shortState = urlObj.searchParams.get("s");
            const stalwartState =
              directState || (shortState ? `pdv://stalwart-callback?s=${shortState}` : null);
            if (stalwartCode && stalwartState) {
              router.navigate({
                to: '/settings',
                search: { stalwartCode, stalwartState },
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
      if (initialLinkProcessedRef.current) return;
      initialLinkProcessedRef.current = true;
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
  }, [router]);

  // Analytics Queries
  const { data: dashboardSummary } = useQuery<DashboardSummaryDto>({
    queryKey: ["dashboard-summary", dashboardStartDate, dashboardEndDate],
    queryFn: () => getDashboardSummary(dashboardStartDate, dashboardEndDate),
    staleTime: 10000,
    enabled: path === "/dashboard",
  });

  const { data: hourlyAnalytics = [] } = useQuery<HourlySalesDto[]>({
    queryKey: ["hourly-analytics", dashboardStartDate, dashboardEndDate],
    queryFn: () => getHourlyAnalytics(dashboardStartDate, dashboardEndDate),
    staleTime: 10000,
    enabled: path === "/dashboard",
  });

  const { data: topProducts = [] } = useQuery<TopProductDto[]>({
    queryKey: ["top-products", dashboardStartDate, dashboardEndDate],
    queryFn: () => getTopProducts(dashboardStartDate, dashboardEndDate),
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
            handleFinalizeCheckout();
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
        } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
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
    path,
    selectedCardBrand,
    cardFeesSettings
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
  // Perform checkout transaction
  const checkoutMutation = useMutation({
    mutationFn: async (payloadData: { paymentMethod: string }) => {
      const { paymentMethod } = payloadData;
      const payload: SaleItemInput[] = cart.map((item) => ({
        product_id: item.product ? item.product.id : null,
        custom_name: item.product ? null : item.customName || "Produto Avulso",
        quantity: item.quantity,
        unit_price: item.price,
      }));

      await processSale(payload, paymentMethod, discountCents);
    },
    onSuccess: () => {
      showToast("Venda processada com sucesso!", "success");
      setCart([]);
      setSearchQuery("");
      setDiscountInput("");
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

  const handleFinalizeCheckout = () => {
    const pMethod = selectedPaymentMethod === "credito" 
      ? `credito_${creditCardInstallments}x_${selectedCardBrand}` 
      : selectedPaymentMethod === "debito"
      ? `debito_${selectedCardBrand}`
      : selectedPaymentMethod;

    checkoutMutation.mutate({
      paymentMethod: pMethod,
    });
  };

  // Lookup GTIN inside Quick Register Modal
  const handleRegGtinLookup = async () => {
    const code = regBarcode.trim();
    if (!code || isLookingUpRegGtin) return;
    setIsLookingUpRegGtin(true);
    try {
      const gtinProduct = await lookupGtin(code);
      if (gtinProduct) {
        const desc = gtinProduct.description.trim();
        const brand = gtinProduct.brand?.trim();
        const fullName =
          brand && !desc.toLowerCase().includes(brand.toLowerCase())
            ? `${desc} - ${brand}`
            : desc;
        setRegName(fullName);
        setRegBarcode(gtinProduct.gtin);
        if (!regSku.trim()) {
          setRegSku(gtinProduct.gtin);
        }
        showToast(`Dados preenchidos via GTIN (${gtinProduct.source}).`, "info");
      } else {
        showToast("GTIN não encontrado nas bases externas.", "info");
      }
    } catch (err: any) {
      showToast(err?.message || "Erro ao consultar GTIN.", "error");
    } finally {
      setIsLookingUpRegGtin(false);
    }
  };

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
      const newProduct = await quickRegisterProduct(regName, regSku, parsedPrice, regBarcode.trim() || undefined);
      setLocalRegisteredProducts((prev) => [newProduct, ...prev]);
      showToast(`${newProduct.name} cadastrado com sucesso.`);
      setShowRegisterModal(false);
      
      setRegName("");
      setRegSku("");
      setRegPrice("");
      setRegBarcode("");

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
    try {
      let toastId: string | null = null;
      const res = await triggerBlingProductsSync((progress) => {
        if (progress.status === "started") {
          toastId = showToast(progress.message, "info");
        } else if (progress.status === "processing") {
          if (toastId) updateToast(toastId, { message: progress.message, progress: progress.progress });
        } else if (progress.status === "completed") {
          if (toastId) updateToast(toastId, { message: progress.message, progress: 1, type: "success" });
          queryClient.invalidateQueries({ queryKey: ["products"] });
          queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
          queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
        } else if (progress.status === "failed") {
          if (toastId) updateToast(toastId, { message: progress.message, progress: 1, type: "error" });
        }
      });
      setSyncSummary(res);
      setSyncSummaryType("products");
      setShowSyncSummaryModal(true);
    } catch (err: any) {
      showToast("Erro ao sincronizar produtos", "error", err.message || String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  // Trigger ERP Bling Sales Synchronization
  const handleSyncSales = async () => {
    setShowSyncSalesConfirmModal(true);
    setIsLoadingPendingSales(true);
    setSyncMode("caixa"); // default mode
    try {
      const sales = await getPendingSales();
      setPendingSales(sales);
      
      // Auto-check sales of today
      const today = new Date();
      const todaySalesIds = sales
        .filter(saleWithItems => {
          if (!saleWithItems.sale.created_at) return false;
          const saleDate = new Date(saleWithItems.sale.created_at + "Z");
          return (
            saleDate.getFullYear() === today.getFullYear() &&
            saleDate.getMonth() === today.getMonth() &&
            saleDate.getDate() === today.getDate()
          );
        })
        .map(saleWithItems => saleWithItems.sale.id);
      
      setSelectedSaleIds(new Set(todaySalesIds));
    } catch (err: any) {
      showToast("Erro ao carregar vendas pendentes", "error", err.message || String(err));
      setShowSyncSalesConfirmModal(false);
    } finally {
      setIsLoadingPendingSales(false);
    }
  };

  // Execute actual sales sync with selected sale IDs and sync mode
  const executeSyncSales = async () => {
    if (selectedSaleIds.size === 0) {
      showToast("Nenhuma venda selecionada para sincronização.", "error");
      return;
    }
    
    setIsSyncing(true);
    setShowSyncSalesConfirmModal(false);
    showToast(`Sincronizando ${selectedSaleIds.size} venda(s) com Bling ERP (${syncMode === "caixa" ? "Fluxo de Caixa" : "Contas a Receber"})...`, "info");
    
    try {
      const res = await triggerBlingSalesSync(Array.from(selectedSaleIds), syncMode);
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

  const handleCheckboxToggle = (saleId: string) => {
    setSelectedSaleIds(prev => {
      const next = new Set(prev);
      if (next.has(saleId)) {
        next.delete(saleId);
      } else {
        next.add(saleId);
      }
      return next;
    });
  };

  const hasPreviousDaysSelected = useMemo(() => {
    return Array.from(selectedSaleIds).some(id => {
      const saleWithItems = pendingSales.find(s => s.sale.id === id);
      if (!saleWithItems?.sale.created_at) return false;
      
      const date = new Date(saleWithItems.sale.created_at + "Z");
      const today = new Date();
      return (
        date.getFullYear() !== today.getFullYear() ||
        date.getMonth() !== today.getMonth() ||
        date.getDate() !== today.getDate()
      );
    });
  }, [selectedSaleIds, pendingSales]);

  const toggleSelectAll = () => {
    if (selectedSaleIds.size === pendingSales.length) {
      setSelectedSaleIds(new Set());
    } else {
      setSelectedSaleIds(new Set(pendingSales.map(s => s.sale.id)));
    }
  };

  const toggleSelectToday = () => {
    const today = new Date();
    const todaySalesIds = pendingSales
      .filter(saleWithItems => {
        if (!saleWithItems.sale.created_at) return false;
        const saleDate = new Date(saleWithItems.sale.created_at + "Z");
        return (
          saleDate.getFullYear() === today.getFullYear() &&
          saleDate.getMonth() === today.getMonth() &&
          saleDate.getDate() === today.getDate()
        );
      })
      .map(saleWithItems => saleWithItems.sale.id);

    // If all today's sales are checked, clear them. Otherwise, check all of them.
    const allTodaySelected = todaySalesIds.every(id => selectedSaleIds.has(id));
    const newSelected = new Set(selectedSaleIds);
    if (allTodaySelected) {
      todaySalesIds.forEach(id => newSelected.delete(id));
    } else {
      todaySalesIds.forEach(id => newSelected.add(id));
    }
    setSelectedSaleIds(newSelected);
  };

  const getPeriodBadge = (createdAt: string | null) => {
    if (!createdAt) return null;
    const date = new Date(createdAt + "Z");
    const today = new Date();
    
    const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    
    const diffTime = todayOnly.getTime() - dateOnly.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays <= 0) {
      return (
        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          Hoje
        </span>
      );
    } else if (diffDays === 1) {
      return (
        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
          Ontem
        </span>
      );
    } else {
      return (
        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20">
          {diffDays} dias atrás
        </span>
      );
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
    isSidebarCollapsed,
    setIsSidebarCollapsed,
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
    editBarcode,
    setEditBarcode,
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
    discountInput,
    setDiscountInput,
    discountCents,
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
    regBarcode,
    setRegBarcode,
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
    updateToast,
    selectedIndex,
    setSelectedIndex,
    dashboardStartDate,
    setDashboardStartDate,
    dashboardEndDate,
    setDashboardEndDate,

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
    syncBarcodeToBlingMutation,
    syncSingleProductMutation,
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
    triggerBlingCatalogPull: () => triggerBlingCatalogPull((progress) => {
      if (progress.status === "started") {
        showToast(progress.message, "info");
      } else if (progress.status === "completed") {
        showToast(progress.message, "success");
        queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
        queryClient.invalidateQueries({ queryKey: ["catalog-products-paged"] });
        queryClient.invalidateQueries({ queryKey: ["products"] });
      } else if (progress.status === "failed") {
        showToast(progress.message, "error");
      }
    }),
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
            <div className="glass-panel w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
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

                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-4 space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SKU</label>
                    <input
                      required
                      type="text"
                      value={regSku}
                      onChange={(e) => setRegSku(e.target.value)}
                      placeholder="EX: CAD12345"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="col-span-5 space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Cód. Barras</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={regBarcode}
                        onChange={(e) => setRegBarcode(e.target.value)}
                        placeholder="EX: 7891234567890"
                        className="w-full pl-3 pr-9 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                      />
                      <button
                        type="button"
                        onClick={handleRegGtinLookup}
                        disabled={!regBarcode.trim() || isLookingUpRegGtin}
                        title="Buscar descrição por GTIN"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-primary disabled:opacity-40 cursor-pointer"
                      >
                        {isLookingUpRegGtin ? (
                          <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        ) : (
                          <Search className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="col-span-3 space-y-1.5">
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
                    Salvar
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
                    barcode: editBarcode.trim() || null,
                    bling_id: editBlingId.trim() || null,
                    is_active: editIsActive,
                  });
                }}
                className="p-6 space-y-4"
              >
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SKU</label>
                    <input
                      required
                      type="text"
                      value={editSku}
                      onChange={(e) => setEditSku(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Cód. Barras</label>
                    <input
                      type="text"
                      value={editBarcode}
                      onChange={(e) => setEditBarcode(e.target.value)}
                      placeholder="EX: 7891234567890"
                      className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 text-sm focus:border-primary font-mono focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                {editingProduct?.bling_id && (
                  <button
                    type="button"
                    onClick={() => syncBarcodeToBlingMutation.mutate({
                      productId: editingProduct.id,
                      barcode: editBarcode.trim() || null
                    })}
                    disabled={syncBarcodeToBlingMutation.isPending}
                    className="w-full py-2 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 rounded-lg text-xs font-semibold transition-all border border-blue-500/20 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {syncBarcodeToBlingMutation.isPending ? "Enviando..." : "Enviar Cód. Barras para o Bling"}
                  </button>
                )}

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

        {/* SELECTIVE SALES SYNC CONFIRMATION MODAL */}
        {showSyncSalesConfirmModal && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="glass-panel w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden border border-white/10 animate-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-center justify-between p-5 border-b border-white/5 bg-white/2">
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Coins className="w-5 h-5 text-emerald-500" />
                  Sincronizar Vendas com Bling ERP
                </h3>
                <button
                  onClick={() => setShowSyncSalesConfirmModal(false)}
                  className="text-slate-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isLoadingPendingSales ? (
                /* Loading State */
                <div className="p-12 flex flex-col items-center justify-center space-y-4">
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                  <p className="text-sm text-slate-400">Buscando vendas pendentes no banco local...</p>
                </div>
              ) : (
                /* Modal Content */
                <div className="p-6 space-y-5">
                  
                  {/* Sync Mode Option Selection */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Tipo de Sincronismo (Bling ERP)
                    </label>
                    <div className="grid grid-cols-2 gap-4">
                      {/* Caixa Card */}
                      <div
                        onClick={() => setSyncMode("caixa")}
                        className={`p-4 rounded-xl border transition-all cursor-pointer select-none flex gap-3 items-start ${
                          syncMode === "caixa"
                            ? "border-primary bg-primary/5 shadow-md shadow-primary/5"
                            : "border-white/5 bg-white/2 hover:border-white/10"
                        }`}
                      >
                        <div className={`p-2 rounded-lg shrink-0 ${syncMode === "caixa" ? "bg-primary/20 text-primary" : "bg-white/5 text-slate-400"}`}>
                          <Coins className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-sm font-bold text-slate-200">Fluxo de Caixa (Caixas)</p>
                          <p className="text-[11px] text-slate-400 leading-normal">
                            Lança a receita diretamente no caixa como movimentação consolidada.
                          </p>
                        </div>
                      </div>

                      {/* Contas a Receber Card */}
                      <div
                        onClick={() => setSyncMode("contas_receber")}
                        className={`p-4 rounded-xl border transition-all cursor-pointer select-none flex gap-3 items-start ${
                          syncMode === "contas_receber"
                            ? "border-primary bg-primary/5 shadow-md shadow-primary/5"
                            : "border-white/5 bg-white/2 hover:border-white/10"
                        }`}
                      >
                        <div className={`p-2 rounded-lg shrink-0 ${syncMode === "contas_receber" ? "bg-primary/20 text-primary" : "bg-white/5 text-slate-400"}`}>
                          <CreditCard className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-sm font-bold text-slate-200">Contas a Receber</p>
                          <p className="text-[11px] text-slate-400 leading-normal">
                            Gera um lançamento de contas a receber pendente, ideal para faturamento e controle de recebíveis.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pending Sales Table */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                        Vendas Pendentes de Sincronização
                      </label>
                      {pendingSales.length > 0 && (
                        <div className="flex gap-3 text-[11px]">
                          <button
                            onClick={toggleSelectToday}
                            className="text-primary hover:underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                          >
                            Inverter Seleção de Hoje
                          </button>
                          <span className="text-white/10">|</span>
                          <button
                            onClick={toggleSelectAll}
                            className="text-slate-400 hover:text-white font-semibold cursor-pointer bg-transparent border-0 p-0"
                          >
                            {selectedSaleIds.size === pendingSales.length ? "Desmarcar Todas" : "Marcar Todas"}
                          </button>
                        </div>
                      )}
                    </div>

                    {pendingSales.length === 0 ? (
                      <div className="p-8 border border-dashed border-white/10 rounded-xl text-center">
                        <CheckCircle2 className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                        <p className="text-sm text-slate-400 font-medium">Tudo sincronizado!</p>
                        <p className="text-xs text-slate-500 mt-1">Não há vendas pendentes ou falhas de sincronismo local.</p>
                      </div>
                    ) : (
                      <div className="border border-white/5 rounded-xl overflow-hidden bg-white/1">
                        <div className="overflow-y-auto max-h-[220px]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead className="bg-white/3 text-slate-400 font-bold uppercase sticky top-0 z-10 border-b border-white/5">
                              <tr>
                                <th className="p-3 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    checked={pendingSales.length > 0 && selectedSaleIds.size === pendingSales.length}
                                    onChange={toggleSelectAll}
                                    className="rounded border-white/10 bg-white/5 text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                                  />
                                </th>
                                <th className="p-3">Código</th>
                                <th className="p-3">Data & Hora</th>
                                <th className="p-3">Período</th>
                                <th className="p-3">Pagamento</th>
                                <th className="p-3 text-right">Valor</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5 font-medium text-slate-300">
                              {pendingSales.map(saleWithItems => {
                                const { sale } = saleWithItems;
                                const isChecked = selectedSaleIds.has(sale.id);
                                const localTime = sale.created_at
                                  ? new Date(sale.created_at + "Z").toLocaleString("pt-BR", {
                                      day: "2-digit",
                                      month: "2-digit",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                                  : "Pendente";
                                
                                return (
                                  <tr
                                    key={sale.id}
                                    onClick={() => handleCheckboxToggle(sale.id)}
                                    className={`hover:bg-white/2 transition-all cursor-pointer ${
                                      isChecked ? "bg-white/1" : ""
                                    }`}
                                  >
                                    <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleCheckboxToggle(sale.id)}
                                        className="rounded border-white/10 bg-white/5 text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                                      />
                                    </td>
                                    <td className="p-3 font-mono text-slate-400">
                                      #{sale.id.slice(0, 8).toUpperCase()}
                                    </td>
                                    <td className="p-3 text-slate-400">{localTime}</td>
                                    <td className="p-3">{getPeriodBadge(sale.created_at)}</td>
                                    <td className="p-3">
                                      <span className="capitalize text-slate-400">
                                        {sale.payment_method === "credito" ? "Crédito" : 
                                         sale.payment_method === "debito" ? "Débito" : 
                                         sale.payment_method || "Outros"}
                                      </span>
                                    </td>
                                    <td className="p-3 text-right font-mono text-emerald-400">
                                      {formatCurrency(sale.total_amount)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Contextual Warning / Info Banner */}
                  {selectedSaleIds.size === 0 ? (
                    <div className="flex gap-2.5 items-start p-3 bg-white/5 border border-white/10 rounded-xl text-xs text-slate-400">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                      <div>
                        Selecione uma ou mais vendas na tabela acima para liberar a sincronização.
                      </div>
                    </div>
                  ) : hasPreviousDaysSelected ? (
                    <div className="flex gap-2.5 items-start p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <div>
                        <span className="font-bold">Atenção:</span> Você selecionou vendas de dias anteriores. Sincronizar dados antigos pode alterar relatórios financeiros de datas passadas no Bling ERP. Certifique-se de que isso é intencional.
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2.5 items-start p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                      <div>
                        Apenas vendas do dia de hoje serão enviadas para o Bling ERP. Isso é o recomendado e evita retroatividades indesejadas.
                      </div>
                    </div>
                  )}

                  {/* Footer Buttons */}
                  <div className="flex gap-3 pt-3 border-t border-white/5">
                    <button
                      onClick={() => setShowSyncSalesConfirmModal(false)}
                      className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 rounded-lg text-xs font-semibold transition-all cursor-pointer border border-white/5"
                    >
                      Cancelar
                    </button>
                    <button
                      disabled={selectedSaleIds.size === 0 || isSyncing}
                      onClick={executeSyncSales}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSyncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        Sincronizar Selecionadas ({selectedSaleIds.size})
                      </span>
                    </button>
                  </div>

                </div>
              )}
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
                {(() => {
                  let feePercent = 0;
                  if (selectedPaymentMethod === "debito" || selectedPaymentMethod === "credito") {
                    const feeKey = selectedPaymentMethod === "debito"
                      ? `fee_debito_${selectedCardBrand}`
                      : `fee_credito_${creditCardInstallments}x_${selectedCardBrand}`;
                    feePercent = cardFeesSettings[feeKey] || 0;
                  }
                  const discountedTotal = Math.max(0, cartTotals.totalAmount - discountCents);
                  const surchargeCents = feePercent > 0 
                    ? Math.round(discountedTotal * (feePercent / 100))
                    : 0;
                  const netAmount = discountedTotal - surchargeCents;

                  return (
                    <>
                      <div className="flex justify-between items-center bg-white/2 p-4 rounded-xl border border-white/5">
                        <span className="text-sm font-semibold text-slate-400">Total a Pagar</span>
                        <span className="text-2xl font-black text-white font-mono">
                          {formatCurrency(discountedTotal)}
                        </span>
                      </div>

                      {surchargeCents > 0 && (
                        <div className="flex justify-between items-center bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl text-xs font-semibold animate-in slide-in-from-top-2 duration-150">
                          <span className="text-amber-400">Repasse Líquido no Bling</span>
                          <div className="text-right">
                            <span className="text-amber-400 font-mono font-bold block">{formatCurrency(netAmount)}</span>
                            <span className="text-[10px] text-amber-500 font-normal block font-mono">
                              Taxa de {feePercent}% (-{formatCurrency(surchargeCents)})
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}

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
                      const discountedTotal = Math.max(0, cartTotals.totalAmount - discountCents);
                      const received = parseFloat(cashAmountReceived.replace(",", ".")) * 100;
                      if (!isNaN(received) && received >= discountedTotal) {
                        const change = received - discountedTotal;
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
                  <div className="space-y-4 animate-in slide-in-from-top-2 duration-150">
                    {/* Card Brand Selector */}
                    <div className="space-y-1.5 bg-white/2 border border-white/5 rounded-xl p-4">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Bandeira do Cartão</label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(["mastercard", "visa", "elo", "hipercard", "outros"] as const).map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => setSelectedCardBrand(brand)}
                            className={`py-2 px-1 rounded-lg border text-[10px] font-bold transition-all cursor-pointer text-center capitalize ${
                              selectedCardBrand === brand
                                ? "bg-primary/20 border-primary text-primary"
                                : "bg-white/5 border-white/5 text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {brand === "outros" ? "Outras" : brand}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Installments Selector */}
                    <div className="space-y-1.5 bg-white/2 border border-white/5 rounded-xl p-4">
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
                  <div className="space-y-4 animate-in slide-in-from-top-2 duration-150">
                    {/* Card Brand Selector */}
                    <div className="space-y-1.5 bg-white/2 border border-white/5 rounded-xl p-4">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Bandeira do Cartão</label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(["mastercard", "visa", "elo", "hipercard", "outros"] as const).map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => setSelectedCardBrand(brand)}
                            className={`py-2 px-1 rounded-lg border text-[10px] font-bold transition-all cursor-pointer text-center capitalize ${
                              selectedCardBrand === brand
                                ? "bg-primary/20 border-primary text-primary"
                                : "bg-white/5 border-white/5 text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {brand === "outros" ? "Outras" : brand}
                          </button>
                        ))}
                      </div>
                    </div>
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
                      handleFinalizeCheckout();
                    }}
                    disabled={
                      checkoutMutation.isPending || 
                      (selectedPaymentMethod === "dinheiro" &&
                       cashAmountReceived.trim() !== "" &&
                       (parseFloat(cashAmountReceived.replace(",", ".")) * 100) < Math.max(0, cartTotals.totalAmount - discountCents))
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
                {toast.progress !== undefined && (
                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${toast.progress * 100}%` }}
                    />
                  </div>
                )}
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

export default RootLayout;
