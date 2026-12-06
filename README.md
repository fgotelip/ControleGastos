# Controle de Gastos

Um planejador financeiro pessoal simples, direto e sem planilhas complicadas — feito para você saber **exatamente quanto pode gastar por semana**, quanto separar para **gastos fixos e pessoais** e quanto está conseguindo guardar em **investimentos** ao longo de cada mês.

---

## Por que usar o Controle de Gastos?

Em vez de apenas anotar gastos depois que o dinheiro já acabou, o Controle de Gastos organiza o seu mês **de frente para trás**:

1. **Você informa suas rendas do mês** (salário, freelas, extras) e recebe na hora uma **sugestão automática** de quanto separar para **Caixinha Base** e **Investimentos** — tudo editável, sem engessar seu planejamento.
2. **Você acompanha o ritmo semanal**: o saldo livre da caixinha é dividido automaticamente pelas semanas do mês, mostrando quanto ainda sobra por semana e recalculando quando você lança um gasto extra.
3. **Você enxerga o futuro e o que já foi pago**: separe lançamentos entre **Futuros/Pendentes** e **Já gastos**, edite valores direto na lista e acompanhe suas metas percentuais em tempo real.
4. **Se estourar a caixinha, o impacto aparece na hora**: qualquer excedente de gastos fixos, pessoais ou extras semanais é descontado automaticamente do saldo de investimentos para você nunca perder a noção real do seu patrimônio no mês.

---

## Principais Funcionalidades

- **Planejamento por Mês (Passado, Atual e Futuro)**
  - Navegue entre meses fechados, o mês atual e os próximos meses para planejar com antecedência.
- **Rendas por Mês + Sugestão Inteligente**
  - Cadastre fontes de renda específicas de cada mês (ou carregue suas rendas padrão com um clique) e aplique a sugestão pré-calculada de Caixinha e Investimento Inicial sempre que quiser.
- **Rateio Semanal Automático**
  - Divide o mês em semanas reais (segunda a domingo), calcula o saldo por semana, o valor das semanas futuras e o saldo restante após gastos extras semanais.
- **Controle de Gastos Fixos, Pessoais e Investimentos**
  - Adicione gastos avulsos na hora ou aproveite sugestões dos seus padrões cadastrados.
  - Alterne entre **Futuro** e **Já gasto**, edite nome/valor inline e visualize gastos fixos pagos agrupados por nome.
- **Metas Percentuais Parametrizáveis (ex: 30 / 40 / 30)**
  - Barra visual e cards comparando sua meta configurada com o percentual real gasto/investido no mês.
- **Tela de Configurações & Parâmetros Padrão**
  - Personalize valores padrão de novos meses, metas de distribuição (%), categorias de gastos fixos, gastos fixos recorrentes e fontes de renda padrão.
- **Funciona Offline ou Sincronizado na Nuvem**
  - Salva automaticamente no navegador (`localStorage`) e, quando conectado ao Supabase, sincroniza tudo por usuário autenticado.

---

## Estrutura do Projeto

```text
ControleGastos/
├── index.html                 # Interface principal e modais (Vue 3 + Tailwind CSS)
├── css/
│   └── styles.css             # Estilos e componentes reutilizáveis
└── js/
    ├── config.js              # Configurações de conexão e valores padrão iniciais
    ├── utils.js               # Cálculos de semanas, formatação e utilitários
    ├── storage.js             # Persistência local no navegador (localStorage)
    ├── supabase-service.js    # Comunicação relacional com o Supabase
    └── app.js                 # Lógica reativa da aplicação
```

---

## Como usar

1. **Modo local (imediato):** basta abrir o arquivo `index.html` no navegador ou publicar em qualquer hospedagem estática (como GitHub Pages). Se quiser usar sem login, clique em *"Continuar só neste navegador"*.
2. **Com sincronização na nuvem (opcional):** configure `SUPABASE_URL` e `SUPABASE_ANON_KEY` em `js/config.js` apontando para o seu projeto Supabase.
