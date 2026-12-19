import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Headphones,
  Layers,
  Menu,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  UserRound,
  Watch,
  X,
} from 'lucide-react';

import type { Product } from './data/products';
import { getProducts } from './services/api';
import { useAuth } from './context/AuthContext';
import { useCart } from './context/CartContext';
import ProductCard from './components/ProductCard';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './auth/Login';
import Register from './auth/Register';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import OrderSuccess from './pages/OrderSuccess';
import OrderHistory from './pages/OrderHistory';
import InfoPage from './pages/InfoPage';
import ProductDetails from './pages/ProductDetails';
import NotFound from './pages/NotFound';
import Admin from './pages/Admin';
import AdminProducts from './pages/AdminProducts';
import AdminOrders from './pages/AdminOrders';
import AdminCustomers from './pages/AdminCustomers';
import Unauthorized from './pages/Unauthorized';
import './App.css';

const BASE_CATEGORIES = ['Electronics', 'Fashion', 'Accessories', 'Lifestyle'];

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'rating-desc' | 'name-asc';
type PriceFilter = 'all' | 'under-1500' | '1500-2500' | 'above-2500';

function getCategoryIcon(category: string) {
  switch (category.toLowerCase()) {
    case 'electronics':
      return <Headphones size={20} />;
    case 'fashion':
      return <Tag size={20} />;
    case 'accessories':
      return <Watch size={20} />;
    default:
      return <Layers size={20} />;
  }
}

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      const timer = window.setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    return undefined;
  }, [pathname, hash]);

  return null;
}

function App() {
  const { user, logout } = useAuth();
  const { cartCount, addToCart, feedback, clearFeedback } = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [openMenuRouteKey, setOpenMenuRouteKey] = useState<string | null>(null);

  const currentRouteKey = `${location.pathname}${location.hash}`;
  const mobileMenuOpen = openMenuRouteKey === currentRouteKey;
  const setMobileMenuOpen = useCallback(
    (open: boolean) => {
      setOpenMenuRouteKey(open ? currentRouteKey : null);
    },
    [currentRouteKey]
  );

  const isAdminRoute = location.pathname.startsWith('/admin');

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const databaseProducts = await getProducts();
      setProducts(databaseProducts);
    } catch (err) {
      console.error('Product loading error:', err);
      setError('Unable to load products right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getProducts()
      .then((databaseProducts) => {
        if (!cancelled) {
          setProducts(databaseProducts);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('Product loading error:', err);
          setError('Unable to load products right now. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const categories = useMemo(() => {
    const dynamic = products.map((product) => product.category).filter(Boolean);
    return ['All', ...Array.from(new Set([...BASE_CATEGORIES, ...dynamic]))];
  }, [products]);

  const categoryCards = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }
    const populated = categories
      .filter((category) => category !== 'All')
      .map((name) => ({
        name,
        count: counts.get(name) ?? 0,
      }))
      .filter((card) => card.count > 0);
    return populated;
  }, [categories, products]);

  const featuredProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 4);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'All' || product.category === selectedCategory;

      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query);

      let matchesPrice = true;
      if (priceFilter === 'under-1500') {
        matchesPrice = product.price < 1500;
      } else if (priceFilter === '1500-2500') {
        matchesPrice = product.price >= 1500 && product.price <= 2500;
      } else if (priceFilter === 'above-2500') {
        matchesPrice = product.price > 2500;
      }

      return matchesCategory && matchesSearch && matchesPrice;
    });

    if (sortBy === 'price-asc') {
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    if (sortBy === 'rating-desc') {
      return [...filtered].sort((a, b) => b.rating - a.rating);
    }
    if (sortBy === 'name-asc') {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }
    return filtered;
  }, [products, selectedCategory, searchQuery, priceFilter, sortBy]);

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    searchQuery.trim() !== '' ||
    priceFilter !== 'all' ||
    sortBy !== 'featured';

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setPriceFilter('all');
    setSortBy('featured');
  };

  const handleJumpToSearch = () => {
    if (location.pathname !== '/') {
      navigate('/#products');
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 250);
      return;
    }
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 300);
  };

  const handleSelectCategoryCard = (category: string) => {
    setSelectedCategory(category);
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate('/');
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuRouteKey(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="app">
      <ScrollManager />
      {!isAdminRoute && (
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      )}

      {!isAdminRoute && (
        <>
          <div className="announcement">
            <Sparkles size={14} />
            <span>EDUCATIONAL E-COMMERCE DEMO · RAZORPAY TEST MODE</span>
            <Link to="/#products" className="announcement-link">
              Explore catalogue →
            </Link>
          </div>

          <header className="navbar">
            <Link to="/" className="logo">
              NOVA<span>CART.</span>
            </Link>

            <nav className="nav-links" aria-label="Primary navigation">
              <Link
                to="/"
                className={location.pathname === '/' && !location.hash ? 'active' : ''}
              >
                Home
              </Link>
              <Link
                to="/#products"
                className={location.hash === '#products' ? 'active' : ''}
              >
                Shop
              </Link>
              <Link
                to="/#categories"
                className={location.hash === '#categories' ? 'active' : ''}
              >
                Categories
              </Link>
              <Link
                to="/about"
                className={location.pathname === '/about' ? 'active' : ''}
              >
                About
              </Link>
            </nav>

            <div className="nav-actions">
              <button
                type="button"
                className="icon-button"
                aria-label="Jump to product search"
                onClick={handleJumpToSearch}
              >
                <Search size={19} />
              </button>

              {user ? (
                <div className="account-area desktop-only">
                  <Link to="/orders" className="orders-nav-link">
                    My Orders
                  </Link>
                  {user.role === 'ADMIN' && (
                    <Link to="/admin" className="orders-nav-link admin-pill-link">
                      Admin
                    </Link>
                  )}
                  <span className="account-name" title={user.email}>
                    {user.name.split(' ')[0]}
                  </span>
                  <button
                    type="button"
                    className="logout-button"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="icon-button desktop-only"
                  aria-label="Sign in"
                  title="Sign in"
                >
                  <UserRound size={19} />
                </Link>
              )}

              <Link to="/cart" className="cart-button" aria-label="Shopping cart">
                <ShoppingBag size={18} />
                <span className="cart-label">Cart</span>
                <span className="cart-count">{cartCount}</span>
              </Link>

              <button
                type="button"
                className="mobile-menu"
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                {mobileMenuOpen ? <X size={23} /> : <Menu size={23} />}
              </button>
            </div>
          </header>

          {mobileMenuOpen && (
            <div className="mobile-nav-drawer" role="dialog" aria-label="Mobile menu">
              <Link to="/" onClick={() => setMobileMenuOpen(false)}>
                Home
              </Link>
              <Link to="/#products" onClick={() => setMobileMenuOpen(false)}>
                Shop Catalogue
              </Link>
              <Link to="/#categories" onClick={() => setMobileMenuOpen(false)}>
                Categories
              </Link>
              <Link to="/about" onClick={() => setMobileMenuOpen(false)}>
                About NovaCart
              </Link>
              <Link to="/contact" onClick={() => setMobileMenuOpen(false)}>
                Contact Us
              </Link>

              <div className="mobile-nav-divider" />

              {user ? (
                <>
                  <div className="mobile-nav-user">
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </div>
                  <Link to="/orders" onClick={() => setMobileMenuOpen(false)}>
                    My Account &amp; Orders
                  </Link>
                  {user.role === 'ADMIN' && (
                    <Link to="/admin" onClick={() => setMobileMenuOpen(false)}>
                      Admin Dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    className="mobile-logout-button"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </>
              ) : (
                <div className="mobile-auth-actions">
                  <Link
                    to="/login"
                    className="primary-button"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="secondary-button"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Create account
                  </Link>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {feedback && (
        <div
          className={`toast-banner ${feedback.type}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          {feedback.type === 'error' ? (
            <AlertTriangle size={16} />
          ) : (
            <CheckCircle2 size={16} />
          )}
          <span>{feedback.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss notification"
            onClick={clearFeedback}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <Routes>
        <Route
          path="/admin"
          element={
            <ProtectedRoute requiredRole="ADMIN">
              <Admin />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/products"
          element={
            <ProtectedRoute requiredRole="ADMIN">
              <AdminProducts />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/orders"
          element={
            <ProtectedRoute requiredRole="ADMIN">
              <AdminOrders />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/customers"
          element={
            <ProtectedRoute requiredRole="ADMIN">
              <AdminCustomers />
            </ProtectedRoute>
          }
        />
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <OrderHistory />
            </ProtectedRoute>
          }
        />
        <Route
          path="/order-success"
          element={
            <ProtectedRoute>
              <OrderSuccess />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout"
          element={
            <ProtectedRoute>
              <Checkout />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/products/:id" element={<ProductDetails />} />
        <Route
          path="/"
          element={
            <main id="main-content">
              <section className="hero">
                <div className="hero-content">
                  <div className="hero-tag">
                    <span className="live-dot"></span>
                    CURATED TECH &amp; LIFESTYLE DEMO
                  </div>

                  <h1>
                    Elevate your
                    <br />
                    everyday<span>.</span>
                  </h1>

                  <p className="hero-description">
                    Explore thoughtfully selected gadgets, wearables, and everyday
                    essentials inside a full-stack e-commerce demonstration powered
                    by React, Express, Prisma, TiDB Cloud, and Razorpay Test Mode.
                  </p>

                  <div className="hero-actions">
                    <a href="#products" className="primary-button">
                      Explore collection
                      <ArrowUpRight size={18} />
                    </a>

                    <Link to="/about" className="secondary-button">
                      About the demo
                    </Link>
                  </div>

                  <div className="hero-stats">
                    <div>
                      <strong>{loading ? '—' : products.length}</strong>
                      <span>Live products</span>
                    </div>

                    <div className="stat-divider"></div>

                    <div>
                      <strong>{categoryCards.filter((c) => c.count > 0).length || 3}</strong>
                      <span>Active categories</span>
                    </div>

                    <div className="stat-divider"></div>

                    <div>
                      <strong>Test Mode</strong>
                      <span>Simulated checkout</span>
                    </div>
                  </div>
                </div>

                <div className="hero-visual">
                  <div className="hero-image"></div>

                  <a href="#products" className="floating-card">
                    <span className="floating-label">CURATED FOR YOU</span>
                    <strong>Discover your next favourite.</strong>
                    <span className="floating-arrow">
                      <ArrowUpRight size={18} />
                    </span>
                  </a>

                  <div className="hero-orbit"></div>
                </div>
              </section>

              <section className="trust-strip" aria-label="Platform highlights">
                <div className="trust-item">
                  <Truck size={20} />
                  <div>
                    <strong>Free demo shipping</strong>
                    <span>Sample fee waived above ₹4,999</span>
                  </div>
                </div>
                <div className="trust-item">
                  <CreditCard size={20} />
                  <div>
                    <strong>Razorpay Test Mode</strong>
                    <span>Safe simulated payment flow</span>
                  </div>
                </div>
                <div className="trust-item">
                  <PackageCheck size={20} />
                  <div>
                    <strong>Real-time inventory</strong>
                    <span>Live stock checks via Prisma</span>
                  </div>
                </div>
                <div className="trust-item">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>Protected accounts</strong>
                    <span>JWT auth &amp; role-based admin</span>
                  </div>
                </div>
              </section>

              {!loading && !error && featuredProducts.length > 0 && (
                <section className="featured-section" aria-label="Featured products">
                  <div className="section-heading">
                    <div>
                      <span className="section-eyebrow">TOP RATED</span>
                      <h2>Trending essentials<span>.</span></h2>
                      <p>Highest-rated demonstration picks from the live catalogue.</p>
                    </div>
                    <a href="#products" className="section-inline-link">
                      View all products <ArrowUpRight size={16} />
                    </a>
                  </div>

                  <div className="products-grid">
                    {featuredProducts.map((product) => (
                      <ProductCard
                        key={`featured-${product.id}`}
                        product={product}
                        onAddToCart={addToCart}
                      />
                    ))}
                  </div>
                </section>
              )}

              <section className="categories-showcase" id="categories">
                <div className="section-heading">
                  <div>
                    <span className="section-eyebrow">SHOP BY CATEGORY</span>
                    <h2>Explore departments<span>.</span></h2>
                    <p>Filter the catalogue quickly by selecting a department.</p>
                  </div>
                </div>

                <div className="category-cards-grid">
                  {categoryCards.map((card) => (
                    <button
                      key={card.name}
                      type="button"
                      className={`category-card ${
                        selectedCategory === card.name ? 'active' : ''
                      }`}
                      onClick={() => handleSelectCategoryCard(card.name)}
                    >
                      <span className="category-card-icon">
                        {getCategoryIcon(card.name)}
                      </span>
                      <div className="category-card-body">
                        <strong>{card.name}</strong>
                        <span>
                          {card.count} {card.count === 1 ? 'product' : 'products'}
                        </span>
                      </div>
                      <ArrowUpRight size={16} className="category-card-arrow" />
                    </button>
                  ))}
                </div>
              </section>

              <section className="products-section" id="products">
                <div className="section-heading">
                  <div>
                    <span className="section-eyebrow">OUR COLLECTION</span>
                    <h2>Find your next favourite<span>.</span></h2>
                    <p>
                      Search, filter by category or price, and sort products directly
                      from the NovaCart database.
                    </p>
                  </div>

                  <div className="catalogue-controls">
                    <div className="catalogue-search">
                      <Search size={18} />
                      <input
                        ref={searchInputRef}
                        type="search"
                        placeholder="Search products..."
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        aria-label="Search products"
                      />
                    </div>

                    <select
                      className="catalogue-select"
                      value={priceFilter}
                      onChange={(event) => setPriceFilter(event.target.value as PriceFilter)}
                      aria-label="Filter by price"
                    >
                      <option value="all">All prices</option>
                      <option value="under-1500">Under ₹1,500</option>
                      <option value="1500-2500">₹1,500 – ₹2,500</option>
                      <option value="above-2500">Above ₹2,500</option>
                    </select>

                    <select
                      className="catalogue-select"
                      value={sortBy}
                      onChange={(event) => setSortBy(event.target.value as SortOption)}
                      aria-label="Sort products"
                    >
                      <option value="featured">Sort: Featured</option>
                      <option value="price-asc">Price: Low to High</option>
                      <option value="price-desc">Price: High to Low</option>
                      <option value="rating-desc">Highest Rated</option>
                      <option value="name-asc">Name: A to Z</option>
                    </select>
                  </div>
                </div>

                <div className="category-filters">
                  {categories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      className={`category-button ${
                        selectedCategory === category ? 'selected' : ''
                      }`}
                      onClick={() => setSelectedCategory(category)}
                    >
                      {category}
                    </button>
                  ))}

                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="category-button clear-pill"
                      onClick={clearFilters}
                    >
                      Reset filters
                    </button>
                  )}
                </div>

                {loading && (
                  <div className="products-grid" role="status" aria-label="Loading products">
                    {[1, 2, 3, 4].map((index) => (
                      <div className="product-skeleton" key={index}>
                        <div className="skeleton-image" />
                        <div className="skeleton-line short" />
                        <div className="skeleton-line" />
                        <div className="skeleton-line medium" />
                      </div>
                    ))}
                  </div>
                )}

                {!loading && error && (
                  <div className="products-error-state" role="alert">
                    <AlertTriangle size={28} />
                    <h3>Unable to load products</h3>
                    <p>{error}</p>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={loadProducts}
                    >
                      <RefreshCw size={16} />
                      Retry
                    </button>
                  </div>
                )}

                {!loading && !error && filteredProducts.length > 0 && (
                  <>
                    <p className="results-count">
                      Showing {filteredProducts.length} of {products.length}{' '}
                      {products.length === 1 ? 'product' : 'products'}
                    </p>
                    <div className="products-grid">
                      {filteredProducts.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          onAddToCart={addToCart}
                        />
                      ))}
                    </div>
                  </>
                )}

                {!loading && !error && filteredProducts.length === 0 && (
                  <div className="empty-products">
                    <Search size={30} />
                    <h3>No products found</h3>
                    <p>Try another search term, price range, or category.</p>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={clearFilters}
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </section>

              <section className="promo-banner">
                <div className="promo-content">
                  <span className="section-eyebrow">SAFE EDUCATIONAL DEMO</span>
                  <h2>Built to explore the complete shopping flow<span>.</span></h2>
                  <p>
                    Browse products, manage your persistent cart, experience Razorpay
                    Test Mode verification, and track order history — with zero real
                    money charged.
                  </p>
                </div>
                <div className="promo-actions">
                  <Link to="/register" className="primary-button">
                    Create demo account
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to="/contact" className="secondary-button">
                    Demo information
                  </Link>
                </div>
              </section>
            </main>
          }
        />
        <Route path="/about" element={<InfoPage />} />
        <Route path="/contact" element={<InfoPage />} />
        <Route path="/privacy-policy" element={<InfoPage />} />
        <Route path="/terms" element={<InfoPage />} />
        <Route path="/shipping-policy" element={<InfoPage />} />
        <Route path="/refund-policy" element={<InfoPage />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="*" element={<NotFound />} />
      </Routes>

      {!isAdminRoute && (
        <footer className="site-footer">
          <div className="footer-main">
            <div className="footer-brand">
              <Link to="/" className="logo">
                NOVA<span>CART.</span>
              </Link>
              <p>
                Discover thoughtfully selected essentials in our modern full-stack
                e-commerce demonstration.
              </p>
              <span className="demo-label">COLLEGE PROJECT · DEMO ONLY</span>
            </div>

            <div className="footer-column">
              <h2>Explore</h2>
              <Link to="/">Home</Link>
              <Link to="/about">About Us</Link>
              <Link to="/contact">Contact Us</Link>
            </div>

            <div className="footer-column">
              <h2>Information</h2>
              <Link to="/privacy-policy">Privacy Policy</Link>
              <Link to="/terms">Terms &amp; Conditions</Link>
            </div>

            <div className="footer-column">
              <h2>Customer Help</h2>
              <Link to="/shipping-policy">Shipping Policy</Link>
              <Link to="/refund-policy">Cancellation &amp; Refunds</Link>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© 2026 NovaCart. Educational demonstration project.</span>
            <span>Payments are simulated in Razorpay Test Mode.</span>
          </div>
        </footer>
      )}
    </div>
  );
}

export default App;
