// Regra do vídeo do Marcelo Ferreira (Fimathe) no ouro, 5 min. Mesma conta do indicador do TradingView.
// 4 velas a partir da abertura (18h de Nova York) = canal; saiu do canal, copia a altura = 1º ciclo;
// fechou fora da caixa, põe ordem LIMITE na borda rompida; stop no outro lado da caixa; alvo à mesma distância menos 10%.
// Canal menor que 0,20% do preço (MINIMO): não opera nessa abertura.
// Se for ao alvo sem voltar à borda, cancela. No stop, inverte 1 vez a mercado.
const PASSO = 5 * 60e3, SANTO = 0.1, MINIMO = 0.2;
const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function ny(t) {
  const p = Object.fromEntries(nyFmt.formatToParts(t).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, sem: p.weekday, min: +p.hour * 60 + +p.minute };
}
// Sexta e sábado não têm abertura. `feriados`: datas de Nova York em que o ouro não abre às 18h.
const diaDeAbertura = (d, feriados) => d.sem !== 'Fri' && d.sem !== 'Sat' && !feriados.includes(d.dia);

// V: velas {t,o,h,l,c} em ordem. agora: a vela ainda aberta só serve para ver stop e alvo.
// travado: saídas já avisadas ao vivo, por hora da ordem, e cancelamentos ('c' + hora), para a conta não mudar depois do aviso.
function fimathe(V, agora, feriados = [], travado = {}) {
  const ev = [], ops = [];
  let est = 0, n = 0, T, B, H, topo, fundo, q, e, st, alvo, tEnt, tExec = 0, inv = false;
  const avisa = (tipo, t, d = {}) => ev.push({ tipo, t, topo, fundo, T, B, H, q, st, alvo, e, tEnt, inv, ...d });
  for (const v of V) {
    const fechou = v.t + PASSO <= agora, tFim = Math.min(v.t + PASSO, agora);
    const d = ny(v.t), abre = d.min === 18 * 60 && diaDeAbertura(d, feriados);
    if (est === 5) { // ordem limite esperando o preço voltar à borda
      const c = travado['c' + tEnt], cancelou = c !== undefined && v.t >= c;
      if (abre) { est = 0; avisa('cancelada', v.t, { motivo: 'abertura' }); }
      else if (!cancelou && (q === 1 ? v.l <= e : v.h >= e)) {
        e = q === 1 ? Math.min(e, v.o) : Math.max(e, v.o); est = 4; tExec = v.t; avisa('executada', tFim);
      } else if (cancelou || (q === 1 ? v.h >= alvo : v.l <= alvo)) { est = 0; avisa('cancelada', tFim, { motivo: 'alvo', vela: v.t }); }
    }
    if (est === 4) {
      let x = null, bateu = false;
      const tr = travado[tEnt];
      if (tr) { if (v.t >= tr.vela) { x = tr.x; bateu = tr.bateu; } }
      else if (q === 1 ? v.l <= st : v.h >= st) x = q === 1 ? Math.min(st, v.o) : Math.max(st, v.o);
      else if (v.t !== tExec && (q === 1 ? v.h >= alvo : v.l <= alvo)) { x = alvo; bateu = true; }
      if (x !== null) {
        const g = q * (x - e) / e * 100;
        ops.push({ tEnt, q, bateu, g, inv });
        avisa('saida', tFim, { x, bateu, g, vela: v.t });
        est = 0;
        if (!bateu && !inv) {
          inv = true; q = -q; e = x; st = q === 1 ? fundo : topo;
          alvo = (q === 1 ? topo : fundo) + q * 2 * H * (1 - SANTO);
          est = 4; tEnt = v.t + PASSO; tExec = 0;
          avisa('entrada', tFim, { ref: x });
        }
      }
    } else if (abre) { est = 1; n = 0; T = v.h; B = v.l; }
    if (!fechou) break;
    if (est === 1) {
      n++; T = Math.max(T, v.h); B = Math.min(B, v.l);
      if (n === 4) {
        H = T - B;
        const alt = H / v.c * 100;
        est = H > 0 && alt >= MINIMO ? 2 : 0;
        avisa(est ? 'canal' : 'curto', tFim, { alt });
      }
    } else if (est === 2 || est === 3) {
      if (est === 2 && (v.c > T || v.c < B)) {
        const lado = v.c > T ? 1 : -1;
        topo = lado === 1 ? T + H : T; fundo = lado === 1 ? B : B - H; est = 3;
        avisa('ciclo', tFim, { lado });
      }
      if (est === 3 && (v.c > topo || v.c < fundo)) {
        q = v.c > topo ? 1 : -1;
        const borda = q === 1 ? topo : fundo;
        st = q === 1 ? fundo : topo; alvo = borda + q * 2 * H * (1 - SANTO); e = borda;
        if (q * (alvo - v.c) <= 0) { est = 0; avisa('perdeu', tFim); }
        else { est = 5; tEnt = v.t + PASSO; inv = false; avisa('ordem', tFim, { ref: borda }); }
      }
    }
  }
  return { ev, ops, est };
}
module.exports = { fimathe, ny, diaDeAbertura, PASSO, MINIMO };
