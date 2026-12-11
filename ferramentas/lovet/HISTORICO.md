# LoVet: histórico do projeto

Sistema de agenda para uma clínica de reabilitação veterinária com três veterinárias, feito sob encomenda (freelance). Este arquivo resume o que foi pedido, o que foi decidido e o que falta, para continuar o trabalho em outra máquina.

- **No ar:** https://henrlz.github.io/portfolio-luiz-henrique/ferramentas/lovet/index.html
- **No portfólio:** card "LoVet", logo depois do da borracharia (`index.html`, `data-previa="lovet"`).
- **Códigos da demonstração:** 111111 Recepção (administração) · 222222 Dra. Helena · 333333 Dra. Marina · 444444 Dra. Bruna. Todos os dados da demonstração são fictícios.

## Como está feito

- HTML, CSS e JavaScript puro, sem servidor e sem dependências. Os arquivos ficam em `ferramentas/lovet/`: `index.html`, `estilo.css`, `app.js`, `icone.svg` e `manifest.webmanifest`.
- Os dados ficam no `localStorage` do navegador:
  - `lovet_dados_v1` para o uso real e `lovet_demo_v1` para a demonstração;
  - `lovet_sessao_v1` guarda o login, que dura 12 h;
  - `lovet_modo` guarda o modo (real ou demonstração).
- **`SO_DEMO = true`** (no topo do `app.js`): por enquanto só a demonstração fica ativa, a pedido. Passe para `false` quando o sistema for usado de verdade.
- **`DEMO_VER`**: aumente o número sempre que mudar os dados da demonstração. Assim ela é gerada de novo para quem já tinha aberto o site. A demonstração também se renova sozinha depois de 3 dias, para as datas ficarem atuais.
- O código de acesso tem 6 dígitos e é guardado como hash com sal. Depois de 5 erros, o acesso fica bloqueado por 30 s.
- Como a tela é montada:
  - a tela é desenhada com `innerHTML`, e os cliques passam por `data-act`, `data-form`, `data-change` e `data-input`, que chamam as funções em `ACT`, `FORM`, `CHG` e `INP`;
  - cada tela é uma função em `VIEWS`;
  - as janelas usam `#modal`, e as perguntas de confirmação usam `perguntar()`, em `#dlg`.
- No layout, o celular tem menu embaixo e, a partir de 900 px, o menu vai para a lateral.
- O visual é minimalista: verde da logo (`--verde:#3e8e55`) e lilás só em detalhes. Os pacotes aparecem como patinhas.

## O que a cliente pediu e o que foi decidido (10/12/2026)

1. **Referência:** o sistema "Clínica Ágil" serviu só de inspiração. A cliente pediu que não fosse igual.
2. **Fluxo:** consulta de avaliação, depois sessões, normalmente com a venda de um pacote (preço, número de sessões e validade). Ao vender o pacote, as sessões podem ser marcadas de uma vez, repetindo toda semana.
3. **Uma agenda por veterinária**, em visão de dia ou de semana. São dois perfis:
   - **Administração (recepção):** faz tudo, vê todas as agendas lado a lado e cuida do caixa.
   - **Veterinária:** vê e mexe **só na própria agenda**. A única permissão opcional, em Ajustes, é ver o caixa.
4. **Agenda:**
   - avisa quando o horário já está ocupado e deixa encaixar;
   - tem bloqueios de horário (folga, almoço, reunião);
   - na falta, pergunta se a sessão é descontada do pacote.
5. **Caixa:**
   - registra entradas e saídas;
   - recebe pacotes em parcelas;
   - separa os totais por forma de pagamento e por veterinária;
   - mostra o que falta receber.
6. **Espécie bem visível**, com ícone de cachorro, gato, coelho, ave ou outro. O login cumprimenta com bom dia, boa tarde ou boa noite e mostra o resumo do dia.
7. **Celular e computador:** testado em 360 px, 768 px e 1366 px.
8. **Prontuário**, pedido depois da primeira demonstração:
   - **Anamnese** na consulta inicial: queixa e histórico, rotina em casa, avaliação física (peso, escore, marcha, propriocepção, dor de 0 a 10, amplitude de movimento, musculatura, avaliação neurológica) e plano de tratamento. Ficam em `DB.anamneses`. O tipo de atendimento marcado com `anamnese: true` é o que pede a anamnese.
   - **Evolução de cada sessão:** como o animal chegou (melhor, igual ou pior), dor de 0 a 10, terapias feitas, exercícios e parâmetros, como respondeu e orientações para casa. Ficam em `atend.evo`.
   - Ao tocar em **Atendido**, o formulário certo já abre. Na agenda, a pessoa toca no horário do paciente e encontra o botão verde *Atendido* no detalhe.
   - A ficha do paciente mostra o resumo da anamnese, a linha do tempo das evoluções e a dor ao longo do tratamento.
   - A lista de terapias pode ser editada em **Ajustes**.

## Commits

| Commit | O que mudou |
|---|---|
| d07aca9 | Primeira versão: agenda, pacientes, pacotes e caixa |
| 5b0d714 | Abre direto na demonstração com dados fictícios |
| 45fbf3c | Espécie com ícone, boas-vindas pelo horário e animações |
| 014ff9e | Só a demonstração ativa (`SO_DEMO`) |
| 20fc032 | Cada veterinária vê só a própria agenda |
| 3b32247 | Layout para celular, correções de bugs e card no portfólio |
| 0c2aff5 | Prontuário: anamnese e evolução das sessões |

## Pendências e perguntas para a cliente

**Perguntas em aberto:**
- O que ela quis dizer com "limite de caixa".
- As regras de pagamento e de validade dos pacotes.
- Se a falta desconta do pacote por padrão. Hoje o sistema pergunta na hora; existe uma opção em Ajustes para descontar sempre.

**Base compartilhada entre aparelhos:** ainda não existe, os dados ficam só no navegador. A ideia é usar Firebase só quando o sistema for oficial, como na borracharia. As chaves nunca vão para o repositório.

**Pontos vistos na revisão de código e mantidos de propósito**, para decidir com a cliente:
- Pela ficha do paciente, a veterinária vê as sessões que outras fizeram com o mesmo animal, como num prontuário compartilhado. Na aba Pacotes, também vê os valores.
- Ao desativar uma veterinária, os atendimentos futuros dela somem da grade. Eles continuam na ficha do paciente.
- Um pacote vencido ainda é sugerido automaticamente no agendamento.
- Um atendimento que passa da meia-noite é cortado na grade.

**Não testado:** o botão "Imprimir" da anamnese.

## Como testar

- Sirva a pasta do repositório com qualquer servidor estático e abra `ferramentas/lovet/index.html`. A demonstração é gerada sozinha.
- Nos testes desta fase foi usado o Edge sem interface (`--headless --screenshot`), carregando um `_teste.html` temporário que abria o app num iframe e executava os passos. Esse arquivo **não vai para o repositório**.

## Convenções

- Commits em português, começando com "LoVet: ...".
- Nada de dados reais de clientes, senhas ou chaves no repositório. O repositório é público. Os telefones da demonstração são falsos, no formato (43) 90000-01xx.
