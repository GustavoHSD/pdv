import { invoke, Channel } from "@tauri-apps/api/core";

export interface BlingSyncProgress {
  status: string;
  progress: number;
  message: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  price: number; // in cents
  barcode: string | null;
  bling_id: string | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
  last_bling_sync: string | null;
}

export interface GtinProduct {
  gtin: string;
  description: string;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  source: string;
}

export interface SaleItemInput {
  product_id: string | null;
  custom_name: string | null;
  quantity: number;
  unit_price: number; // in cents
}

export interface BlingSyncSummary {
  imported_products: number;
  synchronized_sales: number;
  total_amount_synced: number; // in cents
}

export async function searchProducts(query: string): Promise<Product[]> {
  return invoke<Product[]>("search_products", { query });
}

export async function findProductByBarcode(barcode: string): Promise<Product | null> {
  return invoke<Product | null>("find_product_by_barcode", { barcode });
}

export async function findProductByBarcodeInBling(barcode: string): Promise<Product | null> {
  return invoke<Product | null>("find_product_by_barcode_in_bling", { barcode });
}

export async function lookupGtin(gtin: string): Promise<GtinProduct | null> {
  return invoke<GtinProduct | null>("lookup_gtin", { gtin });
}

export async function searchBlingProductsOnDemand(query: string): Promise<Product[]> {
  return invoke<Product[]>("search_bling_products_on_demand", { query });
}

export async function quickRegisterProduct(name: string, sku: string, price: number, barcode?: string): Promise<Product> {
  return invoke<Product>("quick_register_product", { payload: { name, sku, price, barcode: barcode || null } });
}

export async function processSale(items: SaleItemInput[], paymentMethod: string | null, discountCents?: number): Promise<void> {
  return invoke<void>("process_sale", { items, paymentMethod, discountCents });
}

export type SyncMode = 'caixa' | 'contas_receber';

export function triggerBlingProductsSync(
  onProgress: (progress: BlingSyncProgress) => void
): Promise<BlingSyncSummary> {
  const channel = new Channel<BlingSyncProgress>();
  channel.onmessage = onProgress;
  return invoke<BlingSyncSummary>("trigger_bling_products_sync", { channel });
}

export async function triggerBlingSalesSync(saleIds: string[] | null, syncMode: SyncMode): Promise<BlingSyncSummary> {
  return invoke<BlingSyncSummary>("trigger_bling_sales_sync", { saleIds, syncMode });
}

export async function triggerSingleSaleSync(saleId: string, syncMode?: SyncMode): Promise<BlingSyncSummary> {
  return invoke<BlingSyncSummary>("trigger_single_sale_sync", { saleId, syncMode });
}

export interface DashboardSummaryDto {
  today_revenue: number;
  today_transactions: number;
  today_aov: number;
  pending_syncs: number;
  failed_syncs: number;
  unregistered_ratio: number;
}

export interface HourlySalesDto {
  hour: string;
  transactions: number;
  revenue: number;
}

export interface TopProductDto {
  name: string;
  quantity: number;
  is_unregistered: boolean;
}

export async function getDashboardSummary(startDate?: string | null, endDate?: string | null): Promise<DashboardSummaryDto> {
  return invoke<DashboardSummaryDto>("get_dashboard_summary", { startDate, endDate });
}

export async function getHourlyAnalytics(startDate?: string | null, endDate?: string | null): Promise<HourlySalesDto[]> {
  return invoke<HourlySalesDto[]>("get_hourly_analytics", { startDate, endDate });
}

export async function getTopProducts(startDate?: string | null, endDate?: string | null): Promise<TopProductDto[]> {
  return invoke<TopProductDto[]>("get_top_products", { startDate, endDate });
}

export async function updateProduct(payload: {
  id: string;
  sku: string;
  name: string;
  price: number;
  barcode: string | null;
  bling_id: string | null;
  is_active: boolean;
}): Promise<void> {
  return invoke<void>("update_product", { payload });
}

export async function toggleProductStatus(id: string, isActive: boolean): Promise<void> {
  return invoke<void>("toggle_product_status", { id, isActive });
}

export function testChannel(
  onProgress: (progress: BlingSyncProgress) => void
): Promise<void> {
  const channel = new Channel<BlingSyncProgress>();
  channel.onmessage = onProgress;
  return invoke<void>("test_channel", { channel });
}

export async function fetchCatalogTable(): Promise<Product[]> {
  return invoke<Product[]>("fetch_catalog_table");
}

export function triggerBlingCatalogPull(
  onProgress: (progress: BlingSyncProgress) => void
): Promise<void> {
  const channel = new Channel<BlingSyncProgress>();
  channel.onmessage = onProgress;
  return invoke<void>("trigger_bling_catalog_pull", { channel });
}

export async function linkBlingId(productId: string, blingId: string): Promise<void> {
  return invoke<void>("link_bling_id", { productId, blingId });
}

export async function syncSingleCatalogProduct(productId: string): Promise<void> {
  return invoke<void>("sync_single_catalog_product", { productId });
}

export async function syncBarcodeToBling(productId: string, barcode: string | null): Promise<void> {
  return invoke<void>("sync_barcode_to_bling", { productId, barcode });
}

export async function checkBlingIntegration(): Promise<boolean> {
  return invoke<boolean>("check_bling_integration");
}

export async function getIntegrationEnabled(): Promise<boolean> {
  return invoke<boolean>("get_integration_enabled");
}

export async function setIntegrationEnabled(enabled: boolean): Promise<void> {
  return invoke<void>("set_integration_enabled", { enabled });
}

export async function getBlingApiKey(): Promise<string> {
  return invoke<string>("get_bling_api_key");
}

export async function setBlingApiKey(apiKey: string): Promise<void> {
  return invoke<void>("set_bling_api_key", { apiKey });
}

export async function exchangeBlingCode(code: string): Promise<void> {
  return invoke<void>("exchange_bling_code", { code });
}

export interface Sale {
  id: string;
  total_amount: number; // in cents
  sync_status: "pending" | "synchronized" | "failed";
  payment_method: string | null;
  created_at: string | null;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string | null;
  custom_name: string | null;
  quantity: number;
  unit_price: number; // in cents
  subtotal: number; // in cents
}

export interface SaleWithItems {
  sale: Sale;
  items: SaleItem[];
}

export async function getTodaysSales(): Promise<SaleWithItems[]> {
  return invoke<SaleWithItems[]>("get_todays_sales");
}

export async function getPendingSales(): Promise<SaleWithItems[]> {
  return invoke<SaleWithItems[]>("get_pending_sales");
}

export async function getSetting(key: string): Promise<string> {
  return invoke<string>("get_setting", { key });
}

export async function setSetting(key: string, value: string): Promise<void> {
  return invoke<void>("set_setting", { key, value });
}

export async function fetchCatalogPage(limit: number, offset: number, search: string): Promise<Product[]> {
  return invoke<Product[]>("fetch_catalog_page", { limit, offset, search });
}

export interface BlingPaymentMethod {
  id: number;
  descricao: string;
  situacao?: number;
}

export interface BlingCategory {
  id: number;
  descricao: string;
  tipo?: number;
}

export interface BlingAccount {
  id: number;
  descricao: string;
  tipo?: string;
}

export interface BlingDeposit {
  id: number;
  descricao: string;
  situacao?: number;
  padrao?: boolean;
}

export async function fetchBlingPaymentMethods(): Promise<BlingPaymentMethod[]> {
  return invoke<BlingPaymentMethod[]>("fetch_bling_payment_methods");
}

export async function fetchBlingCategories(): Promise<BlingCategory[]> {
  return invoke<BlingCategory[]>("fetch_bling_categories");
}

export async function fetchBlingAccounts(): Promise<BlingAccount[]> {
  return invoke<BlingAccount[]>("fetch_bling_accounts");
}

export async function fetchBlingDeposits(): Promise<BlingDeposit[]> {
  return invoke<BlingDeposit[]>("fetch_bling_deposits");
}

export async function deleteSale(saleId: string): Promise<void> {
  return invoke<void>("delete_sale", { saleId });
}

export interface StalwartConfig {
  issuer_url: string;
  client_id: string;
  redirect_uri: string;
  scopes: string;
}

export interface StalwartAuthStatus {
  is_authenticated: boolean;
  issuer_url: string;
  client_id: string;
  redirect_uri: string;
  scopes: string;
  user_email: string | null;
  user_name: string | null;
  user_sub: string | null;
  expires_at: number | null;
  has_refresh_token: boolean;
}

export interface StalwartAuthorizationRequest {
  authorize_url: string;
  state: string;
  redirect_uri: string;
}

export async function getStalwartAuthStatus(): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("get_stalwart_auth_status");
}

export async function saveStalwartConfig(config: StalwartConfig): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("save_stalwart_config", { config });
}

export async function startStalwartLogin(): Promise<StalwartAuthorizationRequest> {
  return invoke<StalwartAuthorizationRequest>("start_stalwart_login");
}

export async function completeStalwartLogin(code: string, oauthState: string): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("complete_stalwart_login", { code, oauthState });
}

export async function loginWithStalwart(): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("login_with_stalwart");
}

export async function refreshStalwartToken(): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("refresh_stalwart_token");
}

export async function logoutStalwart(): Promise<StalwartAuthStatus> {
  return invoke<StalwartAuthStatus>("logout_stalwart");
}
