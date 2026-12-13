/**
 * AtlasPazar Müşteri & Ziyaretçi Mağaza Arayüzü Kontrolcüsü
 */
(() => {
  const state = {
    user: null,
    categories: [],
    products: [],
    favoriteIds: new Set(),
    cart: { items: [], summary: { itemCount: 0, subtotal: 0, shippingFee: 0, total: 0, freeShippingThreshold: 1000 } },
    appliedCoupon: null, // { code, discount_percent, discount }
    filters: {
      q: '',
      category: 'all',
      minPrice: '',
      maxPrice: '',
      inStock: false,
      sort: 'featured'
    },
    currentDetailProduct: null
  };

  // ==========================================
  // BAŞLATMA
  // ==========================================
  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    await restoreSession();
    await Promise.all([loadCategories(), loadProducts()]);
    if (isApprovedUser()) {
      await Promise.all([loadCart(), loadFavorites()]);
    }
    renderAuthUI();
  });

  function isApprovedUser() {
    return Boolean(state.user && state.user.status === 'approved');
  }

  async function restoreSession() {
    if (!API.getToken()) {
      state.user = null;
      return;
    }
    try {
      const { user } = await API.request('/api/auth/me');
      state.user = user;
      API.setSession(API.getToken(), user);
    } catch (_) {
      API.clearSession();
      state.user = null;
    }
  }

  // ==========================================
  // OLAY BAĞLANTILARI
  // ==========================================
  function bindEvents() {
    // Arama (debounce)
    let searchTimer = null;
    document.getElementById('global-search').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.filters.q = e.target.value.trim();
        loadProducts();
      }, 220);
    });

    // Filtreler
    document.getElementById('filter-min-price').addEventListener('change', (e) => {
      state.filters.minPrice = e.target.value;
      loadProducts();
    });
    document.getElementById('filter-max-price').addEventListener('change', (e) => {
      state.filters.maxPrice = e.target.value;
      loadProducts();
    });
    document.getElementById('filter-instock').addEventListener('change', (e) => {
      state.filters.inStock = e.target.checked;
      loadProducts();
    });
    document.getElementById('filter-sort').addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      loadProducts();
    });
    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      state.filters = { q: '', category: 'all', minPrice: '', maxPrice: '', inStock: false, sort: 'featured' };
      document.getElementById('global-search').value = '';
      document.getElementById('filter-min-price').value = '';
      document.getElementById('filter-max-price').value = '';
      document.getElementById('filter-instock').checked = false;
      document.getElementById('filter-sort').value = 'featured';
      renderCategories();
      loadProducts();
    });

    // Hero auth butonu
    document.getElementById('hero-auth-btn').addEventListener('click', () => {
      if (state.user) {
        openAccountModal('orders');
      } else {
        openModal('auth-modal');
      }
    });

    // Modal kapatma
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });

    // Auth sekmeleri
    document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
      tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
    });

    // Hızlı Demo Hesaplar
    document.querySelectorAll('[data-demo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [email, password] = btn.dataset.demo.split('|');
        document.getElementById('login-email').value = email;
        document.getElementById('login-password').value = password;
        document.getElementById('login-form').requestSubmit();
      });
    });

    // Giriş formu
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const data = await API.request('/api/auth/login', {
          method: 'POST',
          body: { email, password }
        });
        API.setSession(data.token, data.user);
        state.user = data.user;
        closeModal('auth-modal');
        API.showToast(data.message, data.user.status === 'pending' ? 'warning' : 'success');
        if (isApprovedUser()) {
          await Promise.all([loadCart(), loadFavorites()]);
        } else {
          state.cart = { items: [], summary: { itemCount: 0, subtotal: 0, shippingFee: 0, total: 0, freeShippingThreshold: 1000 } };
          state.favoriteIds.clear();
        }
        renderAuthUI();
        renderProducts();
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });

    // Kayıt formu
    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const body = {
          full_name: document.getElementById('reg-name').value.trim(),
          email: document.getElementById('reg-email').value.trim(),
          phone: document.getElementById('reg-phone').value.trim(),
          password: document.getElementById('reg-password').value,
          address: document.getElementById('reg-address').value.trim()
        };
        const data = await API.request('/api/auth/register', { method: 'POST', body });
        API.setSession(data.token, data.user);
        state.user = data.user;
        closeModal('auth-modal');
        e.target.reset();
        API.showToast(data.message, 'warning');
        renderAuthUI();
        renderProducts();
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });

    // Sepet çekmecesi
    document.getElementById('close-cart-btn').addEventListener('click', closeCartDrawer);
    document.getElementById('cart-backdrop').addEventListener('click', closeCartDrawer);
    document.getElementById('clear-cart-btn').addEventListener('click', clearCart);
    document.getElementById('apply-coupon-btn').addEventListener('click', applyCoupon);
    document.getElementById('open-checkout-btn').addEventListener('click', openCheckoutModal);

    // Ödeme yöntemi değişimi
    document.getElementById('chk-payment').addEventListener('change', (e) => {
      const cardBox = document.getElementById('card-sim-fields');
      cardBox.style.display = e.target.value.includes('Kartı') ? 'grid' : 'none';
    });

    // Satın alma formu
    document.getElementById('checkout-form').addEventListener('submit', handleCheckout);

    // Hesabım sekmeleri
    document.querySelectorAll('[data-acc-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-acc-tab]').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        renderAccountTab(tab.dataset.accTab);
      });
    });
  }

  // ==========================================
  // VERİ YÜKLEME
  // ==========================================
  async function loadCategories() {
    try {
      const { categories } = await API.request('/api/categories');
      state.categories = categories;
      renderCategories();
    } catch (err) {
      API.showToast('Kategoriler yüklenemedi.', 'error');
    }
  }

  async function loadProducts() {
    try {
      const params = new URLSearchParams();
      if (state.filters.q) params.set('q', state.filters.q);
      if (state.filters.category && state.filters.category !== 'all') params.set('category', state.filters.category);
      if (state.filters.minPrice) params.set('minPrice', state.filters.minPrice);
      if (state.filters.maxPrice) params.set('maxPrice', state.filters.maxPrice);
      if (state.filters.inStock) params.set('inStock', '1');
      if (state.filters.sort) params.set('sort', state.filters.sort);

      const { products } = await API.request(`/api/products?${params.toString()}`);
      state.products = products;
      renderProducts();
      renderSpotlight();
    } catch (err) {
      API.showToast('Ürünler yüklenirken hata oluştu.', 'error');
    }
  }

  async function loadCart() {
    if (!isApprovedUser()) return;
    try {
      const cart = await API.request('/api/cart');
      state.cart = cart;
      if (state.appliedCoupon) {
        if (cart.summary.subtotal < state.appliedCoupon.min_amount) {
          state.appliedCoupon = null;
        } else {
          state.appliedCoupon.discount = Number(
            ((cart.summary.subtotal * state.appliedCoupon.discount_percent) / 100).toFixed(2)
          );
        }
      }
      renderCart();
      updateCartBadge();
    } catch (_) {
      // ignore
    }
  }

  async function loadFavorites() {
    if (!isApprovedUser()) return;
    try {
      const { ids } = await API.request('/api/favorites');
      state.favoriteIds = new Set(ids);
      renderProducts();
    } catch (_) {
      // ignore
    }
  }

  // ==========================================
  // ARAYÜZ RENDER
  // ==========================================
  function renderAuthUI() {
    const rolePill = document.getElementById('role-pill');
    const navActions = document.getElementById('nav-actions');
    const banner = document.getElementById('status-banner');
    const bannerContent = document.getElementById('status-banner-content');
    const heroAuthBtn = document.getElementById('hero-auth-btn');

    if (!state.user) {
      rolePill.className = 'role-pill guest';
      rolePill.textContent = 'Misafir (Yetkisiz — Yalnızca Gezinme)';
      heroAuthBtn.textContent = 'Giriş Yap / Demo Hesaplar';

      navActions.innerHTML = `
        <button type="button" class="btn btn-outline btn-sm" id="nav-login-btn">Giriş Yap</button>
        <button type="button" class="btn btn-primary btn-sm" id="nav-register-btn">Kayıt Ol</button>
      `;
      document.getElementById('nav-login-btn').addEventListener('click', () => {
        switchAuthTab('login');
        openModal('auth-modal');
      });
      document.getElementById('nav-register-btn').addEventListener('click', () => {
        switchAuthTab('register');
        openModal('auth-modal');
      });

      banner.style.display = 'block';
      banner.className = 'status-banner guest-mode';
      bannerContent.innerHTML = `
        <span><strong>Misafir Modu:</strong> Ürünleri ve detayları özgürce inceleyebilirsiniz. Sepete ekleme ve satın alma işlemleri için onaylı hesapla giriş yapmalısınız.</span>
        <button type="button" class="btn btn-primary btn-sm" id="banner-login-btn">Giriş Yap / Demo Seç</button>
      `;
      document.getElementById('banner-login-btn').addEventListener('click', () => openModal('auth-modal'));
      return;
    }

    if (state.user.status === 'pending') {
      rolePill.className = 'role-pill pending';
      rolePill.textContent = `Onay Bekliyor — ${state.user.full_name}`;
      heroAuthBtn.textContent = 'Hesap Durumum';

      navActions.innerHTML = `
        <button type="button" class="btn btn-outline btn-sm" id="nav-account-btn">${API.escapeHtml(state.user.full_name)}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="nav-logout-btn">Çıkış</button>
      `;
      document.getElementById('nav-account-btn').addEventListener('click', () => openAccountModal('profile'));
      document.getElementById('nav-logout-btn').addEventListener('click', logout);

      banner.style.display = 'block';
      banner.className = 'status-banner';
      bannerContent.innerHTML = `
        <span><strong>Yönetici Onayı Bekleniyor:</strong> Merhaba ${API.escapeHtml(state.user.full_name)}, hesabınız yönetici tarafından onaylanana kadar yalnızca sitede gezinebilirsiniz.</span>
        <button type="button" class="btn btn-outline btn-sm" id="banner-refresh-btn">Durumu Yenile</button>
      `;
      document.getElementById('banner-refresh-btn').addEventListener('click', async () => {
        await restoreSession();
        if (isApprovedUser()) {
          await Promise.all([loadCart(), loadFavorites()]);
          API.showToast('Hesabınız onaylandı! Artık alışveriş yapabilirsiniz.', 'success');
        } else {
          API.showToast('Hesabınız hâlâ yönetici onayı bekliyor.', 'warning');
        }
        renderAuthUI();
        renderProducts();
      });
      return;
    }

    // Onaylı Müşteri veya Admin
    banner.style.display = 'none';
    const isAdmin = state.user.role === 'admin';
    rolePill.className = `role-pill ${isAdmin ? 'admin' : 'customer'}`;
    rolePill.textContent = isAdmin
      ? `Yönetici (Admin) — ${state.user.full_name}`
      : `Onaylı Üye — ${state.user.full_name}`;
    heroAuthBtn.textContent = isAdmin ? 'Siparişlerim & Hesabım' : 'Siparişlerim';

    navActions.innerHTML = `
      ${isAdmin ? `<a href="/admin" class="btn btn-accent btn-sm">Yönetici Paneli</a>` : ''}
      <button type="button" class="btn btn-outline btn-sm" id="nav-account-btn">${API.escapeHtml(state.user.full_name.split(' ')[0])}</button>
      <button type="button" class="btn btn-primary btn-sm cart-btn" id="nav-cart-btn">
        Sepetim
        <span class="cart-badge" id="cart-badge">${state.cart.summary.itemCount || 0}</span>
      </button>
      <button type="button" class="btn btn-ghost btn-sm" id="nav-logout-btn">Çıkış</button>
    `;
    document.getElementById('nav-account-btn').addEventListener('click', () => openAccountModal('orders'));
    document.getElementById('nav-cart-btn').addEventListener('click', openCartDrawer);
    document.getElementById('nav-logout-btn').addEventListener('click', logout);
  }

  function logout() {
    API.clearSession();
    state.user = null;
    state.appliedCoupon = null;
    state.favoriteIds.clear();
    state.cart = { items: [], summary: { itemCount: 0, subtotal: 0, shippingFee: 0, total: 0, freeShippingThreshold: 1000 } };
    closeCartDrawer();
    renderAuthUI();
    renderProducts();
    API.showToast('Oturum kapatıldı. Misafir moduna geçildi.');
  }

  function renderCategories() {
    const grid = document.getElementById('category-grid');
    const totalCount = state.categories.reduce((s, c) => s + Number(c.product_count || 0), 0);
    document.getElementById('stat-product-count').textContent = `${totalCount} Ürün`;

    const allCard = `
      <button type="button" class="category-card ${state.filters.category === 'all' ? 'active' : ''}" data-cat="all">
        <div>
          <span class="cat-name">Tüm Ürünler</span>
          <span class="cat-count">${totalCount} aktif ürün</span>
        </div>
        <span>→</span>
      </button>
    `;

    const catCards = state.categories.map((c) => `
      <button type="button" class="category-card ${state.filters.category === c.slug ? 'active' : ''}" data-cat="${API.escapeHtml(c.slug)}">
        <div>
          <span class="cat-name">${API.escapeHtml(c.name)}</span>
          <span class="cat-count">${c.product_count} ürün</span>
        </div>
        <span>→</span>
      </button>
    `).join('');

    grid.innerHTML = allCard + catCards;
    grid.querySelectorAll('.category-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.category = btn.dataset.cat;
        const selected = state.categories.find((c) => c.slug === state.filters.category);
        document.getElementById('catalog-heading').textContent = selected ? selected.name : 'Tüm Ürünler';
        renderCategories();
        loadProducts();
      });
    });
  }

  function renderSpotlight() {
    const box = document.getElementById('hero-spotlight');
    const featured = state.products.find((p) => p.is_featured === 1) || state.products[0];
    if (!featured) {
      box.innerHTML = '<div style="padding:32px;text-align:center;color:var(--ink-muted);">Ürün bulunamadı.</div>';
      return;
    }
    const discountPct = featured.old_price && featured.old_price > featured.price
      ? Math.round(((featured.old_price - featured.price) / featured.old_price) * 100)
      : 0;

    box.innerHTML = `
      <div class="spotlight-head">
        <span class="spotlight-badge">Haftanın Öne Çıkanı</span>
        ${discountPct ? `<span class="badge badge-discount">%${discountPct} İndirim</span>` : ''}
      </div>
      <div class="spotlight-img-wrap" style="cursor:pointer;" id="spotlight-open-detail">
        <img src="${API.escapeHtml(featured.image_url)}" alt="${API.escapeHtml(featured.name)}" />
      </div>
      <div>
        <div class="product-cat">${API.escapeHtml(featured.category_name)}</div>
        <h3 style="font-size:18px;font-weight:800;margin-bottom:4px;">${API.escapeHtml(featured.name)}</h3>
        <div class="spotlight-footer">
          <div>
            <span class="price-current">${API.formatTL(featured.price)}</span>
            ${featured.old_price ? `<span class="price-old" style="margin-left:6px;">${API.formatTL(featured.old_price)}</span>` : ''}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="spotlight-detail-btn">İncele</button>
        </div>
      </div>
    `;
    const open = () => openProductDetail(featured.id);
    document.getElementById('spotlight-open-detail').addEventListener('click', open);
    document.getElementById('spotlight-detail-btn').addEventListener('click', open);
  }

  function renderProducts() {
    const grid = document.getElementById('product-grid');
    document.getElementById('result-count').textContent = `${state.products.length} ürün listeleniyor`;

    if (state.products.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3 style="margin-bottom:8px;color:var(--ink);">Aramanızla eşleşen ürün bulunamadı</h3>
          <p>Filtreleri sıfırlayarak tüm aktif ürünleri görüntüleyebilirsiniz.</p>
        </div>
      `;
      return;
    }

    const canShop = isApprovedUser();

    grid.innerHTML = state.products.map((p) => {
      const discountPct = p.old_price && p.old_price > p.price
        ? Math.round(((p.old_price - p.price) / p.old_price) * 100)
        : 0;
      const isFav = state.favoriteIds.has(p.id);
      const outOfStock = p.stock <= 0;
      const lowStock = p.stock > 0 && p.stock <= 10;
      const stars = renderStars(p.avg_rating);

      return `
        <article class="product-card" data-product-id="${p.id}">
          <div class="product-img-box" data-open-detail="${p.id}">
            <img src="${API.escapeHtml(p.image_url)}" alt="${API.escapeHtml(p.name)}" loading="lazy" />
            <div class="product-badges">
              ${discountPct ? `<span class="badge badge-discount">-%${discountPct}</span>` : ''}
              ${outOfStock ? `<span class="badge badge-stock-out">Tükendi</span>` : ''}
              ${lowStock ? `<span class="badge badge-stock-low">Son ${p.stock} adet</span>` : ''}
            </div>
            <button type="button" class="fav-btn ${isFav ? 'active' : ''}" data-fav-id="${p.id}" title="Favorilere ekle">
              ${isFav ? '♥' : '♡'}
            </button>
          </div>
          <div class="product-body">
            <div class="product-cat">${API.escapeHtml(p.category_name)}</div>
            <h3 class="product-title" data-open-detail="${p.id}">${API.escapeHtml(p.name)}</h3>
            <div class="product-rating">
              <span class="stars">${stars}</span>
              <span>${p.avg_rating > 0 ? `${p.avg_rating} (${p.review_count})` : 'Yeni ürün'}</span>
            </div>
            <div class="product-price-row">
              <span class="price-current">${API.formatTL(p.price)}</span>
              ${p.old_price && p.old_price > p.price ? `<span class="price-old">${API.formatTL(p.old_price)}</span>` : ''}
            </div>
            <div class="product-controls">
              <div class="qty-stepper">
                <button type="button" data-qty-dec="${p.id}" ${outOfStock ? 'disabled' : ''}>−</button>
                <input type="number" id="qty-${p.id}" value="1" min="1" max="${Math.max(1, p.stock)}" readonly />
                <button type="button" data-qty-inc="${p.id}" data-max="${p.stock}" ${outOfStock ? 'disabled' : ''}>+</button>
              </div>
              <button type="button" class="btn ${canShop ? 'btn-primary' : 'btn-outline'} add-btn" data-add-cart="${p.id}" ${outOfStock ? 'disabled' : ''}>
                ${outOfStock ? 'Stokta Yok' : canShop ? 'Sepete Ekle' : 'Giriş Gerekli'}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Kart olayları
    grid.querySelectorAll('[data-open-detail]').forEach((el) => {
      el.addEventListener('click', () => openProductDetail(Number(el.dataset.openDetail)));
    });
    grid.querySelectorAll('[data-fav-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(Number(btn.dataset.favId));
      });
    });
    grid.querySelectorAll('[data-qty-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(`qty-${btn.dataset.qtyDec}`);
        input.value = Math.max(1, Number(input.value) - 1);
      });
    });
    grid.querySelectorAll('[data-qty-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(`qty-${btn.dataset.qtyInc}`);
        const max = Number(btn.dataset.max || 99);
        input.value = Math.min(max, Number(input.value) + 1);
      });
    });
    grid.querySelectorAll('[data-add-cart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const productId = Number(btn.dataset.addCart);
        const qty = Number(document.getElementById(`qty-${productId}`)?.value || 1);
        addToCart(productId, qty);
      });
    });
  }

  function renderStars(avg) {
    const full = Math.round(Number(avg || 0));
    if (full <= 0) return '☆☆☆☆☆';
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }

  // ==========================================
  // SEPET VE FAVORİ İŞLEMLERİ (YETKİ KONTROLLÜ)
  // ==========================================
  function guardApprovedAction(actionLabel) {
    if (!state.user) {
      API.showToast(`"${actionLabel}" için giriş yapmalısınız. Yetkisiz ziyaretçiler yalnızca gezinebilir.`, 'warning');
      switchAuthTab('login');
      openModal('auth-modal');
      return false;
    }
    if (state.user.status === 'pending') {
      API.showToast('Hesabınız yönetici onayı beklemektedir. Onaylanana kadar sadece sitede gezinebilirsiniz.', 'warning');
      return false;
    }
    return true;
  }

  async function addToCart(productId, quantity = 1) {
    if (!guardApprovedAction('Sepete Ekleme')) return;
    try {
      const data = await API.request('/api/cart', {
        method: 'POST',
        body: { product_id: productId, quantity }
      });
      state.cart = { items: data.items, summary: data.summary };
      renderCart();
      updateCartBadge();
      API.showToast(data.message, 'success');
      openCartDrawer();
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  async function updateCartQty(productId, quantity) {
    try {
      const data = await API.request(`/api/cart/${productId}`, {
        method: 'PUT',
        body: { quantity }
      });
      state.cart = { items: data.items, summary: data.summary };
      if (state.appliedCoupon && state.cart.summary.subtotal < state.appliedCoupon.min_amount) {
        state.appliedCoupon = null;
      } else if (state.appliedCoupon) {
        state.appliedCoupon.discount = Number(
          ((state.cart.summary.subtotal * state.appliedCoupon.discount_percent) / 100).toFixed(2)
        );
      }
      renderCart();
      updateCartBadge();
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  async function clearCart() {
    if (state.cart.items.length === 0) return;
    try {
      const data = await API.request('/api/cart', { method: 'DELETE' });
      state.cart = { items: data.items, summary: data.summary };
      state.appliedCoupon = null;
      renderCart();
      updateCartBadge();
      API.showToast('Sepet temizlendi.');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  async function applyCoupon() {
    const code = document.getElementById('coupon-input').value.trim();
    const feedback = document.getElementById('coupon-feedback');
    if (!code) return;
    try {
      const res = await API.request('/api/cart/validate-coupon', {
        method: 'POST',
        body: { code }
      });
      state.appliedCoupon = { ...res.coupon, discount: res.discount };
      feedback.style.display = 'block';
      feedback.style.color = 'var(--success)';
      feedback.textContent = `✓ ${res.coupon.code}: ${res.message}`;
      renderCart();
    } catch (err) {
      state.appliedCoupon = null;
      feedback.style.display = 'block';
      feedback.style.color = 'var(--danger)';
      feedback.textContent = err.message;
      renderCart();
    }
  }

  async function toggleFavorite(productId) {
    if (!guardApprovedAction('Favorilere Ekleme')) return;
    try {
      const res = await API.request(`/api/favorites/${productId}`, { method: 'POST' });
      if (res.favorited) state.favoriteIds.add(productId);
      else state.favoriteIds.delete(productId);
      renderProducts();
      API.showToast(res.message, 'success');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  function updateCartBadge() {
    const badge = document.getElementById('cart-badge');
    if (badge) badge.textContent = state.cart.summary.itemCount || 0;
  }

  function renderCart() {
    const list = document.getElementById('cart-items-list');
    const footer = document.getElementById('cart-footer');
    const countEl = document.getElementById('drawer-item-count');
    const items = state.cart.items || [];
    const sum = state.cart.summary || { itemCount: 0, subtotal: 0, shippingFee: 0, total: 0, freeShippingThreshold: 1000 };

    countEl.textContent = `${sum.itemCount} ürün`;

    if (items.length === 0) {
      list.innerHTML = `
        <div style="text-align:center;padding:64px 16px;color:var(--ink-muted);">
          <div style="font-size:38px;margin-bottom:10px;">🛒</div>
          <h4 style="color:var(--ink);margin-bottom:6px;">Sepetiniz şu an boş</h4>
          <p style="font-size:13.5px;">Beğendiğiniz ürünlerin miktarını seçerek sepetinize ekleyebilirsiniz.</p>
        </div>
      `;
      footer.style.display = 'none';
      return;
    }

    footer.style.display = 'block';
    list.innerHTML = items.map((item) => `
      <div class="cart-item">
        <img src="${API.escapeHtml(item.image_url)}" alt="${API.escapeHtml(item.name)}" />
        <div class="cart-item-info">
          <div class="cart-item-title">${API.escapeHtml(item.name)}</div>
          <div class="cart-item-price">${API.formatTL(item.price)}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
            <div class="qty-stepper" style="height:30px;">
              <button type="button" data-cart-dec="${item.product_id}" data-qty="${item.quantity}">−</button>
              <input type="text" value="${item.quantity}" readonly style="width:28px;font-size:12.5px;" />
              <button type="button" data-cart-inc="${item.product_id}" data-qty="${item.quantity}" data-stock="${item.stock}">+</button>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger);padding:4px 8px;" data-cart-del="${item.product_id}">Kaldır</button>
          </div>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('[data-cart-dec]').forEach((b) => {
      b.addEventListener('click', () => updateCartQty(Number(b.dataset.cartDec), Number(b.dataset.qty) - 1));
    });
    list.querySelectorAll('[data-cart-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const next = Number(b.dataset.qty) + 1;
        if (next > Number(b.dataset.stock)) {
          API.showToast(`Stok limiti: en fazla ${b.dataset.stock} adet.`, 'warning');
          return;
        }
        updateCartQty(Number(b.dataset.cartInc), next);
      });
    });
    list.querySelectorAll('[data-cart-del]').forEach((b) => {
      b.addEventListener('click', () => updateCartQty(Number(b.dataset.cartDel), 0));
    });

    // Kargo çubuğu
    const progressEl = document.getElementById('shipping-progress');
    const remaining = Math.max(0, sum.freeShippingThreshold - sum.subtotal);
    const pct = Math.min(100, Math.round((sum.subtotal / sum.freeShippingThreshold) * 100));
    progressEl.innerHTML = remaining > 0
      ? `<span>Ücretsiz kargo için <strong>${API.formatTL(remaining)}</strong> daha ekleyin.</span>
         <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`
      : `<span style="color:var(--success);font-weight:700;">✓ Tebrikler! Ücretsiz kargo kazandınız.</span>
         <div class="progress-track"><div class="progress-fill" style="width:100%"></div></div>`;

    const discount = state.appliedCoupon ? state.appliedCoupon.discount : 0;
    const grandTotal = Math.max(0, sum.subtotal - discount + sum.shippingFee);

    document.getElementById('cart-subtotal').textContent = API.formatTL(sum.subtotal);
    document.getElementById('cart-shipping').textContent = sum.shippingFee === 0 ? 'Ücretsiz' : API.formatTL(sum.shippingFee);
    const discRow = document.getElementById('cart-discount-row');
    if (discount > 0) {
      discRow.style.display = 'flex';
      document.getElementById('cart-discount').textContent = `-${API.formatTL(discount)}`;
    } else {
      discRow.style.display = 'none';
    }
    document.getElementById('cart-total').textContent = API.formatTL(grandTotal);
  }

  // ==========================================
  // ÜRÜN DETAY & YORUMLAR MODALI
  // ==========================================
  async function openProductDetail(productId) {
    try {
      const { product, reviews } = await API.request(`/api/products/${productId}`);
      state.currentDetailProduct = product;
      document.getElementById('product-modal-title').textContent = product.name;

      const specsEntries = Object.entries(product.specs || {});
      const specsHtml = specsEntries.length
        ? `<table class="specs-table">${specsEntries
            .map(([k, v]) => `<tr><td>${API.escapeHtml(k)}</td><td>${API.escapeHtml(v)}</td></tr>`)
            .join('')}</table>`
        : '';

      const canShop = isApprovedUser();
      const outOfStock = product.stock <= 0;

      const reviewsHtml = reviews.length
        ? reviews.map((r) => `
            <div class="review-card">
              <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                <strong>${API.escapeHtml(r.author_name)}</strong>
                <span class="stars">${renderStars(r.rating)}</span>
              </div>
              <p style="font-size:13.5px;color:var(--ink-secondary);">${API.escapeHtml(r.comment)}</p>
              <small style="color:var(--ink-muted);font-size:11.5px;">${API.escapeHtml(r.created_at)}</small>
            </div>
          `).join('')
        : '<p style="color:var(--ink-muted);font-size:13.5px;">Henüz değerlendirme yapılmamış.</p>';

      document.getElementById('product-modal-body').innerHTML = `
        <div class="detail-grid">
          <div class="detail-img">
            <img src="${API.escapeHtml(product.image_url)}" alt="${API.escapeHtml(product.name)}" />
          </div>
          <div>
            <div class="product-cat">${API.escapeHtml(product.category_name)} • SKU: ${API.escapeHtml(product.sku)}</div>
            <h2 style="font-size:23px;font-weight:800;margin-bottom:8px;">${API.escapeHtml(product.name)}</h2>
            <div class="product-rating">
              <span class="stars">${renderStars(product.avg_rating)}</span>
              <span>${product.avg_rating > 0 ? `${product.avg_rating} / 5 (${product.review_count} değerlendirme)` : 'Henüz puanlanmadı'}</span>
            </div>
            <p style="color:var(--ink-secondary);font-size:14.5px;margin-bottom:14px;">${API.escapeHtml(product.description)}</p>
            <div class="product-price-row" style="margin-bottom:14px;">
              <span class="price-current" style="font-size:26px;">${API.formatTL(product.price)}</span>
              ${product.old_price && product.old_price > product.price ? `<span class="price-old" style="font-size:15px;">${API.formatTL(product.old_price)}</span>` : ''}
            </div>
            <div style="font-size:13px;font-weight:600;margin-bottom:14px;color:${outOfStock ? 'var(--danger)' : 'var(--success)'};">
              ${outOfStock ? '● Stok Tükendi' : `● Stokta mevcut (${product.stock} adet)`}
            </div>
            <div class="product-controls" style="margin-bottom:16px;">
              <div class="qty-stepper">
                <button type="button" id="detail-qty-dec" ${outOfStock ? 'disabled' : ''}>−</button>
                <input type="number" id="detail-qty" value="1" min="1" max="${Math.max(1, product.stock)}" readonly />
                <button type="button" id="detail-qty-inc" ${outOfStock ? 'disabled' : ''}>+</button>
              </div>
              <button type="button" class="btn btn-accent add-btn" id="detail-add-cart" ${outOfStock ? 'disabled' : ''}>
                ${outOfStock ? 'Stokta Yok' : canShop ? 'Sepete Ekle' : 'Alışveriş İçin Giriş Yap'}
              </button>
            </div>
            ${specsHtml}
          </div>
        </div>

        <div class="reviews-block">
          <h4 style="font-size:16px;font-weight:800;margin-bottom:12px;">Müşteri Değerlendirmeleri (${reviews.length})</h4>
          <div style="margin-bottom:16px;">${reviewsHtml}</div>

          ${canShop ? `
            <form id="review-form" style="background:var(--surface-alt);padding:16px;border-radius:12px;">
              <h5 style="font-size:14px;margin-bottom:10px;">Bu Ürünü Değerlendirin</h5>
              <div class="form-row">
                <div class="form-group">
                  <label>Puanınız</label>
                  <select id="rev-rating" class="form-control">
                    <option value="5">★★★★★ — Mükemmel (5)</option>
                    <option value="4">★★★★☆ — Çok İyi (4)</option>
                    <option value="3">★★★☆☆ — Orta (3)</option>
                    <option value="2">★★☆☆☆ — Geliştirilebilir (2)</option>
                    <option value="1">★☆☆☆☆ — Kötü (1)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>Yorumunuz</label>
                  <input type="text" id="rev-comment" class="form-control" required minlength="3" placeholder="Ürün hakkındaki deneyiminiz..." />
                </div>
              </div>
              <button type="submit" class="btn btn-primary btn-sm">Yorumu Gönder</button>
            </form>
          ` : `<p style="font-size:13px;color:var(--ink-muted);">Yorum yazabilmek için onaylı kullanıcı olarak giriş yapmalısınız.</p>`}
        </div>
      `;

      const qtyInput = document.getElementById('detail-qty');
      document.getElementById('detail-qty-dec').addEventListener('click', () => {
        qtyInput.value = Math.max(1, Number(qtyInput.value) - 1);
      });
      document.getElementById('detail-qty-inc').addEventListener('click', () => {
        qtyInput.value = Math.min(product.stock, Number(qtyInput.value) + 1);
      });
      document.getElementById('detail-add-cart').addEventListener('click', async () => {
        await addToCart(product.id, Number(qtyInput.value));
        closeModal('product-modal');
      });

      const reviewForm = document.getElementById('review-form');
      if (reviewForm) {
        reviewForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await API.request(`/api/products/${product.id}/reviews`, {
              method: 'POST',
              body: {
                rating: Number(document.getElementById('rev-rating').value),
                comment: document.getElementById('rev-comment').value.trim()
              }
            });
            API.showToast('Değerlendirmeniz kaydedildi!', 'success');
            await loadProducts();
            await openProductDetail(product.id);
          } catch (err) {
            API.showToast(err.message, 'error');
          }
        });
      }

      openModal('product-modal');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  // ==========================================
  // SATIN ALMA (CHECKOUT)
  // ==========================================
  function openCheckoutModal() {
    if (!guardApprovedAction('Satın Alma')) return;
    if (!state.cart.items.length) return;

    closeCartDrawer();
    document.getElementById('chk-address').value = state.user.address || '';
    const sum = state.cart.summary;
    const discount = state.appliedCoupon ? state.appliedCoupon.discount : 0;
    const total = Math.max(0, sum.subtotal - discount + sum.shippingFee);

    document.getElementById('checkout-summary-box').innerHTML = `
      <div class="summary-row"><span>Ürün Adedi</span><strong>${sum.itemCount} adet</strong></div>
      <div class="summary-row"><span>Ara Toplam</span><span>${API.formatTL(sum.subtotal)}</span></div>
      ${discount > 0 ? `<div class="summary-row" style="color:var(--success);"><span>Kupon (${state.appliedCoupon.code})</span><span>-${API.formatTL(discount)}</span></div>` : ''}
      <div class="summary-row"><span>Kargo</span><span>${sum.shippingFee === 0 ? 'Ücretsiz' : API.formatTL(sum.shippingFee)}</span></div>
      <div class="summary-row total"><span>Ödenecek Tutar</span><span>${API.formatTL(total)}</span></div>
    `;
    openModal('checkout-modal');
  }

  async function handleCheckout(e) {
    e.preventDefault();
    const btn = document.getElementById('confirm-order-btn');
    btn.disabled = true;
    btn.textContent = 'Sipariş İşleniyor...';
    try {
      const body = {
        shipping_address: document.getElementById('chk-address').value.trim(),
        payment_method: document.getElementById('chk-payment').value,
        coupon_code: state.appliedCoupon ? state.appliedCoupon.code : '',
        note: document.getElementById('chk-note').value.trim()
      };
      const res = await API.request('/api/orders', { method: 'POST', body });
      state.appliedCoupon = null;
      document.getElementById('coupon-input').value = '';
      document.getElementById('coupon-feedback').style.display = 'none';
      closeModal('checkout-modal');
      API.showToast(res.message, 'success');
      await Promise.all([loadCart(), loadProducts()]);
      openAccountModal('orders');
    } catch (err) {
      API.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Siparişi Onayla ve Satın Al';
    }
  }

  // ==========================================
  // HESABIM MODALI (SİPARİŞLER / FAVORİLER / PROFİL)
  // ==========================================
  function openAccountModal(defaultTab = 'orders') {
    document.querySelectorAll('[data-acc-tab]').forEach((t) => {
      t.classList.toggle('active', t.dataset.accTab === defaultTab);
    });
    openModal('account-modal');
    renderAccountTab(defaultTab);
  }

  async function renderAccountTab(tab) {
    const container = document.getElementById('account-tab-content');
    container.innerHTML = '<p style="color:var(--ink-muted);padding:20px 0;">Yükleniyor...</p>';

    if (tab === 'orders') {
      if (!isApprovedUser()) {
        container.innerHTML = '<p style="color:var(--warning);padding:16px 0;">Sipariş oluşturmak ve görüntülemek için hesabınızın yönetici tarafından onaylanması gerekmektedir.</p>';
        return;
      }
      try {
        const { orders } = await API.request('/api/orders/my');
        if (!orders.length) {
          container.innerHTML = '<p style="color:var(--ink-muted);padding:24px 0;">Henüz bir siparişiniz bulunmuyor.</p>';
          return;
        }
        container.innerHTML = orders.map((o) => `
          <div class="order-card">
            <div class="order-head">
              <div>
                <strong>${API.escapeHtml(o.order_number)}</strong>
                <span style="color:var(--ink-muted);font-size:12.5px;margin-left:8px;">${API.escapeHtml(o.created_at)}</span>
              </div>
              <span class="status-badge status-${API.escapeHtml(o.status.split(' ')[0])}">${API.escapeHtml(o.status)}</span>
            </div>
            ${o.items.map((it) => `
              <div style="display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:5px;">
                <span>${API.escapeHtml(it.product_name)} × ${it.quantity}</span>
                <strong>${API.formatTL(it.line_total)}</strong>
              </div>
            `).join('')}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);font-size:13px;">
              <span style="color:var(--ink-muted);">${API.escapeHtml(o.payment_method)} • ${API.escapeHtml(o.shipping_address)}</span>
              <strong style="font-size:16px;">${API.formatTL(o.total_amount)}</strong>
            </div>
          </div>
        `).join('');
      } catch (err) {
        container.innerHTML = `<p style="color:var(--danger);">${API.escapeHtml(err.message)}</p>`;
      }
      return;
    }

    if (tab === 'favorites') {
      if (!isApprovedUser()) {
        container.innerHTML = '<p style="color:var(--warning);padding:16px 0;">Favoriler özelliği onaylı üyeler içindir.</p>';
        return;
      }
      try {
        const { favorites } = await API.request('/api/favorites');
        if (!favorites.length) {
          container.innerHTML = '<p style="color:var(--ink-muted);padding:24px 0;">Favori ürününüz bulunmuyor.</p>';
          return;
        }
        container.innerHTML = `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px;">
          ${favorites.map((p) => `
            <div style="display:flex;gap:12px;border:1px solid var(--border);border-radius:12px;padding:12px;align-items:center;">
              <img src="${API.escapeHtml(p.image_url)}" style="width:64px;height:64px;border-radius:8px;object-fit:cover;" />
              <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:14px;">${API.escapeHtml(p.name)}</div>
                <div style="color:var(--accent);font-weight:700;font-size:14px;margin:4px 0;">${API.formatTL(p.price)}</div>
                <button type="button" class="btn btn-primary btn-sm" data-fav-add="${p.id}">Sepete Ekle</button>
              </div>
            </div>
          `).join('')}
        </div>`;
        container.querySelectorAll('[data-fav-add]').forEach((b) => {
          b.addEventListener('click', () => {
            closeModal('account-modal');
            addToCart(Number(b.dataset.favAdd), 1);
          });
        });
      } catch (err) {
        container.innerHTML = `<p style="color:var(--danger);">${API.escapeHtml(err.message)}</p>`;
      }
      return;
    }

    // Profil sekmesi
    const u = state.user;
    const statusText = u.status === 'approved' ? 'Onaylı' : u.status === 'pending' ? 'Yönetici Onayı Bekliyor' : 'Askıda';
    container.innerHTML = `
      <form id="profile-form">
        <div class="form-row">
          <div class="form-group">
            <label>Ad Soyad</label>
            <input type="text" id="prof-name" class="form-control" value="${API.escapeHtml(u.full_name)}" required />
          </div>
          <div class="form-group">
            <label>E-posta (Değiştirilemez)</label>
            <input type="email" class="form-control" value="${API.escapeHtml(u.email)}" disabled />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Telefon</label>
            <input type="text" id="prof-phone" class="form-control" value="${API.escapeHtml(u.phone || '')}" />
          </div>
          <div class="form-group">
            <label>Hesap Rolü &amp; Durumu</label>
            <input type="text" class="form-control" value="${u.role === 'admin' ? 'Yönetici (Admin)' : 'Müşteri'} • ${statusText}" disabled />
          </div>
        </div>
        <div class="form-group">
          <label>Teslimat Adresi</label>
          <textarea id="prof-address" class="form-control" rows="2">${API.escapeHtml(u.address || '')}</textarea>
        </div>
        <div class="form-group">
          <label>Yeni Şifre (Değiştirmek istemiyorsanız boş bırakın)</label>
          <input type="password" id="prof-password" class="form-control" minlength="6" placeholder="En az 6 karakter" />
        </div>
        <button type="submit" class="btn btn-primary">Profili Güncelle</button>
      </form>
    `;

    document.getElementById('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await API.request('/api/auth/profile', {
          method: 'PUT',
          body: {
            full_name: document.getElementById('prof-name').value.trim(),
            phone: document.getElementById('prof-phone').value.trim(),
            address: document.getElementById('prof-address').value.trim(),
            new_password: document.getElementById('prof-password').value
          }
        });
        state.user = res.user;
        API.setSession(API.getToken(), res.user);
        renderAuthUI();
        API.showToast(res.message, 'success');
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });
  }

  // ==========================================
  // MODAL / DRAWER YARDIMCILARI
  // ==========================================
  function openModal(id) {
    document.getElementById(id).classList.add('open');
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove('open');
  }
  function openCartDrawer() {
    document.getElementById('cart-backdrop').classList.add('open');
    document.getElementById('cart-drawer').classList.add('open');
  }
  function closeCartDrawer() {
    document.getElementById('cart-backdrop').classList.remove('open');
    document.getElementById('cart-drawer').classList.remove('open');
  }
  function switchAuthTab(tab) {
    document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b.dataset.authTab === tab));
    document.getElementById('login-form').style.display = tab === 'login' ? 'block' : 'none';
    document.getElementById('register-form').style.display = tab === 'register' ? 'block' : 'none';
    document.getElementById('auth-modal-title').textContent = tab === 'login' ? 'Hesabınıza Giriş Yapın' : 'Yeni Üyelik Oluştur';
  }
})();
