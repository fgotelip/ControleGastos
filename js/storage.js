// Persistencia local estruturada (localStorage) + migracao automatica do formato legado
window.App = window.App || {};

window.App.Storage = (() => {
    const { STORAGE_KEYS, DEFAULT_CONFIG, DEFAULT_CATEGORIES, DEFAULT_RECURRING_EXPENSES, DEFAULT_INCOME_SOURCES } = window.App.Config;
    const { generateUUID, keyOf } = window.App.Utils;

    const createEmptyState = () => {
        const categorias = DEFAULT_CATEGORIES.map((nome, idx) => ({
            id: generateUUID(),
            nome,
            ordem: idx
        }));

        const gastosFixosPadrao = DEFAULT_RECURRING_EXPENSES.map((item) => {
            const cat = categorias.find((c) => c.nome.toLowerCase() === item.nome.toLowerCase());
            return {
                id: generateUUID(),
                categoriaId: cat ? cat.id : null,
                nome: item.nome,
                valor: Number(item.valor) || 0,
                statusPadrao: item.statusPadrao || 'pendente',
                ativo: item.ativo !== false
            };
        });

        const fontesRenda = DEFAULT_INCOME_SOURCES.map((item, idx) => ({
            id: generateUUID(),
            nome: item.nome,
            valor: Number(item.valor) || 0,
            ativo: item.ativo !== false,
            ordem: idx
        }));

        return {
            config: { ...DEFAULT_CONFIG },
            categorias,
            gastosFixosPadrao,
            fontesRenda,
            meses: {}
        };
    };

    const normalizeState = (raw) => {
        const base = createEmptyState();
        if (!raw || typeof raw !== 'object') return base;

        return {
            config: {
                ...DEFAULT_CONFIG,
                ...(raw.config || {})
            },
            categorias: Array.isArray(raw.categorias) ? raw.categorias : base.categorias,
            gastosFixosPadrao: Array.isArray(raw.gastosFixosPadrao) ? raw.gastosFixosPadrao : base.gastosFixosPadrao,
            fontesRenda: Array.isArray(raw.fontesRenda) ? raw.fontesRenda : base.fontesRenda,
            meses: raw.meses && typeof raw.meses === 'object' ? raw.meses : {}
        };
    };

    const convertLegacyMeses = (legacyMeses, legacyOpcoes) => {
        const state = createEmptyState();

        if (Array.isArray(legacyOpcoes) && legacyOpcoes.length > 0) {
            state.categorias = legacyOpcoes.map((nome, idx) => ({
                id: generateUUID(),
                nome: String(nome).trim(),
                ordem: idx
            })).filter((c) => c.nome.length > 0);
        }

        if (legacyMeses && typeof legacyMeses === 'object') {
            for (const [mesKey, dados] of Object.entries(legacyMeses)) {
                if (!/^\d{4}-\d{2}$/.test(mesKey) || !dados) continue;

                const lancamentos = [];
                const pushItems = (arr, tipo) => {
                    for (const item of arr || []) {
                        if (!item || !item.nome) continue;
                        const cat = tipo === 'fixo'
                            ? state.categorias.find((c) => c.nome.toLowerCase() === String(item.nome).trim().toLowerCase())
                            : null;
                        lancamentos.push({
                            id: generateUUID(),
                            tipo,
                            categoriaId: cat ? cat.id : null,
                            nome: String(item.nome).trim(),
                            valor: Number(item.valor) || 0,
                            status: item.status === 'pendente' ? 'pendente' : 'pago'
                        });
                    }
                };

                pushItems(dados.fixedExpenses, 'fixo');
                pushItems(dados.personalExpenses, 'pessoal');
                pushItems(dados.investimentosGastos, 'investimento');

                state.meses[mesKey] = {
                    id: null,
                    mes: mesKey,
                    totalGastosSemanal: Number(dados.totalGastosSemanal ?? DEFAULT_CONFIG.totalGastosSemanalPadrao),
                    totalCaixinha: Number(dados.totalCaixinha ?? DEFAULT_CONFIG.totalCaixinhaPadrao),
                    investimentoInicial: Number(dados.investimentoInicial ?? DEFAULT_CONFIG.investimentoInicialPadrao),
                    weeklyExpenses: Array.isArray(dados.weeklyExpenses)
                        ? dados.weeklyExpenses.map((v) => Number(v) || 0)
                        : [],
                    lancamentos
                };
            }
        }

        return state;
    };

    const loadState = () => {
        try {
            const rawV2 = localStorage.getItem(STORAGE_KEYS.STATE);
            if (rawV2) {
                return normalizeState(JSON.parse(rawV2));
            }

            // Tenta migrar do formato antigo salvo no navegador
            const rawLegacyMeses = localStorage.getItem(STORAGE_KEYS.LEGACY_MESES);
            const rawLegacyOpcoes = localStorage.getItem(STORAGE_KEYS.LEGACY_OPCOES);
            const rawLegacySingle = localStorage.getItem(STORAGE_KEYS.LEGACY_SINGLE);

            let legacyMeses = null;
            if (rawLegacyMeses) {
                legacyMeses = JSON.parse(rawLegacyMeses);
            } else if (rawLegacySingle) {
                const hoje = new Date();
                const currentKey = keyOf(hoje.getFullYear(), hoje.getMonth());
                legacyMeses = { [currentKey]: JSON.parse(rawLegacySingle) };
            }

            let legacyOpcoes = null;
            if (rawLegacyOpcoes) {
                const parsedOpcoes = JSON.parse(rawLegacyOpcoes);
                legacyOpcoes = Array.isArray(parsedOpcoes) ? parsedOpcoes : parsedOpcoes?.lista;
            }

            if (legacyMeses || legacyOpcoes) {
                const migrated = convertLegacyMeses(legacyMeses, legacyOpcoes);
                saveState(migrated);
                return migrated;
            }
        } catch (e) {
            console.warn('Erro ao ler dados locais:', e);
        }

        return createEmptyState();
    };

    const saveState = (state) => {
        try {
            localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
        } catch (e) {
            console.warn('Não foi possível salvar no navegador:', e);
        }
    };

    const clearAll = () => {
        try {
            localStorage.removeItem(STORAGE_KEYS.STATE);
            localStorage.removeItem(STORAGE_KEYS.LEGACY_MESES);
            localStorage.removeItem(STORAGE_KEYS.LEGACY_SINGLE);
            localStorage.removeItem(STORAGE_KEYS.LEGACY_OPCOES);
        } catch (e) {
            console.warn('Erro ao limpar armazenamento local:', e);
        }
    };

    return {
        createEmptyState,
        loadState,
        saveState,
        clearAll
    };
})();
