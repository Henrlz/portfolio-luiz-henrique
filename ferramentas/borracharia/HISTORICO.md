# Paulinho Borracharia: histórico de desenvolvimento

Notas para continuar o trabalho em qualquer máquina. Registra o que foi feito, as regras combinadas com a oficina e o que falta fazer.

> Este repositório é público. Aqui não entram códigos de acesso reais, CPFs, chaves nem dados da equipe.

## Como retomar em outra máquina

1. Rode `git pull` na pasta do portfólio, ou `git clone` se ela ainda não tiver o repositório.
2. O sistema fica em `ferramentas/borracharia/`: `index.html`, `app.js`, `estilo.css`, `manifest.webmanifest` e `icones/`.
3. Para abrir localmente, basta abrir `index.html`. Sem Firebase configurado, os dados ficam no `localStorage` do navegador.
4. **Prévia cifrada.** A base de teste da oficina está em `previa.json`, com AES-GCM. A chave vai só no link (`#previa=...`) e fica guardada fora do repositório, em `Documentos\Paulinho Borracharia\link-previa.txt`. Leve esse arquivo por um meio seguro, como o OneDrive da empresa. **Nunca coloque a chave no Git.**
5. Mudanças em `app.js` e `estilo.css` valem para a prévia na hora. Só é preciso cifrar o `previa.json` de novo quando os **dados** da prévia mudam.
6. Commit e push vão direto na `main`. O GitHub Pages publica sozinho e o cache dos arquivos está desligado (`?v=Date.now()` no `index.html`).

## Acessos (demo)

| Código | Função |
|---|---|
| 111111 | Controle total |
| 222222 | Funcionário |
| 333333 | ADM |
| 444444 | Caixa |

Esses códigos são só da **demo**. A equipe real usa os 6 primeiros dígitos do CPF, que nunca entram no repositório.

## Funções e permissões

`FUNCOES = { func: 'Funcionário', caixa: 'Caixa', ger: 'ADM', adm: 'Controle total' }`

- **Funcionário:** registra o serviço e envia para o caixa. Vê **só o valor do serviço**, sem nenhuma comissão. Vê o caixa só para consulta.
- **Caixa:** um login só para o caixa. Abre, fecha e lança no caixa, confirma os pagamentos e escolhe "quem fez o serviço" (obrigatório). Não vê comissão, relatórios, equipe nem estoque.
- **ADM** (`ger`): tudo o que é operacional, mais comissões, acerto, relatórios, estoque, equipe e serviços. Cadastra usuários e pode dar ADM a qualquer um, mas não mexe em quem tem Controle total.
- **Controle total** (`adm`): tudo, incluindo o histórico geral, o log de auditoria e as configurações do sistema.
- Funções auxiliares no código: `isGer()` (ADM ou Controle total), `isAdm()`, `isCaixa()`, `podeCaixa()` (ADM ou Caixa), `podeGerir(u)`.
- **Contagem às cegas:** só o ADM vê o valor esperado do caixa e os totais por forma de pagamento.

## Regras de comissão

- 50% **só da mão de obra** (`config.comissaoPct`). Venda de peça não gera comissão.
- Pneu vendido: só a mão de obra embutida no preço gera comissão (campo "Mão de obra por pneu", que começa com o preço da Montagem). O caixa recebe o valor cheio.
- A comissão vai para **quem fez o serviço** (`a.ex`), não para quem registrou.
- `u.semCom` tira o dono da comissão. A função Caixa nunca recebe comissão.
- A porcentagem fica gravada em cada atendimento (`a.pct`), então mudar a configuração não altera o passado.
- Preços padrão: Conserto R$ 30 e Montagem R$ 20.

## Fluxo de pagamento

1. O funcionário monta a comanda e toca em **"Enviar para o caixa"**. O atendimento fica com status `aguardando`.
2. O ADM ou o Caixa abre **Confirmar pagamento**, escolhe a forma e o desconto, e só então entra o dinheiro no caixa.
3. Cancelar um atendimento que ainda está aguardando não gera estorno.
4. Ao fechar o caixa, o sistema avisa se ainda há atendimentos aguardando pagamento.
5. A configuração `caixaConfirma` controla esse fluxo e vem ligada por padrão.

## Acerto de comissão

- Aba **Comissões e acerto** (ADM): mostra quanto está pendente por pessoa e permite pagar, ver, desfazer e imprimir cada acerto.
- Também mostra o **fechamento do dia por pessoa**.
- Os registros ficam em `DB.acertos`. Cada atendimento pago recebe `a.acerto`. Atendimento cancelado depois do acerto fica marcado com `a.estAcerto`.
- Pagar comissão com dinheiro do caixa é bloqueado quando deixaria o caixa negativo. Nesse caso o sistema sugere PIX.

## Estoque (configuração feita em 2026-12-11)

- **Lista padrão** (`produtosPadrao()`): 115 itens, sem quantidade e sem preço:
  - pneus de carro (novo, usado, remold, riscado) nas medidas de `MEDIDAS_CARRO`;
  - pneus de moto (novo, usado) nas medidas de `MEDIDAS_MOTO`;
  - câmaras, válvulas, manchões e remendos, parafusos, óleo e peças de moto.
- Cada produto tem `veic` (Carro, Moto ou "Carro e moto") e `medida`. `completaProduto()` preenche esses campos nos produtos antigos.
- **Aba Configurar** (ADM):
  - edita preço, custo, mínimo e "trabalha com" de vários produtos ao mesmo tempo;
  - uma barra fixa oferece Salvar ou Descartar, e o histórico ganha um registro só para o conjunto;
  - o botão **"Incluir lista padrão"** completa a base sem duplicar (a comparação é pelo nome).
- **Venda de pneu:**
  - o funcionário escolhe Carro ou Moto, a condição e a **medida do estoque**;
  - o preço vem da tabela e a venda dá baixa no item certo;
  - "Outra medida" deixa digitar e não liga a venda ao estoque.
- A quantidade **não** se edita na configuração: entra só por Entrada, Saída ou Ajuste, para ficar no histórico.

## Tema

- Escuro, Claro ou Automático. A escolha fica em `localStorage` (`pb_tema`).
- Um botão de sol ou lua no topo troca o tema.
- As telas de login e de boas-vindas ficam sempre escuras, por causa da logo.

## Decisões combinadas

- O sistema é pensado primeiro para o celular: a equipe usa no telefone.
- O funcionário **não vê comissão nenhuma**.
- **Só o ADM ou o Caixa** abre, fecha e lança no caixa.
- O login "Caixa adm" é criado pelo próprio dono no app. O código dele não passa pelo desenvolvedor.
- **Firebase só quando o sistema for publicado oficialmente.** Até lá, os testes são feitos pela prévia. Os arquivos já estão prontos: `FIREBASE.md`, `firebase-config.js` e `firestore.rules`.

## Como foi testado

- Os testes rodaram no Edge headless (`--dump-dom`), com páginas de teste que carregam o `app.js` e chamam as funções diretamente.
- Para testar celulares de 320 e 360 px, a página de teste roda dentro de um `iframe` com essa largura, porque o Edge headless não diminui a janela abaixo de uns 500 px.
- As verificações foram:
  - nenhum elemento passa da largura da tela;
  - o texto "comiss" não aparece para Funcionário nem para Caixa;
  - o fluxo de caixa, de confirmação de pagamento, de acerto e de estoque funciona;
  - não há erros de JavaScript.
- As páginas de teste ficaram na pasta temporária da máquina antiga e **não estão no repositório**.

## Próximas ideias (ainda não feitas)

1. **Vale do funcionário:** o vale sai do caixa e é descontado no acerto.
2. **Fiado / a receber:** lista de quem deve, com o botão "recebeu".
3. **Histórico pela placa:** mostra o cliente, o telefone e os últimos serviços do carro.
4. **Garantia do conserto:** um retorno em até X dias conta como retrabalho, sem nova comissão.
5. **Orçamento:** comanda sem cobrança, enviada pelo WhatsApp, que vira atendimento quando o cliente aprova.
6. **Botão de WhatsApp:** manda o comprovante ou o orçamento por link, sem integração paga.
7. **Meta do dia ou do mês:** barra de progresso no Início do ADM.
8. **Lucro real:** usa o custo da entrada de mercadoria para mostrar o lucro de cada venda.
9. **Despesas do dia** saindo do caixa, com o motivo.
10. **Fila de espera**, **socorro externo** (endereço e taxa) e **lembrete de retorno**.
11. **Firebase** (nuvem), quando o sistema for publicado.

## Linha do tempo resumida

- **2026-12-09:** primeira versão (caixa, serviços, estoque, equipe, histórico com auditoria encadeada) e prévia cifrada.
  - Comissão de 50% da mão de obra, preços padrão, tema claro e escuro, e correções de uso no celular.
  - Acerto de comissão e fechamento do dia.
  - Pagamento confirmado pelo ADM; o funcionário deixa de ver comissão; só o ADM mexe no caixa.
  - Função Caixa; o ADM pode dar ADM.
- **2026-12-11:** estoque configurado (lista padrão, aba Configurar, venda de pneu por medida).
