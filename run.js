// Vigia FIM na nuvem: roda as regras do FIM (1h) e manda os avisos novos para o celular.
const fs = require('fs');
const { fim } = require('./engine.js');
const SYMS = (process.env.FIM_ATIVOS || 'BTCUSDT,ETHUSDT,SOLUSDT').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const BASE = 'https://data-api.binance.vision/api/v3/klines';
const STATE = 'state.json';

async function kl(sym, interval, limit, endTime) {
  const u = `${BASE}?symbol=${sym}&interval=${interval}&limit=${limit}` + (endTime ? `&endTime=${endTime}` : '');
  const r = await fetch(u); if (!r.ok) throw new Error(`${sym} ${interval}: HTTP ${r.status}`);
  return (await r.json()).map(x => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] }));
}
async function send(txt) {
  const { TELEGRAM_TOKEN: tk, TELEGRAM_CHAT_ID: chat, NTFY_TOPIC: topic } = process.env;
  if (tk && chat) {
    const r = await fetch(`https://api.telegram.org/bot${tk}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: txt }) });
    if (!r.ok) console.error('Telegram:', r.status, await r.text());
  }
  if (topic) {
    const r = await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', headers: { Title: 'Vigia FIM' }, body: txt });
    if (!r.ok) console.error('ntfy:', r.status);
  }
  if (!(tk && chat) && !topic) console.log('(sem destino configurado)', txt);
}
const fmt = t => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

(async () => {
  let state = { seen: [], status: {} };
  try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
  const seen = new Set(state.seen), novos = [];
  for (const s of SYMS) {
    try {
      const a = await kl(s, '1h', 1000), b = await kl(s, '1h', 1000, a[0].t - 1);
      const H = [...b, ...a].filter((x, i, arr) => i === 0 || x.t > arr[i - 1].t);
      const r = fim(H, await kl(s, '4h', 400), await kl(s, '1d', 120));
      const firstRun = !(s in state.status);
      for (const e of r.ev) {
        const k = `${s}|${e.t}|${e.tipo}|${e.txt}`;
        if (seen.has(k)) continue; seen.add(k);
        if (!firstRun && e.tipo !== 'barrada' && Date.now() - e.t < 6 * 3600e3) novos.push(`${s} (${fmt(e.t)}): ${e.txt}`);
      }
      const st = r.st;
      state.status[s] = st.pos ? `${st.pos > 0 ? 'COMPRADO' : 'VENDIDO'} desde ${st.ent.toFixed(1)}, stop ${st.stp.toFixed(1)}, ${st.nPart} partes, ${st.R.toFixed(2)}R`
        : `sem posição; faixa ${st.fundo.toFixed(1)}–${st.topo.toFixed(1)}`;
      if (firstRun) novos.push(`${s}: vigia ligado. ${state.status[s]}`);
    } catch (e) { console.error(s, e.message); }
  }
  for (const m of novos) await send(m);
  state.seen = [...seen].slice(-4000);
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
  console.log(state.status, novos);
})();
