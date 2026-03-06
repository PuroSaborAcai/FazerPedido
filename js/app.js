/* ═══════════════════════════════════════════════════════════════
   PURO SABOR AÇAÍ — SPA UNIFICADO
   Telas: home → escolha → tamanho → acompanhamentos → resumo → carrinho → checkout
   Mantido fora do SPA: acompanhar_pedido.html (polling contínuo + URL com ?tel=)

   OTIMIZAÇÕES APLICADAS:
   1. Cache de API — /produtos buscado 1x, reutilizado por todas as telas
   2. Acompanhamentos não rebusca API ao navegar de volta
   3. Imagens com width/height declarados (zero layout shift / CLS)
   4. _bindFone movido para DOMContentLoaded — sem flag _bound
   5. Debounce de 300ms no input do telefone
═══════════════════════════════════════════════════════════════ */

'use strict';

/* ─────────────────────────────────────────
   CONFIGURAÇÃO GLOBAL
───────────────────────────────────────── */
const API_BASE  = 'https://api.agendame.social/api';
const TIMEOUT   = 7000;
const MAX_RETRY = 3;


/* ─────────────────────────────────────────
   OTIMIZAÇÃO 1 — CACHE DE API
   Todas as telas chamam ApiCache.getProdutos().
   A requisição só acontece uma vez por sessão.
───────────────────────────────────────── */
const ApiCache = (() => {
    let _produtos = null;

    async function getProdutos() {
        if (_produtos !== null) return _produtos;   // HIT — retorna instantâneo
        const res = await fetch(`${API_BASE}/produtos`);
        if (!res.ok) throw new Error('Falha ao buscar produtos');
        _produtos = await res.json();
        return _produtos;
    }

    function invalidar() { _produtos = null; }

    return { getProdutos, invalidar };
})();


/* ─────────────────────────────────────────
   ROTEADOR
───────────────────────────────────────── */
const Router = (() => {
    const views = [
        'home', 'escolha', 'tamanho',
        'acompanhamentos', 'resumo',
        'carrinho', 'checkout'
    ];

    let _current  = 'home';
    let _previous = null;

    function navigate(to) {
        if (!views.includes(to)) return console.warn(`View "${to}" nao existe.`);

        views.forEach(v => {
            const el = document.getElementById(`view-${v}`);
            if (el) el.classList.add('hidden');
        });

        const next = document.getElementById(`view-${to}`);
        if (next) { next.classList.remove('hidden'); window.scrollTo(0, 0); }

        _previous = _current;
        _current  = to;

        const inits = {
            home:            Home.init,
            tamanho:         Tamanho.init,
            acompanhamentos: Acompanhamentos.init,
            resumo:          Resumo.init,
            carrinho:        Carrinho.init,
            checkout:        Checkout.init,
        };

        if (inits[to]) inits[to]();
    }

    function current()  { return _current;  }
    function previous() { return _previous; }

    return { navigate, current, previous };
})();


/* ─────────────────────────────────────────
   UTILITÁRIOS
───────────────────────────────────────── */
const Utils = {
    fmt: (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),

    // OTIMIZAÇÃO 5 — Debounce generico
    debounce: (fn, ms) => {
        let timer;
        return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
    },

    loader: {
        show: (txt = 'Carregando...') => {
            document.getElementById('loaderTexto').innerText = txt;
            document.getElementById('loaderGlobal').style.display = 'flex';
        },
        hide: () => {
            document.getElementById('loaderGlobal').style.display = 'none';
        }
    },

    carrinho: {
        get:   ()     => JSON.parse(localStorage.getItem('carrinho')) || [],
        set:   (data) => localStorage.setItem('carrinho', JSON.stringify(data)),
        clear: ()     => localStorage.removeItem('carrinho'),
        count: ()     => Utils.carrinho.get().length,
    },

    comanda: {
        get:   ()     => JSON.parse(localStorage.getItem('comanda_acai')),
        set:   (data) => localStorage.setItem('comanda_acai', JSON.stringify(data)),
        clear: ()     => localStorage.removeItem('comanda_acai'),
    },

    fetchComTimeout: async (url, opts = {}) => {
        const ctrl = new AbortController();
        const tid  = setTimeout(() => ctrl.abort(), TIMEOUT);
        try {
            const res = await fetch(url, { ...opts, signal: ctrl.signal });
            clearTimeout(tid);
            return res;
        } catch (e) {
            clearTimeout(tid);
            throw e;
        }
    }
};


/* ─────────────────────────────────────────
   MODULO: HOME
───────────────────────────────────────── */
const Home = (() => {
    let _tentativa = 0;
    let _iniciado  = false;

    const PRODUTOS = [
        { nome: 'Copos de Acai', descricao: 'O mais delicioso acai com os melhores complementos', imagem: 'acai.webp', nav: 'tamanho' }
    ];

    async function _verificarLoja() {
        _tentativa++;
        const btn    = document.getElementById('btn-main');
        const status = document.getElementById('status-text');
        if (!btn || !status) return;

        try {
            await ApiCache.getProdutos();
            _ativar();
        } catch (e) {
            console.warn(`Tentativa ${_tentativa} falhou:`, e.message);
            if (_tentativa < MAX_RETRY) setTimeout(_verificarLoja, 2000);
            else _desativar();
        }
    }

    function _ativar() {
        const btn    = document.getElementById('btn-main');
        const status = document.getElementById('status-text');
        const hours  = document.getElementById('store-hours');
        if (btn)    { btn.textContent = '🚀 PEDIR AGORA'; btn.classList.remove('disabled'); }
        if (status) status.textContent = 'ABERTO AGORA';
        if (hours)  hours.textContent  = '';
    }

    function _desativar() {
        const btn       = document.getElementById('btn-main');
        const status    = document.getElementById('status-text');
        const hours     = document.getElementById('store-hours');
        const container = document.getElementById('status-container');
        if (btn)       { btn.textContent = 'LOJA FECHADA'; btn.classList.add('disabled'); }
        if (status)    status.textContent = 'FECHADO NO MOMENTO';
        if (container) container.classList.add('fechado');
        if (hours)     hours.innerHTML = 'Horario de funcionamento:<br>Fins de semana e feriados<br><strong>09:00 as 18:00</strong>';
    }

    function _carregarProdutos() {
        const grid = document.getElementById('grid-produtos');
        if (!grid) return;
        grid.innerHTML = PRODUTOS.map((p, i) => `
            <div class="card-produto animate__animated animate__fadeInUp"
                 style="animation-delay:${i * 0.1}s" data-nav="${p.nav}">
                <div class="img-container">
                    <img src="img/produtos/${p.imagem}" alt="${p.nome}"
                         width="200" height="200"
                         onerror="this.src='img/produtos/default.webp'">
                </div>
                <h3>${p.nome}</h3>
                <p>${p.descricao}</p>
            </div>
        `).join('');
    }

    function init() {
        if (_iniciado) return;
        _iniciado  = true;
        _tentativa = 0;
        _verificarLoja();
        _carregarProdutos();
    }

    return { init };
})();


/* ─────────────────────────────────────────
   MODULO: TAMANHO (montar_acai1)
───────────────────────────────────────── */
const Tamanho = (() => {
    let _selecao = {
        p: { id: null, nome: 'Acai P', tamanho: '300ml', preco: 14.00 },
        m: { id: null, nome: 'Acai M', tamanho: '500ml', preco: 20.00 },
        g: { id: null, nome: 'Acai G', tamanho: '700ml', preco: 28.00 }
    };
    let _tamanhoAtivo = 'm';
    let _carregado    = false;

    async function _carregarDados() {
        try {
            // OTIMIZACAO 1 — usa cache
            const produtos = await ApiCache.getProdutos();
            produtos.forEach(prod => {
                const nome  = prod.nome.toLowerCase();
                const preco = Number(prod.preco);
                if (nome.includes('300') || nome.endsWith(' p')) _selecao.p = { id: prod.id, nome: prod.nome, preco, tamanho: '300ml' };
                if (nome.includes('500') || nome.endsWith(' m')) _selecao.m = { id: prod.id, nome: prod.nome, preco, tamanho: '500ml' };
                if (nome.includes('700') || nome.endsWith(' g')) _selecao.g = { id: prod.id, nome: prod.nome, preco, tamanho: '700ml' };
            });
        } catch (e) { console.error('Usando fallback de precos'); }

        _carregado = true;
        const btn = document.getElementById('btnConfirmar');
        if (btn) { btn.disabled = false; btn.innerText = 'Confirmar'; }
        _atualizar(_tamanhoAtivo);
        _verificarBolsa();
    }

    function _atualizar(size) {
        _tamanhoAtivo = size;
        const item = _selecao[size];

        document.querySelectorAll('.opt').forEach(o => o.classList.remove('active'));
        const btn = document.querySelector(`.opt[data-size="${size}"]`);
        if (btn) btn.classList.add('active');

        const descPadrao = {
            p: 'Ate 3 acompanhamentos gratis',
            m: 'Ate 4 acompanhamentos gratis',
            g: 'Ate 5 acompanhamentos gratis'
        };

        const priceEl = document.getElementById('priceText');
        const descEl  = document.getElementById('descText');
        const circle  = document.getElementById('mainCircle');

        if (priceEl) priceEl.innerText = item.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        if (descEl)  descEl.innerText  = descPadrao[size];
        if (circle)  circle.className  = `circle ${size}`;
    }

    function _verificarBolsa() {
        const bolsa    = document.getElementById('btnBolsa');
        const contador = document.getElementById('contadorCarrinho');
        const qtd      = Utils.carrinho.count();
        if (!bolsa) return;
        if (qtd > 0) {
            bolsa.classList.add('ativo');
            if (contador) { contador.innerText = qtd; contador.style.display = 'flex'; }
        } else {
            bolsa.classList.remove('ativo');
            if (contador) contador.style.display = 'none';
        }
    }

    function _finalizar() {
        const escolhido = _selecao[_tamanhoAtivo];
        Utils.comanda.set({
            timestamp: Date.now(),
            item_principal: { id: escolhido.id, nome: escolhido.nome, tamanho: escolhido.tamanho, preco_un: escolhido.preco },
            acompanhamentos: [],
            resumo_financeiro: { total: escolhido.preco }
        });
        Router.navigate('acompanhamentos');
    }

    function init() {
        document.querySelectorAll('.opt').forEach(btn => {
            btn.onclick = () => _atualizar(btn.dataset.size);
        });

        const btnConfirmar = document.getElementById('btnConfirmar');
        if (btnConfirmar) btnConfirmar.onclick = _finalizar;

        if (!_carregado) {
            _carregarDados();
        } else {
            _atualizar(_tamanhoAtivo);
            _verificarBolsa();
        }
    }

    return { init };
})();


/* ─────────────────────────────────────────
   MODULO: ACOMPANHAMENTOS (montar_acai2)
───────────────────────────────────────── */
const Acompanhamentos = (() => {
    let _selecionados = [];
    let _limiteGratis = 3;
    let _dbItens      = [];   // OTIMIZACAO 2 — persiste entre navegacoes

    function _configurarLimites(comanda) {
        const nome = comanda.item_principal.nome.toLowerCase();
        if      (nome.includes('500') || nome.includes(' m')) _limiteGratis = 4;
        else if (nome.includes('700') || nome.includes(' g')) _limiteGratis = 5;
        else                                                   _limiteGratis = 3;

        const titulo = document.getElementById('tituloCopo');
        if (titulo) titulo.innerText = `Acompanhamentos (${comanda.item_principal.tamanho})`;
    }

    async function _carregar(comanda) {
        try {
            // OTIMIZACAO 1 — usa cache
            const data = await ApiCache.getProdutos();
            _dbItens = data.filter(p => p.categoria === 'acompanhamento' && p.ativo);
            _render();
            _atualizarUI(comanda);
        } catch (e) {
            alert('Erro ao carregar acompanhamentos. Verifique sua conexao.');
        }
    }

    function _render() {
        const grid = document.getElementById('grid-acompanhamentos');
        if (!grid) return;
        grid.innerHTML = '';
        _dbItens.forEach(item => {
            const slug = item.nome.toLowerCase()
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');

            const card     = document.createElement('div');
            card.className = 'item-card';
            card.id        = `item-${item.id}`;

            // OTIMIZACAO 3 — width e height declarados para evitar layout shift
            card.innerHTML = `
                <div class="check-icon">&#10003;</div>
                <img src="img/produtos/${slug}.webp"
                     width="80" height="80"
                     loading="lazy"
                     onerror="this.src='img/produtos/default.webp'"
                     alt="${item.nome}">
                <h3>${item.nome}</h3>
                <span class="price-badge is-free" id="price-${item.id}">GRATIS</span>
            `;
            card.onclick = () => _toggle(item);
            grid.appendChild(card);
        });

        // Restaura selecoes visuais ao navegar de volta
        _selecionados.forEach(sel => {
            const card = document.getElementById(`item-${sel.id}`);
            if (card) card.classList.add('selected');
        });
    }

    function _toggle(item) {
        const idx     = _selecionados.findIndex(i => i.id === item.id);
        const card    = document.getElementById(`item-${item.id}`);
        const comanda = Utils.comanda.get();
        if (idx > -1) { _selecionados.splice(idx, 1); card.classList.remove('selected'); }
        else          { _selecionados.push(item);      card.classList.add('selected'); }
        _atualizarUI(comanda);
    }

    function _atualizarUI(comanda) {
        const qtd  = _selecionados.length;
        const porc = Math.min((qtd / _limiteGratis) * 100, 100);

        const barra  = document.getElementById('progresso');
        const status = document.getElementById('statusTexto');
        if (barra) barra.style.width = `${porc}%`;
        if (status) {
            if      (qtd < _limiteGratis)  { status.innerText = `Voce ainda pode escolher ${_limiteGratis - qtd} gratis`; status.style.color = 'inherit'; }
            else if (qtd === _limiteGratis) { status.innerText = 'Limite de itens gratis atingido!';                        status.style.color = 'var(--primaria)'; }
            else                            { status.innerText = `Adicionais: +${qtd - _limiteGratis} item(ns) cobrado(s)`; status.style.color = '#991B1B'; }
        }

        _dbItens.forEach(item => {
            const badge = document.getElementById(`price-${item.id}`);
            if (!badge) return;
            if (qtd < _limiteGratis) { badge.innerText = 'GRATIS'; badge.className = 'price-badge is-free'; }
            else { badge.innerText = `+ ${Utils.fmt(item.preco)}`; badge.className = 'price-badge is-paid'; }
        });

        let total       = parseFloat(comanda.item_principal.preco_un);
        const ordenados = [..._selecionados].sort((a, b) => b.preco - a.preco);
        ordenados.forEach((item, i) => { if (i >= _limiteGratis) total += parseFloat(item.preco); });

        const totalEl = document.getElementById('valorTotalAcomp');
        if (totalEl) totalEl.innerText = Utils.fmt(total);

        const comAtual = Utils.comanda.get();
        if (comAtual) { comAtual.resumo_financeiro.total_estimado = total; Utils.comanda.set(comAtual); }
    }

    function _avancar() {
        const comanda = Utils.comanda.get();
        if (!comanda) return Router.navigate('tamanho');

        comanda.acompanhamentos = _selecionados.map(i => ({ id: i.id, nome: i.nome, preco_base: i.preco }));
        comanda.resumo_financeiro.qtd_acompanhamentos    = _selecionados.length;
        comanda.resumo_financeiro.limite_gratis_aplicado = _limiteGratis;
        Utils.comanda.set(comanda);
        Router.navigate('resumo');
    }

    function init() {
        const comanda = Utils.comanda.get();
        if (!comanda || !comanda.item_principal) return Router.navigate('tamanho');

        _configurarLimites(comanda);

        // OTIMIZACAO 2 — so rebusca se ainda nao tem dados em cache
        if (_dbItens.length > 0) {
            _render();
            _atualizarUI(comanda);
        } else {
            _selecionados = [];
            _carregar(comanda);
        }

        const btnAvancar = document.getElementById('btnAvancarAcomp');
        if (btnAvancar) btnAvancar.onclick = _avancar;
    }

    function resetar() { _selecionados = []; _dbItens = []; }

    return { init, resetar };
})();


/* ─────────────────────────────────────────
   MODULO: RESUMO (montar_acai3)
───────────────────────────────────────── */
const Resumo = (() => {
    function _render() {
        const rascunho  = Utils.comanda.get();
        if (!rascunho || !rascunho.item_principal) return Router.navigate('tamanho');

        const container = document.getElementById('resumoContent');
        if (!container) return;

        const itemNome   = rascunho.item_principal?.nome     || 'Acai Selecionado';
        const precoBase  = rascunho.item_principal?.preco_un || 0;
        const totalFinal = rascunho.resumo_financeiro?.total_estimado || precoBase;
        const limite     = rascunho.resumo_financeiro?.limite_gratis_aplicado || 0;

        let html = `
            <h2>${itemNome}</h2>
            <div class="linha-resumo">
                <span>Valor Base</span>
                <span>${Utils.fmt(precoBase)}</span>
            </div>
        `;

        if (rascunho.acompanhamentos?.length > 0) {
            html += `<div style="margin:15px 0 8px 0;font-size:0.75rem;font-weight:800;letter-spacing:1px;opacity:0.6;text-transform:uppercase;">Acompanhamentos</div>`;
            const ordenados = [...rascunho.acompanhamentos].sort((a, b) => (b.preco_base || 0) - (a.preco_base || 0));
            ordenados.forEach((acc, index) => {
                const ePago    = index >= limite;
                const valorAcc = acc.preco_base || 0;
                html += `
                    <div class="linha-resumo item-extra">
                        <span>${acc.nome}</span>
                        <span>${ePago ? '+ ' + Utils.fmt(valorAcc) : '<b style="color:var(--primaria)">Gratis</b>'}</span>
                    </div>
                `;
            });
        }

        html += `
            <div class="total-item">
                <span>Subtotal</span>
                <span>${Utils.fmt(totalFinal)}</span>
            </div>
        `;

        container.innerHTML = html;
    }

    function _adicionarAoCarrinho() {
        const rascunho = Utils.comanda.get();
        if (!rascunho) return;

        const obs = document.getElementById('observacao');
        rascunho.observacao = obs ? obs.value.trim() : '';

        const carrinho = Utils.carrinho.get();
        carrinho.push(rascunho);
        Utils.carrinho.set(carrinho);
        Utils.comanda.clear();
        if (obs) obs.value = '';

        Acompanhamentos.resetar();
        Router.navigate('tamanho');
    }

    function init() {
        _render();
        const btnAdd = document.getElementById('btnAdicionarCarrinho');
        if (btnAdd) btnAdd.onclick = _adicionarAoCarrinho;
    }

    return { init };
})();


/* ─────────────────────────────────────────
   MODULO: CARRINHO
───────────────────────────────────────── */
const Carrinho = (() => {
    function _render() {
        const carrinho = Utils.carrinho.get();
        const listaEl  = document.getElementById('lista-carrinho');
        const resumoEl = document.getElementById('area-resumo');
        const vazioEl  = document.getElementById('msg-vazio');
        const totalEl  = document.getElementById('valor-total');

        if (!listaEl) return;

        if (carrinho.length === 0) {
            if (resumoEl) resumoEl.style.display = 'none';
            if (vazioEl)  vazioEl.style.display  = 'block';
            listaEl.innerHTML = '';
            return;
        }

        if (resumoEl) resumoEl.style.display = 'block';
        if (vazioEl)  vazioEl.style.display  = 'none';

        const frag = document.createDocumentFragment();
        let totalGeral = 0;

        carrinho.forEach((pedido, index) => {
            const preco = Number(pedido.resumo_financeiro?.total_estimado) || 0;
            totalGeral += preco;

            const btnRemover = document.createElement('button');
            btnRemover.className = 'btn-remover';
            btnRemover.title     = 'Remover item';
            btnRemover.innerHTML = '<i class="fa-solid fa-trash"></i>';
            btnRemover.onclick   = () => _remover(index);

            const itemMain = document.createElement('div');
            itemMain.className = 'item-main';
            itemMain.innerHTML =
                '<img src="img/produtos/acai.webp" class="item-img" width="50" height="50" loading="lazy"' +
                ' onerror="this.src=\'img/produtos/default.webp\'" alt="Acai">' +
                '<div class="item-info">' +
                    '<p class="item-nome">' + (pedido.item_principal?.nome || 'Acai Select') + '</p>' +
                    '<p class="item-preco">' + Utils.fmt(preco) + '</p>' +
                '</div>';

            const card = document.createElement('div');
            card.className = 'item-carrinho';
            card.appendChild(btnRemover);
            card.appendChild(itemMain);

            if (pedido.acompanhamentos?.length) {
                const ul = document.createElement('ul');
                ul.className = 'detalhes-lista';
                pedido.acompanhamentos.forEach(a => {
                    const li = document.createElement('li');
                    li.textContent = '• ' + a.nome;
                    ul.appendChild(li);
                });
                card.appendChild(ul);
            }

            if (pedido.observacao) {
                const obs = document.createElement('div');
                obs.className = 'observacao-tag';
                obs.innerHTML = '<strong>Obs:</strong> ' + pedido.observacao;
                card.appendChild(obs);
            }

            frag.appendChild(card);
        });

        listaEl.innerHTML = '';
        listaEl.appendChild(frag);
        if (totalEl) totalEl.innerText = Utils.fmt(totalGeral);
    }

    function _remover(index) {
        const carrinho = Utils.carrinho.get();
        carrinho.splice(index, 1);
        Utils.carrinho.set(carrinho);
        _render();
    }

    function init() {
        const listaEl = document.getElementById('lista-carrinho');

        if (listaEl && !listaEl._removerBound) {
            listaEl._removerBound = true;
            listaEl.addEventListener('click', (e) => {
                const btn = e.target.closest('.btn-remover');
                if (!btn) return;
                e.stopPropagation();
                _remover(Number(btn.dataset.index));
            });
        }

        _render();

        const btnVoltar   = document.getElementById('btnVoltarCarrinho');
        const btnCheckout = document.getElementById('btnIrCheckout');
        if (btnVoltar)   btnVoltar.onclick   = () => Router.navigate('tamanho');
        if (btnCheckout) btnCheckout.onclick = () => Router.navigate('checkout');
    }

    return { init, _remover };
})();


/* ─────────────────────────────────────────
   MODULO: CHECKOUT
───────────────────────────────────────── */
const Checkout = (() => {
    let _etapa       = 1;
    let _taxaEntrega = 0;
    let _desconto    = 0;
    let _endereco    = '';

    function _irStep2() {
        const fone = document.getElementById('cliente_fone');
        const nome = document.getElementById('nome');
        if (!fone || !nome) return;
        if (fone.value.length < 14 || nome.value.length < 3) {
            alert('Preencha os dados de identificacao corretamente.'); return;
        }
        document.getElementById('step1').classList.remove('active');
        document.getElementById('step2').classList.add('active');
        _etapa = 2;
        _buscarTaxaESubtotal();
    }

    function _voltarStep() {
        if (_etapa === 1) {
            Router.navigate('carrinho');
        } else {
            document.getElementById('step2').classList.remove('active');
            document.getElementById('step1').classList.add('active');
            _etapa = 1;
        }
    }

    function _toggleTroco() {
        const metodo = document.getElementById('pagamento_metodo')?.value;
        const area   = document.getElementById('areaTroco');
        if (area) area.style.display = metodo === 'Dinheiro' ? 'block' : 'none';
    }

    function _toggleModal(show) {
        const modal = document.getElementById('modalEndereco');
        if (modal) modal.style.display = show ? 'flex' : 'none';
    }

    function _salvarEndereco() {
        const rua    = document.getElementById('end_rua')?.value.trim();
        const num    = document.getElementById('end_num')?.value.trim();
        const bairro = document.getElementById('end_bairro')?.value.trim();
        const comp   = document.getElementById('end_comp')?.value.trim();

        if (!rua || !num || !bairro) { alert('Rua, numero e bairro sao obrigatorios!'); return; }

        _endereco = comp
            ? `${rua}, ${num} - ${bairro} (${comp})`
            : `${rua}, ${num} - ${bairro}`;

        _atualizarEndereco();
        _toggleModal(false);
    }

    function _removerEndereco() { _endereco = ''; _atualizarEndereco(); }

    function _atualizarEndereco() {
        const btnAbrir = document.getElementById('btnAbrirEndereco');
        const exibir   = document.getElementById('exibirEndereco');
        const txt      = document.getElementById('txtEnderecoFormatado');
        if (!btnAbrir || !exibir) return;
        if (_endereco) {
            btnAbrir.style.display = 'none';
            exibir.style.display   = 'block';
            if (txt) txt.innerText = _endereco;
        } else {
            btnAbrir.style.display = 'block';
            exibir.style.display   = 'none';
        }
    }

    async function _buscarTaxaESubtotal() {
        try {
            // OTIMIZACAO 1 — usa cache
            const produtos = await ApiCache.getProdutos();
            const itemTaxa = produtos.find(p => p.categoria?.toLowerCase().includes('taxa'));
            if (itemTaxa) _taxaEntrega = Number(itemTaxa.preco || itemTaxa.valor || 0);
        } catch (e) { console.error('Erro ao buscar taxa:', e); }
        _calcularResumo();
    }

    function _calcularResumo() {
        const carrinho = Utils.carrinho.get();
        let subtotal   = 0;
        carrinho.forEach(item => subtotal += Number(item.resumo_financeiro?.total_estimado || 0));
        const total = subtotal + _taxaEntrega - _desconto;

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
        set('resumoSubtotal', Utils.fmt(subtotal));
        set('resumoTaxa',     Utils.fmt(_taxaEntrega));
        set('resumoTotal',    Utils.fmt(total));

        const linha = document.getElementById('linhaDesconto');
        if (linha) linha.style.display = _desconto > 0 ? 'flex' : 'none';
        set('resumoDesconto', `- ${Utils.fmt(_desconto)}`);
    }

    async function _validarCupom() {
        const cod   = document.getElementById('cupom')?.value.toUpperCase().trim();
        const msgEl = document.getElementById('msgCupom');
        if (!cod || !msgEl) return;

        try {
            const res       = await fetch(`${API_BASE}/validar-cupom`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ codigo: cod })
            });
            const resultado = await res.json();

            if (resultado.valido) {
                const carrinho = Utils.carrinho.get();
                let subtotal   = 0;
                carrinho.forEach(i => subtotal += Number(i.resumo_financeiro?.total_estimado || 0));
                _desconto = resultado.tipo === 'percentual'
                    ? subtotal * (resultado.desconto / 100)
                    : resultado.desconto;
                msgEl.innerText   = resultado.mensagem;
                msgEl.style.color = 'var(--sucesso)';
            } else {
                _desconto         = 0;
                msgEl.innerText   = resultado.mensagem;
                msgEl.style.color = 'var(--vermelho)';
            }
        } catch (e) {
            msgEl.innerText   = 'Erro ao validar cupom.';
            msgEl.style.color = 'var(--vermelho)';
        }
        _calcularResumo();
    }

    async function _finalizar() {
        if (!_endereco) { alert('Por favor, adicione um endereco de entrega.'); return; }
        const metodo = document.getElementById('pagamento_metodo')?.value;
        if (!metodo)  { alert('Selecione a forma de pagamento.'); return; }

        Utils.loader.show('Enviando seu pedido...');

        const fone = document.getElementById('cliente_fone')?.value.replace(/\D/g, '');
        const dadosPedido = {
            cliente: {
                cliente_fone: fone,
                nome:         document.getElementById('nome')?.value,
                aniversario:  document.getElementById('aniversario')?.value,
                endereco:     _endereco,
            },
            itens:            Utils.carrinho.get(),
            pagamento_metodo: metodo,
            pagamento_troco:  parseFloat(document.getElementById('pagamento_troco')?.value) || 0,
            cupom_codigo:     document.getElementById('cupom')?.value.toUpperCase().trim() || null,
        };

        try {
            const res = await fetch(`${API_BASE}/finalizar-pedido`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(dadosPedido)
            });
            const r = await res.json();

            if (res.ok && r.success) {
                Utils.carrinho.clear();
                Utils.comanda.clear();
                ApiCache.invalidar();
                window.location.href = `acompanhar_pedido.html?tel=${fone}`;
            } else {
                Utils.loader.hide();
                alert('Erro no servidor: ' + (r.error || 'Falha ao gravar pedido.'));
            }
        } catch (e) {
            Utils.loader.hide();
            alert('Erro de conexao. Verifique sua internet.');
        }
    }

    function setEndereco(end) { _endereco = end; _atualizarEndereco(); }

    function init() {
        _etapa       = 1;
        _taxaEntrega = 0;
        _desconto    = 0;
        _endereco    = '';

        const s1 = document.getElementById('step1');
        const s2 = document.getElementById('step2');
        if (s1) s1.classList.add('active');
        if (s2) s2.classList.remove('active');

        // Verifica se o _bindFone preencheu um endereco
        const foneEl = document.getElementById('cliente_fone');
        if (foneEl?.dataset.enderecoPreenchido) {
            _endereco = foneEl.dataset.enderecoPreenchido;
        }

        _atualizarEndereco();

        // OTIMIZACAO 4 — todos os binds usam onclick= (substitui, sem acumulo)
        const get = id => document.getElementById(id);
        if (get('btnVoltarCheckout'))  get('btnVoltarCheckout').onclick  = _voltarStep;
        if (get('btnIrStep2'))         get('btnIrStep2').onclick         = _irStep2;
        if (get('btnFinalizarPedido')) get('btnFinalizarPedido').onclick = _finalizar;
        if (get('btnAbrirEndereco'))   get('btnAbrirEndereco').onclick   = () => _toggleModal(true);
        if (get('btnSalvarEndereco'))  get('btnSalvarEndereco').onclick  = _salvarEndereco;
        if (get('btnRemoverEndereco')) get('btnRemoverEndereco').onclick = _removerEndereco;
        if (get('btnCancelarModal'))   get('btnCancelarModal').onclick   = () => _toggleModal(false);
        if (get('btnAplicarCupom'))    get('btnAplicarCupom').onclick    = _validarCupom;
        if (get('pagamento_metodo'))   get('pagamento_metodo').onchange  = _toggleTroco;
    }

    return { init };
})();


/* ─────────────────────────────────────────
   BOOTSTRAP
───────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {

    // OTIMIZACAO 4 — bind do fone feito aqui, uma unica vez, sem flag manual
    // OTIMIZACAO 5 — debounce de 300ms
    const foneInput  = document.getElementById('cliente_fone');
    const niverInput = document.getElementById('aniversario');

    if (foneInput) {
        const _buscarCliente = Utils.debounce(async (numPuro) => {
            Utils.loader.show('Buscando seus dados...');
            try {
                const res = await fetch(`${API_BASE}/clientes/${numPuro}`);
                if (res.ok) {
                    const dados = await res.json();
                    if (dados?.nome) {
                        const nomeEl  = document.getElementById('nome');
                        const niverEl = document.getElementById('aniversario');
                        if (nomeEl)  nomeEl.value  = dados.nome;
                        if (niverEl) niverEl.value = dados.aniversario || '';
                        if (dados.endereco && dados.endereco !== 'NULL') {
                            // Salva no dataset para o Checkout.init() ler
                            foneInput.dataset.enderecoPreenchido = dados.endereco;
                            const txt = document.getElementById('txtEnderecoFormatado');
                            const btn = document.getElementById('btnAbrirEndereco');
                            const exb = document.getElementById('exibirEndereco');
                            if (txt) txt.innerText = dados.endereco;
                            if (btn) btn.style.display = 'none';
                            if (exb) exb.style.display = 'block';
                        }
                    }
                }
            } catch (err) { console.error(err); }
            Utils.loader.hide();
        }, 300);

        foneInput.addEventListener('input', (e) => {
            let v = e.target.value.replace(/\D/g, '');
            v = v.replace(/^(\d{2})(\d)/g, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
            e.target.value = v;
            const puro = v.replace(/\D/g, '');
            if (puro.length === 11) _buscarCliente(puro);
        });
    }

    if (niverInput) {
        niverInput.addEventListener('input', (e) => {
            let v = e.target.value.replace(/\D/g, '');
            e.target.value = v.replace(/(\d{2})(\d)/, '$1/$2').replace(/(\d{2})(\d)/, '$1/$2');
        });
    }

    // Delegacao global de data-nav
    // Ignora cliques que vieram de botoes de acao interna (ex: btn-remover)
    document.body.addEventListener('click', (e) => {
        if (e.target.closest('.btn-remover')) return;
        const target = e.target.closest('[data-nav]');
        if (!target) return;
        e.preventDefault();
        Router.navigate(target.dataset.nav);
    });

    // Botao principal da home
    const btnMain = document.getElementById('btn-main');
    if (btnMain) {
        btnMain.addEventListener('click', (e) => {
            e.preventDefault();
            if (!btnMain.classList.contains('disabled')) Router.navigate('escolha');
        });
    }

    // Inicia na home
    Router.navigate('home');
});