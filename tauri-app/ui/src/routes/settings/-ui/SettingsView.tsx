import { useRef, useEffect, useState } from "react";
import { Sparkles, Monitor, Coins, CreditCard } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useAppContext } from "../../../context/AppContext";
import { normalizePixKey } from "../../../helpers/pix";
import { getSetting, setSetting } from "../../../lib/tauri";

export function SettingsView() {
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
    isBlingAuthCodeGlow,
    setIsBlingAuthCodeGlow,
  } = useAppContext();

  const authCodeInputRef = useRef<HTMLInputElement>(null);
  const [cardFees, setCardFees] = useState<Record<string, string>>({});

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

  useEffect(() => {
    if (isBlingAuthCodeGlow && authCodeInputRef.current) {
      // Scroll to input smoothly
      authCodeInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      authCodeInputRef.current.focus();

      // Clear the glow after 3 seconds
      const timer = setTimeout(() => {
        setIsBlingAuthCodeGlow(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isBlingAuthCodeGlow, setIsBlingAuthCodeGlow]);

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
        <div className="col-span-12 glass-panel rounded-2xl border border-white/5 p-6 flex flex-col space-y-6 overflow-y-auto">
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
              onSubmit={async (e) => {
                e.preventDefault();
                saveAllSettingsMutation.mutate({
                  clientId: configBlingClientId.trim(),
                  clientSecret: configBlingClientSecret.trim(),
                  redirectUri: configBlingRedirectUri.trim(),
                  authCode: configBlingAuthCode.trim(),
                  pixKey: normalizePixKey(configPixKey),
                  pixName: configPixName.trim(),
                  pixCity: configPixCity.trim(),
                });

                try {
                  for (const [key, value] of Object.entries(cardFees)) {
                    await setSetting(key, value || "0");
                  }
                } catch (err) {
                  console.error("Erro ao salvar taxas:", err);
                }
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
                    ref={authCodeInputRef}
                    type="text"
                    value={configBlingAuthCode}
                    onChange={(e) => setConfigBlingAuthCode(e.target.value)}
                    placeholder="Insira o Código retornado na URL de redirecionamento"
                    className={`w-full px-3 py-2 bg-white/5 border rounded-lg text-slate-100 placeholder-slate-600 text-xs font-mono transition-all duration-500 ${
                      isBlingAuthCodeGlow
                        ? "border-primary ring-2 ring-primary/50 shadow-[0_0_15px_rgba(249,115,22,0.4)] bg-primary/5 animate-pulse"
                        : "border-white/10 focus:border-primary focus:ring-1 focus:ring-primary"
                    }`}
                  />
                </div>
              </div>

              <p className="text-[10px] text-slate-500 leading-relaxed">
                {!configBlingClientId.trim() || !configBlingClientSecret.trim() ? (
                  <span className="text-amber-400 font-medium">⚠️ Configuração incompleta: Insira o Client ID e Client Secret para iniciar a integração com o Bling.</span>
                ) : isBlingIntegrated ? (
                  <span className="text-emerald-400 font-medium">✅ Integrado: Conexão active estabelecida com o Bling ERP v3.</span>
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
