// Logica principal da aplicacao Vue 3 (estado, calculos, edicao e sincronizacao)
(() => {
    const { createApp, ref, computed, onMounted } = Vue;
    const { MONTH_NAMES, DEFAULT_CONFIG } = window.App.Config;
    const {
        keyOf, parseKey, addMonths, generateWeeks,
        arredondar2, somar, formatCurrency, formatPercent, formatDate,
        generateUUID, msgErro
    } = window.App.Utils;
    const Storage = window.App.Storage;
    const SupabaseService = window.App.SupabaseService;

    createApp({
        setup() {
            const hoje = new Date();
            const currentKey = keyOf(hoje.getFullYear(), hoje.getMonth());

            // --- ESTADO GLOBAL NORMALIZADO ---
            const localState = Storage.loadState();
            const config = ref({ ...DEFAULT_CONFIG, ...localState.config });
            const categorias = ref(localState.categorias || []);
            const gastosFixosPadrao = ref(localState.gastosFixosPadrao || []);
            const fontesRenda = ref(localState.fontesRenda || []);
            const store = ref(localState.meses || {});
            const selectedKey = ref(currentKey);

            const persistirEstadoLocal = () => {
                Storage.saveState({
                    config: config.value,
                    categorias: categorias.value,
                    gastosFixosPadrao: gastosFixosPadrao.value,
                    fontesRenda: fontesRenda.value,
                    meses: store.value
                });
            };

            // --- BANCO DE DADOS / AUTENTICACAO ---
            const sbConfigurado = SupabaseService.isConfigured();
            const sb = SupabaseService.createClient();
            const usuario = ref(null);
            const verificandoSessao = ref(sbConfigurado);
            const modoLocal = ref(false);
            const statusSync = ref('');
            const ultimoErro = ref('');
            const loginEmail = ref('');
            const loginSenha = ref('');
            const loginErro = ref('');
            const carregandoLogin = ref(false);

            const precisaLogin = computed(() =>
                sbConfigurado && !verificandoSessao.value && !usuario.value && !modoLocal.value
            );

            const syncInfo = computed(() => {
                const mapa = {
                    pendente:      { texto: 'salvando…',                   cor: 'text-neutral-600', icone: 'fas fa-cloud-arrow-up' },
                    sincronizando: { texto: 'sincronizando…',              cor: 'text-neutral-600', icone: 'fas fa-rotate fa-spin' },
                    salvo:         { texto: 'sincronizado',                cor: 'text-emerald-700', icone: 'fas fa-check' },
                    erro:          { texto: 'erro ao sincronizar (local)', cor: 'text-rose-600',    icone: 'fas fa-triangle-exclamation' }
                };
                return mapa[statusSync.value] || { texto: 'conectado', cor: 'text-neutral-500', icone: 'fas fa-cloud' };
            });

            const avisoConfig = computed(() => {
                if (!window.App.Config.SUPABASE_URL || !window.App.Config.SUPABASE_ANON_KEY) {
                    return 'Banco desligado: SUPABASE_URL e SUPABASE_ANON_KEY estão vazios. Seus dados estão sendo salvos SÓ neste navegador.';
                }
                if (!window.supabase) {
                    return 'Não consegui carregar a biblioteca do banco (sem internet ou bloqueio). Seus dados estão sendo salvos SÓ neste navegador.';
                }
                if (modoLocal.value && !usuario.value) {
                    return 'Modo local: nada está sendo sincronizado com o banco. Seus dados estão sendo salvos SÓ neste navegador.';
                }
                return '';
            });

            const podeSincronizar = () => !!(sb && usuario.value && !modoLocal.value);

            const executarSync = async (fn) => {
                if (!podeSincronizar()) return null;
                statusSync.value = 'sincronizando';
                try {
                    const res = await fn();
                    ultimoErro.value = '';
                    statusSync.value = 'salvo';
                    return res;
                } catch (e) {
                    console.warn('Erro de sincronização:', e);
                    ultimoErro.value = msgErro(e);
                    statusSync.value = 'erro';
                    return null;
                }
            };

            // --- NAVEGACAO DE MESES ---
            const selectedMonthName = computed(() => {
                const { year, month } = parseKey(selectedKey.value);
                return `${MONTH_NAMES[month]} de ${year}`;
            });

            const monthTabs = computed(() => {
                const futuros = Math.max(0, Math.min(12, Number(config.value.mesesFuturosVisiveis ?? 2)));
                const keys = new Set([
                    ...Object.keys(store.value).filter((k) => k < currentKey),
                    currentKey
                ]);
                for (let i = 1; i <= futuros; i++) {
                    keys.add(addMonths(currentKey, i));
                }
                for (const k of Object.keys(store.value)) {
                    if (k > currentKey) keys.add(k);
                }
                return [...keys].sort().map((k) => {
                    const { year, month } = parseKey(k);
                    return {
                        key: k,
                        label: `${MONTH_NAMES[month].slice(0, 3)}/${String(year).slice(2)}`,
                        tag: k === currentKey ? 'atual' : (k > currentKey ? 'planejar' : 'fechado')
                    };
                });
            });

            // --- ESTADO DO MES ABERTO ---
            const totalCaixinha = ref(config.value.totalCaixinhaPadrao);
            const totalGastosSemanal = ref(config.value.totalGastosSemanalPadrao);
            const investimentoInicial = ref(config.value.investimentoInicialPadrao);

            const fixedExpenses = ref([]);
            const personalExpenses = ref([]);
            const investimentosGastos = ref([]);
            const weeks = ref([]);
            const weeklyExpenses = ref([]);
            const expandedFixedGroups = ref({});

            // Campos de inclusao
            const newFixedName = ref('');
            const newFixedValue = ref('');
            const newFixedStatus = ref('pendente');

            const newPersonalName = ref('');
            const newPersonalValue = ref('');
            const newPersonalStatus = ref('pendente');

            const novoInvNome = ref('');
            const novoInvValor = ref('');
            const novoInvStatus = ref('pendente');

            // Edicao inline de lancamento
            const editingId = ref(null);
            const editForm = ref({ nome: '', valor: '' });

            const novaRendaMesNome = ref('');
            const novaRendaMesValor = ref('');
            const editingRendaId = ref(null);
            const editRendaForm = ref({ nome: '', valor: '' });
            const rendasMes = ref([]);

            const iniciarEdicao = (item) => {
                editingId.value = item.id;
                editForm.value = { nome: item.nome, valor: Number(item.valor) || 0 };
            };

            const cancelarEdicao = () => {
                editingId.value = null;
                editForm.value = { nome: '', valor: '' };
            };

            // --- CALCULOS DE RENDA & SUGESTAO DE CAIXINHA / INVESTIMENTO ---
            const rendaTotal = computed(() => {
                return arredondar2(
                    fontesRenda.value
                        .filter((f) => f.ativo !== false)
                        .reduce((acc, f) => acc + Number(f.valor || 0), 0)
                );
            });

            const rendaTotalMes = computed(() => {
                return arredondar2(
                    rendasMes.value.reduce((acc, r) => acc + Number(r.valor || 0), 0)
                );
            });

            const calcularSugestoes = (totalRenda, gastoSemanal, metaInvPct) => {
                const total = Number(totalRenda) || 0;
                const pctInv = Number(metaInvPct ?? 30);
                const pctRestante = Math.max(0, 100 - pctInv);
                const inv = arredondar2(total * (pctInv / 100));
                const caixinha = arredondar2(Math.max(0, total * (pctRestante / 100) - (Number(gastoSemanal) || 0)));
                return { inv, caixinha };
            };

            const investimentoSugerido = computed(() =>
                calcularSugestoes(rendaTotal.value, config.value.totalGastosSemanalPadrao, config.value.metaInvestimentoPct).inv
            );
            const caixinhaSugerida = computed(() =>
                calcularSugestoes(rendaTotal.value, config.value.totalGastosSemanalPadrao, config.value.metaInvestimentoPct).caixinha
            );

            // Constroi um mes rascunho a partir dos parametros padrao sem gravar no banco ainda
            const criarMesRascunho = (key) => {
                const lancamentos = gastosFixosPadrao.value
                    .filter((g) => g.ativo !== false)
                    .map((g) => ({
                        id: generateUUID(),
                        tipo: 'fixo',
                        categoriaId: g.categoriaId || null,
                        nome: g.nome,
                        valor: Number(g.valor) || 0,
                        status: g.statusPadrao === 'pago' ? 'pago' : 'pendente'
                    }));

                const rendas = fontesRenda.value
                    .filter((f) => f.ativo !== false)
                    .map((f) => ({
                        id: generateUUID(),
                        nome: f.nome,
                        valor: Number(f.valor) || 0
                    }));

                const usaRenda = rendaTotal.value > 0;
                return {
                    id: null,
                    mes: key,
                    totalGastosSemanal: Number(config.value.totalGastosSemanalPadrao) || 0,
                    totalCaixinha: usaRenda ? caixinhaSugerida.value : (Number(config.value.totalCaixinhaPadrao) || 0),
                    investimentoInicial: usaRenda ? investimentoSugerido.value : (Number(config.value.investimentoInicialPadrao) || 0),
                    weeklyExpenses: [],
                    lancamentos,
                    rendas
                };
            };

            const sincronizarStoreDoMesAtual = (key) => {
                const atual = store.value[key] || criarMesRascunho(key);
                store.value[key] = {
                    ...atual,
                    mes: key,
                    totalGastosSemanal: Number(totalGastosSemanal.value) || 0,
                    totalCaixinha: Number(totalCaixinha.value) || 0,
                    investimentoInicial: Number(investimentoInicial.value) || 0,
                    weeklyExpenses: weeklyExpenses.value.map((v) => Number(v) || 0),
                    lancamentos: [
                        ...fixedExpenses.value.map((x) => ({ ...x, tipo: 'fixo' })),
                        ...personalExpenses.value.map((x) => ({ ...x, tipo: 'pessoal' })),
                        ...investimentosGastos.value.map((x) => ({ ...x, tipo: 'investimento' }))
                    ],
                    rendas: rendasMes.value.map((r) => ({ ...r }))
                };
                persistirEstadoLocal();
                return store.value[key];
            };

            const monthEnsureLocks = {};

            // Garante que o mes exista em meses_orcamento no Supabase antes de inserir filhos
            const ensureMonthInDb = async (key) => {
                const mesObj = sincronizarStoreDoMesAtual(key);
                if (!podeSincronizar()) return null;
                if (mesObj.id) return mesObj.id;

                if (monthEnsureLocks[key]) {
                    return monthEnsureLocks[key];
                }

                monthEnsureLocks[key] = (async () => {
                    const row = await SupabaseService.upsertMes(sb, usuario.value.id, mesObj);
                    mesObj.id = row.id;

                    // Se o rascunho ja tinha lancamentos padrao, grava todos na primeira materializacao
                    if (mesObj.lancamentos.length > 0) {
                        await SupabaseService.inserirLancamentos(sb, usuario.value.id, row.id, mesObj.lancamentos);
                    }

                    // Se o rascunho ja tinha rendas padrao, grava todas na primeira materializacao
                    if (Array.isArray(mesObj.rendas) && mesObj.rendas.length > 0) {
                        await SupabaseService.inserirRendasMes(sb, usuario.value.id, row.id, mesObj.rendas);
                    }

                    // Grava gastos semanais nao zerados caso ja existam
                    for (let i = 0; i < mesObj.weeklyExpenses.length; i++) {
                        const val = Number(mesObj.weeklyExpenses[i]) || 0;
                        if (val !== 0) {
                            await SupabaseService.upsertGastoSemanal(sb, usuario.value.id, row.id, i + 1, val);
                        }
                    }

                    persistirEstadoLocal();
                    return row.id;
                })();

                try {
                    return await monthEnsureLocks[key];
                } finally {
                    delete monthEnsureLocks[key];
                }
            };

            const carregarMes = (key) => {
                cancelarEdicao();
                editingRendaId.value = null;
                editRendaForm.value = { nome: '', valor: '' };
                const { year, month } = parseKey(key);
                const generated = generateWeeks(year, month);
                weeks.value = generated;

                const salvo = store.value[key];
                const d = salvo || criarMesRascunho(key);

                totalGastosSemanal.value = Number(d.totalGastosSemanal ?? config.value.totalGastosSemanalPadrao);
                totalCaixinha.value = Number(d.totalCaixinha ?? config.value.totalCaixinhaPadrao);
                investimentoInicial.value = Number(d.investimentoInicial ?? config.value.investimentoInicialPadrao);

                const lancs = Array.isArray(d.lancamentos) ? d.lancamentos : [];
                fixedExpenses.value = lancs.filter((l) => l.tipo === 'fixo').map((l) => ({ ...l }));
                personalExpenses.value = lancs.filter((l) => l.tipo === 'pessoal').map((l) => ({ ...l }));
                investimentosGastos.value = lancs.filter((l) => l.tipo === 'investimento').map((l) => ({ ...l }));
                rendasMes.value = Array.isArray(d.rendas) ? d.rendas.map((r) => ({ ...r })) : [];
                weeklyExpenses.value = generated.map((_, i) => Number(d.weeklyExpenses?.[i] || 0));
                expandedFixedGroups.value = {};
            };

            const selecionarMes = (key) => {
                if (key === selectedKey.value) return;
                selectedKey.value = key;
                carregarMes(key);
            };

            // --- DEBOUNCE PARA PARAMETROS E SEMANAS ---
            let timerParams = null;
            const onParamChange = () => {
                const key = selectedKey.value;
                const mesObj = sincronizarStoreDoMesAtual(key);
                if (!podeSincronizar()) return;
                statusSync.value = 'pendente';
                clearTimeout(timerParams);
                timerParams = setTimeout(() => {
                    executarSync(async () => {
                        if (!mesObj.id) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.upsertMes(sb, usuario.value.id, mesObj);
                        }
                    });
                }, 500);
            };

            const weeklyTimers = {};
            const onWeeklyExpenseChange = (index) => {
                const key = selectedKey.value;
                const mesObj = sincronizarStoreDoMesAtual(key);
                const valor = Number(weeklyExpenses.value[index]) || 0;
                if (!podeSincronizar()) return;
                statusSync.value = 'pendente';
                clearTimeout(weeklyTimers[index]);
                weeklyTimers[index] = setTimeout(() => {
                    executarSync(async () => {
                        const mesId = await ensureMonthInDb(key);
                        if (mesId) {
                            await SupabaseService.upsertGastoSemanal(sb, usuario.value.id, mesId, index + 1, valor);
                        } else if (mesObj.id) {
                            await SupabaseService.upsertGastoSemanal(sb, usuario.value.id, mesObj.id, index + 1, valor);
                        }
                    });
                }, 500);
            };

            // --- OPCOES / SUGESTOES DE GASTO FIXO ---
            const opcoesGastosFixos = computed(() => categorias.value.map((c) => c.nome));

            const sugestoesGastosFixos = computed(() => {
                const seen = new Set();
                const lista = [];
                for (const item of [...gastosFixosPadrao.value, ...categorias.value]) {
                    const nome = String(item?.nome || '').trim();
                    if (!nome) continue;
                    const key = nome.toLowerCase();
                    if (!seen.has(key)) {
                        seen.add(key);
                        lista.push(nome);
                    }
                }
                return lista;
            });

            const onSelectFixedSuggestion = () => {
                const norm = String(newFixedName.value || '').trim().toLowerCase();
                if (!norm) return;
                const match = gastosFixosPadrao.value.find((g) => String(g.nome || '').trim().toLowerCase() === norm);
                if (match && (newFixedValue.value === '' || newFixedValue.value === null)) {
                    newFixedValue.value = Number(match.valor) || 0;
                    newFixedStatus.value = match.statusPadrao === 'pago' ? 'pago' : 'pendente';
                }
            };

            const findCategoriaByNome = (nome) => {
                const norm = String(nome || '').trim().toLowerCase();
                return categorias.value.find((c) => c.nome.toLowerCase() === norm) || null;
            };

            // --- OPERACOES DE LANCAMENTOS ---
            const criarLancamento = async (tipo, nome, valor, status, listaRef) => {
                const nomeLimpo = String(nome || '').trim();
                if (!nomeLimpo || valor === '' || valor === null || Number.isNaN(Number(valor))) return false;

                const cat = tipo === 'fixo' ? findCategoriaByNome(nomeLimpo) : null;
                const novoItem = {
                    id: generateUUID(),
                    tipo,
                    categoriaId: cat ? cat.id : null,
                    nome: nomeLimpo,
                    valor: Number(valor),
                    status: status === 'pago' ? 'pago' : 'pendente'
                };

                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                listaRef.value.push(novoItem);
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        const mesId = await ensureMonthInDb(key);
                        // Se o mes ja existia no DB, insere apenas este novo item;
                        // caso contrario, ensureMonthInDb acabou de inserir todos os lancamentos do rascunho.
                        if (mesExistiaNoDb && mesId) {
                            await SupabaseService.inserirLancamentos(sb, usuario.value.id, mesId, [novoItem]);
                        }
                    });
                }
                return true;
            };

            const removerLancamento = async (id, listaRef) => {
                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                listaRef.value = listaRef.value.filter((x) => x.id !== id);
                if (editingId.value === id) cancelarEdicao();
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        if (!mesExistiaNoDb) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.excluirLancamento(sb, id);
                        }
                    });
                }
            };

            const alternarStatus = async (item) => {
                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                item.status = item.status === 'pendente' ? 'pago' : 'pendente';
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        if (!mesExistiaNoDb) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.atualizarLancamento(sb, item.id, { status: item.status });
                        }
                    });
                }
            };

            const salvarEdicao = async (item) => {
                const nomeLimpo = String(editForm.value.nome || '').trim();
                const valorNum = Number(editForm.value.valor);
                if (!nomeLimpo || Number.isNaN(valorNum)) return;

                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);
                const cat = item.tipo === 'fixo' ? findCategoriaByNome(nomeLimpo) : null;

                item.nome = nomeLimpo;
                item.valor = valorNum;
                if (item.tipo === 'fixo') {
                    item.categoriaId = cat ? cat.id : null;
                }

                cancelarEdicao();
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        if (!mesExistiaNoDb) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.atualizarLancamento(sb, item.id, {
                                nome: item.nome,
                                valor: item.valor,
                                categoriaId: item.categoriaId
                            });
                        }
                    });
                }
            };

            const addFixed = async () => {
                const ok = await criarLancamento('fixo', newFixedName.value, newFixedValue.value, newFixedStatus.value, fixedExpenses);
                if (ok) {
                    newFixedName.value = '';
                    newFixedValue.value = '';
                }
            };
            const removeFixed = (id) => removerLancamento(id, fixedExpenses);

            const addPersonal = async () => {
                const ok = await criarLancamento('pessoal', newPersonalName.value, newPersonalValue.value, newPersonalStatus.value, personalExpenses);
                if (ok) {
                    newPersonalName.value = '';
                    newPersonalValue.value = '';
                }
            };
            const removePersonal = (id) => removerLancamento(id, personalExpenses);

            const addInv = async () => {
                const ok = await criarLancamento('investimento', novoInvNome.value, novoInvValor.value, novoInvStatus.value, investimentosGastos);
                if (ok) {
                    novoInvNome.value = '';
                    novoInvValor.value = '';
                }
            };
            const removeInv = (id) => removerLancamento(id, investimentosGastos);

            // --- AGRUPAMENTOS E COMPUTEDS DE GASTOS ---
            const totalFixed = computed(() => somar(fixedExpenses.value));
            const fixedFuturos = computed(() => fixedExpenses.value.filter((x) => x.status === 'pendente'));
            const fixedPagos = computed(() => fixedExpenses.value.filter((x) => x.status !== 'pendente'));
            const totalFixedFuturos = computed(() => somar(fixedFuturos.value));
            const totalFixedPagos = computed(() => somar(fixedPagos.value));

            const toggleFixedGroup = (key) => {
                expandedFixedGroups.value[key] = !expandedFixedGroups.value[key];
            };

            const fixedPaidGrouped = computed(() => {
                const mapa = new Map();
                for (const item of fixedPagos.value) {
                    const nome = (item.nome || '').trim();
                    const key = nome.toLowerCase();
                    if (!mapa.has(key)) {
                        mapa.set(key, { key, nome, total: 0, itens: [] });
                    }
                    const grupo = mapa.get(key);
                    grupo.itens.push(item);
                    grupo.total += Number(item.valor || 0);
                }
                return [...mapa.values()];
            });

            const totalPersonal = computed(() => somar(personalExpenses.value));
            const personalGroups = computed(() => {
                const futuros = personalExpenses.value.filter((x) => x.status === 'pendente');
                const gastos = personalExpenses.value.filter((x) => x.status !== 'pendente');
                return [
                    { key: 'pendente', nome: 'Futuros', icone: 'fas fa-hourglass-half', itens: futuros, total: somar(futuros) },
                    { key: 'pago', nome: 'Já gastos', icone: 'fas fa-circle-check', itens: gastos, total: somar(gastos) }
                ];
            });

            const invGroups = computed(() => {
                const pendentes = investimentosGastos.value.filter((x) => x.status === 'pendente');
                const saidas = investimentosGastos.value.filter((x) => x.status !== 'pendente');
                return [
                    { key: 'pendente', nome: 'Pendentes', icone: 'fas fa-hourglass-half', itens: pendentes, total: somar(pendentes) },
                    { key: 'pago', nome: 'Já saiu', icone: 'fas fa-circle-check', itens: saidas, total: somar(saidas) }
                ];
            });

            // --- CALCULOS SEMANAIS ---
            const saldoPorSemana = computed(() => {
                let totalSemanas = weeks.value.length;

                if (totalSemanas > 0) {
                    const primeiraSemana = weeks.value[0];
                    const ultimaSemana = weeks.value[totalSemanas - 1];

                    const primeiraIgual = primeiraSemana.start.getTime() === primeiraSemana.end.getTime();
                    const ultimaIgual = ultimaSemana.start.getTime() === ultimaSemana.end.getTime();

                    if (primeiraIgual) totalSemanas -= 1;
                    if (ultimaIgual && weeks.value.length > 1) totalSemanas -= 1;
                }

                if (totalSemanas <= 0) totalSemanas = 1;
                return (Number(totalGastosSemanal.value) || 0) / totalSemanas;
            });

            const qtdSemanasFuturas = computed(() => {
                const d = new Date();
                const hojeMeia = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
                return weeks.value.filter((w) =>
                    w.start.getTime() > hojeMeia && w.start.getTime() !== w.end.getTime()
                ).length;
            });

            const totalSemanasFuturas = computed(() => qtdSemanasFuturas.value * saldoPorSemana.value);

            const weekCalculations = computed(() => {
                const results = [];
                let saldoAtual = Math.max(0, Number(totalCaixinha.value || 0) - totalFixed.value - totalPersonal.value);

                for (let i = 0; i < weeks.value.length; i++) {
                    const semanasRestantes = weeks.value.length - i;
                    const rateioSemana = saldoAtual / semanasRestantes;
                    const gasto = Number(weeklyExpenses.value[i] || 0);
                    const restante = rateioSemana - gasto;

                    results.push({
                        ...weeks.value[i],
                        saldoCaixinhaAtual: saldoAtual,
                        saldoExtraSemana: rateioSemana,
                        saldoExtraRestante: restante
                    });

                    saldoAtual = saldoAtual - gasto;
                }
                return results;
            });

            // --- EXCEDENTE DA CAIXINHA & INVESTIMENTOS ---
            const weeklyExtrasList = computed(() => {
                return weeklyExpenses.value
                    .map((valor, index) => ({
                        key: `sem-${index}`,
                        nome: `Extra — Semana ${index + 1}`,
                        valor: Number(valor || 0)
                    }))
                    .filter((item) => item.valor > 0);
            });

            const totalWeeklyExtra = computed(() => {
                return weeklyExpenses.value.reduce((acc, v) => acc + Number(v || 0), 0);
            });

            const totalPersonalComExtras = computed(() => totalPersonal.value + totalWeeklyExtra.value);

            const excedenteFixos = computed(() => arredondar2(Math.max(0, totalFixed.value - Number(totalCaixinha.value || 0))));
            const caixinhaAposFixos = computed(() => Math.max(0, Number(totalCaixinha.value || 0) - totalFixed.value));
            const excedentePessoais = computed(() => arredondar2(Math.max(0, totalPersonalComExtras.value - caixinhaAposFixos.value)));
            const excedenteCaixinha = computed(() => arredondar2(excedenteFixos.value + excedentePessoais.value));

            const saidasExcedente = computed(() => {
                const lista = [];
                if (excedenteFixos.value > 0) {
                    lista.push({ key: 'fixos', nome: 'Excedente — Gastos Fixos', valor: excedenteFixos.value });
                }
                if (excedentePessoais.value > 0) {
                    lista.push({ key: 'pessoais', nome: 'Excedente — Gastos Pessoais', valor: excedentePessoais.value });
                }
                return lista;
            });

            const totalInvManual = computed(() => somar(investimentosGastos.value));
            const totalSaidasInvestimento = computed(() => excedenteCaixinha.value + totalInvManual.value);
            const saldoInvestimento = computed(() => Number(investimentoInicial.value || 0) - totalSaidasInvestimento.value);

            // --- TOTAL DO MES & METAS PARAMETRIZAVEIS ---
            const totalDisponivelMes = computed(() => {
                return Number(totalGastosSemanal.value || 0) + Number(totalCaixinha.value || 0) + Number(investimentoInicial.value || 0);
            });

            const regraMetas = computed(() => {
                const total = totalDisponivelMes.value;
                const pessoalTotal = totalPersonalComExtras.value + Number(totalGastosSemanal.value || 0);
                const metaFixo = Number(config.value.metaFixoPct ?? 30);
                const metaPessoal = Number(config.value.metaPessoalPct ?? 40);
                const metaInv = Number(config.value.metaInvestimentoPct ?? 30);

                const itens = [
                    {
                        key: 'fixo',
                        nome: 'Fixo',
                        metaPct: metaFixo,
                        meta: total * (metaFixo / 100),
                        atual: totalFixed.value,
                        estourado: totalFixed.value > total * (metaFixo / 100),
                        statusTexto: totalFixed.value > total * (metaFixo / 100) ? 'acima da meta' : 'dentro da meta',
                        corBarra: 'bg-amber-500',
                        detalhe: 'Gastos fixos'
                    },
                    {
                        key: 'pessoal',
                        nome: 'Pessoal',
                        metaPct: metaPessoal,
                        meta: total * (metaPessoal / 100),
                        atual: pessoalTotal,
                        estourado: pessoalTotal > total * (metaPessoal / 100),
                        statusTexto: pessoalTotal > total * (metaPessoal / 100) ? 'acima da meta' : 'dentro da meta',
                        corBarra: 'bg-indigo-500',
                        detalhe: 'Pessoais + semanal'
                    },
                    {
                        key: 'investimentos',
                        nome: 'Investimentos',
                        metaPct: metaInv,
                        meta: total * (metaInv / 100),
                        atual: saldoInvestimento.value,
                        estourado: saldoInvestimento.value < total * (metaInv / 100),
                        statusTexto: saldoInvestimento.value < total * (metaInv / 100) ? 'abaixo da meta' : 'dentro da meta',
                        corBarra: 'bg-emerald-600',
                        detalhe: 'Saldo em investimentos'
                    }
                ];

                const positivos = itens.map((i) => (total > 0 ? Math.max(0, (i.atual / total) * 100) : 0));
                const somaPositivos = positivos.reduce((acc, v) => acc + v, 0);
                const fator = somaPositivos > 100 ? 100 / somaPositivos : 1;

                return itens.map((item, idx) => ({
                    ...item,
                    pctAtual: total > 0 ? (item.atual / total) * 100 : 0,
                    larguraBarra: positivos[idx] * fator
                }));
            });

            // Sugestoes dinamicas para o mes aberto e para o formulario de configuracoes
            const investimentoSugeridoMes = computed(() =>
                calcularSugestoes(rendaTotalMes.value, totalGastosSemanal.value, config.value.metaInvestimentoPct).inv
            );
            const caixinhaSugeridaMes = computed(() =>
                calcularSugestoes(rendaTotalMes.value, totalGastosSemanal.value, config.value.metaInvestimentoPct).caixinha
            );

            const aplicarSugestaoRendaAoMesAtual = () => {
                totalCaixinha.value = caixinhaSugeridaMes.value;
                investimentoInicial.value = investimentoSugeridoMes.value;
                onParamChange();
            };

            // CRUD Rendas do Mes
            const adicionarRendaMes = async () => {
                const nome = novaRendaMesNome.value.trim();
                if (!nome || novaRendaMesValor.value === '') return;

                const nova = {
                    id: generateUUID(),
                    nome,
                    valor: Number(novaRendaMesValor.value) || 0
                };

                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                rendasMes.value.push(nova);
                novaRendaMesNome.value = '';
                novaRendaMesValor.value = '';
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        const mesId = await ensureMonthInDb(key);
                        if (mesExistiaNoDb && mesId) {
                            await SupabaseService.inserirRendasMes(sb, usuario.value.id, mesId, [nova]);
                        }
                    });
                }
            };

            const iniciarEdicaoRendaMes = (item) => {
                editingRendaId.value = item.id;
                editRendaForm.value = { nome: item.nome, valor: Number(item.valor) || 0 };
            };

            const cancelarEdicaoRendaMes = () => {
                editingRendaId.value = null;
                editRendaForm.value = { nome: '', valor: '' };
            };

            const salvarEdicaoRendaMes = async (item) => {
                const nomeLimpo = String(editRendaForm.value.nome || '').trim();
                const valorNum = Number(editRendaForm.value.valor);
                if (!nomeLimpo || Number.isNaN(valorNum)) return;

                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                item.nome = nomeLimpo;
                item.valor = valorNum;
                cancelarEdicaoRendaMes();
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        if (!mesExistiaNoDb) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.atualizarRendaMes(sb, item.id, { nome: item.nome, valor: item.valor });
                        }
                    });
                }
            };

            const removerRendaMes = async (id) => {
                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                rendasMes.value = rendasMes.value.filter((r) => r.id !== id);
                if (editingRendaId.value === id) cancelarEdicaoRendaMes();
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        if (!mesExistiaNoDb) {
                            await ensureMonthInDb(key);
                        } else {
                            await SupabaseService.excluirRendaMes(sb, id);
                        }
                    });
                }
            };

            // --- TELA DE CONFIGURACOES / VARIAVEIS PADRAO ---
            const mostrarConfiguracoes = ref(false);
            const configForm = ref({ ...config.value });
            const salvandoConfig = ref(false);
            const configFeedback = ref('');

            const novaRendaNome = ref('');
            const novaRendaValor = ref('');

            const investimentoSugeridoForm = computed(() =>
                calcularSugestoes(rendaTotal.value, configForm.value.totalGastosSemanalPadrao, configForm.value.metaInvestimentoPct).inv
            );
            const caixinhaSugeridaForm = computed(() =>
                calcularSugestoes(rendaTotal.value, configForm.value.totalGastosSemanalPadrao, configForm.value.metaInvestimentoPct).caixinha
            );

            const novaCategoriaNome = ref('');
            const editingCatId = ref(null);
            const editingCatNome = ref('');

            const novoPadraoNome = ref('');
            const novoPadraoValor = ref('');
            const novoPadraoStatus = ref('pendente');

            const somaMetasPct = computed(() => {
                return arredondar2(
                    Number(configForm.value.metaFixoPct || 0) +
                    Number(configForm.value.metaPessoalPct || 0) +
                    Number(configForm.value.metaInvestimentoPct || 0)
                );
            });

            const abrirConfiguracoes = () => {
                configForm.value = { ...config.value };
                configFeedback.value = '';
                editingCatId.value = null;
                mostrarConfiguracoes.value = true;
            };

            const fecharConfiguracoes = () => {
                mostrarConfiguracoes.value = false;
                editingCatId.value = null;
            };

            const salvarConfiguracoes = async () => {
                salvandoConfig.value = true;
                configFeedback.value = '';
                config.value = {
                    totalGastosSemanalPadrao: Number(configForm.value.totalGastosSemanalPadrao) || 0,
                    totalCaixinhaPadrao: Number(configForm.value.totalCaixinhaPadrao) || 0,
                    investimentoInicialPadrao: Number(configForm.value.investimentoInicialPadrao) || 0,
                    metaFixoPct: Number(configForm.value.metaFixoPct) || 0,
                    metaPessoalPct: Number(configForm.value.metaPessoalPct) || 0,
                    metaInvestimentoPct: Number(configForm.value.metaInvestimentoPct) || 0,
                    mesesFuturosVisiveis: Math.max(0, Math.min(12, Number(configForm.value.mesesFuturosVisiveis) || 0))
                };
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        await SupabaseService.salvarConfiguracoes(sb, usuario.value.id, config.value);
                    });
                }

                // Se o mes atual ainda nao foi editado (rascunho), atualiza os parametros na tela
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }

                salvandoConfig.value = false;
                configFeedback.value = 'Parâmetros padrão salvos!';
            };

            const aplicarPadroesAoMesAtual = () => {
                if (!confirm(`Aplicar os parâmetros padrão ao mês ${selectedMonthName.value}? Isso substituirá Total Gasto Semanal, Total Caixinha Base e Investimento Inicial deste mês.`)) {
                    return;
                }
                totalGastosSemanal.value = Number(configForm.value.totalGastosSemanalPadrao) || 0;
                if (rendaTotal.value > 0) {
                    totalCaixinha.value = caixinhaSugeridaForm.value;
                    investimentoInicial.value = investimentoSugeridoForm.value;
                } else {
                    totalCaixinha.value = Number(configForm.value.totalCaixinhaPadrao) || 0;
                    investimentoInicial.value = Number(configForm.value.investimentoInicialPadrao) || 0;
                }
                onParamChange();
                configFeedback.value = 'Valores aplicados ao mês atual!';
            };

            const temFontesRendaAtivas = computed(() =>
                fontesRenda.value.some((f) => f.ativo !== false)
            );

            const gerarRendasPadrao = () => {
                return fontesRenda.value
                    .filter((f) => f.ativo !== false)
                    .map((f) => ({
                        id: generateUUID(),
                        nome: f.nome,
                        valor: Number(f.valor) || 0
                    }));
            };

            const carregarRendasPadraoNoMesAtual = async () => {
                const novasRendas = gerarRendasPadrao();
                if (novasRendas.length === 0) return;

                const key = selectedKey.value;
                const mesExistiaNoDb = !!(store.value[key] && store.value[key].id);

                rendasMes.value = novasRendas;
                sincronizarStoreDoMesAtual(key);

                if (podeSincronizar()) {
                    await executarSync(async () => {
                        const mesId = await ensureMonthInDb(key);
                        if (mesExistiaNoDb && mesId) {
                            await SupabaseService.excluirRendasDoMes(sb, mesId);
                            await SupabaseService.inserirRendasMes(sb, usuario.value.id, mesId, novasRendas);
                        }
                    });
                }
            };

            // CRUD Fontes de Renda
            const adicionarFonteRenda = async () => {
                const nome = novaRendaNome.value.trim();
                if (!nome) return;
                const nova = {
                    id: generateUUID(),
                    nome,
                    valor: Number(novaRendaValor.value) || 0,
                    ativo: true,
                    ordem: fontesRenda.value.length
                };
                fontesRenda.value.push(nova);
                novaRendaNome.value = '';
                novaRendaValor.value = '';
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.criarFonteRenda(sb, usuario.value.id, nova));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            const atualizarFonteRenda = async (item) => {
                item.nome = String(item.nome || '').trim() || 'Renda';
                item.valor = Number(item.valor) || 0;
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarFonteRenda(sb, item.id, {
                        nome: item.nome,
                        valor: item.valor
                    }));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            const alternarAtivoRenda = async (item) => {
                item.ativo = !item.ativo;
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarFonteRenda(sb, item.id, { ativo: item.ativo }));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            const removerFonteRenda = async (id) => {
                fontesRenda.value = fontesRenda.value.filter((f) => f.id !== id);
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.excluirFonteRenda(sb, id));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            // CRUD Categorias
            const adicionarCategoria = async () => {
                const nome = novaCategoriaNome.value.trim();
                if (!nome) return;
                if (findCategoriaByNome(nome)) {
                    novaCategoriaNome.value = '';
                    return;
                }
                const nova = {
                    id: generateUUID(),
                    nome,
                    ordem: categorias.value.length
                };
                categorias.value.push(nova);
                novaCategoriaNome.value = '';
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.criarCategoria(sb, usuario.value.id, nova));
                }
            };

            const iniciarEdicaoCategoria = (cat) => {
                editingCatId.value = cat.id;
                editingCatNome.value = cat.nome;
            };

            const cancelarEdicaoCategoria = () => {
                editingCatId.value = null;
                editingCatNome.value = '';
            };

            const salvarEdicaoCategoria = async (cat) => {
                const nome = editingCatNome.value.trim();
                if (!nome) return;
                const duplicada = categorias.value.some((c) => c.id !== cat.id && c.nome.toLowerCase() === nome.toLowerCase());
                if (duplicada) return;

                cat.nome = nome;
                cancelarEdicaoCategoria();
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarCategoria(sb, cat.id, nome));
                }
            };

            const removerCategoria = async (cat) => {
                categorias.value = categorias.value.filter((c) => c.id !== cat.id);
                if (newFixedName.value === cat.nome) newFixedName.value = '';
                if (editingCatId.value === cat.id) cancelarEdicaoCategoria();
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.excluirCategoria(sb, cat.id));
                }
            };

            // CRUD Gastos Fixos Padrao (recorrentes para novos meses)
            const adicionarGastoPadrao = async () => {
                const nome = novoPadraoNome.value.trim();
                if (!nome || novoPadraoValor.value === '') return;

                const cat = findCategoriaByNome(nome);
                const novo = {
                    id: generateUUID(),
                    categoriaId: cat ? cat.id : null,
                    nome,
                    valor: Number(novoPadraoValor.value) || 0,
                    statusPadrao: novoPadraoStatus.value === 'pago' ? 'pago' : 'pendente',
                    ativo: true
                };

                gastosFixosPadrao.value.push(novo);
                novoPadraoNome.value = '';
                novoPadraoValor.value = '';
                persistirEstadoLocal();

                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.criarGastoPadrao(sb, usuario.value.id, novo));
                }

                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            const alternarAtivoPadrao = async (item) => {
                item.ativo = !item.ativo;
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarGastoPadrao(sb, item.id, { ativo: item.ativo }));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            const alternarStatusPadrao = async (item) => {
                item.statusPadrao = item.statusPadrao === 'pendente' ? 'pago' : 'pendente';
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarGastoPadrao(sb, item.id, { statusPadrao: item.statusPadrao }));
                }
            };

            const atualizarValorPadrao = async (item) => {
                item.valor = Number(item.valor) || 0;
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.atualizarGastoPadrao(sb, item.id, { valor: item.valor }));
                }
            };

            const removerGastoPadrao = async (id) => {
                gastosFixosPadrao.value = gastosFixosPadrao.value.filter((g) => g.id !== id);
                persistirEstadoLocal();
                if (podeSincronizar()) {
                    await executarSync(() => SupabaseService.excluirGastoPadrao(sb, id));
                }
                if (!store.value[selectedKey.value]) {
                    carregarMes(selectedKey.value);
                }
            };

            // --- SINCRONIZACAO INICIAL COM SUPABASE ---
            let emSync = false;
            const sincronizarInicial = async () => {
                if (!sb || !usuario.value || emSync) return;
                emSync = true;
                statusSync.value = 'sincronizando';

                try {
                    const remoto = await SupabaseService.carregarTudo(sb);
                    const userId = usuario.value.id;

                    // 1. Configuracoes do usuario
                    if (remoto.config) {
                        config.value = {
                            totalGastosSemanalPadrao: Number(remoto.config.total_gastos_semanal_padrao ?? DEFAULT_CONFIG.totalGastosSemanalPadrao),
                            totalCaixinhaPadrao: Number(remoto.config.total_caixinha_padrao ?? DEFAULT_CONFIG.totalCaixinhaPadrao),
                            investimentoInicialPadrao: Number(remoto.config.investimento_inicial_padrao ?? DEFAULT_CONFIG.investimentoInicialPadrao),
                            metaFixoPct: Number(remoto.config.meta_fixo_pct ?? DEFAULT_CONFIG.metaFixoPct),
                            metaPessoalPct: Number(remoto.config.meta_pessoal_pct ?? DEFAULT_CONFIG.metaPessoalPct),
                            metaInvestimentoPct: Number(remoto.config.meta_investimento_pct ?? DEFAULT_CONFIG.metaInvestimentoPct),
                            mesesFuturosVisiveis: Number(remoto.config.meses_futuros_visiveis ?? DEFAULT_CONFIG.mesesFuturosVisiveis)
                        };
                    } else {
                        await SupabaseService.salvarConfiguracoes(sb, userId, config.value);
                    }

                    // 2. Categorias de gasto fixo
                    categorias.value = remoto.categorias.map((c) => ({
                        id: c.id,
                        nome: c.nome,
                        ordem: c.ordem
                    }));

                    // 3. Gastos fixos padrao
                    gastosFixosPadrao.value = remoto.gastosFixosPadrao.map((g) => ({
                        id: g.id,
                        categoriaId: g.categoria_id,
                        nome: g.nome,
                        valor: Number(g.valor) || 0,
                        statusPadrao: g.status_padrao || 'pendente',
                        ativo: g.ativo !== false
                    }));

                    // 3b. Fontes de renda
                    fontesRenda.value = remoto.fontesRenda.map((f) => ({
                        id: f.id,
                        nome: f.nome,
                        valor: Number(f.valor) || 0,
                        ativo: f.ativo !== false,
                        ordem: f.ordem ?? 0
                    }));

                    // 4. Meses, gastos semanais e lancamentos
                    const novosMeses = {};
                    const mesesPorId = {};

                    for (const m of remoto.mesesOrcamento) {
                        const obj = {
                            id: m.id,
                            mes: m.mes,
                            totalGastosSemanal: Number(m.total_gastos_semanal) || 0,
                            totalCaixinha: Number(m.total_caixinha) || 0,
                            investimentoInicial: Number(m.investimento_inicial) || 0,
                            weeklyExpenses: [],
                            lancamentos: [],
                            rendas: []
                        };
                        novosMeses[m.mes] = obj;
                        mesesPorId[m.id] = obj;
                    }

                    for (const s of remoto.gastosSemanais) {
                        const m = mesesPorId[s.mes_id];
                        if (!m) continue;
                        const idx = Number(s.semana_indice) - 1;
                        if (idx >= 0 && idx < 6) {
                            m.weeklyExpenses[idx] = Number(s.valor) || 0;
                        }
                    }

                    for (const l of remoto.lancamentos) {
                        const m = mesesPorId[l.mes_id];
                        if (!m) continue;
                        m.lancamentos.push({
                            id: l.id,
                            tipo: l.tipo,
                            categoriaId: l.categoria_id,
                            nome: l.nome,
                            valor: Number(l.valor) || 0,
                            status: l.status === 'pendente' ? 'pendente' : 'pago'
                        });
                    }

                    for (const r of remoto.rendasMes) {
                        const m = mesesPorId[r.mes_id];
                        if (!m) continue;
                        m.rendas.push({
                            id: r.id,
                            nome: r.nome,
                            valor: Number(r.valor) || 0
                        });
                    }

                    store.value = novosMeses;
                    persistirEstadoLocal();
                    carregarMes(selectedKey.value);

                    ultimoErro.value = '';
                    statusSync.value = 'salvo';
                } catch (e) {
                    console.warn('Falha ao sincronizar com o banco:', e);
                    ultimoErro.value = msgErro(e);
                    statusSync.value = 'erro';
                } finally {
                    emSync = false;
                }
            };

            const entrar = async () => {
                if (!sb) return;
                loginErro.value = '';
                carregandoLogin.value = true;
                try {
                    const { data, error } = await sb.auth.signInWithPassword({
                        email: loginEmail.value.trim(),
                        password: loginSenha.value
                    });
                    if (error) {
                        loginErro.value = 'E-mail ou senha incorretos.';
                        return;
                    }
                    usuario.value = data.user;
                    loginSenha.value = '';
                } catch (e) {
                    loginErro.value = 'Não foi possível conectar. Verifique a internet.';
                    return;
                } finally {
                    carregandoLogin.value = false;
                }
                await sincronizarInicial();
            };

            const sair = async () => {
                try { await sb.auth.signOut(); } catch (e) {}
                Storage.clearAll();
                location.reload();
            };

            onMounted(async () => {
                carregarMes(currentKey);

                if (!sbConfigurado) return;
                try {
                    const { data } = await sb.auth.getSession();
                    if (data.session) usuario.value = data.session.user;
                } catch (e) {
                    console.warn('Falha ao verificar sessão:', e);
                }
                verificandoSessao.value = false;

                if (usuario.value) {
                    await sincronizarInicial();
                }

                window.addEventListener('online', () => {
                    if (podeSincronizar()) sincronizarInicial();
                });
            });

            return {
                // Config, renda e metas
                config,
                fontesRenda,
                rendaTotal,
                rendasMes,
                rendaTotalMes,
                novaRendaMesNome,
                novaRendaMesValor,
                editingRendaId,
                editRendaForm,
                adicionarRendaMes,
                iniciarEdicaoRendaMes,
                cancelarEdicaoRendaMes,
                salvarEdicaoRendaMes,
                removerRendaMes,
                investimentoSugerido,
                caixinhaSugerida,
                investimentoSugeridoMes,
                caixinhaSugeridaMes,
                aplicarSugestaoRendaAoMesAtual,
                temFontesRendaAtivas,
                carregarRendasPadraoNoMesAtual,
                regraMetas,
                totalDisponivelMes,

                // Navegacao de meses
                selectedKey,
                selectedMonthName,
                monthTabs,
                selecionarMes,

                // Auth e sync
                sbConfigurado,
                usuario,
                precisaLogin,
                modoLocal,
                syncInfo,
                statusSync,
                ultimoErro,
                avisoConfig,
                loginEmail,
                loginSenha,
                loginErro,
                carregandoLogin,
                entrar,
                sair,

                // Parametros do mes e semanas
                totalGastosSemanal,
                totalCaixinha,
                investimentoInicial,
                onParamChange,
                weekCalculations,
                weeklyExpenses,
                onWeeklyExpenseChange,
                saldoPorSemana,
                qtdSemanasFuturas,
                totalSemanasFuturas,

                // Gastos fixos
                categorias,
                opcoesGastosFixos,
                sugestoesGastosFixos,
                onSelectFixedSuggestion,
                fixedExpenses,
                newFixedName,
                newFixedValue,
                newFixedStatus,
                addFixed,
                removeFixed,
                totalFixed,
                fixedFuturos,
                totalFixedFuturos,
                totalFixedPagos,
                fixedPaidGrouped,
                expandedFixedGroups,
                toggleFixedGroup,

                // Gastos pessoais
                personalExpenses,
                newPersonalName,
                newPersonalValue,
                newPersonalStatus,
                addPersonal,
                removePersonal,
                totalPersonal,
                personalGroups,
                weeklyExtrasList,
                totalWeeklyExtra,
                totalPersonalComExtras,

                // Investimentos e excedentes
                investimentosGastos,
                novoInvNome,
                novoInvValor,
                novoInvStatus,
                addInv,
                removeInv,
                invGroups,
                excedenteCaixinha,
                saidasExcedente,
                totalSaidasInvestimento,
                saldoInvestimento,

                // Edicao inline e status
                alternarStatus,
                editingId,
                editForm,
                iniciarEdicao,
                cancelarEdicao,
                salvarEdicao,

                // Modal de configuracoes
                mostrarConfiguracoes,
                configForm,
                somaMetasPct,
                investimentoSugeridoForm,
                caixinhaSugeridaForm,
                salvandoConfig,
                configFeedback,
                abrirConfiguracoes,
                fecharConfiguracoes,
                salvarConfiguracoes,
                aplicarPadroesAoMesAtual,
                novaRendaNome,
                novaRendaValor,
                adicionarFonteRenda,
                atualizarFonteRenda,
                alternarAtivoRenda,
                removerFonteRenda,
                novaCategoriaNome,
                editingCatId,
                editingCatNome,
                adicionarCategoria,
                iniciarEdicaoCategoria,
                cancelarEdicaoCategoria,
                salvarEdicaoCategoria,
                removerCategoria,
                gastosFixosPadrao,
                novoPadraoNome,
                novoPadraoValor,
                novoPadraoStatus,
                adicionarGastoPadrao,
                alternarAtivoPadrao,
                alternarStatusPadrao,
                atualizarValorPadrao,
                removerGastoPadrao,

                // Formatadores
                formatCurrency,
                formatPercent,
                formatDate
            };
        }
    }).mount('#app');
})();
