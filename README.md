# Vigia FIM

Roda as regras do indicador FIM (faixa de 3 dias no 4h, tendência de 20 dias, gestão em 5 partes) no gráfico de 1h, a cada 5 minutos, e manda os avisos novos para o celular pelo app ntfy.

- Ativos: variável `FIM_ATIVOS` (padrão `BTCUSDT,ETHUSDT,SOLUSDT`), em Settings › Secrets and variables › Actions › Variables.
- Destino: secret `NTFY_TOPIC` (e, se quiser, `TELEGRAM_TOKEN` + `TELEGRAM_CHAT_ID`).
- Dados: Binance (data-api.binance.vision), preço quase igual ao da Bybit.
- `state.json` guarda os avisos já enviados.
