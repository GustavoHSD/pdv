import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRef, useEffect, useState } from "react";
import { Sparkles, Monitor, Coins, CreditCard, ShieldCheck, LogIn, LogOut, RefreshCw } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useForm } from "@tanstack/react-form";
import { useAppContext } from "../../context/AppContext";
import { normalizePixKey } from "../../helpers/pix";
import {
  getSetting,
  setSetting,
  getStalwartAuthStatus,
  saveStalwartConfig,
  loginWithStalwart,
  startStalwartLogin,
  completeStalwartLogin,
  refreshStalwartToken,
  logoutStalwart,
  type StalwartAuthStatus,
} from "../../lib/tauri";

type SettingsSearch = {
  code?: string;
  stalwartCode?: string;
  stalwartState?: string;
};

export const Route = createFileRoute("/settings/")({
  validateSearch: (search: Record<string, unknown>): SettingsSearch => {
    return {
      code: search.code as string | undefined,
      stalwartCode: search.stalwartCode as string | undefined,
      stalwartState: search.stalwartState as string | undefined,
    };
  },
  beforeLoad: async () => {
    const [
      blingClientId,
      blingClientSecret,
      blingRedirectUri,
      pixKey,
      pixName,
      pixCity,
    ] = await Promise.all([
      getSetting("bling_client_id").catch(() => ""),
      getSetting("bling_client_secret").catch(() => ""),
      getSetting("bling_redirect_uri").catch(() => "http://localhost"),
      getSetting("pix_key").catch(() => ""),
      getSetting("pix_merchant_name").catch(() => ""),
      getSetting("pix_merchant_city").catch(() => ""),
    ]);

    return {
      preloadSettings: {
        blingClientId: blingClientId || "",
        blingClientSecret: blingClientSecret || "",
        blingRedirectUri: blingRedirectUri || "http://localhost",
        pixKey: pixKey || "",
        pixName: pixName || "",
        pixCity: pixCity || "",
      },
    };
  },
  component: SettingsView,
});

export function SettingsView() {
  const {
    isBlingEnabled,
    toggleBlingEnabledMutation,
    isBlingIntegrated,
    saveAllSettingsMutation,
  } = useAppContext();

  const { code, stalwartCode, stalwartState } = Route.useSearch();
  const { preloadSettings } = Route.useRouteContext();
  const router = useRouter();

  const authCodeInputRef = useRef<HTMLInputElement>(null);
  const [cardFees, setCardFees] = useState<Record<string, string>>({});
  const [isBlingAuthCodeGlow, setIsBlingAuthCodeGlow] = useState(false);

  // Stalwart OIDC + PKCE state
  const [stalwartStatus, setStalwartStatus] = useState<StalwartAuthStatus | null>(null);
  const [stalwartIssuer, setStalwartIssuer] = useState("");
  const [stalwartClientId, setStalwartClientId] = useState("fuso-pdv");
  const [stalwartRedirectUri, setStalwartRedirectUri] = useState("https://redirect.fusoferramentas.com.br/");
  const [stalwartScopes, setStalwartScopes] = useState("openid profile email offline_access");
  const [stalwartBusy, setStalwartBusy] = useState(false);
  const [stalwartFeedback, setStalwartFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const applyStalwartStatus = (status: StalwartAuthStatus) => {
    setStalwartStatus(status);
    setStalwartIssuer(status.issuer_url);
    setStalwartClientId(status.client_id);
    setStalwartRedirectUri(status.redirect_uri);
    setStalwartScopes(status.scopes);
  };

  useEffect(() => {
    getStalwartAuthStatus()
      .then(applyStalwartStatus)
      .catch((err) => console.error("Erro ao carregar status Stalwart:", err));
  }, []);

  useEffect(() => {
    if (stalwartCode && stalwartState) {
      setStalwartBusy(true);
      setStalwartFeedback(null);
      completeStalwartLogin(stalwartCode, stalwartState)
        .then((status) => {
          applyStalwartStatus(status);
          setStalwartFeedback({ type: "ok", text: "Login Stalwart concluído via deep link!" });
          router.navigate({ to: "/settings", search: {} });
        })
        .catch((err) => {
          const msg = typeof err === "object" && err?.message ? err.message : String(err);
          setStalwartFeedback({ type: "err", text: msg });
        })
        .finally(() => setStalwartBusy(false));
    }
  }, [stalwartCode, stalwartState, router]);

  const handleSaveStalwartConfig = async () => {
    setStalwartBusy(true);
    setStalwartFeedback(null);
    try {
      const status = await saveStalwartConfig({
        issuer_url: stalwartIssuer.trim(),
        client_id: stalwartClientId.trim(),
        redirect_uri: stalwartRedirectUri.trim(),
        scopes: stalwartScopes.trim(),
      });
      applyStalwartStatus(status);
      setStalwartFeedback({ type: "ok", text: "Configuração Stalwart salva." });
    } catch (err: any) {
      setStalwartFeedback({ type: "err", text: err?.message || String(err) });
    } finally {
      setStalwartBusy(false);
    }
  };

  const handleStalwartLogin = async () => {
    setStalwartBusy(true);
    setStalwartFeedback(null);
    try {
      await saveStalwartConfig({
        issuer_url: stalwartIssuer.trim(),
        client_id: stalwartClientId.trim(),
        redirect_uri: stalwartRedirectUri.trim(),
        scopes: stalwartScopes.trim(),
      });

      const isLoopback =
        stalwartRedirectUri.trim().startsWith("http://127.0.0.1:") ||
        stalwartRedirectUri.trim().startsWith("http://localhost:");

      if (isLoopback) {
        const status = await loginWithStalwart();
        applyStalwartStatus(status);
        setStalwartFeedback({ type: "ok", text: "Autenticado no Stalwart com sucesso!" });
      } else {
        const req = await startStalwartLogin();
        await openUrl(req.authorize_url);
        setStalwartFeedback({
          type: "ok",
          text: "Navegador aberto. Conclua o login no Stalwart para retornar ao PDV.",
        });
      }
    } catch (err: any) {
      setStalwartFeedback({ type: "err", text: err?.message || String(err) });
    } finally {
      setStalwartBusy(false);
    }
  };

  const handleStalwartRefresh = async () => {
    setStalwartBusy(true);
    setStalwartFeedback(null);
    try {
      const status = await refreshStalwartToken();
      applyStalwartStatus(status);
      setStalwartFeedback({ type: "ok", text: "Token Stalwart renovado com sucesso." });
    } catch (err: any) {
      setStalwartFeedback({ type: "err", text: err?.message || String(err) });
    } finally {
      setStalwartBusy(false);
    }
  };

  const handleStalwartLogout = async () => {
    setStalwartBusy(true);
    setStalwartFeedback(null);
    try {
      const status = await logoutStalwart();
      applyStalwartStatus(status);
      setStalwartFeedback({ type: "ok", text: "Sessão Stalwart encerrada." });
    } catch (err: any) {
      setStalwartFeedback({ type: "err", text: err?.message || String(err) });
    } finally {
      setStalwartBusy(false);
    }
  };

  // Initialize TanStack Form
  const form = useForm({
    defaultValues: {
      blingClientId: preloadSettings.blingClientId,
      blingClientSecret: preloadSettings.blingClientSecret,
      blingRedirectUri: preloadSettings.blingRedirectUri,
      blingAuthCode: "",
      pixKey: preloadSettings.pixKey,
      pixName: preloadSettings.pixName,
      pixCity: preloadSettings.pixCity,
    },
    onSubmit: async ({ value }) => {
      await saveAllSettingsMutation.mutateAsync({
        clientId: value.blingClientId.trim(),
        clientSecret: value.blingClientSecret.trim(),
        redirectUri: value.blingRedirectUri.trim(),
        authCode: value.blingAuthCode.trim(),
        pixKey: normalizePixKey(value.pixKey),
        pixName: value.pixName.trim(),
        pixCity: value.pixCity.trim(),
      });

      // Clear the one-time auth code field after successful mutation
      form.setFieldValue("blingAuthCode", "");

      // Invalidate router context to fetch latest values in beforeLoad
      router.invalidate();

      try {
        for (const [key, val] of Object.entries(cardFees)) {
          await setSetting(key, val || "0");
        }
      } catch (err) {
        console.error("Erro ao salvar taxas:", err);
      }
    },
  });

  // Handle code parameter passed via OAuth redirect callback url
  useEffect(() => {
    if (code) {
      form.setFieldValue("blingAuthCode", code);
      setIsBlingAuthCodeGlow(true);

      // Focus and scroll to auth code field
      if (authCodeInputRef.current) {
        authCodeInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        authCodeInputRef.current.focus();
      }

      const timer = setTimeout(() => {
        setIsBlingAuthCodeGlow(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [code]);

  useEffect(() => {
    async function loadFees() {
      const brands = ["mastercard", "visa", "elo", "hipercard", "outros"];
      const columns = ["debito", "credito_1x", "credito_2x", "credito_3x"];
      const loaded: Record<string, string> = {};
      for (const brand of brands) {
        for (const col of columns) {
          const key = `fee_${col}_${brand}`;
          try {
            const val = await getSetting(key);
            loaded[key] = val || "0";
          } catch {
            loaded[key] = "0";
          }
        }
      }
      setCardFees(loaded);
    }
    loadFees();
  }, []);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6 animate-in fade-in duration-255">
      <div className="glass-panel rounded-2xl p-6 border border-white/5">
        <h2 className="text-lg font-bold text-slate-200">Configurações Gerais do Sistema</h2>
        <p className="text-xs text-slate-400 mt-1">
          Configure os parâmetros de funcionamento do ponto de venda e as chaves de integração ERP.
        </p>
      </div>

      <div className="flex-1 grid grid-cols-12 gap-6 min-h-0">
        <div className="col-span-12 glass-panel rounded-2xl border border-white/5 p-6 flex flex-col space-y-6 overflow-y-auto">
          {/* Stalwart OIDC + PKCE Auth Section */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-primary uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4.5 h-4.5 text-primary" />
              Autenticação Stalwart (OIDC + PKCE)
            </h3>

            <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-slate-200 text-sm">Conta Conectada</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {stalwartStatus?.is_authenticated ? (
                      <span className="text-emerald-400 font-medium">
                        ✅ Conectado como {stalwartStatus.user_email || stalwartStatus.user_name || stalwartStatus.user_sub || "usuário Stalwart"}
                        {stalwartStatus.expires_at
                          ? ` (expira em ${new Date(stalwartStatus.expires_at * 1000).toLocaleString("pt-BR")})`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        Nenhuma sessão Stalwart ativa. Configure o servidor e faça login com OIDC + PKCE (sem client secret).
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {stalwartStatus?.is_authenticated && stalwartStatus.has_refresh_token && (
                    <button
                      type="button"
                      disabled={stalwartBusy}
                      onClick={handleStalwartRefresh}
                      className="px-3 py-2 bg-white/5 hover:bg-white/10 text-slate-200 rounded-lg text-xs font-semibold border border-white/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Renovar Token
                    </button>
                  )}
                  {stalwartStatus?.is_authenticated && (
                    <button
                      type="button"
                      disabled={stalwartBusy}
                      onClick={handleStalwartLogout}
                      className="px-3 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 rounded-lg text-xs font-semibold border border-rose-500/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sair
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={stalwartBusy || !stalwartIssuer.trim()}
                    onClick={handleStalwartLogin}
                    className="px-4 py-2 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {stalwartBusy ? "Aguardando..." : "Entrar com Stalwart"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    URL do Servidor Stalwart (Issuer)
                  </label>
                  <input
                    type="text"
                    value={stalwartIssuer}
                    onChange={(e) => setStalwartIssuer(e.target.value)}
                    placeholder="https://mail.seudominio.com.br"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Client ID (Obrigatório para redirect HTTPS; opcional em loopback)
                  </label>
                  <input
                    type="text"
                    value={stalwartClientId}
                    onChange={(e) => setStalwartClientId(e.target.value)}
                    placeholder="fuso-pdv"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Redirect URI
                  </label>
                  <input
                    type="text"
                    value={stalwartRedirectUri}
                    onChange={(e) => setStalwartRedirectUri(e.target.value)}
                    placeholder="https://redirect.fusoferramentas.com.br/"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Scopes OIDC
                  </label>
                  <input
                    type="text"
                    value={stalwartScopes}
                    onChange={(e) => setStalwartScopes(e.target.value)}
                    placeholder="openid profile email offline_access"
                    className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="text-xs">
                  {stalwartFeedback && (
                    <span className={stalwartFeedback.type === "ok" ? "text-emerald-400" : "text-rose-400"}>
                      {stalwartFeedback.text}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={stalwartBusy}
                  onClick={handleSaveStalwartConfig}
                  className="px-3.5 py-2 bg-white/5 hover:bg-white/10 text-slate-200 rounded-lg text-xs font-semibold border border-white/10 cursor-pointer disabled:opacity-40"
                >
                  Salvar Config Stalwart
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-bold text-primary uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-primary" />
              Parâmetros do Bling ERP
            </h3>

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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                form.handleSubmit();
              }}
              className="space-y-4"
            >
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Monitor className="w-4.5 h-4.5 text-primary" />
                  Credenciais da API (Bling v3)
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <form.Field
                    name="blingClientId"
                    children={(field) => (
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Client ID</label>
                        <input
                          type="text"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder="Identificador do aplicativo Bling"
                          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                        />
                      </div>
                    )}
                  />
                  <form.Field
                    name="blingClientSecret"
                    children={(field) => (
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Client Secret</label>
                        <input
                          type="password"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder="Chave secreta do aplicativo Bling"
                          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                        />
                      </div>
                    )}
                  />
                </div>

                <form.Field
                  name="blingRedirectUri"
                  children={(field) => (
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">URI de Redirecionamento (Callback)</label>
                      <input
                        type="text"
                        required
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="Ex: pdv://oauth-callback ou http://localhost"
                        className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                      />
                    </div>
                  )}
                />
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
                    <form.Subscribe
                      selector={(state) => state.values.blingClientId}
                      children={(blingClientId) => (
                        <button
                          type="button"
                          disabled={!blingClientId?.trim()}
                          onClick={() => {
                            const deepLinkUrl = "pdv://oauth-callback";
                            const url = `https://www.bling.com.br/Api/v3/oauth/authorize?response_type=code&client_id=${blingClientId.trim()}&state=${encodeURIComponent(deepLinkUrl)}`;
                            openUrl(url).catch(err => console.error("Falha ao abrir navegador:", err));
                          }}
                          className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-lg text-xs font-bold border border-white/10 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          🔗 Abrir Link de Consentimento no Bling
                        </button>
                      )}
                    />
                  </div>
                </div>
                <p className="text-[9px] text-slate-500 leading-relaxed font-sans">
                  Acesse o link acima, autorize o aplicativo, copie o código gerado na URL de redirecionamento (o parâmetro `?code=`) e cole-o no campo abaixo.
                </p>

                <form.Field
                  name="blingAuthCode"
                  children={(field) => (
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">2. Código de Autorização (Uso único)</label>
                      <input
                        ref={authCodeInputRef}
                        type="text"
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="Insira o Código retornado na URL de redirecionamento"
                        className={`w-full px-3 py-2 bg-white/5 border rounded-lg text-slate-100 placeholder-slate-600 text-xs font-mono transition-all duration-500 ${
                          isBlingAuthCodeGlow
                            ? "border-primary ring-2 ring-primary/50 shadow-[0_0_15px_rgba(249,115,22,0.4)] bg-primary/5 animate-pulse"
                            : "border-white/10 focus:border-primary focus:ring-1 focus:ring-primary"
                        }`}
                      />
                    </div>
                  )}
                />
              </div>

              <form.Subscribe
                selector={(state) => [state.values.blingClientId, state.values.blingClientSecret]}
                children={([blingClientId, blingClientSecret]) => {
                  const hasCredentials = blingClientId?.trim() && blingClientSecret?.trim();
                  return (
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {!hasCredentials ? (
                        <span className="text-amber-400 font-medium">⚠️ Configuração incompleta: Insira o Client ID e Client Secret para iniciar a integração com o Bling.</span>
                      ) : isBlingIntegrated ? (
                        <span className="text-emerald-400 font-medium">✅ Integrado: Conexão active estabelecida com o Bling ERP v3.</span>
                      ) : (
                        <span className="text-amber-500 font-medium">⚠️ Ação Necessária: Credenciais salvas, mas é preciso colar um novo código de autorização e salvar para gerar os tokens de acesso.</span>
                      )}
                    </p>
                  );
                }}
              />

              {/* PIX Config Box */}
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Coins className="w-4.5 h-4.5 text-primary" />
                  Geração de QR Code PIX
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <form.Field
                    name="pixKey"
                    children={(field) => (
                      <div className="space-y-1.5 col-span-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Chave PIX</label>
                        <input
                          type="text"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder="CPF, CNPJ, Email ou Chave PIX"
                          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-mono"
                        />
                      </div>
                    )}
                  />
                  <form.Field
                    name="pixName"
                    children={(field) => (
                      <div className="space-y-1.5 col-span-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Nome Beneficiário</label>
                        <input
                          type="text"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value.slice(0, 25))}
                          placeholder="Nome para o QR Code (Max 25)"
                          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs"
                        />
                      </div>
                    )}
                  />
                  <form.Field
                    name="pixCity"
                    children={(field) => (
                      <div className="space-y-1.5 col-span-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">Cidade Beneficiário</label>
                        <input
                          type="text"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value.slice(0, 15))}
                          placeholder="Cidade para o QR Code (Max 15)"
                          className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs"
                        />
                      </div>
                    )}
                  />
                </div>
                <p className="text-[9px] text-slate-500 leading-relaxed font-sans">
                  ℹ️ Estes parâmetros são codificados de forma compatível com a especificação oficial do Banco Central do Brasil para geração de QR Codes estáticos em transferências do PIX.
                </p>
              </div>

              {/* Card Fees Config Box */}
              <div className="bg-white/2 border border-white/5 rounded-xl p-5 space-y-4">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <CreditCard className="w-4.5 h-4.5 text-primary" />
                  Taxas e Tarifas de Cartão (% por transação)
                </h4>
                <p className="text-[10px] text-slate-500 leading-relaxed font-sans">
                  Configure a porcentagem de taxa administrativa que é cobrada pela sua maquininha para cada bandeira e modalidade.
                  Estas taxas serão aplicadas como acréscimo no valor total da venda no momento do checkout e registradas como item da venda.
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-slate-300 text-xs">
                    <thead>
                      <tr className="border-b border-white/5 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                        <th className="py-2.5 px-3">Bandeira</th>
                        <th className="py-2.5 px-3">Débito</th>
                        <th className="py-2.5 px-3">Crédito 1x</th>
                        <th className="py-2.5 px-3">Crédito 2x</th>
                        <th className="py-2.5 px-3">Crédito 3x</th>
                      </tr>
                    </thead>
                    <tbody>
                      {["mastercard", "visa", "elo", "hipercard", "outros"].map((brand) => (
                        <tr key={brand} className="border-b border-white/5 hover:bg-white/2">
                          <td className="py-3 px-3 font-semibold capitalize">{brand === "outros" ? "Outras" : brand}</td>
                          {["debito", "credito_1x", "credito_2x", "credito_3x"].map((col) => {
                            const key = `fee_${col}_${brand}`;
                            return (
                              <td key={col} className="py-2 px-2">
                                <div className="relative flex items-center">
                                  <input
                                    type="text"
                                    value={cardFees[key] || "0"}
                                    onChange={(e) => {
                                      const val = e.target.value.replace(",", ".");
                                      if (val === "" || !isNaN(parseFloat(val))) {
                                        setCardFees(prev => ({ ...prev, [key]: val }));
                                      }
                                    }}
                                    placeholder="0.00"
                                    className="w-24 px-2 py-1.5 bg-white/5 border border-white/10 rounded text-slate-100 font-mono text-center text-xs focus:border-primary pr-5"
                                  />
                                  <span className="absolute right-2 text-[10px] text-slate-500 font-bold">%</span>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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

      </div>
    </div>
  );
}

export default SettingsView;
