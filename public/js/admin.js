/**
 * AtlasPazar Yönetici (Admin) Paneli Kontrolcüsü
 */
(() => {
  const state = {
    user: null,
    categories: [],
    products: [],
    users: [],
    orders: [],
    logs: [],
    activeSection: 'dashboard'
  };

  const SECTION_META = {
    dashboard: ['Genel Bakış', 'Anlık satış, katalog ve kullanıcı onay özeti'],
    products: ['Ürün Yönetimi', 'Ürün ekle, çıkar, fiyat güncelle ve satış durumunu yönet'],
    users: ['Kullanıcılar & Yetkiler', 'Kullanıcı tanımla, bekleyen hesapları onayla ve yetki (Admin/Müşteri) belirle'],
    orders: ['Sipariş Yönetimi', 'Müşteri siparişlerini incele ve kargo durumlarını güncelle'],
    logs: ['Denetim Kayıtları', 'Sistemde gerçekleştirilen tüm kritik işlemlerin kaydı']
  };

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    await checkAdminAuth();
  });

  function bindEvents() {
    document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await API.request('/api/auth/login', {
          method: 'POST',
          body: {
            email: document.getElementById('gate-email').value.trim(),
            password: document.getElementById('gate-password').value
          }
        });
        if (res.user.role !== 'admin' || res.user.status !== 'approved') {
          API.showToast('Bu hesap yönetici (Admin) yetkisine sahip değil.', 'error');
          return;
        }
        API.setSession(res.token, res.user);
        state.user = res.user;
        await bootAdminPanel();
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });

    document.getElementById('admin-logout-btn').addEventListener('click', () => {
      API.clearSession();
      window.location.href = '/';
    });

    // Menü navigasyonu
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchSection(btn.dataset.section));
    });

    // Modallar
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    // Ürün arama/filtre
    document.getElementById('admin-prod-search').addEventListener('input', renderProductsTable);
    document.getElementById('admin-prod-filter').addEventListener('change', renderProductsTable);

    // Yeni Ürün Ekle modalı
    document.getElementById('open-add-product-btn').addEventListener('click', () => openProductModal(null));
    document.getElementById('product-form').addEventListener('submit', saveProduct);

    // Dosya yükleme
    document.getElementById('pf-image-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('image', file);
      try {
        const res = await API.request('/api/admin/upload', { method: 'POST', body: fd });
        document.getElementById('pf-image-url').value = res.image_url;
        API.showToast('Görsel sunucuya yüklendi!', 'success');
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });

    // Yeni Kullanıcı Tanımla modalı
    document.getElementById('open-add-user-btn').addEventListener('click', () => {
      document.getElementById('user-form').reset();
      openModal('user-form-modal');
    });
    document.getElementById('user-form').addEventListener('submit', createUser);
  }

  async function checkAdminAuth() {
    if (!API.getToken()) {
      showGate();
      return;
    }
    try {
      const { user } = await API.request('/api/auth/me');
      if (user.role !== 'admin' || user.status !== 'approved') {
        showGate();
        return;
      }
      state.user = user;
      await bootAdminPanel();
    } catch (_) {
      showGate();
    }
  }

  function showGate() {
    document.getElementById('admin-gate').style.display = 'block';
    document.getElementById('admin-shell').style.display = 'none';
  }

  async function bootAdminPanel() {
    document.getElementById('admin-gate').style.display = 'none';
    document.getElementById('admin-shell').style.display = 'grid';
    document.getElementById('admin-user-name').textContent = `${state.user.full_name} (Admin)`;

    const { categories } = await API.request('/api/categories');
    state.categories = categories;
    document.getElementById('pf-category').innerHTML = categories
      .map((c) => `<option value="${c.id}">${API.escapeHtml(c.name)}</option>`)
      .join('');

    await refreshAll();
  }

  async function refreshAll() {
    await Promise.all([loadDashboard(), loadProducts(), loadUsers(), loadOrders(), loadLogs()]);
  }

  function switchSection(section) {
    state.activeSection = section;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.section === section));
    document.querySelectorAll('.admin-section').forEach((sec) => {
      sec.style.display = sec.id === `sec-${section}` ? 'block' : 'none';
    });
    const [title, subtitle] = SECTION_META[section] || ['', ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;
  }

  // ==========================================
  // 1. DASHBOARD
  // ==========================================
  async function loadDashboard() {
    try {
      const { kpis, salesByCategory, recentOrders, recentLogs } = await API.request('/api/admin/stats');

      const pendingBadge = document.getElementById('pending-users-badge');
      if (kpis.pendingUsers > 0) {
        pendingBadge.style.display = 'inline-block';
        pendingBadge.textContent = kpis.pendingUsers;
      } else {
        pendingBadge.style.display = 'none';
      }

      document.getElementById('kpi-grid').innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Toplam Ciro</div>
          <div class="kpi-value">${API.formatTL(kpis.totalRevenue)}</div>
          <div class="kpi-sub">${kpis.totalOrders} toplam sipariş</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Aktif Ürün</div>
          <div class="kpi-value">${kpis.activeProducts}</div>
          <div class="kpi-sub">${kpis.inactiveProducts} satıştan kaldırılmış</div>
        </div>
        <div class="kpi-card ${kpis.pendingUsers > 0 ? 'highlight' : ''}">
          <div class="kpi-label">Onay Bekleyen Üye</div>
          <div class="kpi-value">${kpis.pendingUsers}</div>
          <div class="kpi-sub">Toplam ${kpis.totalUsers} kayıtlı kullanıcı</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Kritik Stok (≤10)</div>
          <div class="kpi-value">${kpis.lowStockProducts}</div>
          <div class="kpi-sub">Stok takibi gereken ürün</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Yönetici Sayısı</div>
          <div class="kpi-value">${kpis.adminCount}</div>
          <div class="kpi-sub">RBAC Yetkili Admin</div>
        </div>
      `;

      const maxRev = Math.max(1, ...salesByCategory.map((s) => Number(s.revenue || 0)));
      document.getElementById('category-chart').innerHTML = salesByCategory.map((s) => {
        const pct = Math.round((Number(s.revenue || 0) / maxRev) * 100);
        return `
          <div class="bar-row">
            <div class="bar-head">
              <span>${API.escapeHtml(s.category)} (${s.units_sold} adet)</span>
              <span>${API.formatTL(s.revenue)}</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, pct)}%"></div></div>
          </div>
        `;
      }).join('');

      document.getElementById('recent-logs-mini').innerHTML = recentLogs.slice(0, 6).map((l) => `
        <div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:12.5px;">
          <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
            <strong style="color:var(--accent);">${API.escapeHtml(l.action)}</strong>
            <span style="color:var(--ink-muted);">${API.escapeHtml(l.created_at)}</span>
          </div>
          <div style="color:var(--ink);">${API.escapeHtml(l.details)}</div>
        </div>
      `).join('');

      document.getElementById('recent-orders-table').innerHTML = `
        <table>
          <thead><tr><th>Sipariş No</th><th>Müşteri</th><th>Tutar</th><th>Ödeme</th><th>Durum</th><th>Tarih</th></tr></thead>
          <tbody>
            ${recentOrders.map((o) => `
              <tr>
                <td><strong>${API.escapeHtml(o.order_number)}</strong></td>
                <td>${API.escapeHtml(o.customer_name)}</td>
                <td><strong>${API.formatTL(o.total_amount)}</strong></td>
                <td>${API.escapeHtml(o.payment_method)}</td>
                <td><span class="pill ${orderStatusPill(o.status)}">${API.escapeHtml(o.status)}</span></td>
                <td style="color:var(--ink-muted);">${API.escapeHtml(o.created_at)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  // ==========================================
  // 2. ÜRÜN YÖNETİMİ
  // ==========================================
  async function loadProducts() {
    const { products } = await API.request('/api/admin/products');
    state.products = products;
    renderProductsTable();
  }

  function renderProductsTable() {
    const q = document.getElementById('admin-prod-search').value.trim().toLowerCase();
    const filter = document.getElementById('admin-prod-filter').value;

    const filtered = state.products.filter((p) => {
      if (filter === 'active' && p.is_active !== 1) return false;
      if (filter === 'inactive' && p.is_active !== 0) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false;
      return true;
    });

    document.getElementById('admin-products-table').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Ürün</th>
            <th>Kategori</th>
            <th>Hızlı Fiyat Güncelle (₺)</th>
            <th>Stok</th>
            <th>Satış Durumu</th>
            <th>İşlemler</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((p) => `
            <tr style="${p.is_active === 0 ? 'opacity:0.68;background:#FAFAFA;' : ''}">
              <td>
                <div class="prod-cell">
                  <img class="prod-thumb" src="${API.escapeHtml(p.image_url)}" alt="" />
                  <div>
                    <strong>${API.escapeHtml(p.name)}</strong>
                    <div style="font-size:11.5px;color:var(--ink-muted);">${API.escapeHtml(p.sku)}</div>
                  </div>
                </div>
              </td>
              <td>${API.escapeHtml(p.category_name)}</td>
              <td>
                <div class="inline-price-box">
                  <input type="number" class="inline-price-input" id="price-in-${p.id}" value="${p.price}" min="0" step="0.01" />
                  <button type="button" class="btn btn-primary btn-xs" data-update-price="${p.id}">Güncelle</button>
                </div>
              </td>
              <td><span class="pill ${p.stock <= 5 ? 'pill-red' : p.stock <= 12 ? 'pill-amber' : 'pill-green'}">${p.stock} adet</span></td>
              <td>
                <span class="pill ${p.is_active === 1 ? 'pill-green' : 'pill-gray'}">
                  ${p.is_active === 1 ? 'Satışta' : 'Satıştan Kaldırıldı'}
                </span>
              </td>
              <td>
                <div class="action-group">
                  <button type="button" class="btn btn-outline btn-xs" data-toggle-status="${p.id}" data-next="${p.is_active === 1 ? 0 : 1}">
                    ${p.is_active === 1 ? 'Satıştan Kaldır' : 'Satışa Al'}
                  </button>
                  <button type="button" class="btn btn-outline btn-xs" data-edit-prod="${p.id}">Düzenle</button>
                  <button type="button" class="btn btn-danger-soft btn-xs" data-del-prod="${p.id}">Çıkar</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    // Hızlı fiyat güncelleme
    document.querySelectorAll('[data-update-price]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.updatePrice);
        const price = Number(document.getElementById(`price-in-${id}`).value);
        try {
          const res = await API.request(`/api/admin/products/${id}/price`, {
            method: 'PATCH',
            body: { price }
          });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });

    // Satıştan kaldır / satışa al
    document.querySelectorAll('[data-toggle-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.toggleStatus);
        const is_active = Number(btn.dataset.next);
        try {
          const res = await API.request(`/api/admin/products/${id}/status`, {
            method: 'PATCH',
            body: { is_active }
          });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });

    // Düzenle
    document.querySelectorAll('[data-edit-prod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = state.products.find((x) => x.id === Number(btn.dataset.editProd));
        if (prod) openProductModal(prod);
      });
    });

    // Sil / Çıkar
    document.querySelectorAll('[data-del-prod]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.delProd);
        if (!confirm('Bu ürünü katalogdan kalıcı olarak çıkarmak istediğinize emin misiniz?')) return;
        try {
          const res = await API.request(`/api/admin/products/${id}`, { method: 'DELETE' });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });
  }

  function openProductModal(prod) {
    document.getElementById('prod-modal-title').textContent = prod ? 'Ürünü Düzenle' : 'Yeni Ürün Ekle';
    document.getElementById('pf-id').value = prod ? prod.id : '';
    document.getElementById('pf-name').value = prod ? prod.name : '';
    document.getElementById('pf-category').value = prod ? prod.category_id : (state.categories[0]?.id || 1);
    document.getElementById('pf-sku').value = prod ? prod.sku : '';
    document.getElementById('pf-stock').value = prod ? prod.stock : 15;
    document.getElementById('pf-price').value = prod ? prod.price : '';
    document.getElementById('pf-old-price').value = prod && prod.old_price ? prod.old_price : '';
    document.getElementById('pf-image-url').value = prod ? prod.image_url : '/images/products/el-laptop.png';
    document.getElementById('pf-description').value = prod ? prod.description : '';
    document.getElementById('pf-active').value = prod ? String(prod.is_active) : '1';
    document.getElementById('pf-featured').value = prod ? String(prod.is_featured) : '0';
    openModal('product-form-modal');
  }

  async function saveProduct(e) {
    e.preventDefault();
    const id = document.getElementById('pf-id').value;
    const body = {
      name: document.getElementById('pf-name').value.trim(),
      category_id: Number(document.getElementById('pf-category').value),
      sku: document.getElementById('pf-sku').value.trim(),
      stock: Number(document.getElementById('pf-stock').value),
      price: Number(document.getElementById('pf-price').value),
      old_price: document.getElementById('pf-old-price').value || null,
      image_url: document.getElementById('pf-image-url').value.trim(),
      description: document.getElementById('pf-description').value.trim(),
      is_active: Number(document.getElementById('pf-active').value),
      is_featured: Number(document.getElementById('pf-featured').value)
    };
    try {
      const res = id
        ? await API.request(`/api/admin/products/${id}`, { method: 'PUT', body })
        : await API.request('/api/admin/products', { method: 'POST', body });
      closeModal('product-form-modal');
      API.showToast(res.message, 'success');
      await refreshAll();
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  // ==========================================
  // 3. KULLANICI YÖNETİMİ
  // ==========================================
  async function loadUsers() {
    const { users } = await API.request('/api/admin/users');
    state.users = users;
    renderUsersTable();
  }

  function renderUsersTable() {
    const statusMap = {
      approved: ['Onaylı', 'pill-green'],
      pending: ['Onay Bekliyor', 'pill-amber'],
      suspended: ['Askıda', 'pill-red']
    };

    document.getElementById('admin-users-table').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Kullanıcı</th>
            <th>Rol (Yetki)</th>
            <th>Onay Durumu</th>
            <th>Sipariş / Harcama</th>
            <th>İşlemler</th>
          </tr>
        </thead>
        <tbody>
          ${state.users.map((u) => {
            const [sLabel, sClass] = statusMap[u.status] || [u.status, 'pill-gray'];
            const isSelf = u.id === state.user.id;
            return `
              <tr style="${u.status === 'pending' ? 'background:#FFFBEB;' : ''}">
                <td>
                  <strong>${API.escapeHtml(u.full_name)}</strong> ${isSelf ? '<span class="pill pill-blue">Siz</span>' : ''}
                  <div style="font-size:12px;color:var(--ink-muted);">${API.escapeHtml(u.email)} ${u.phone ? `• ${API.escapeHtml(u.phone)}` : ''}</div>
                </td>
                <td>
                  <span class="pill ${u.role === 'admin' ? 'pill-blue' : 'pill-gray'}">
                    ${u.role === 'admin' ? 'Yönetici (Admin)' : 'Müşteri'}
                  </span>
                </td>
                <td><span class="pill ${sClass}">${sLabel}</span></td>
                <td>${u.order_count} sipariş • <strong>${API.formatTL(u.total_spent)}</strong></td>
                <td>
                  <div class="action-group">
                    ${u.status !== 'approved' ? `<button type="button" class="btn btn-success btn-xs" data-user-status="${u.id}" data-status="approved">✓ Onayla</button>` : ''}
                    ${!isSelf && u.status === 'approved' ? `<button type="button" class="btn btn-outline btn-xs" data-user-status="${u.id}" data-status="suspended">Askıya Al</button>` : ''}
                    ${!isSelf ? `
                      <button type="button" class="btn btn-outline btn-xs" data-user-role="${u.id}" data-role="${u.role === 'admin' ? 'customer' : 'admin'}">
                        ${u.role === 'admin' ? 'Müşteri Yap' : 'Admin Yap'}
                      </button>
                      <button type="button" class="btn btn-danger-soft btn-xs" data-user-del="${u.id}">Sil</button>
                    ` : '<span style="font-size:12px;color:var(--ink-muted);">Aktif Oturum</span>'}
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

    document.querySelectorAll('[data-user-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await API.request(`/api/admin/users/${btn.dataset.userStatus}/status`, {
            method: 'PATCH',
            body: { status: btn.dataset.status }
          });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-user-role]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await API.request(`/api/admin/users/${btn.dataset.userRole}/role`, {
            method: 'PATCH',
            body: { role: btn.dataset.role }
          });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-user-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Bu kullanıcıyı silmek istediğinize emin misiniz?')) return;
        try {
          const res = await API.request(`/api/admin/users/${btn.dataset.userDel}`, { method: 'DELETE' });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });
  }

  async function createUser(e) {
    e.preventDefault();
    try {
      const res = await API.request('/api/admin/users', {
        method: 'POST',
        body: {
          full_name: document.getElementById('uf-name').value.trim(),
          email: document.getElementById('uf-email').value.trim(),
          password: document.getElementById('uf-password').value,
          phone: document.getElementById('uf-phone').value.trim(),
          role: document.getElementById('uf-role').value,
          status: document.getElementById('uf-status').value,
          address: document.getElementById('uf-address').value.trim()
        }
      });
      closeModal('user-form-modal');
      API.showToast(res.message, 'success');
      await refreshAll();
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  // ==========================================
  // 4. SİPARİŞLER & 5. DENETİM KAYITLARI
  // ==========================================
  async function loadOrders() {
    const { orders } = await API.request('/api/admin/orders');
    state.orders = orders;

    document.getElementById('admin-orders-table').innerHTML = `
      <table>
        <thead>
          <tr><th>Sipariş No</th><th>Müşteri &amp; Adres</th><th>Ürünler</th><th>Toplam</th><th>Durum Güncelle</th></tr>
        </thead>
        <tbody>
          ${orders.map((o) => `
            <tr>
              <td>
                <strong>${API.escapeHtml(o.order_number)}</strong>
                <div style="font-size:11.5px;color:var(--ink-muted);">${API.escapeHtml(o.created_at)}</div>
              </td>
              <td>
                <strong>${API.escapeHtml(o.customer_name)}</strong>
                <div style="font-size:12px;color:var(--ink-muted);max-width:240px;">${API.escapeHtml(o.shipping_address)}</div>
              </td>
              <td>
                ${o.items.map((it) => `<div style="font-size:12.5px;">• ${API.escapeHtml(it.product_name)} × ${it.quantity}</div>`).join('')}
              </td>
              <td>
                <strong>${API.formatTL(o.total_amount)}</strong>
                <div style="font-size:11.5px;color:var(--ink-muted);">${API.escapeHtml(o.payment_method)}</div>
              </td>
              <td>
                <select class="form-control" style="width:165px;" data-order-status="${o.id}">
                  ${['Hazırlanıyor', 'Kargoya Verildi', 'Teslim Edildi', 'İptal Edildi'].map((st) => `
                    <option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>
                  `).join('')}
                </select>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    document.querySelectorAll('[data-order-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          const res = await API.request(`/api/admin/orders/${sel.dataset.orderStatus}/status`, {
            method: 'PATCH',
            body: { status: sel.value }
          });
          API.showToast(res.message, 'success');
          await refreshAll();
        } catch (err) {
          API.showToast(err.message, 'error');
        }
      });
    });
  }

  async function loadLogs() {
    const { logs } = await API.request('/api/admin/audit-logs');
    state.logs = logs;
    document.getElementById('admin-logs-table').innerHTML = `
      <table>
        <thead><tr><th>Tarih</th><th>İşlemi Yapan</th><th>Eylem</th><th>Detay</th></tr></thead>
        <tbody>
          ${logs.map((l) => `
            <tr>
              <td style="white-space:nowrap;color:var(--ink-muted);">${API.escapeHtml(l.created_at)}</td>
              <td><strong>${API.escapeHtml(l.actor_name)}</strong></td>
              <td><span class="pill pill-gray">${API.escapeHtml(l.action)}</span></td>
              <td>${API.escapeHtml(l.details)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function orderStatusPill(status) {
    if (status === 'Teslim Edildi') return 'pill-green';
    if (status === 'Kargoya Verildi') return 'pill-blue';
    if (status === 'İptal Edildi') return 'pill-red';
    return 'pill-amber';
  }

  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }
})();
