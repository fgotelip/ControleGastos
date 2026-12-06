// Servico de comunicacao relacional com o Supabase (6 tabelas normalizadas)
window.App = window.App || {};

window.App.SupabaseService = (() => {
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.App.Config;
    const { msgErro } = window.App.Utils;

    const isConfigured = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);

    const createClient = () => {
        if (!isConfigured()) return null;
        return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    };

    const formatDbError = (error) => {
        if (!error) return '';
        const code = error.code || '';
        const msg = msgErro(error);
        if (code === '42P01' || code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)) {
            return 'Tabela não encontrada no Supabase. Verifique a estrutura do banco de dados.';
        }
        return msg;
    };

    const throwIfError = (error) => {
        if (error) {
            throw new Error(formatDbError(error));
        }
    };

    const carregarTudo = async (sb) => {
        const [cfgRes, catRes, padraoRes, rendaRes, mesesRes, semRes, lancRes, rendasMesRes] = await Promise.all([
            sb.from('configuracoes_usuario').select('*').maybeSingle(),
            sb.from('categorias_gasto_fixo').select('*').order('ordem', { ascending: true }).order('created_at', { ascending: true }),
            sb.from('gastos_fixos_padrao').select('*').order('created_at', { ascending: true }),
            sb.from('fontes_renda').select('*').order('ordem', { ascending: true }).order('created_at', { ascending: true }),
            sb.from('meses_orcamento').select('*').order('mes', { ascending: true }),
            sb.from('gastos_semanais').select('*').order('semana_indice', { ascending: true }),
            sb.from('lancamentos').select('*').order('created_at', { ascending: true }),
            sb.from('rendas_mes').select('*').order('created_at', { ascending: true })
        ]);

        throwIfError(cfgRes.error);
        throwIfError(catRes.error);
        throwIfError(padraoRes.error);
        throwIfError(rendaRes.error);
        throwIfError(mesesRes.error);
        throwIfError(semRes.error);
        throwIfError(lancRes.error);
        throwIfError(rendasMesRes.error);

        return {
            config: cfgRes.data || null,
            categorias: catRes.data || [],
            gastosFixosPadrao: padraoRes.data || [],
            fontesRenda: rendaRes.data || [],
            mesesOrcamento: mesesRes.data || [],
            gastosSemanais: semRes.data || [],
            lancamentos: lancRes.data || [],
            rendasMes: rendasMesRes.data || []
        };
    };

    const salvarConfiguracoes = async (sb, userId, cfg) => {
        const payload = {
            user_id: userId,
            total_gastos_semanal_padrao: Number(cfg.totalGastosSemanalPadrao) || 0,
            total_caixinha_padrao: Number(cfg.totalCaixinhaPadrao) || 0,
            investimento_inicial_padrao: Number(cfg.investimentoInicialPadrao) || 0,
            meta_fixo_pct: Number(cfg.metaFixoPct) || 0,
            meta_pessoal_pct: Number(cfg.metaPessoalPct) || 0,
            meta_investimento_pct: Number(cfg.metaInvestimentoPct) || 0,
            meses_futuros_visiveis: Math.max(0, Math.min(12, Number(cfg.mesesFuturosVisiveis) || 0))
        };

        const { data, error } = await sb
            .from('configuracoes_usuario')
            .upsert(payload, { onConflict: 'user_id' })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const criarCategoria = async (sb, userId, cat) => {
        const { data, error } = await sb
            .from('categorias_gasto_fixo')
            .insert({
                id: cat.id,
                user_id: userId,
                nome: cat.nome,
                ordem: cat.ordem ?? 0
            })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const atualizarCategoria = async (sb, id, nome) => {
        const { data, error } = await sb
            .from('categorias_gasto_fixo')
            .update({ nome })
            .eq('id', id)
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const excluirCategoria = async (sb, id) => {
        const { error } = await sb
            .from('categorias_gasto_fixo')
            .delete()
            .eq('id', id);

        throwIfError(error);
    };

    const criarGastoPadrao = async (sb, userId, item) => {
        const { data, error } = await sb
            .from('gastos_fixos_padrao')
            .insert({
                id: item.id,
                user_id: userId,
                categoria_id: item.categoriaId || null,
                nome: item.nome,
                valor: Number(item.valor) || 0,
                status_padrao: item.statusPadrao || 'pendente',
                ativo: item.ativo !== false
            })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const atualizarGastoPadrao = async (sb, id, fields) => {
        const payload = {};
        if ('nome' in fields) payload.nome = fields.nome;
        if ('categoriaId' in fields) payload.categoria_id = fields.categoriaId || null;
        if ('valor' in fields) payload.valor = Number(fields.valor) || 0;
        if ('statusPadrao' in fields) payload.status_padrao = fields.statusPadrao;
        if ('ativo' in fields) payload.ativo = !!fields.ativo;

        const { data, error } = await sb
            .from('gastos_fixos_padrao')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const excluirGastoPadrao = async (sb, id) => {
        const { error } = await sb
            .from('gastos_fixos_padrao')
            .delete()
            .eq('id', id);

        throwIfError(error);
    };

    const upsertMes = async (sb, userId, mesObj) => {
        const payload = {
            user_id: userId,
            mes: mesObj.mes,
            total_gastos_semanal: Number(mesObj.totalGastosSemanal) || 0,
            total_caixinha: Number(mesObj.totalCaixinha) || 0,
            investimento_inicial: Number(mesObj.investimentoInicial) || 0
        };
        if (mesObj.id) payload.id = mesObj.id;

        const { data, error } = await sb
            .from('meses_orcamento')
            .upsert(payload, { onConflict: 'user_id,mes' })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const upsertGastoSemanal = async (sb, userId, mesId, semanaIndice, valor) => {
        const { data, error } = await sb
            .from('gastos_semanais')
            .upsert({
                mes_id: mesId,
                user_id: userId,
                semana_indice: semanaIndice,
                valor: Number(valor) || 0
            }, { onConflict: 'mes_id,semana_indice' })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const inserirLancamentos = async (sb, userId, mesId, items) => {
        if (!items || items.length === 0) return [];
        const rows = items.map((item) => ({
            id: item.id,
            mes_id: mesId,
            user_id: userId,
            tipo: item.tipo,
            categoria_id: item.categoriaId || null,
            nome: item.nome,
            valor: Number(item.valor) || 0,
            status: item.status || 'pendente'
        }));

        const { data, error } = await sb
            .from('lancamentos')
            .insert(rows)
            .select();

        throwIfError(error);
        return data || [];
    };

    const atualizarLancamento = async (sb, id, fields) => {
        const payload = {};
        if ('nome' in fields) payload.nome = fields.nome;
        if ('categoriaId' in fields) payload.categoria_id = fields.categoriaId || null;
        if ('valor' in fields) payload.valor = Number(fields.valor) || 0;
        if ('status' in fields) payload.status = fields.status;

        const { data, error } = await sb
            .from('lancamentos')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const excluirLancamento = async (sb, id) => {
        const { error } = await sb
            .from('lancamentos')
            .delete()
            .eq('id', id);

        throwIfError(error);
    };

    const criarFonteRenda = async (sb, userId, fonte) => {
        const { data, error } = await sb
            .from('fontes_renda')
            .insert({
                id: fonte.id,
                user_id: userId,
                nome: fonte.nome,
                valor: Number(fonte.valor) || 0,
                ativo: fonte.ativo !== false,
                ordem: fonte.ordem ?? 0
            })
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const atualizarFonteRenda = async (sb, id, fields) => {
        const payload = {};
        if ('nome' in fields) payload.nome = fields.nome;
        if ('valor' in fields) payload.valor = Number(fields.valor) || 0;
        if ('ativo' in fields) payload.ativo = !!fields.ativo;
        if ('ordem' in fields) payload.ordem = Number(fields.ordem) || 0;

        const { data, error } = await sb
            .from('fontes_renda')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const excluirFonteRenda = async (sb, id) => {
        const { error } = await sb
            .from('fontes_renda')
            .delete()
            .eq('id', id);

        throwIfError(error);
    };

    const inserirRendasMes = async (sb, userId, mesId, items) => {
        if (!items || items.length === 0) return [];
        const rows = items.map((item) => ({
            id: item.id,
            mes_id: mesId,
            user_id: userId,
            nome: item.nome,
            valor: Number(item.valor) || 0
        }));

        const { data, error } = await sb
            .from('rendas_mes')
            .insert(rows)
            .select();

        throwIfError(error);
        return data || [];
    };

    const atualizarRendaMes = async (sb, id, fields) => {
        const payload = {};
        if ('nome' in fields) payload.nome = fields.nome;
        if ('valor' in fields) payload.valor = Number(fields.valor) || 0;

        const { data, error } = await sb
            .from('rendas_mes')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        throwIfError(error);
        return data;
    };

    const excluirRendaMes = async (sb, id) => {
        const { error } = await sb
            .from('rendas_mes')
            .delete()
            .eq('id', id);

        throwIfError(error);
    };

    const excluirRendasDoMes = async (sb, mesId) => {
        const { error } = await sb
            .from('rendas_mes')
            .delete()
            .eq('mes_id', mesId);

        throwIfError(error);
    };

    return {
        isConfigured,
        createClient,
        formatDbError,
        carregarTudo,
        salvarConfiguracoes,
        criarCategoria,
        atualizarCategoria,
        excluirCategoria,
        criarGastoPadrao,
        atualizarGastoPadrao,
        excluirGastoPadrao,
        upsertMes,
        upsertGastoSemanal,
        inserirLancamentos,
        atualizarLancamento,
        excluirLancamento,
        criarFonteRenda,
        atualizarFonteRenda,
        excluirFonteRenda,
        inserirRendasMes,
        atualizarRendaMes,
        excluirRendaMes,
        excluirRendasDoMes
    };
})();
