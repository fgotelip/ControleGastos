// Configuracoes globais e valores padrao de fallback do aplicativo
window.App = window.App || {};

window.App.Config = {
    SUPABASE_URL: 'https://njbwilosguhbhsfbctxy.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_oazbuSvY_OLLnFAKrQ1oqA_J1vyTa8P',

    STORAGE_KEYS: {
        STATE: 'controleGastosV2State',
        LEGACY_MESES: 'controleGastosMeses',
        LEGACY_SINGLE: 'controleGastosData',
        LEGACY_OPCOES: 'controleGastosOpcoes'
    },

    MONTH_NAMES: [
        'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ],

    DEFAULT_CONFIG: {
        totalGastosSemanalPadrao: 0,
        totalCaixinhaPadrao: 0,
        investimentoInicialPadrao: 0,
        metaFixoPct: 30,
        metaPessoalPct: 40,
        metaInvestimentoPct: 30,
        mesesFuturosVisiveis: 2
    },

    DEFAULT_CATEGORIES: [],

    DEFAULT_RECURRING_EXPENSES: [],

    DEFAULT_INCOME_SOURCES: []
};
