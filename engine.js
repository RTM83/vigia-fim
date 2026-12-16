// Motor do vigia FIM: mesma lógica do indicador Pine, rodada sobre velas de 1h.
// Velas: arrays de {t (ms, abertura), o, h, l, c, v}, da mais antiga para a mais nova.
const P = { dias: 3, maxAlt: 3, minStop: 1, usaTend: true, limTend: 2, maxFalso: 2, volVolta: 5,
  partes: 5, correm: 2, evLook: 6, evGap: 2, extRg: 2.5, extVol: 2.5, extR: 3, diasMax: 30, perto: 0.25 };
const H1 = 3600e3, H4 = 4 * H1, D1 = 24 * H1;
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

function fim(H, F, D, p = P) {
  const nF = Math.max(2, Math.round(p.dias * 6));
  const ev = []; // eventos {t, tipo, txt}
  let falsos = 0, mes = -1, pos = 0, ent = NaN, stp = NaN, tEnt = 0, bateu1R = false,
    nPart = 0, nFora = 0, ultAdd = 0, ultEnt = NaN, pend = false;
  let fi = 0, di = 0; // ponteiros: quantas velas 4h / diárias já fechadas
  let prevPertoC = false, prevPertoV = false, prevT4 = null, st = null;
  for (let i = 1; i < H.length; i++) {
    const b = H[i], t = b.t, pb = H[i - 1];
    while (fi < F.length && F[fi].t + H4 <= t) fi++;
    while (di < D.length && D[di].t + D1 <= t) di++;
    // diário: últimos 20 dias fechados
    let dr = NaN, desl = NaN;
    if (di >= 21) {
      dr = median(D.slice(di - 20, di).map(x => x.h - x.l));
      desl = (D[di - 1].c - D[di - 21].c) / dr;
    }
    const tend = isNaN(desl) ? 0 : desl >= p.limTend ? 1 : desl <= -p.limTend ? -1 : 0;
    const podeC = !p.usaTend || tend >= 0, podeV = !p.usaTend || tend <= 0;
    // faixa 4h
    let topo = NaN, fundo = NaN, topo2 = NaN, fundo2 = NaN, volMed2 = NaN, c4 = NaN, v4 = NaN, t4 = null;
    if (fi >= nF + 1) {
      const a = F.slice(fi - nF, fi), a2 = F.slice(fi - nF - 1, fi - 1);
      topo = Math.max(...a.map(x => x.h)); fundo = Math.min(...a.map(x => x.l));
      topo2 = Math.max(...a2.map(x => x.h)); fundo2 = Math.min(...a2.map(x => x.l));
      volMed2 = a2.reduce((s, x) => s + x.v, 0) / nF; c4 = F[fi - 1].c; v4 = F[fi - 1].v; t4 = F[fi - 1].t;
    }
    const altDR = (topo - fundo) / dr;
    const faixaOk = !isNaN(altDR) && altDR <= p.maxAlt, stopOk = altDR >= p.minStop;
    const mo = new Date(t).getUTCMonth();
    if (mo !== mes) { mes = mo; falsos = 0; }
    const nova4h = t4 !== null && t4 !== prevT4; prevT4 = t4;
    const volta = nova4h && v4 >= p.volVolta * volMed2 && (c4 > topo2 || c4 < fundo2) && (topo2 - fundo2) / dr <= p.maxAlt;
    if (falsos >= p.maxFalso && volta) falsos = 0;
    const bloq = falsos >= p.maxFalso;
    const add = (tipo, txt) => ev.push({ t, tipo, txt });
    // saídas
    if (pos !== 0) {
      const stopou = pos === 1 ? b.l <= stp : b.h >= stp, prazo = t - tEnt > p.diasMax * D1;
      if (stopou || prazo) {
        if (stopou && !bateu1R) falsos++;
        add('saida', stopou ? `saída no stop ${fx(stp)}` : `prazo de ${p.diasMax} dias, encerrar`);
        pos = 0; pend = false;
      }
    }
    if (pos !== 0) {
      if (!bateu1R && (pos === 1 ? b.h >= ent + (ent - stp) : b.l <= ent - (stp - ent))) {
        bateu1R = true; add('1r', `andou 1R, levar o stop da 1ª parte para a entrada ${fx(ent)}`);
      }
      // vela de 1h fechada = pb (a anterior)
      ultAdd++;
      if (pend) { nPart++; ultEnt = pb.o; ultAdd = 0; pend = false; }
      const abertas = nPart - nFora;
      if (i >= 50) {
        const rg1 = pb.h - pb.l, w = H.slice(i - 49, i - 1);
        const mrg1 = median(w.map(x => x.h - x.l)), mv1 = median(w.map(x => x.v));
        const est = rg1 >= p.extRg * mrg1 && pb.v >= p.extVol * mv1 && (pos === 1 ? pb.c > pb.o : pb.c < pb.o);
        const longe = (pb.c - ent) * pos >= p.extR * Math.abs(ent - stp);
        if (est && abertas > p.correm && (nPart >= p.partes || longe)) {
          nFora++; add('esticada', `esticada a favor, tirar a parte mais antiga (${abertas - 1} ficam)`);
        }
      }
      if (i >= p.evLook + 2) {
        const w6 = H.slice(i - 1 - p.evLook, i - 1);
        const evt = pos === 1 ? pb.c > Math.max(...w6.map(x => x.h)) : pb.c < Math.min(...w6.map(x => x.l));
        if (evt && ultAdd >= p.evGap && nPart < p.partes && (pos === 1 ? pb.c > ultEnt : pb.c < ultEnt)) {
          pend = true; add('reforco', `evento a favor, entrar parte ${nPart + 1}/${p.partes} (stop ${fx(stp)})`);
        }
      }
    }
    // entradas
    const cruzC = faixaOk && b.h >= topo && pb.h < topo && pos !== 1;
    const cruzV = faixaOk && b.l <= fundo && pb.l > fundo && pos !== -1;
    let entrou = false;
    for (const lado of [1, -1]) {
      if (!(lado === 1 ? cruzC : cruzV) || entrou) continue;
      const permite = lado === 1 ? podeC : podeV, nome = lado === 1 ? 'compra' : 'venda';
      if (bloq) add('barrada', `${nome} barrada: ${falsos} falsos no mês`);
      else if (!permite) add('barrada', `${nome} barrada: contra a tendência`);
      else if (!stopOk) add('barrada', `${nome} barrada: sombra (stop < ${p.minStop} amplitude)`);
      else {
        entrou = true; pos = lado;
        ent = lado === 1 ? Math.max(topo, b.o) : Math.min(fundo, b.o); stp = lado === 1 ? fundo : topo;
        tEnt = t; bateu1R = false; nPart = 1; nFora = 0; ultAdd = 0; ultEnt = ent; pend = false;
        add('entrada', `${lado === 1 ? 'COMPRA' : 'VENDA'} no rompimento da faixa em ${fx(ent)}, stop ${fx(stp)} (risco ${(Math.abs(ent - stp) / ent * 100).toFixed(2)}%, 1ª de ${p.partes} partes)`);
      }
    }
    const distC = (topo - b.c) / dr, distV = (b.c - fundo) / dr;
    const pertoC = pos === 0 && faixaOk && stopOk && !bloq && podeC && distC >= 0 && distC <= p.perto;
    const pertoV = pos === 0 && faixaOk && stopOk && !bloq && podeV && distV >= 0 && distV <= p.perto;
    if ((pertoC && !prevPertoC) || (pertoV && !prevPertoV))
      add('perto', `preço perto da borda de ${pertoC ? `cima ${fx(topo)} (compra)` : `baixo ${fx(fundo)} (venda)`}, operação pode surgir`);
    prevPertoC = pertoC; prevPertoV = pertoV;
    st = { t, close: b.c, dr, desl, tend, topo, fundo, altDR, faixaOk, stopOk, bloq, falsos, podeC, podeV,
      pos, ent, stp, nPart, nFora, bateu1R, tEnt, pertoC, pertoV, R: pos ? (b.c - ent) * pos / Math.abs(ent - stp) : 0 };
  }
  return { st, ev };
}
function fx(x) { return x >= 1000 ? x.toFixed(1) : x >= 1 ? x.toFixed(3) : x.toPrecision(4); }
if (typeof module !== 'undefined') module.exports = { fim, P };
