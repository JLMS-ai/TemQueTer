const STORAGE_KEY = 'tem_que_ter_pdv_v4';

const DEFAULT_STATE = {
  products: [
    { id: 1, ean: '7891000100101', name: 'Arroz Branco Tipo 1 5kg', category: 'Mercearia', supplier: 'Distribuidora Norte', cost: 22.5, price: 29.9, stock: 8, avgDailySales: 3, leadTimeDays: 4, unitsPerBox: 6, expiry: '2027-06-15' },
    { id: 2, ean: '7891000100202', name: 'Feijão Carioca 1kg', category: 'Mercearia', supplier: 'Distribuidora Norte', cost: 6.2, price: 8.9, stock: 12, avgDailySales: 4, leadTimeDays: 4, unitsPerBox: 10, expiry: '2027-04-20' },
    { id: 3, ean: '7894900011517', name: 'Refrigerante Cola 2L', category: 'Bebidas', supplier: 'Bebidas Potiguar', cost: 6.8, price: 10.5, stock: 10, avgDailySales: 6, leadTimeDays: 3, unitsPerBox: 6, expiry: '2027-01-10' },
    { id: 4, ean: '7891149103010', name: 'Cerveja Lata 350ml', category: 'Bebidas', supplier: 'Bebidas Potiguar', cost: 2.8, price: 4.5, stock: 48, avgDailySales: 18, leadTimeDays: 3, unitsPerBox: 12, expiry: '2027-02-05' },
    { id: 5, ean: '7896005800126', name: 'Leite Integral 1L', category: 'Laticínios', supplier: 'Laticínios RN', cost: 4.3, price: 5.99, stock: 6, avgDailySales: 5, leadTimeDays: 2, unitsPerBox: 12, expiry: '2027-01-03' },
    { id: 6, ean: '7891000200303', name: 'Água Mineral 500ml', category: 'Bebidas', supplier: 'Bebidas Potiguar', cost: 1.0, price: 2.5, stock: 30, avgDailySales: 10, leadTimeDays: 2, unitsPerBox: 12, expiry: '2027-11-30' }
  ],
  suppliers: {
    'Distribuidora Norte': { freeFreightMin: 350 },
    'Bebidas Potiguar': { freeFreightMin: 280 },
    'Laticínios RN': { freeFreightMin: 200 }
  },
  finance: [
    { id: 1, date: nowStr(), type: 'entrada', description: 'Abertura de caixa', category: 'Caixa', amount: 250.0 }
  ],
  invoices: [],
  pickupOrders: [],
  waterOrders: [],
  shift: { opening: 250.0, cashSales: 0, pixSales: 0, cardSales: 0, sangrias: 0, suprimentos: 0 }
};

let state = loadState();
let currentRole = null;
let pdvCart = [];
let pdvCpf = '';
let clientCart = [];
let clientCategory = 'Todos';
let dropdownIndex = -1;
let barcodeBuffer = '';
let lastKeyTime = 0;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function nowStr() {
  return new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function brl(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 1800;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
  } catch {}
}

let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

/* ENTRADA & NAVEGAÇÃO */
function enterApp(role) {
  currentRole = role;
  document.getElementById('entry-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  const isStaff = role === 'funcionario';
  document.getElementById('role-badge').textContent = isStaff ? 'Funcionário' : 'Cliente';
  document.getElementById('admin-nav').classList.toggle('hidden', !isStaff);
  document.getElementById('scanner-status').classList.toggle('hidden', !isStaff);
  document.getElementById('bell-btn').classList.toggle('hidden', !isStaff);

  renderAll();
  switchTab(isStaff ? 'pdv' : 'cliente');
}

function exitApp() {
  currentRole = null;
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('entry-screen').classList.remove('hidden');
  closeAlertsPopup();
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  const target = document.getElementById('tab-' + tabId);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  if (tabId === 'pdv') {
    setTimeout(() => document.getElementById('pdv-search')?.focus(), 50);
  }
  renderAll();
}

function renderAll() {
  renderPdvCart();
  renderPickupQueue();
  renderWaterQueue();
  renderShiftSummary();
  renderStockTable();
  renderSupplierOrders();
  renderFinanceTable();
  renderFiscalTable();
  renderClientCategories();
  renderClientCatalog();
  renderClientCart();
  renderAlerts();
}

/* AVISOS NO SINO */
function getMinStock(p) {
  return Math.max(1, Math.ceil((p.avgDailySales || 1) * (p.leadTimeDays || 1) * 1.2));
}

function getDaysToExpire(dateStr) {
  if (!dateStr) return null;
  const diff = new Date(dateStr + 'T00:00:00') - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function renderAlerts() {
  const lowStock = state.products.filter(p => p.stock <= getMinStock(p));
  const expiring = state.products.filter(p => {
    const d = getDaysToExpire(p.expiry);
    return d !== null && d <= 30;
  });
  const pendingPickups = state.pickupOrders.filter(o => o.status === 'Pendente');
  const pendingWater = state.waterOrders.filter(o => o.status === 'Pendente');

  const total = lowStock.length + expiring.length + pendingPickups.length + pendingWater.length;
  const badge = document.getElementById('alerts-badge');
  badge.textContent = total;
  badge.classList.toggle('hidden', total === 0);

  const body = document.getElementById('alerts-body');
  if (total === 0) {
    body.innerHTML = '<p class="muted-text">Nenhum aviso pendente.</p>';
    return;
  }

  let html = '';
  if (lowStock.length) {
    html += `<div class="alert-group"><div class="alert-group-title"><i class="fa-solid fa-boxes-stacked"></i> Estoque baixo (${lowStock.length})</div>`;
    lowStock.forEach(p => {
      html += `<div class="alert-item"><strong>${p.name}</strong>: ${p.stock} un (mín. ${getMinStock(p)})</div>`;
    });
    html += '</div>';
  }
  if (expiring.length) {
    html += `<div class="alert-group"><div class="alert-group-title"><i class="fa-regular fa-calendar-xmark"></i> Validade próxima (${expiring.length})</div>`;
    expiring.forEach(p => {
      const d = getDaysToExpire(p.expiry);
      html += `<div class="alert-item"><strong>${p.name}</strong>: ${d < 0 ? 'Vencido' : `vence em ${d} dias`}</div>`;
    });
    html += '</div>';
  }
  if (pendingPickups.length) {
    html += `<div class="alert-group"><div class="alert-group-title"><i class="fa-solid fa-bag-shopping"></i> Retiradas pendentes (${pendingPickups.length})</div>`;
    pendingPickups.forEach(o => {
      html += `<div class="alert-item">#${o.id} - ${o.customer} (${brl(o.total)})</div>`;
    });
    html += '</div>';
  }
  if (pendingWater.length) {
    html += `<div class="alert-group"><div class="alert-group-title"><i class="fa-solid fa-droplet"></i> Galões de água (${pendingWater.length})</div>`;
    pendingWater.forEach(o => {
      html += `<div class="alert-item">#${o.id} - ${o.customer} (${o.qty}x ${o.mode})</div>`;
    });
    html += '</div>';
  }
  body.innerHTML = html;
}

function toggleAlertsPopup() {
  document.getElementById('alerts-popup').classList.toggle('hidden');
}

function closeAlertsPopup() {
  document.getElementById('alerts-popup').classList.add('hidden');
}

/* PDV: BUSCA, MULTIPLICADOR E BIPE GLOBAL */
function parseSearchInput(raw) {
  const txt = raw.trim();
  const match = txt.match(/^(\d+)\*(.*)$/);
  if (match) return { qty: Math.max(1, parseInt(match[1], 10)), term: match[2].trim() };
  return { qty: 1, term: txt };
}

function addProductToPdv(product, qty = 1) {
  if (!product) return;
  if (pdvCart.length === 0 && !pdvCpf) {
    openCpfModal();
  }
  const existing = pdvCart.find(i => i.id === product.id);
  if (existing) {
    existing.qty += qty;
  } else {
    pdvCart.push({ id: product.id, ean: product.ean, name: product.name, price: product.price, qty });
  }
  playBeep();
  renderPdvCart();
  showToast(`${qty}x ${product.name} adicionado`);
}

function renderPdvCart() {
  const list = document.getElementById('pdv-cart-list');
  const totalEl = document.getElementById('pdv-total');
  document.getElementById('pdv-cpf-display').textContent = pdvCpf ? `CPF na nota: ${pdvCpf}` : 'CPF na nota: não informado';

  if (pdvCart.length === 0) {
    list.innerHTML = `
      <div class="pdv-empty">
        <i class="fa-solid fa-barcode"></i>
        <p>Bipe um produto ou pesquise acima para iniciar a venda.</p>
      </div>`;
    totalEl.textContent = brl(0);
    return;
  }

  let total = 0;
  list.innerHTML = pdvCart.map((item, idx) => {
    const sub = item.price * item.qty;
    total += sub;
    return `
      <div class="pdv-item">
        <div>
          <div class="pdv-item-name">${item.name}</div>
          <div class="pdv-item-meta">${item.ean} · ${brl(item.price)} / un</div>
        </div>
        <div class="qty-control">
          <button type="button" onclick="changePdvQty(${idx}, -1)">-</button>
          <span class="tabular">${item.qty}</span>
          <button type="button" onclick="changePdvQty(${idx}, 1)">+</button>
        </div>
        <div class="pdv-item-price tabular">${brl(sub)}</div>
      </div>`;
  }).join('');

  totalEl.textContent = brl(total);
}

function changePdvQty(idx, delta) {
  pdvCart[idx].qty += delta;
  if (pdvCart[idx].qty <= 0) pdvCart.splice(idx, 1);
  renderPdvCart();
}

function removeLastPdvItem() {
  if (!pdvCart.length) return;
  const removed = pdvCart.pop();
  renderPdvCart();
  showToast(`Estornado: ${removed.name}`);
}

function clearPdvCart() {
  pdvCart = [];
  pdvCpf = '';
  renderPdvCart();
}

function pdvTotal() {
  return pdvCart.reduce((acc, i) => acc + i.price * i.qty, 0);
}

const pdvSearch = document.getElementById('pdv-search');
const pdvDropdown = document.getElementById('pdv-dropdown');

pdvSearch.addEventListener('input', () => {
  const { term } = parseSearchInput(pdvSearch.value);
  if (!term) {
    pdvDropdown.classList.add('hidden');
    return;
  }
  const q = term.toLowerCase();
  const matches = state.products.filter(p =>
    p.name.toLowerCase().includes(q) || p.ean.includes(q)
  ).slice(0, 8);

  if (!matches.length) {
    pdvDropdown.innerHTML = '<div class="autocomplete-item"><small>Nenhum produto encontrado</small></div>';
    pdvDropdown.classList.remove('hidden');
    return;
  }

  dropdownIndex = 0;
  pdvDropdown.innerHTML = matches.map((p, i) => `
    <div class="autocomplete-item ${i === 0 ? 'active' : ''}" data-id="${p.id}" onclick="selectDropdownProduct(${p.id})">
      <div>
        <strong>${p.name}</strong>
        <small>${p.ean} · Estoque: ${p.stock} un</small>
      </div>
      <strong class="tabular">${brl(p.price)}</strong>
    </div>`).join('');
  pdvDropdown.classList.remove('hidden');
});

function selectDropdownProduct(id) {
  const { qty } = parseSearchInput(pdvSearch.value);
  const prod = state.products.find(p => p.id === id);
  if (prod) addProductToPdv(prod, qty);
  pdvSearch.value = '';
  pdvDropdown.classList.add('hidden');
  pdvSearch.focus();
}

pdvSearch.addEventListener('keydown', e => {
  const items = pdvDropdown.querySelectorAll('.autocomplete-item[data-id]');
  if (e.key === 'ArrowDown' && items.length) {
    e.preventDefault();
    dropdownIndex = (dropdownIndex + 1) % items.length;
    items.forEach((el, i) => el.classList.toggle('active', i === dropdownIndex));
  } else if (e.key === 'ArrowUp' && items.length) {
    e.preventDefault();
    dropdownIndex = (dropdownIndex - 1 + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle('active', i === dropdownIndex));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const { qty, term } = parseSearchInput(pdvSearch.value);
    const exact = state.products.find(p => p.ean === term);
    if (exact) {
      addProductToPdv(exact, qty);
      pdvSearch.value = '';
      pdvDropdown.classList.add('hidden');
    } else if (items[dropdownIndex]) {
      selectDropdownProduct(parseInt(items[dropdownIndex].dataset.id, 10));
    }
  }
});

/* ESCUTA GLOBAL DE LEITOR EAN-13 E ATALHOS */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal();
    closeAlertsPopup();
    pdvDropdown.classList.add('hidden');
    return;
  }
  if (currentRole !== 'funcionario') return;

  if (e.key === 'F2') {
    e.preventDefault();
    switchTab('pdv');
    pdvSearch.focus();
  } else if (e.key === 'F4') {
    e.preventDefault();
    openPaymentModal();
  } else if (e.key === 'F8') {
    e.preventDefault();
    openCpfModal();
  } else if (e.key === 'F9') {
    e.preventDefault();
    openDrawerModal();
  } else if (e.key === 'Delete' && document.activeElement.tagName !== 'INPUT') {
    removeLastPdvItem();
  }

  const now = Date.now();
  const isFast = now - lastKeyTime < 50;
  lastKeyTime = now;

  if (e.key === 'Enter' && barcodeBuffer.length >= 6) {
    const { qty, term } = parseSearchInput(barcodeBuffer);
    const prod = state.products.find(p => p.ean === term);
    if (prod) {
      addProductToPdv(prod, qty);
      pdvSearch.value = '';
      pdvDropdown.classList.add('hidden');
    }
    barcodeBuffer = '';
  } else if (e.key.length === 1 && /[\d*]/.test(e.key)) {
    barcodeBuffer = isFast ? barcodeBuffer + e.key : e.key;
  }
});

/* CPF NA NOTA (SIMULAÇÃO PINPAD / TEF) */
function openCpfModal() {
  openModal('CPF na Nota', `
    <p class="muted-text mb-12">Informe se o cliente deseja CPF na nota fiscal. Em produção, este passo é integrado ao TEF / PinPad.</p>
    <div class="field">
      <label for="cpf-input">CPF</label>
      <input id="cpf-input" class="input" placeholder="000.000.000-00" value="${pdvCpf}">
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <button type="button" class="btn btn-primary" onclick="simulatePinPadCpf()">
        <i class="fa-solid fa-tablet-screen-button"></i> Aguardar na Maquininha (PinPad)
      </button>
      <button type="button" class="btn btn-accent" onclick="saveCpfFromInput()">
        <i class="fa-solid fa-check"></i> Salvar CPF digitado
      </button>
      <button type="button" class="btn btn-light" onclick="pdvCpf='';renderPdvCart();closeModal();">
        Não deseja CPF
      </button>
    </div>
  `);
}

function saveCpfFromInput() {
  pdvCpf = document.getElementById('cpf-input').value.trim();
  renderPdvCart();
  closeModal();
}

function simulatePinPadCpf() {
  showToast('Aguardando cliente digitar na maquininha...');
  setTimeout(() => {
    pdvCpf = '123.456.789-00';
    renderPdvCart();
    closeModal();
    showToast('CPF recebido da maquininha');
  }, 900);
}

/* PAGAMENTO PDV + QR CODE PIX */
function openPaymentModal() {
  if (!pdvCart.length) {
    showToast('Adicione itens antes de finalizar');
    return;
  }
  const total = pdvTotal();
  openModal('Pagamento', `
    <div class="mb-12">
      <span class="muted-text">Total a pagar</span>
      <div style="font-size:1.75rem;font-weight:700;color:var(--navy);" class="tabular">${brl(total)}</div>
    </div>
    <div class="field">
      <label for="pay-method">Forma de pagamento</label>
      <select id="pay-method" class="select" onchange="togglePaymentFields(${total})">
        <option value="Pix">Pix (QR Code)</option>
        <option value="Cartão">Cartão (Crédito/Débito)</option>
        <option value="Dinheiro">Dinheiro</option>
      </select>
    </div>
    <div id="pay-extra"></div>
    <button type="button" class="btn btn-accent btn-block mt-12" onclick="confirmPdvSale()">
      <i class="fa-solid fa-check"></i> Confirmar Venda e Emitir NFC-e
    </button>
  `);
  togglePaymentFields(total);
}

function togglePaymentFields(total) {
  const method = document.getElementById('pay-method').value;
  const extra = document.getElementById('pay-extra');
  if (method === 'Pix') {
    const payload = `00020126330014BR.GOV.BCB.PIX0111temqueter@rn520400005303986540${total.toFixed(2)}5802BR`;
    extra.innerHTML = `<div class="qr-wrap"><div id="pdv-qr"></div><small class="muted-text">Aponte o app do banco para pagar</small></div>`;
    setTimeout(() => {
      if (window.QRCode) {
        new QRCode(document.getElementById('pdv-qr'), { text: payload, width: 150, height: 150 });
      }
    }, 30);
  } else if (method === 'Dinheiro') {
    extra.innerHTML = `
      <div class="field">
        <label for="cash-received">Valor recebido</label>
        <input id="cash-received" type="number" step="0.01" class="input" value="${total.toFixed(2)}" oninput="updateChange(${total})">
      </div>
      <div id="change-output" class="muted-text">Troco: R$ 0,00</div>`;
  } else {
    extra.innerHTML = '<p class="muted-text">Insira ou aproxime o cartão na maquininha.</p>';
  }
}

function updateChange(total) {
  const val = parseFloat(document.getElementById('cash-received').value || 0);
  const diff = Math.max(0, val - total);
  document.getElementById('change-output').textContent = `Troco: ${brl(diff)}`;
}

function confirmPdvSale() {
  const method = document.getElementById('pay-method').value;
  const total = pdvTotal();

  pdvCart.forEach(item => {
    const p = state.products.find(x => x.id === item.id);
    if (p) p.stock = Math.max(0, p.stock - item.qty);
  });

  if (method === 'Dinheiro') state.shift.cashSales += total;
  if (method === 'Pix') state.shift.pixSales += total;
  if (method === 'Cartão') state.shift.cardSales += total;

  state.finance.unshift({
    id: Date.now(), date: nowStr(), type: 'entrada',
    description: `Venda PDV (${method})`, category: 'Vendas', amount: total
  });

  const invoice = {
    number: String(state.invoices.length + 1).padStart(6, '0'),
    date: nowStr(), cpf: pdvCpf || '-', method, total,
    items: structuredClone(pdvCart)
  };
  state.invoices.unshift(invoice);

  clearPdvCart();
  saveState();
  closeModal();
  renderAll();
  showReceiptModal(invoice);
}

function showReceiptModal(inv) {
  const lines = inv.items.map(i => `${i.qty}x ${i.name} — ${brl(i.price * i.qty)}`).join('\n');
  openModal(`NFC-e ${inv.number}`, `
    <div class="receipt-box">TEM QUE TER - MERCADO & BEBIDAS
Data: ${inv.date}
CPF: ${inv.cpf}
Pagamento: ${inv.method}
--------------------------------
${lines}
--------------------------------
TOTAL: ${brl(inv.total)}</div>
    <button type="button" class="btn btn-primary btn-block mt-12" onclick="window.print()">
      <i class="fa-solid fa-print"></i> Imprimir Cupom
    </button>
  `);
}

/* SANGRIA E SUPRIMENTO */
function openDrawerModal() {
  openModal('Sangria / Suprimento', `
    <div class="field">
      <label for="drawer-type">Movimentação</label>
      <select id="drawer-type" class="select">
        <option value="sangria">Sangria (Retirada de caixa)</option>
        <option value="suprimento">Suprimento (Entrada de troco)</option>
      </select>
    </div>
    <div class="field">
      <label for="drawer-amount">Valor (R$)</label>
      <input id="drawer-amount" type="number" step="0.01" class="input" placeholder="0,00">
    </div>
    <div class="field">
      <label for="drawer-note">Observação</label>
      <input id="drawer-note" class="input" placeholder="Ex: Envio para o cofre">
    </div>
    <button type="button" class="btn btn-primary btn-block" onclick="saveDrawerMove()">Confirmar</button>
  `);
}

function saveDrawerMove() {
  const type = document.getElementById('drawer-type').value;
  const amount = parseFloat(document.getElementById('drawer-amount').value || 0);
  const note = document.getElementById('drawer-note').value.trim() || type;
  if (amount <= 0) return;

  if (type === 'sangria') {
    state.shift.sangrias += amount;
    state.finance.unshift({ id: Date.now(), date: nowStr(), type: 'saida', description: `Sangria: ${note}`, category: 'Caixa', amount });
  } else {
    state.shift.suprimentos += amount;
    state.finance.unshift({ id: Date.now(), date: nowStr(), type: 'entrada', description: `Suprimento: ${note}`, category: 'Caixa', amount });
  }
  saveState();
  closeModal();
  renderAll();
  showToast('Movimentação registrada');
}

function renderShiftSummary() {
  const s = state.shift;
  const drawer = s.opening + s.cashSales + s.suprimentos - s.sangrias;
  document.getElementById('shift-summary').innerHTML = `
    <div class="summary-item"><span>Dinheiro na gaveta</span><strong class="tabular">${brl(drawer)}</strong></div>
    <div class="summary-item"><span>Pix</span><strong class="tabular">${brl(s.pixSales)}</strong></div>
    <div class="summary-item"><span>Cartão</span><strong class="tabular">${brl(s.cardSales)}</strong></div>
    <div class="summary-item"><span>Sangrias</span><strong class="tabular">${brl(s.sangrias)}</strong></div>`;
}

function closeShiftReport() {
  const s = state.shift;
  const drawer = s.opening + s.cashSales + s.suprimentos - s.sangrias;
  openModal('Fechamento de Caixa', `
    <div class="receipt-box">FECHAMENTO DE TURNO - TEM QUE TER
Data: ${nowStr()}
Abertura: ${brl(s.opening)}
Vendas Dinheiro: ${brl(s.cashSales)}
Suprimentos: ${brl(s.suprimentos)}
Sangrias: ${brl(s.sangrias)}
Saldo Gaveta: ${brl(drawer)}
--------------------------------
Pix: ${brl(s.pixSales)}
Cartão: ${brl(s.cardSales)}</div>
    <button type="button" class="btn btn-primary btn-block mt-12" onclick="window.print()">
      <i class="fa-solid fa-print"></i> Imprimir
    </button>
  `);
}

/* FILAS DE RETIRADA E GALÃO */
function renderPickupQueue() {
  const list = document.getElementById('pdv-pickup-list');
  const pending = state.pickupOrders.filter(o => o.status !== 'Entregue');
  document.getElementById('pickup-count').textContent = pending.length;
  if (!pending.length) {
    list.innerHTML = '<p class="muted-text">Nenhuma retirada pendente.</p>';
    return;
  }
  list.innerHTML = pending.map(o => `
    <div class="queue-card">
      <div class="queue-top">
        <strong>#${o.id} · ${o.customer}</strong>
        <span class="status-tag ${o.status === 'Separado' ? 'tag-ready' : 'tag-pending'}">${o.status}</span>
      </div>
      <div class="muted-text mb-12">${o.method} · ${brl(o.total)}</div>
      <div style="display:flex;gap:6px;">
        ${o.status === 'Pendente'
          ? `<button type="button" class="btn btn-accent btn-sm" onclick="updatePickupStatus(${o.id}, 'Separado')">Marcar como Separado</button>`
          : `<button type="button" class="btn btn-primary btn-sm" onclick="updatePickupStatus(${o.id}, 'Entregue')">Confirmar Entrega</button>`}
      </div>
    </div>`).join('');
}

function updatePickupStatus(id, status) {
  const order = state.pickupOrders.find(o => o.id === id);
  if (order) order.status = status;
  saveState();
  renderAll();
  showToast(`Pedido #${id}: ${status}`);
}

function renderWaterQueue() {
  const list = document.getElementById('pdv-water-list');
  const pending = state.waterOrders.filter(o => o.status !== 'Entregue');
  document.getElementById('water-count').textContent = pending.length;
  if (!pending.length) {
    list.innerHTML = '<p class="muted-text">Nenhum pedido de galão pendente.</p>';
    return;
  }
  list.innerHTML = pending.map(o => `
    <div class="queue-card">
      <div class="queue-top">
        <strong>#${o.id} · ${o.customer}</strong>
        <span class="status-tag tag-pending">${o.status}</span>
      </div>
      <div class="muted-text mb-12">${o.qty}x ${o.mode} · ${o.address} · ${brl(o.total)}</div>
      <button type="button" class="btn btn-primary btn-sm" onclick="finishWaterOrder(${o.id})">Marcar Entregue</button>
    </div>`).join('');
}

function finishWaterOrder(id) {
  const o = state.waterOrders.find(x => x.id === id);
  if (o) o.status = 'Entregue';
  saveState();
  renderAll();
  showToast(`Galão #${id} entregue`);
}

/* ESTOQUE & FORNECEDORES */
function renderStockTable() {
  document.getElementById('stock-table-body').innerHTML = state.products.map(p => {
    const min = getMinStock(p);
    const low = p.stock <= min;
    return `
      <tr>
        <td><strong>${p.name}</strong><br><small class="muted-text">${p.ean}</small></td>
        <td>${p.supplier}</td>
        <td class="text-right tabular"><span class="status-tag ${low ? 'tag-low' : 'tag-ok'}">${p.stock} un</span></td>
        <td class="text-right tabular">${min} un</td>
        <td>${p.expiry || '-'}</td>
        <td class="text-right tabular">${brl(p.cost)} / ${brl(p.price)}</td>
        <td class="text-right"><button type="button" class="btn btn-light btn-sm" onclick="openProductModal(${p.id})">Editar</button></td>
      </tr>`;
  }).join('');
}

function openProductModal(id = null) {
  const p = id ? state.products.find(x => x.id === id) : {
    ean: '', name: '', category: 'Mercearia', supplier: 'Distribuidora Norte',
    cost: 0, price: 0, stock: 0, avgDailySales: 2, leadTimeDays: 3, unitsPerBox: 6, expiry: ''
  };
  openModal(id ? 'Editar Produto' : 'Novo Produto', `
    <div class="field"><label>Código de Barras (EAN-13)</label><input id="p-ean" class="input" value="${p.ean}"></div>
    <div class="field"><label>Nome</label><input id="p-name" class="input" value="${p.name}"></div>
    <div class="form-grid-2">
      <div class="field"><label>Categoria</label><input id="p-cat" class="input" value="${p.category}"></div>
      <div class="field"><label>Fornecedor</label><input id="p-sup" class="input" value="${p.supplier}"></div>
      <div class="field"><label>Custo (R$)</label><input id="p-cost" type="number" step="0.01" class="input" value="${p.cost}"></div>
      <div class="field"><label>Venda (R$)</label><input id="p-price" type="number" step="0.01" class="input" value="${p.price}"></div>
      <div class="field"><label>Estoque atual (un)</label><input id="p-stock" type="number" class="input" value="${p.stock}"></div>
      <div class="field"><label>Unidades por caixa</label><input id="p-box" type="number" class="input" value="${p.unitsPerBox || 1}"></div>
      <div class="field"><label>Saída diária média</label><input id="p-avg" type="number" class="input" value="${p.avgDailySales}"></div>
      <div class="field"><label>Prazo entrega (dias)</label><input id="p-lead" type="number" class="input" value="${p.leadTimeDays}"></div>
    </div>
    <div class="field"><label>Validade (opcional)</label><input id="p-exp" type="date" class="input" value="${p.expiry || ''}"></div>
    <button type="button" class="btn btn-accent btn-block" onclick="saveProduct(${id || 'null'})">Salvar Produto</button>
  `);
}

function saveProduct(id) {
  const data = {
    ean: document.getElementById('p-ean').value.trim(),
    name: document.getElementById('p-name').value.trim(),
    category: document.getElementById('p-cat').value.trim() || 'Geral',
    supplier: document.getElementById('p-sup').value.trim() || 'Geral',
    cost: parseFloat(document.getElementById('p-cost').value || 0),
    price: parseFloat(document.getElementById('p-price').value || 0),
    stock: parseInt(document.getElementById('p-stock').value || 0, 10),
    unitsPerBox: parseInt(document.getElementById('p-box').value || 1, 10),
    avgDailySales: parseFloat(document.getElementById('p-avg').value || 1),
    leadTimeDays: parseInt(document.getElementById('p-lead').value || 1, 10),
    expiry: document.getElementById('p-exp').value
  };
  if (!data.name) return;
  if (id) {
    Object.assign(state.products.find(x => x.id === id), data);
  } else {
    state.products.push({ id: Date.now(), ...data });
  }
  saveState();
  closeModal();
  renderAll();
  showToast('Produto salvo');
}

function renderSupplierOrders() {
  const groups = {};
  state.products.forEach(p => {
    const min = getMinStock(p);
    if (p.stock <= min) {
      const need = Math.max(p.unitsPerBox || 6, (min * 2) - p.stock);
      if (!groups[p.supplier]) groups[p.supplier] = [];
      groups[p.supplier].push({ ...p, orderQty: need, subtotal: need * p.cost });
    }
  });

  const el = document.getElementById('supplier-orders-list');
  const names = Object.keys(groups);
  if (!names.length) {
    el.innerHTML = '<p class="muted-text">Todos os produtos estão acima do estoque mínimo.</p>';
    return;
  }

  el.innerHTML = names.map(sup => {
    const items = groups[sup];
    const total = items.reduce((a, b) => a + b.subtotal, 0);
    const minFreight = state.suppliers[sup]?.freeFreightMin || 300;
    const pct = Math.min(100, Math.round((total / minFreight) * 100));
    return `
      <div class="supplier-card">
        <strong>${sup}</strong>
        <div class="muted-text">${items.length} item(ns) · Frete grátis a partir de ${brl(minFreight)}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="muted-text mb-12">${pct >= 100 ? 'Frete grátis atingido' : `Faltam ${brl(minFreight - total)} para frete grátis`}</div>
        <div style="margin-bottom:10px;font-size:0.85rem;">
          ${items.map(i => `<div>${i.orderQty}x ${i.name} (${brl(i.subtotal)})</div>`).join('')}
        </div>
        <button type="button" class="btn btn-primary btn-sm btn-block" onclick="generateSupplierOrder('${sup}', ${total})">
          Gerar Pedido (${brl(total)})
        </button>
      </div>`;
  }).join('');
}

function generateSupplierOrder(supplier, total) {
  state.finance.unshift({
    id: Date.now(), date: nowStr(), type: 'saida',
    description: `Pedido de compra - ${supplier}`, category: 'Fornecedores', amount: total
  });
  saveState();
  renderAll();
  showToast(`Pedido enviado e saída lançada no financeiro`);
}

/* FINANCEIRO E FISCAL */
function renderFinanceTable() {
  let inc = 0, out = 0;
  document.getElementById('finance-table-body').innerHTML = state.finance.map(f => {
    if (f.type === 'entrada') inc += f.amount; else out += f.amount;
    return `
      <tr>
        <td>${f.date}</td>
        <td><span class="status-tag ${f.type === 'entrada' ? 'tag-ready' : 'tag-low'}">${f.type}</span></td>
        <td>${f.description}</td>
        <td>${f.category}</td>
        <td class="text-right tabular ${f.type === 'entrada' ? 'text-success' : 'text-danger'}">${brl(f.amount)}</td>
      </tr>`;
  }).join('');
  document.getElementById('fin-in').textContent = brl(inc);
  document.getElementById('fin-out').textContent = brl(out);
  document.getElementById('fin-balance').textContent = brl(inc - out);
}

function renderFiscalTable() {
  const body = document.getElementById('fiscal-table-body');
  if (!state.invoices.length) {
    body.innerHTML = '<tr><td colspan="6" class="muted-text">Nenhuma nota emitida ainda.</td></tr>';
    return;
  }
  body.innerHTML = state.invoices.map((inv, idx) => `
    <tr>
      <td class="tabular">${inv.number}</td>
      <td>${inv.date}</td>
      <td>${inv.cpf}</td>
      <td>${inv.method}</td>
      <td class="text-right tabular">${brl(inv.total)}</td>
      <td class="text-right"><button type="button" class="btn btn-light btn-sm" onclick="showReceiptModal(state.invoices[${idx}])">Ver</button></td>
    </tr>`).join('');
}

function exportAccountingCSV() {
  const rows = [['Numero', 'Data', 'CPF', 'Pagamento', 'Total']];
  state.invoices.forEach(i => rows.push([i.number, i.date, i.cpf, i.method, i.total.toFixed(2)]));
  const csv = rows.map(r => r.join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'relatorio_contador_tem_que_ter.csv';
  a.click();
}

/* LOJA CLIENTE */
function renderClientCategories() {
  const cats = ['Todos', ...new Set(state.products.map(p => p.category))];
  document.getElementById('client-categories').innerHTML = cats.map(c => `
    <button type="button" class="pill ${clientCategory === c ? 'active' : ''}" onclick="clientCategory='${c}';renderClientCategories();renderClientCatalog();">${c}</button>
  `).join('');
}

document.getElementById('client-search').addEventListener('input', renderClientCatalog);

function renderClientCatalog() {
  const q = document.getElementById('client-search').value.trim().toLowerCase();
  const list = state.products.filter(p =>
    (clientCategory === 'Todos' || p.category === clientCategory) &&
    (!q || p.name.toLowerCase().includes(q))
  );
  document.getElementById('client-catalog').innerHTML = list.map(p => `
    <div class="product-card">
      <div>
        <div class="product-card-top"><span>${p.category}</span><span>${p.stock} un</span></div>
        <h4>${p.name}</h4>
      </div>
      <div class="product-card-footer">
        <strong class="tabular">${brl(p.price)}</strong>
        <button type="button" class="btn btn-accent btn-sm" onclick="addClientItem(${p.id})">Adicionar</button>
      </div>
    </div>`).join('');
}

function addClientItem(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const ex = clientCart.find(i => i.id === id);
  if (ex) ex.qty++; else clientCart.push({ id: p.id, name: p.name, price: p.price, qty: 1 });
  renderClientCart();
}

function renderClientCart() {
  const el = document.getElementById('client-cart-list');
  const total = clientCart.reduce((a, i) => a + i.price * i.qty, 0);
  document.getElementById('client-cart-count').textContent = clientCart.reduce((a, i) => a + i.qty, 0);
  document.getElementById('client-total').textContent = brl(total);
  if (!clientCart.length) {
    el.innerHTML = '<p class="muted-text">Seu carrinho está vazio.</p>';
    return;
  }
  el.innerHTML = clientCart.map((i, idx) => `
    <div class="queue-card" style="display:flex;justify-content:space-between;align-items:center;">
      <div><strong>${i.qty}x ${i.name}</strong><div class="muted-text tabular">${brl(i.price * i.qty)}</div></div>
      <button type="button" class="btn btn-light btn-sm" onclick="clientCart.splice(${idx},1);renderClientCart();"><i class="fa-solid fa-trash-can"></i></button>
    </div>`).join('');
}

function openClientCheckoutModal() {
  if (!clientCart.length) { showToast('Adicione produtos ao carrinho'); return; }
  const total = clientCart.reduce((a, i) => a + i.price * i.qty, 0);
  openModal('Finalizar Retirada', `
    <div class="field"><label>Seu nome</label><input id="cli-name" class="input" placeholder="Nome completo"></div>
    <div class="field">
      <label>Pagamento</label>
      <select id="cli-pay" class="select">
        <option value="Pix">Pix</option>
        <option value="Cartão na retirada">Cartão na retirada</option>
        <option value="Dinheiro na retirada">Dinheiro na retirada</option>
      </select>
    </div>
    <p class="muted-text mb-12">Total do pedido: <strong class="tabular">${brl(total)}</strong></p>
    <button type="button" class="btn btn-accent btn-block" onclick="confirmClientOrder()">Enviar Pedido</button>
  `);
}

function confirmClientOrder() {
  const customer = document.getElementById('cli-name').value.trim() || 'Cliente';
  const method = document.getElementById('cli-pay').value;
  const total = clientCart.reduce((a, i) => a + i.price * i.qty, 0);
  const id = state.pickupOrders.length + 101;
  state.pickupOrders.unshift({ id, customer, method, total, status: 'Pendente', items: structuredClone(clientCart) });
  clientCart = [];
  saveState();
  closeModal();
  renderAll();
  showToast(`Pedido #${id} enviado para separação`);
}

function openClientOrdersModal() {
  const html = state.pickupOrders.length
    ? state.pickupOrders.map(o => `<div class="queue-card mb-12"><strong>#${o.id} · ${o.status}</strong><div class="muted-text">${o.method} · ${brl(o.total)}</div></div>`).join('')
    : '<p class="muted-text">Nenhum pedido realizado ainda.</p>';
  openModal('Meus Pedidos', html);
}

function openWaterModal() {
  openModal('Pedir Galão de Água 20L', `
    <div class="field"><label>Seu nome</label><input id="w-name" class="input" placeholder="Nome"></div>
    <div class="field"><label>Endereço para entrega</label><input id="w-addr" class="input" placeholder="Rua, número e complemento"></div>
    <div class="form-grid-2">
      <div class="field">
        <label>Opção</label>
        <select id="w-mode" class="select">
          <option value="Troca">Troca (R$ 8,00)</option>
          <option value="Completo">Galão completo (R$ 30,00)</option>
        </select>
      </div>
      <div class="field"><label>Quantidade</label><input id="w-qty" type="number" min="1" value="1" class="input"></div>
    </div>
    <button type="button" class="btn btn-accent btn-block" onclick="confirmWaterOrder()">Confirmar Entrega</button>
  `);
}

function confirmWaterOrder() {
  const customer = document.getElementById('w-name').value.trim() || 'Cliente';
  const address = document.getElementById('w-addr').value.trim() || 'Endereço não informado';
  const mode = document.getElementById('w-mode').value;
  const qty = Math.max(1, parseInt(document.getElementById('w-qty').value || 1, 10));
  const total = qty * (mode === 'Troca' ? 8 : 30);
  const id = state.waterOrders.length + 1;
  state.waterOrders.unshift({ id, customer, address, mode, qty, total, status: 'Pendente' });
  saveState();
  closeModal();
  renderAll();
  showToast('Pedido de galão enviado');
}

/* MODAL UTIL */
function openModal(title, html) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = html;
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

function handleOverlayClick(e) {
  if (e.target.id === 'modal-overlay') closeModal();
}
