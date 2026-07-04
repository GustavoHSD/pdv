import React, { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { RefreshCw, Info, Monitor, CreditCard, Coins, Bug } from "lucide-react";
import { testChannel } from "../../../lib/tauri";
import { ShadcnCombobox } from "../../../components/ShadcnCombobox";
import { useAppContext } from "../../../context/AppContext";
import {
  fetchBlingPaymentMethods,
  fetchBlingCategories,
  fetchBlingAccounts,
  fetchBlingDeposits,
  getSetting,
  setSetting,
  BlingPaymentMethod,
  BlingCategory,
  BlingAccount,
  BlingDeposit
} from "../../../lib/tauri";

export function BlingMappingView() {
  const { showToast, updateToast, isBlingEnabled, isBlingIntegrated } = useAppContext();

  // Queries to fetch options from Bling API v3
  const { data: paymentMethods = [] as BlingPaymentMethod[], isLoading: loadingPM, refetch: refetchPM, error: pmError } = useQuery({
    queryKey: ["bling-payment-methods"],
    queryFn: fetchBlingPaymentMethods,
    enabled: isBlingEnabled && isBlingIntegrated,
    retry: false,
  });

  const { data: categories = [] as BlingCategory[], isLoading: loadingCat, refetch: refetchCat, error: catError } = useQuery({
    queryKey: ["bling-categories"],
    queryFn: fetchBlingCategories,
    enabled: isBlingEnabled && isBlingIntegrated,
    retry: false,
  });

  const { data: accounts = [] as BlingAccount[], isLoading: loadingAcc, refetch: refetchAcc, error: accountsError } = useQuery({
    queryKey: ["bling-accounts"],
    queryFn: fetchBlingAccounts,
    enabled: isBlingEnabled && isBlingIntegrated,
    retry: false,
  });

  const { data: deposits = [] as BlingDeposit[], isLoading: loadingDep, refetch: refetchDep, error: depError } = useQuery({
    queryKey: ["bling-deposits"],
    queryFn: fetchBlingDeposits,
    enabled: isBlingEnabled && isBlingIntegrated,
    retry: false,
  });

  // Registrar erros de busca no console para facilitar o diagnóstico de falhas de comunicação com a API Bling
  useEffect(() => {
    if (pmError) {
      console.error("Erro ao carregar formas de pagamento do Bling:", pmError);
    }
  }, [pmError]);

  useEffect(() => {
    if (catError) {
      console.error("Erro ao carregar categorias do Bling:", catError);
    }
  }, [catError]);

  useEffect(() => {
    if (accountsError) {
      console.error("Erro ao carregar contas financeiras do Bling:", accountsError);
    }
  }, [accountsError]);

  useEffect(() => {
    if (depError) {
      console.error("Erro ao carregar depósitos do Bling:", depError);
    }
  }, [depError]);

  // Query to fetch mappings from settings database
  const { data: mappings, refetch: refetchMappings } = useQuery({
    queryKey: ["bling-mappings"],
    queryFn: async () => {
      const keys = [
        "bling_portador_id",
        "bling_categoria_id",
        "bling_deposito_id",
        "bling_payment_method_dinheiro",
        "bling_payment_method_pix",
        "bling_payment_method_credito",
        "bling_payment_method_debito",
        "bling_portador_dinheiro",
        "bling_portador_pix",
        "bling_portador_credito",
        "bling_portador_debito",
      ];
      const result: Record<string, string> = {};
      for (const key of keys) {
        result[key] = await getSetting(key);
      }
      return result;
    },
  });

  // Local state values
  const [selectedPortador, setSelectedPortador] = useState("");
  const [selectedCategoria, setSelectedCategoria] = useState("");
  const [selectedDeposito, setSelectedDeposito] = useState("");
  const [methodDinheiro, setMethodDinheiro] = useState("");
  const [methodPix, setMethodPix] = useState("");
  const [methodCredito, setMethodCredito] = useState("");
  const [methodDebito, setMethodDebito] = useState("");
  const [portadorDinheiro, setPortadorDinheiro] = useState("");
  const [portadorPix, setPortadorPix] = useState("");
  const [portadorCredito, setPortadorCredito] = useState("");
  const [portadorDebito, setPortadorDebito] = useState("");

  // Sync state with db loaded values
  useEffect(() => {
    if (mappings) {
      setSelectedPortador(mappings["bling_portador_id"] || "");
      setSelectedCategoria(mappings["bling_categoria_id"] || "");
      setSelectedDeposito(mappings["bling_deposito_id"] || "");
      setMethodDinheiro(mappings["bling_payment_method_dinheiro"] || "");
      setMethodPix(mappings["bling_payment_method_pix"] || "");
      setMethodCredito(mappings["bling_payment_method_credito"] || "");
      setMethodDebito(mappings["bling_payment_method_debito"] || "");
      setPortadorDinheiro(mappings["bling_portador_dinheiro"] || "");
      setPortadorPix(mappings["bling_portador_pix"] || "");
      setPortadorCredito(mappings["bling_portador_credito"] || "");
      setPortadorDebito(mappings["bling_portador_debito"] || "");
    }
  }, [mappings]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await setSetting("bling_portador_id", selectedPortador);
      await setSetting("bling_categoria_id", selectedCategoria);
      await setSetting("bling_deposito_id", selectedDeposito);
      await setSetting("bling_payment_method_dinheiro", methodDinheiro);
      await setSetting("bling_payment_method_pix", methodPix);
      await setSetting("bling_payment_method_credito", methodCredito);
      await setSetting("bling_payment_method_debito", methodDebito);
      await setSetting("bling_portador_dinheiro", portadorDinheiro);
      await setSetting("bling_portador_pix", portadorPix);
      await setSetting("bling_portador_credito", portadorCredito);
      await setSetting("bling_portador_debito", portadorDebito);
    },
    onSuccess: () => {
      showToast("Configurações de mapeamento salvas com sucesso!", "success");
      refetchMappings();
    },
    onError: (err: any) => {
      showToast(err.message || "Erro ao salvar configurações", "error");
    },
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPortador || !selectedCategoria || !selectedDeposito || !methodDinheiro || !methodPix || !methodCredito || !methodDebito) {
      showToast("Por favor, preencha todos os mapeamentos obrigatórios.", "error");
      return;
    }
    saveMutation.mutate();
  };

  const handleRefreshData = () => {
    refetchPM();
    refetchCat();
    refetchAcc();
    refetchDep();
    showToast("Dados do Bling recarregados.", "info");
  };

  const isBlingReady = isBlingEnabled && isBlingIntegrated;
  const isLoadingData = loadingPM || loadingCat || loadingAcc || loadingDep;

  if (isBlingReady && isLoadingData) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#181919]/60">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 text-primary animate-spin" />
          <span className="text-xs text-slate-400 font-medium">Carregando dados do Bling ERP...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#181919]/60 p-6 space-y-6 animate-in fade-in duration-255">
      <div className="glass-panel rounded-2xl p-6 border border-white/5 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-200">Mapeamento de Integração Bling</h2>
          <p className="text-xs text-slate-400 mt-1">
            Configure o portador, categoria e relacione os métodos de pagamento locais aos cadastrados no Bling ERP.
          </p>
        </div>
        {isBlingReady && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const id = showToast("Test Channel: starting...", "info");
                testChannel((progress) => {
                  updateToast(id, { message: `Test Channel: ${progress.message}`, progress: progress.progress });
                  if (progress.status === "completed") {
                    updateToast(id, { message: "Test channel completed!", progress: 1, type: "success" });
                  } else if (progress.status === "failed") {
                    updateToast(id, { message: "Test channel failed!", progress: 1, type: "error" });
                  }
                });
              }}
              className="flex items-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer border border-white/10"
            >
              <Bug className="w-4 h-4" />
              Test Channel
            </button>
            <button
              onClick={handleRefreshData}
              className="flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-semibold hover:bg-white/10 hover:border-white/20 transition-all text-slate-300 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Recarregar Opções
            </button>
          </div>
        )}
      </div>

      {!isBlingReady ? (
        <div className="glass-panel rounded-2xl border border-white/5 p-8 flex flex-col items-center justify-center text-center space-y-4 max-w-lg mx-auto mt-12">
          <Info className="w-12 h-12 text-amber-500 animate-pulse" />
          <h3 className="text-base font-bold text-slate-200">Integração do Bling Inativa</h3>
          <p className="text-xs text-slate-400 font-medium">
            É necessário ativar a Sincronização do Bling ERP e configurar as credenciais de API nas <strong>Configurações</strong> antes de gerenciar o mapeamento financeiro.
          </p>
          <RouterLink
            to="/settings"
            className="px-5 py-2.5 bg-primary hover:bg-primary-hover text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-orange-955/20 cursor-pointer"
          >
            Ir para Configurações
          </RouterLink>
        </div>
      ) : (
        <form onSubmit={handleSave} className="flex-1 flex flex-col space-y-6 min-h-0 overflow-y-auto">
          <div className="grid grid-cols-12 gap-6">
            
            {/* Seção 1: Configurações Gerais de Portador e Categoria */}
            <div className="col-span-12 md:col-span-6 glass-panel rounded-2xl border border-white/5 p-6 space-y-4">
              <h3 className="text-sm font-bold text-primary uppercase tracking-wider flex items-center gap-2">
                <Monitor className="w-4.5 h-4.5 text-primary" />
                Configurações Financeiras Padrão
              </h3>
              
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Portador Padrão (Conta Financeira)
                  </label>
                  <ShadcnCombobox
                    value={selectedPortador}
                    onChange={setSelectedPortador}
                    options={accounts.map((acc) => ({
                      value: acc.id.toString(),
                      label: `${acc.descricao} (${acc.tipo || "Geral"})`
                    }))}
                    placeholder="Selecione um portador"
                  />
                  <p className="text-[10px] text-slate-500 font-medium">
                    Especifica onde o valor será movimentado no Bling por padrão.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Categoria Padrão (Plano de Contas)
                  </label>
                  <ShadcnCombobox
                    value={selectedCategoria}
                    onChange={setSelectedCategoria}
                    options={categories.map((cat) => ({
                      value: cat.id.toString(),
                      label: cat.descricao
                    }))}
                    placeholder="Selecione uma categoria"
                  />
                  <p className="text-[10px] text-slate-500 font-medium">
                    Categoria financeira (Plano de Contas) padrão para classificar as receitas no Bling.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Depósito Padrão (Para Estoque)
                  </label>
                  <ShadcnCombobox
                    value={selectedDeposito}
                    onChange={setSelectedDeposito}
                    options={deposits.map((dep) => ({
                      value: dep.id.toString(),
                      label: dep.descricao
                    }))}
                    placeholder="Selecione um depósito"
                  />
                  <p className="text-[10px] text-slate-500 font-medium">
                    Especifica de qual depósito o estoque será baixado no Bling.
                  </p>
                </div>
              </div>
            </div>

            {/* Seção 2: Mapeamento de Métodos de Pagamento */}
            <div className="col-span-12 md:col-span-6 glass-panel rounded-2xl border border-white/5 p-6 space-y-4">
              <h3 className="text-sm font-bold text-primary uppercase tracking-wider flex items-center gap-2">
                <CreditCard className="w-4.5 h-4.5 text-primary" />
                Mapeamento de Métodos de Pagamento
              </h3>
              
              <div className="space-y-6">
                
                {/* Mapeamento Dinheiro */}
                <div className="space-y-2 pb-4 border-b border-white/5 last:border-0 last:pb-0">
                  <span className="text-xs text-slate-300 font-semibold flex items-center gap-2">
                    <Coins className="w-4 h-4 text-emerald-400" />
                    Dinheiro (Local)
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Forma de Pagamento Bling</span>
                      <ShadcnCombobox
                        value={methodDinheiro}
                        onChange={setMethodDinheiro}
                        options={paymentMethods.map((pm) => ({
                          value: pm.id.toString(),
                          label: pm.descricao
                        }))}
                        placeholder="Selecionar Bling Option"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Portador (Sobrescreve Padrão)</span>
                      <ShadcnCombobox
                        value={portadorDinheiro}
                        onChange={setPortadorDinheiro}
                        options={[
                          { value: "", label: "Usar Portador Padrão" },
                          ...accounts.map((acc) => ({
                            value: acc.id.toString(),
                            label: `${acc.descricao} (${acc.tipo || "Geral"})`
                          }))
                        ]}
                        placeholder="Usar Portador Padrão"
                      />
                    </div>
                  </div>
                </div>

                {/* Mapeamento Pix */}
                <div className="space-y-2 pb-4 border-b border-white/5 last:border-0 last:pb-0">
                  <span className="text-xs text-slate-300 font-semibold flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-cyan-400" />
                    PIX (Local)
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Forma de Pagamento Bling</span>
                      <ShadcnCombobox
                        value={methodPix}
                        onChange={setMethodPix}
                        options={paymentMethods.map((pm) => ({
                          value: pm.id.toString(),
                          label: pm.descricao
                        }))}
                        placeholder="Selecionar Bling Option"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Portador (Sobrescreve Padrão)</span>
                      <ShadcnCombobox
                        value={portadorPix}
                        onChange={setPortadorPix}
                        options={[
                          { value: "", label: "Usar Portador Padrão" },
                          ...accounts.map((acc) => ({
                            value: acc.id.toString(),
                            label: `${acc.descricao} (${acc.tipo || "Geral"})`
                          }))
                        ]}
                        placeholder="Usar Portador Padrão"
                      />
                    </div>
                  </div>
                </div>

                {/* Mapeamento Crédito */}
                <div className="space-y-2 pb-4 border-b border-white/5 last:border-0 last:pb-0">
                  <span className="text-xs text-slate-300 font-semibold flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" />
                    Crédito (Local)
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Forma de Pagamento Bling</span>
                      <ShadcnCombobox
                        value={methodCredito}
                        onChange={setMethodCredito}
                        options={paymentMethods.map((pm) => ({
                          value: pm.id.toString(),
                          label: pm.descricao
                        }))}
                        placeholder="Selecionar Bling Option"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Portador (Sobrescreve Padrão)</span>
                      <ShadcnCombobox
                        value={portadorCredito}
                        onChange={setPortadorCredito}
                        options={[
                          { value: "", label: "Usar Portador Padrão" },
                          ...accounts.map((acc) => ({
                            value: acc.id.toString(),
                            label: `${acc.descricao} (${acc.tipo || "Geral"})`
                          }))
                        ]}
                        placeholder="Usar Portador Padrão"
                      />
                    </div>
                  </div>
                </div>

                {/* Mapeamento Débito */}
                <div className="space-y-2 pb-4 border-b border-white/5 last:border-0 last:pb-0">
                  <span className="text-xs text-slate-300 font-semibold flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-400" />
                    Débito (Local)
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Forma de Pagamento Bling</span>
                      <ShadcnCombobox
                        value={methodDebito}
                        onChange={setMethodDebito}
                        options={paymentMethods.map((pm) => ({
                          value: pm.id.toString(),
                          label: pm.descricao
                        }))}
                        placeholder="Selecionar Bling Option"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[9px] text-slate-400 uppercase font-semibold block">Portador (Sobrescreve Padrão)</span>
                      <ShadcnCombobox
                        value={portadorDebito}
                        onChange={setPortadorDebito}
                        options={[
                          { value: "", label: "Usar Portador Padrão" },
                          ...accounts.map((acc) => ({
                            value: acc.id.toString(),
                            label: `${acc.descricao} (${acc.tipo || "Geral"})`
                          }))
                        ]}
                        placeholder="Usar Portador Padrão"
                      />
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>

          {/* Action buttons */}
          <div className="flex justify-end gap-3 pt-4 border-t border-white/5">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="px-6 py-3 bg-primary hover:bg-primary-hover disabled:bg-slate-700 text-white font-bold rounded-xl text-xs tracking-wider uppercase transition-all shadow-lg shadow-orange-955/20 cursor-pointer"
            >
              {saveMutation.isPending ? "Salvando..." : "Salvar Configurações"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default BlingMappingView;
