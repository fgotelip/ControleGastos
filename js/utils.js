// Funcoes utilitarias de datas, formatacao, calculo e identificadores
window.App = window.App || {};

window.App.Utils = (() => {
    const keyOf = (year, month) => `${year}-${String(month + 1).padStart(2, '0')}`;

    const parseKey = (key) => {
        const [y, m] = String(key).split('-').map(Number);
        return { year: y, month: m - 1 };
    };

    const addMonths = (key, n) => {
        const { year, month } = parseKey(key);
        const d = new Date(year, month + n, 1);
        return keyOf(d.getFullYear(), d.getMonth());
    };

    // Gera semanas de segunda a domingo dentro do mes informado
    const generateWeeks = (year, month) => {
        const w = [];
        let currentStart = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);

        while (currentStart <= lastDay) {
            const dayOfWeek = currentStart.getDay();
            const excelWeekday = dayOfWeek === 0 ? 7 : dayOfWeek;
            const daysToSunday = 7 - excelWeekday;

            let currentEnd = new Date(currentStart);
            currentEnd.setDate(currentStart.getDate() + daysToSunday);

            if (currentEnd > lastDay) {
                currentEnd = new Date(lastDay);
            }

            w.push({
                start: new Date(currentStart),
                end: new Date(currentEnd)
            });

            currentStart = new Date(currentEnd);
            currentStart.setDate(currentStart.getDate() + 1);
        }
        return w;
    };

    const arredondar2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

    const somar = (lista) => lista.reduce((acc, curr) => acc + Number(curr?.valor || 0), 0);

    const formatCurrency = (val) => {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(val) || 0);
    };

    const formatPercent = (val) => {
        return `${Number(val || 0).toFixed(1).replace('.', ',')}%`;
    };

    const formatDate = (date) => {
        return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    };

    const generateUUID = () => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    };

    const msgErro = (e) => {
        if (!e) return '';
        if (typeof e === 'string') return e;
        return e.message || e.error_description || e.details || String(e);
    };

    return {
        keyOf,
        parseKey,
        addMonths,
        generateWeeks,
        arredondar2,
        somar,
        formatCurrency,
        formatPercent,
        formatDate,
        generateUUID,
        msgErro
    };
})();
