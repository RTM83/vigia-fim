# Vigia Fimathe

Acompanha a abertura do ouro (`xyz:GOLD` na Hyperliquid, 5 min) e manda avisos para o celular pelo app ntfy. Não envia ordens.

- Regra (`fimathe.js`): 4 velas a partir das 18h de Nova York formam o canal; quando o preço sai dele, a altura é copiada (1º ciclo); fechou fora da caixa, entra; stop no outro lado; alvo à mesma distância menos 10%; inverte uma vez no stop. É a mesma conta do indicador do TradingView.
- Avisos: canal pronto (silencioso), 1º ciclo com os preços de compra e venda, entrada com stop, alvo e tamanho da posição para 1% de risco, saída e inversão.
- Execução (`vigia.js`): o GitHub atrasa os horários marcados, então a execução que começar a partir das 10h de Nova York fica acordada até a operação terminar e, se passar de 5h30, chama a próxima.
- Dias sem abertura: sexta, sábado e a lista `FERIADOS` em `vigia.js` (atualizar todo ano).
- Destino: secret `NTFY_TOPIC` (e, se quiser, `TELEGRAM_TOKEN` + `TELEGRAM_CHAT_ID`).
- Teste: Actions › Vigia Fimathe › Run workflow, com "Só mandar um aviso de teste" marcado.
- `fimathe.json` guarda os avisos já enviados.
- Avisos antigos do FIM (`run.js`, `engine.js`): desligados. Para religar, criar a variável `FIM_LIGADO` com o valor `sim`.
