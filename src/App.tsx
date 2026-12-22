/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  AppRoute,
  CartItem,
  CustomerOrder,
  Department,
  LegalPage,
  OrderStatus,
  Product,
  PublicOrderProof,
  PublicStoreConfig,
} from './types/domain';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_PUBLIC_CONFIG,
} from './data/seedData';
import { CHECKOUT_UNAVAILABLE_MESSAGE } from './utils/readiness';
import {
  isProductVisibleOnStorefront,
  isSafeUrl,
} from './utils/commerce';
import { auth } from './services/firebase';
import { loadPublicStorefront } from './services/storeRepository';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { ShopPage } from './components/ShopPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import { OrderConfirmationPage } from './components/OrderConfirmationPage';
import { TrackOrderPage } from './components/TrackOrderPage';
import { LegalPageView } from './components/LegalPageView';
import { UnsubscribePage } from './components/UnsubscribePage';
import { AdminDashboard } from './components/admin/AdminDashboard';

const CART_STORAGE_KEY = 'xl_media_basket_v1';

function parseHashRoute(): AppRoute {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart || '');

  if (segments.length === 0) return { page: 'home' };
  if (segments[0] === 'shop') {
    return {
      page: 'shop',
      departmentSlug: segments[1],
      filter: params.get('filter') || undefined,
      search: params.get('q') || undefined,
    };
  }
  if (segments[0] === 'product' && segments[1]) {
    return { page: 'product', slug: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === 'checkout') return { page: 'checkout' };
  if (segments[0] === 'order' && segments[1]) {
    return { page: 'order-confirmation', orderNumber: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === 'track') {
    return { page: 'track', orderNumber: params.get('order') || undefined };
  }
  if (segments[0] === 'policy' && segments[1]) {
    return { page: 'legal', pageId: decodeURIComponent(segments[1]) };
  }
  if (segments[0] === 'unsubscribe') {
    return { page: 'unsubscribe', token: params.get('token') || undefined };
  }
  if (segments[0] === 'admin') {
    return { page: 'admin', tab: segments[1] };
  }
  return { page: 'home' };
}

function routeToHash(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'shop': {
      const base = route.departmentSlug ? `#/shop/${encodeURIComponent(route.departmentSlug)}` : '#/shop';
      const qs = new URLSearchParams();
      if (route.filter) qs.set('filter', route.filter);
      if (route.search) qs.set('q', route.search);
      const str = qs.toString();
      return str ? `${base}?${str}` : base;
    }
    case 'product':
      return `#/product/${encodeURIComponent(route.slug)}`;
    case 'checkout':
      return '#/checkout';
    case 'order-confirmation':
      return `#/order/${encodeURIComponent(route.orderNumber)}`;
    case 'track':
      return route.orderNumber ? `#/track?order=${encodeURIComponent(route.orderNumber)}` : '#/track';
    case 'legal':
      return `#/policy/${encodeURIComponent(route.pageId)}`;
    case 'unsubscribe':
      return route.token
        ? `#/unsubscribe?token=${encodeURIComponent(route.token)}`
        : '#/unsubscribe';
    case 'admin':
      return route.tab ? `#/admin/${encodeURIComponent(route.tab)}` : '#/admin';
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());
  const [departments, setDepartments] = useState<Department[]>(DEFAULT_DEPARTMENTS);
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [publicConfig, setPublicConfig] = useState<PublicStoreConfig>(DEFAULT_PUBLIC_CONFIG);
  const [legalPages, setLegalPages] = useState<LegalPage[]>(DEFAULT_LEGAL_PAGES);
  const [checkoutReadiness, setCheckoutReadiness] = useState<{
    ready: boolean;
    message: string;
  }>({ ready: false, message: CHECKOUT_UNAVAILABLE_MESSAGE });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = window.localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as CartItem[];
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [cartOpen, setCartOpen] = useState(false);

  // Recent order confirmation kept strictly in React memory for the current session
  const [recentOrder, setRecentOrder] = useState<{
    order: CustomerOrder;
  } | null>(null);

  // Auth states (Admin Bearer token kept strictly in React memory — NEVER localStorage!)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminActor, setAdminActor] = useState<string | null>(null);

  const refreshPublicStore = useCallback(async () => {
    const data = await loadPublicStorefront();
    setDepartments(data.departments);
    setProducts(data.products);
    setPublicConfig(data.publicConfig);
    setLegalPages(data.legalPages);
    setCheckoutReadiness(data.checkoutReadiness);
  }, []);

  useEffect(() => {
    void refreshPublicStore();
  }, [refreshPublicStore]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota error
    }
  }, [cart]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    // Administrator authorisation is decided by the API, never by the browser.
    // Here we only track the signed-in Firebase user.
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAdminToken(null);
        setAdminActor(null);
      }
    });
    return unsubscribe;
  }, []);

  // SEO-friendly dynamic document title
  useEffect(() => {
    const base = `${publicConfig.storeName} Store`;
    if (route.page === 'product') {
      const prod = products.find(
        (p) => p.slug === route.slug && isProductVisibleOnStorefront(p),
      );
      document.title = prod ? `${prod.name} — ${base}` : base;
    } else if (route.page === 'shop') {
      const dept = departments.find((d) => d.slug === route.departmentSlug);
      document.title = dept ? `${dept.name} — ${base}` : `Collections — ${base}`;
    } else if (route.page === 'checkout') {
      document.title = `Guest Checkout — ${base}`;
    } else if (route.page === 'track') {
      document.title = `Track Your Order — ${base}`;
    } else if (route.page === 'admin') {
      document.title = `Administrator — ${base}`;
    } else if (route.page === 'legal') {
      const lp = legalPages.find((p) => p.id === route.pageId);
      document.title = lp ? `${lp.title} — ${base}` : base;
    } else {
      document.title = `${base} — Personalised Gifts & Curated Linen`;
    }
  }, [route, products, departments, legalPages, publicConfig.storeName]);

  // Apply the owner-configured browser favicon from Store Settings.
  useEffect(() => {
    const favicon = publicConfig.faviconUrl?.trim();
    let link = document.head.querySelector<HTMLLinkElement>('link[data-xl-favicon="true"]');
    if (favicon && isSafeUrl(favicon)) {
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        link.dataset.xlFavicon = 'true';
        document.head.appendChild(link);
      }
      link.href = favicon;
    } else if (link) {
      link.remove();
    }
  }, [publicConfig.faviconUrl]);

  const navigate = useCallback((next: AppRoute) => {
    const hash = routeToHash(next);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleAddToCart = (item: CartItem) => {
    setCart((prev) => {
      // Merge only if identical product, colour, size, and personalisation payload
      const sig = JSON.stringify({
        p: item.productId,
        c: item.selectedColour ?? '',
        s: item.selectedSize ?? '',
        k: item.personalisation,
      });
      const existingIdx = prev.findIndex(
        (ci) =>
          JSON.stringify({
            p: ci.productId,
            c: ci.selectedColour ?? '',
            s: ci.selectedSize ?? '',
            k: ci.personalisation,
          }) === sig,
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: Math.min(200, next[existingIdx].quantity + item.quantity),
        };
        return next;
      }
      return [...prev, item];
    });
    setCartOpen(true);
  };

  const handleUpdateQty = (cartItemId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((c) => c.cartItemId !== cartItemId));
      return;
    }
    setCart((prev) =>
      prev.map((c) =>
        c.cartItemId === cartItemId ? { ...c, quantity: Math.min(200, quantity) } : c,
      ),
    );
  };

  const handleUpdatePersonalisation = (
    cartItemId: string,
    personalisation: Record<string, string>,
  ) => {
    setCart((prev) =>
      prev.map((c) => (c.cartItemId === cartItemId ? { ...c, personalisation } : c)),
    );
  };

  const handleRemoveItem = (cartItemId: string) => {
    setCart((prev) => prev.filter((c) => c.cartItemId !== cartItemId));
  };

  const handleOrderCreated = (order: CustomerOrder) => {
    setRecentOrder({ order });
    setCart([]);
    navigate({ page: 'order-confirmation', orderNumber: order.orderNumber });
  };

  const handleProofStatusUpdate = (status: OrderStatus, proof?: PublicOrderProof) => {
    setRecentOrder((prev) =>
      prev
        ? {
            ...prev,
            order: {
              ...prev.order,
              status,
              proofs: proof ? [...(prev.order.proofs ?? []), proof] : prev.order.proofs,
            },
          }
        : prev,
    );
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  if (route.page === 'admin') {
    return (
      <ErrorBoundary>
        <AdminDashboard
          firebaseUser={firebaseUser}
          adminToken={adminToken}
          adminActor={adminActor}
          onSetAdminSession={(t, a) => {
            setAdminToken(t);
            setAdminActor(a);
          }}
          onRefreshPublicStore={refreshPublicStore}
          onBackToStore={() => navigate({ page: 'home' })}
        />
      </ErrorBoundary>
    );
  }

  const activeProduct =
    route.page === 'product'
      ? products.find((p) => p.slug === route.slug && isProductVisibleOnStorefront(p))
      : undefined;

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-[#17233C]">
        <Header
          config={publicConfig}
          departments={departments}
          cartCount={totalCartCount}
          currentRoute={route}
          onNavigate={navigate}
          onOpenCart={() => setCartOpen(true)}
        />

        <div className="flex-1">
          {route.page === 'home' && (
            <HomePage
              config={publicConfig}
              departments={departments}
              products={products}
              onNavigate={navigate}
            />
          )}

          {route.page === 'shop' && (
            <ShopPage
              key={`${route.departmentSlug ?? 'all'}-${route.filter ?? 'none'}`}
              config={publicConfig}
              departments={departments}
              products={products}
              departmentSlug={route.departmentSlug}
              initialFilter={route.filter}
              initialSearch={route.search}
              onNavigate={navigate}
            />
          )}

          {route.page === 'product' &&
            (activeProduct ? (
              <ProductDetailPage
                product={activeProduct}
                department={departments.find((d) => d.id === activeProduct.departmentId)}
                relatedProducts={products.filter(
                  (p) =>
                    p.id !== activeProduct.id &&
                    isProductVisibleOnStorefront(p) &&
                    (p.departmentId === activeProduct.departmentId || p.featured),
                )}
                departments={departments}
                config={publicConfig}
                onAddToCart={handleAddToCart}
                onNavigate={navigate}
              />
            ) : (
              <main className="max-w-[960px] mx-auto px-4 sm:px-8 py-20 text-center">
                <h1 className="font-display text-[28px] font-semibold text-[#17233C] mb-3">
                  Product not found
                </h1>
                <p className="text-[15px] text-slate-600 mb-6">
                  This item may have been archived or moved.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'shop' })}
                  className="px-6 py-3 bg-[#17233C] text-white text-[14px] font-medium cursor-pointer"
                >
                  Browse All Collections
                </button>
              </main>
            ))}

          {route.page === 'checkout' && (
            <CheckoutPage
              items={cart}
              products={products}
              config={publicConfig}
              checkoutReadiness={checkoutReadiness}
              onUpdateQuantity={handleUpdateQty}
              onRemoveItem={handleRemoveItem}
              onOrderCreated={handleOrderCreated}
              onNavigate={navigate}
            />
          )}

          {route.page === 'order-confirmation' &&
            (recentOrder && recentOrder.order.orderNumber === route.orderNumber ? (
              <OrderConfirmationPage
                order={recentOrder.order}
                products={products}
                config={publicConfig}
                onStatusUpdated={handleProofStatusUpdate}
                onNavigate={navigate}
              />
            ) : (
              <TrackOrderPage
                initialOrderNumber={route.orderNumber}
                products={products}
                config={publicConfig}
              />
            ))}

          {route.page === 'track' && (
            <TrackOrderPage
              initialOrderNumber={route.orderNumber}
              products={products}
              config={publicConfig}
            />
          )}

          {route.page === 'unsubscribe' && (
            <UnsubscribePage token={route.token} onNavigate={navigate} />
          )}

          {route.page === 'legal' && (
            <LegalPageView
              pages={legalPages}
              activePageId={route.pageId}
              config={publicConfig}
              onNavigate={navigate}
            />
          )}
        </div>

        <Footer
          config={publicConfig}
          departments={departments}
          legalPages={legalPages}
          onNavigate={navigate}
        />

        <CartDrawer
          open={cartOpen}
          items={cart}
          products={products}
          config={publicConfig}
          onClose={() => setCartOpen(false)}
          onUpdateQuantity={handleUpdateQty}
          onUpdatePersonalisation={handleUpdatePersonalisation}
          onRemoveItem={handleRemoveItem}
          onNavigate={navigate}
        />
      </div>
    </ErrorBoundary>
  );
}
