import OrderHistory from './pages/OrderHistory';
import OrderSuccess from './pages/OrderSuccess';
import Checkout from './pages/Checkout';
import ProtectedRoute from './components/ProtectedRoute';
import { useAuth } from './context/AuthContext';
import Login from './auth/Login';
import Register from './auth/Register';
import { Link, Routes, Route } from 'react-router-dom';
import Cart from './pages/Cart';
import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  UserRound,
  Menu,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';

import type { Product } from './data/products';
import { getProducts } from './services/api';
import { useCart } from './context/CartContext';
import ProductCard from './components/ProductCard';
import './App.css';
import Admin from './pages/Admin';
import Unauthorized from './pages/Unauthorized';
import AdminProducts from './pages/AdminProducts';
import AdminOrders from './pages/AdminOrders';
import AdminCustomers from './pages/AdminCustomers';

const categories = [
  'All',
  'Electronics',
  'Fashion',
  'Accessories',
  'Lifestyle',
];

function App() {
  const { user, logout } = useAuth();
  const { cartCount, addToCart } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState('');

useEffect(() => {
  const loadProducts = async () => {
    try {
      setLoading(true);
      setError('');

      const databaseProducts = await getProducts();
      setProducts(databaseProducts);
    } catch (err) {
      console.error('Product loading error:', err);
      setError('Unable to load products. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  loadProducts();
}, []);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'All' ||
        product.category === selectedCategory;

      const matchesSearch =
        product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        product.category.toLowerCase().includes(searchQuery.toLowerCase());

      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  return (
    <div className="app">
      <div className="announcement">
        <Sparkles size={14} />
        <span>NEW SEASON COLLECTION IS HERE</span>
        <span className="announcement-link">Explore now →</span>
      </div>

      <header className="navbar">
        <a href="/" className="logo">
          NOVA<span>CART.</span>
        </a>

        <nav className="nav-links">
          <a href="#home" className="active">Home</a>
          <a href="#products">Shop</a>
          <a href="#categories">Categories</a>
          <a href="#about">About</a>
        </nav>

        <div className="nav-actions">
          <button className="icon-button" aria-label="Search">
            <Search size={20} />
          </button>

          {user ? (
  <div className="account-area">
    <span className="account-name">{user.name}</span>
    <button className="logout-button" onClick={logout}>
      Logout
    </button>
  </div>
) : (
  <Link to="/login" className="icon-button" aria-label="Account">
    <UserRound size={20} />
  </Link>
)}
{user && (
  <Link to="/orders" className="orders-nav-link">
    My Orders
  </Link>
)}
{user?.role === 'ADMIN' && (
  <Link to="/admin" className="orders-nav-link">
    Admin
  </Link>
)}
          <Link to="/cart" className="cart-button" aria-label="Shopping cart">
  <ShoppingBag size={19} />
  <span>Cart</span>
  <span className="cart-count">{cartCount}</span>
</Link>

          <button className="mobile-menu" aria-label="Open menu">
            <Menu size={23} />
          </button>
        </div>
      </header>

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
  <Route
    path="/"
    element={
      <main id="home">
        <section className="hero">
          <div className="hero-content">
            <div className="hero-tag">
              <span className="live-dot"></span>
              THE FUTURE OF SHOPPING
            </div>

            <h1>
              Elevate your
              <br />
              everyday<span>.</span>
            </h1>

            <p className="hero-description">
              Discover thoughtfully selected essentials,
              cutting-edge technology and timeless styles.
              Everything you love, all in one place.
            </p>

            <div className="hero-actions">
              <a href="#products" className="primary-button">
                Explore collection
                <ArrowUpRight size={18} />
              </a>

              <a href="#products" className="secondary-button">
                Discover more
              </a>
            </div>

            <div className="hero-stats">
              <div>
                <strong>10K+</strong>
                <span>Happy customers</span>
              </div>

              <div className="stat-divider"></div>

              <div>
                <strong>500+</strong>
                <span>Curated products</span>
              </div>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-image"></div>

            <div className="floating-card">
              <span className="floating-label">CURATED FOR YOU</span>
              <strong>Discover your next favourite.</strong>
              <span className="floating-arrow">
                <ArrowUpRight size={18} />
              </span>
            </div>

            <div className="hero-orbit"></div>
          </div>
        </section>

        {/* Product catalogue */}
        <section className="products-section" id="products">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">OUR COLLECTION</span>
              <h2>Find your next favourite<span>.</span></h2>
              <p>Explore our handpicked collection of everyday essentials.</p>
            </div>

            <div className="catalogue-search">
              <Search size={18} />
              <input
                type="search"
                placeholder="Search products..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                aria-label="Search products"
              />
            </div>
          </div>

          <div className="category-filters" id="categories">
            {categories.map((category) => (
              <button
                key={category}
                className={`category-button ${
                  selectedCategory === category ? 'selected' : ''
                }`}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}          </div>
{loading && (
  <p>Loading products from NovaCart database...</p>
)}

{error && (
  <p className="error-message">{error}</p>
)}
{!loading && !error && (
  <div className="products-grid">
    {filteredProducts.map((product) => (
      <ProductCard
        key={product.id}
        product={product}
        onAddToCart={addToCart}
      />
    ))}
  </div>
)}


          {filteredProducts.length === 0 && (
            <div className="empty-products">
              <Search size={30} />
              <h3>No products found</h3>
              <p>Try another search or select a different category.</p>
              <button
                className="primary-button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </section>
            </main>
    }
  />

  <Route path="/cart" element={<Cart />} />
</Routes>
    </div>
  );
}

export default App;
