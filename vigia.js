// Vigia do Fimathe: acompanha a abertura do ouro na Hyperliquid e avisa no celular.
// O GitHub atrasa muito os horários marcados, então cada execução fica acordada enquanto houver o que vigiar.
const fs = require('fs');
const { execSync, spawnSync } = require('child_process');
const { fimathe, ny, diaDeAbertura, PASSO, MINIMO } = require('./fimathe.js');

const ESTADO = 'fimathe.json', MOEDA = 'xyz:GOLD', TAXA = 0.18, TAXA_LIMITE = 0.12; // % até o stop na Hyperliquid, entrando a mercado e com ordem limite
const FERIADOS = ['2026-12-24', '2026-12-31', '2027-03-25']; // véspera de Natal, de Ano-Novo e da Sexta-feira Santa
const LIMITE = Date.now() + 5.5 * 3600e3; // o GitHub derruba com 6 h
const TESTE = process.env.TESTE === 'true', FIM_LIGADO = process.env.FIM_LIGADO === 'sim';
const espera = ms => new Promise(r => setTimeout(r, ms));
const hora = t => new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const pr = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pc = v => (v >= 0 ? '+' : '') + v.toFixed(2).replace('.', ',') + '%';
const alt = v => (Math.floor(v * 100 + 1e-9) / 100).toFixed(2).replace('.', ',') + '%';
const lado = q => q === 1 ? 'COMPRA' : 'VENDA';

async function velas(desde) {
  const r = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20e3),
    body: JSON.stringify({ type: 'candleSnapshot', req: { coin: MOEDA, interval: '5m', startTime: desde, endTime: Date.now() + PASSO } }),
  });
  if (!r.ok) throw new Error(`Hyperliquid: HTTP ${r.status}`);
  return (await r.json()).map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c }));
}

function texto(e) {
  if (e.tipo === 'canal') return ['Canal pronto', 'low', `Canal do ouro de ${pr(e.B)} a ${pr(e.T)} (${alt(e.alt)} do preço). Esperando sair dele.`];
  if (e.tipo === 'curto') return ['Canal curto, hoje não opera', 'default', `Canal do ouro de ${pr(e.B)} a ${pr(e.T)}: ${alt(e.alt)} do preço, abaixo do mínimo de ${alt(MINIMO)}. Próxima chance na próxima abertura.`];
  if (e.tipo === 'ciclo') return ['Prepare-se', 'default', `1º ciclo para ${e.lado === 1 ? 'cima' : 'baixo'}. Se uma vela de 5 min fechar acima de ${pr(e.topo)}, a ordem limite de compra vai nesse preço. Se fechar abaixo de ${pr(e.fundo)}, a de venda vai nesse.`];
  if (e.tipo === 'perdeu') return ['Sem entrada', 'default', 'O preço já passou do alvo na vela do rompimento. Hoje não entra.'];
  if (e.tipo === 'executada') return ['Ordem executada', 'high', `${lado(e.q)} em ${pr(e.e)}. Stop ${pr(e.st)}, alvo ${pr(e.alvo)}.`];
  if (e.tipo === 'cancelada') return ['Cancele a ordem', 'high', e.motivo === 'alvo' ? `O preço foi ao alvo sem voltar a ${pr(e.e)}. Não corra atrás.` : 'Chegou uma nova abertura e o preço não voltou à borda.'];
  if (e.tipo === 'ordem' || e.tipo === 'entrada') {
    const dist = Math.abs(e.ref - e.st) / e.ref * 100;
    return [e.inv ? `INVERTE: ${lado(e.q)} no ouro` : `Ordem limite de ${lado(e.q)}`, 'high',
      (e.inv ? `${lado(e.q)} a mercado perto de ${pr(e.ref)}` : `${lado(e.q)} com ordem LIMITE em ${pr(e.ref)}, para quando o preço voltar`) + `\nStop ${pr(e.st)} (${dist.toFixed(2).replace('.', ',')}%)\nAlvo ${pr(e.alvo)}\n` +
      `Com 1% de risco: posição de US$ ${Math.round(100 / (dist + (e.inv ? TAXA : TAXA_LIMITE)))} para cada US$ 100 de saldo.`];
  }
  return [e.bateu ? 'Bateu no alvo' : 'Bateu no stop', 'high', `${lado(e.q)}${e.inv ? ' (inversão)' : ''} saiu em ${pr(e.x)}: ${pc(e.g)} do preço, sem taxa.`];
}

async function envia([titulo, prioridade, corpo]) {
  const { TELEGRAM_TOKEN: tk, TELEGRAM_CHAT_ID: chat, NTFY_TOPIC: topico } = process.env;
  const pedidos = [];
  if (topico) pedidos.push(['ntfy', 'https://ntfy.sh/' + topico, { headers: { Title: 'Fimathe: ' + titulo, Priority: prioridade }, body: corpo + '\nPreços da Hyperliquid. Nenhuma ordem foi enviada.' }]);
  if (tk && chat) pedidos.push(['Telegram', `https://api.telegram.org/bot${tk}/sendMessage`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: `${titulo}\n${corpo}` }) }]);
  if (!pedidos.length) { console.log('(sem destino)', titulo, '|', corpo); return true; }
  let ok = false;
  for (const [nome, url, o] of pedidos) {
    try { const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20e3), ...o }); if (r.ok) ok = true; else console.error(nome, r.status); }
    catch (e) { console.error(nome, e.name); }
  }
  return ok;
}

let est = { vistos: [], travado: {} };
try { est = JSON.parse(fs.readFileSync(ESTADO, 'utf8')); } catch {}
const vistos = new Set(est.vistos);

function guarda() {
  est.vistos = [...vistos].slice(-300);
  for (const k of Object.keys(est.travado)) if (+k.replace('c', '') < Date.now() - 20 * 864e5) delete est.travado[k];
  fs.writeFileSync(ESTADO, JSON.stringify(est, null, 1));
  if (!process.env.GITHUB_ACTIONS) return;
  try {
    execSync(`git add ${ESTADO} state.json && (git diff --cached --quiet || (git commit -qm "estado do vigia" && git pull -q --rebase && git push -q))`, { stdio: 'inherit' });
  } catch { console.error('não consegui guardar o estado agora'); }
}

const chave = e => `${e.tipo}|${['ordem', 'executada', 'cancelada', 'entrada', 'saida'].includes(e.tipo) ? e.tEnt : e.t}`;

async function avisaNovos(ev) {
  let mudou = false;
  for (const e of ev) {
    const k = chave(e); if (vistos.has(k)) continue;
    const atraso = Date.now() - e.t;
    if (atraso < 3 * 3600e3) {
      const m = texto(e);
      if (atraso > 10 * 60e3) m[2] = `ATRASADO, foi às ${hora(e.t)}. Confira o preço antes.\n${m[2]}`;
      if (!await envia(m)) break; // tenta de novo na próxima volta, na mesma ordem
      console.log(new Date().toISOString(), e.tipo);
    }
    vistos.add(k); mudou = true;
    if (e.tipo === 'cancelada' && e.vela) est.travado['c' + e.tEnt] = e.vela;
    if (e.tipo === 'saida') est.travado[e.tEnt] = { vela: e.vela, x: e.x, bateu: e.bateu };
  }
  if (mudou) guarda();
}

// Acordado das 10h às 18h de Nova York (12h às 20h de Brasília no inverno de lá) à espera da abertura,
// nos 20 min seguintes e enquanto houver canal ou operação em andamento.
function precisaVigiar(fase) {
  const d = ny(Date.now());
  return fase !== 0 || (diaDeAbertura(d, FERIADOS) && d.min >= 10 * 60 && d.min < 18 * 60 + 20);
}

async function continuaEmOutra() {
  const { GITHUB_TOKEN: t, GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: ref } = process.env;
  if (!t || !repo) return;
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/vigia.yml/dispatches`, {
    method: 'POST', headers: { authorization: `Bearer ${t}`, accept: 'application/vnd.github+json' }, body: JSON.stringify({ ref }) });
  console.log('próxima execução:', r.status);
}

(async () => {
  const V = new Map();
  let fase = 0, erros = 0, fimEm = 0;
  for (;;) {
    if (FIM_LIGADO && Date.now() >= fimEm) { spawnSync('node', ['run.js'], { stdio: 'inherit', timeout: 60e3 }); fimEm = Date.now() + 30 * 60e3; guarda(); }
    try {
      const ult = V.size ? Math.max(...V.keys()) : 0;
      for (const v of await velas(ult ? ult - 3600e3 : Date.now() - 15 * 864e5)) V.set(v.t, v);
      const L = [...V.values()].sort((a, b) => a.t - b.t);
      if (!L.length) throw new Error('Hyperliquid sem velas');
      const r = fimathe(L, Date.now(), FERIADOS, est.travado);
      if (TESTE) {
        const o = r.ops.at(-1);
        await envia(['teste', 'default', `Vigia do Fimathe funcionando. Ouro agora em ${pr(L.at(-1).c)}.` + (o ? ` Última operação: ${lado(o.q)}, ${o.bateu ? 'alvo' : 'stop'}, ${pc(o.g)}.` : '')]);
        console.log('teste enviado', L.length, 'velas'); return;
      }
      await avisaNovos(r.ev);
      fase = r.est; erros = 0;
    } catch (e) {
      console.error(e.message);
      if (++erros === 15) await envia(['sem dados', 'high', 'O vigia está há alguns minutos sem conseguir ler o preço do ouro.']);
    }
    if (!precisaVigiar(fase)) break;
    if (Date.now() > LIMITE) { await continuaEmOutra(); break; }
    // na operação olha a cada 20 s; antes dela, logo depois de cada vela fechar
    await espera(fase >= 4 || erros ? 20e3 : PASSO - Date.now() % PASSO + 4e3);
  }
  guarda();
  console.log('fim da execução, fase', fase);
})();
