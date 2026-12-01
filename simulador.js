/*
 * Simulador de Caixa da landing page.
 *
 * Mesma conta do simulador do painel (frontend/src/utils/caixaComposicao.ts,
 * taxaAdesao.ts e scoreMinimo.ts):
 *  - cota = valor ÷ meses (cada mês entra um participante);
 *  - taxa de adesão progressiva (2% a 2,5%, teto R$ 500,00), paga à parte por
 *    Pix ANTES do Mês 1 (regra dos caixas desde 08/10/2026);
 *  - taxa de serviço em todas as parcelas;
 *  - correção da cota a partir do 2º mês (IPCA estimado 0,41% ao mês);
 *  - comissão do administrador (10% do caixa) só na última parcela e só em
 *    caixa de administrador parceiro (caixa da Juntix não tem — switch por
 *    caixa desde 01/12/2026);
 *  - Caixa Rende (escada PF v3, caixas Prime ≥ R$ 2.000): parcela por
 *    POSIÇÃO = cota do Rende a 1% a.m. + sobretaxa 12/10/8/6/4/2% do caixa
 *    nas primeiras (até 6, no máximo metade). Quem recebe antes paga mais,
 *    quem espera paga menos; todo mês o contemplado recebe o valor cheio.
 *    Paridade com backend/src/common/utils/prime-flex.helpers.ts;
 *  - score mínimo por valor do caixa.
 */
(function () {
    'use strict';

    var raiz = document.getElementById('simulador');
    if (!raiz) return;

    var IPCA_MES = 0.0041;
    var TAXA_SERVICO = 20;
    var COMISSAO_PCT = 0.1;
    var VALOR_MIN = 1000;
    var VALOR_MAX = 20000;
    var PRIME_MIN = 2000; // limiar Prime vigente (platform-config)
    var TAXA_RENDE = 0.01;
    var SOBRETAXA = [0.12, 0.1, 0.08, 0.06, 0.04, 0.02];

    // Cotas do Rende em centavos (soma exata = valor do caixa).
    function cotasRende(valor, meses) {
        var fat = [];
        for (var k = 1; k <= meses; k++) fat.push(Math.pow(1 + TAXA_RENDE, -k));
        var soma = fat.reduce(function (a, b) { return a + b; }, 0);
        var total = Math.round(valor * 100);
        var brutas = fat.map(function (f) { return (total * f) / soma; });
        var cotas = brutas.map(Math.floor);
        var resto = total - cotas.reduce(function (a, b) { return a + b; }, 0);
        var ordem = brutas
            .map(function (b, i) { return { i: i, fr: b - Math.floor(b) }; })
            .sort(function (a, b) { return b.fr - a.fr || a.i - b.i; });
        for (var j = 0; resto > 0; j = (j + 1) % meses, resto--) cotas[ordem[j].i] += 1;
        return cotas;
    }

    // Parcela do caixa (sem taxas) de quem recebe na posição `pos`.
    function parcelaPosicao(valor, meses, pos) {
        if (valor < PRIME_MIN) return valor / meses;
        var qtd = Math.min(SOBRETAXA.length, Math.floor(meses / 2));
        var sobretaxa = pos <= qtd ? Math.round((valor * SOBRETAXA[pos - 1] * 100) / meses) : 0;
        return (cotasRende(valor, meses)[pos - 1] + sobretaxa) / 100;
    }

    var brl = function (v) {
        return (Math.round(v * 100) / 100).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
        });
    };

    function taxaAdesao(valor) {
        if (!valor || valor <= 0) return 0;
        var percMin = 20 / 1000;
        if (valor <= 1000) return Math.round(valor * percMin * 100) / 100;
        if (valor >= 20000) return 500;
        var t = (valor - 1000) / (20000 - 1000);
        var aliquota = percMin + t * (0.025 - percMin);
        return Math.round(valor * aliquota * 100) / 100;
    }

    function scoreMinimo(valor) {
        var k = (valor || 0) / 1000;
        var min;
        if (k < 4) min = 30 + k * 5;
        else if (k < 5) min = 50 + (k - 4) * 11;
        else if (k < 8) min = 55 + (k - 3) * 3;
        else if (k <= 10) min = 75 + (k - 8) * 2.5;
        else min = 80 + (k - 10) * 1.1;
        return Math.min(100, Math.max(31, Math.round(min)));
    }

    function composicao(valor, meses, posicao, comissaoAtiva) {
        var base = parcelaPosicao(valor, meses, posicao || meses);
        var comissao = comissaoAtiva ? (valor * COMISSAO_PCT) / meses : 0;
        var parcelas = [];
        for (var pos = 1; pos <= meses; pos++) {
            var ipca = pos === 1 ? 0 : base * (Math.pow(1 + IPCA_MES, pos - 1) - 1);
            var com = pos === meses ? comissao : 0;
            parcelas.push({
                pos: pos,
                base: base,
                ipca: ipca,
                servico: TAXA_SERVICO,
                comissao: com,
                total: base + ipca + TAXA_SERVICO + com,
            });
        }
        return { base: base, adesao: taxaAdesao(valor), comissao: comissao, parcelas: parcelas };
    }

    var estado = { valor: null, meses: null, posicao: null, comissao: false };
    var elPassoPos = raiz.querySelector('[data-sim-passo-posicao]');
    var elPosicoes = raiz.querySelector('[data-sim-posicoes]');
    var elComissao = raiz.querySelector('[data-sim-comissao]');

    // Botões de posição (1..meses) com a parcela de cada uma.
    function montarPosicoes() {
        var prime = estado.valor && estado.valor >= PRIME_MIN && estado.meses;
        // `hidden` sozinho não basta: o CSS das linhas define display.
        elPassoPos.hidden = !prime;
        elPassoPos.style.display = prime ? '' : 'none';
        if (!prime) {
            estado.posicao = null;
            elPosicoes.innerHTML = '';
            return;
        }
        if (!estado.posicao || estado.posicao > estado.meses) estado.posicao = 1;
        var html = '';
        for (var pos = 1; pos <= estado.meses; pos++) {
            html += '<button type="button" class="sim-opcao' + (pos === estado.posicao ? ' ativo' : '') +
                '" data-posicao="' + pos + '"><strong>' + pos + 'º</strong><small>' +
                brl(parcelaPosicao(estado.valor, estado.meses, pos)) + '</small></button>';
        }
        elPosicoes.innerHTML = html;
    }
    var elValores = raiz.querySelector('[data-sim-valores]');
    var elOutro = raiz.querySelector('[data-sim-outro]');
    var elMeses = raiz.querySelector('[data-sim-meses]');
    var elResultado = raiz.querySelector('[data-sim-resultado]');
    var elCta = raiz.querySelector('[data-sim-cta]');

    function marcar(container, attr, valor) {
        container.querySelectorAll('[' + attr + ']').forEach(function (b) {
            b.classList.toggle('ativo', Number(b.getAttribute(attr)) === valor);
        });
    }

    function render() {
        if (!estado.valor || !estado.meses) {
            elResultado.hidden = true;
            return;
        }
        var prime = estado.valor >= PRIME_MIN;
        var c = composicao(estado.valor, estado.meses, prime ? estado.posicao : null, estado.comissao);
        var p = c.parcelas;
        var meio = p.slice(1, -1);
        var totalParcelas = p.reduce(function (s, x) { return s + x.total; }, 0);
        var totalPago = totalParcelas + c.adesao;
        var servicoIpca = p.reduce(function (s, x) { return s + x.servico + x.ipca; }, 0);
        var minScore = scoreMinimo(estado.valor);

        elResultado.querySelector('[data-r-recebe]').textContent = brl(estado.valor);
        elResultado.querySelector('[data-r-meses]').textContent = estado.meses + ' meses · ' + estado.meses + ' participantes';
        elResultado.querySelector('[data-r-adesao]').textContent = brl(c.adesao);
        elResultado.querySelector('[data-r-primeira]').textContent = brl(p[0].total);
        elResultado.querySelector('[data-r-meio]').textContent = meio.length
            ? brl(meio[0].total) + ' a ' + brl(meio[meio.length - 1].total)
            : '—';
        elResultado.querySelector('[data-r-ultima]').textContent = brl(p[p.length - 1].total);
        elResultado.querySelector('[data-r-comissao]').textContent = brl(c.comissao);
        var spanComissao = elResultado.querySelector('[data-r-com-comissao]');
        spanComissao.hidden = !(c.comissao > 0);
        spanComissao.style.display = c.comissao > 0 ? '' : 'none';
        var linhaPos = elResultado.querySelector('[data-r-linha-posicao]');
        linhaPos.hidden = !prime;
        linhaPos.style.display = prime ? '' : 'none';
        if (prime) {
            elResultado.querySelector('[data-r-posicao]').textContent = estado.posicao + 'º';
            elResultado.querySelector('[data-r-parcela-posicao]').textContent = brl(c.base) + ' por mês';
        }
        elResultado.querySelector('[data-r-servico]').textContent = brl(servicoIpca);
        elResultado.querySelector('[data-r-total]').textContent = brl(totalPago);
        elResultado.querySelector('[data-r-score]').textContent =
            'Score mínimo para este valor: ' + minScore +
            (estado.valor >= 8000 ? ' · exige 1 caixa concluído na Juntix' : '');

        var tabela = elResultado.querySelector('[data-r-tabela]');
        tabela.innerHTML = p
            .map(function (x) {
                var extras = [];
                if (x.ipca > 0) extras.push('IPCA ' + brl(x.ipca));
                extras.push('serviço ' + brl(x.servico));
                if (x.comissao > 0) extras.push('comissão ' + brl(x.comissao));
                return '<tr><td>Mês ' + x.pos + '</td><td>' + brl(x.base) + '</td><td>' +
                    extras.join(' + ') + '</td><td><strong>' + brl(x.total) + '</strong></td></tr>';
            })
            .join('');

        // O botão do WhatsApp leva o caixa simulado (o script.js põe o ref).
        if (elCta) {
            elCta.setAttribute(
                'data-assistente-texto',
                'Oi Juntix! Simulei um caixa de ' + brl(estado.valor) + ' em ' +
                    estado.meses + ' meses' +
                    (prime ? ', recebendo na posição ' + estado.posicao : '') +
                    ', e quero saber mais.',
            );
        }
        elResultado.hidden = false;
    }

    elValores.addEventListener('click', function (e) {
        var b = e.target.closest('[data-valor]');
        if (!b) return;
        estado.valor = Number(b.getAttribute('data-valor'));
        elOutro.value = '';
        marcar(elValores, 'data-valor', estado.valor);
        montarPosicoes();
        render();
    });

    elOutro.addEventListener('input', function () {
        var n = Number(String(elOutro.value).replace(/\D/g, ''));
        if (n >= VALOR_MIN && n <= VALOR_MAX) {
            estado.valor = n;
            marcar(elValores, 'data-valor', -1);
            elOutro.classList.remove('invalido');
        } else {
            estado.valor = null;
            elOutro.classList.toggle('invalido', String(elOutro.value).length > 0);
        }
        montarPosicoes();
        render();
    });

    elMeses.addEventListener('click', function (e) {
        var b = e.target.closest('[data-meses]');
        if (!b) return;
        estado.meses = Number(b.getAttribute('data-meses'));
        marcar(elMeses, 'data-meses', estado.meses);
        montarPosicoes();
        render();
    });

    elPosicoes.addEventListener('click', function (e) {
        var b = e.target.closest('[data-posicao]');
        if (!b) return;
        estado.posicao = Number(b.getAttribute('data-posicao'));
        marcar(elPosicoes, 'data-posicao', estado.posicao);
        render();
    });

    if (elComissao) {
        elComissao.addEventListener('change', function () {
            estado.comissao = elComissao.checked;
            render();
        });
    }

    // Score mínimo em cada cartão de valor.
    elValores.querySelectorAll('[data-valor]').forEach(function (b) {
        var tag = b.querySelector('[data-score]');
        if (tag) tag.textContent = 'Score ' + scoreMinimo(Number(b.getAttribute('data-valor'))) + '+';
    });
})();
