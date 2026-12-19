import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react';
import { getProductById, getProducts } from '../services/api';
import type { Product } from '../data/products';
import { useCart } from '../context/CartContext';
import ProductCard from '../components/ProductCard';
import './ProductDetails.css';

function formatPrice(amount: number) {
  return amount.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
}

interface FetchState {
  id: number;
  product: Product | null;
  error: string;
}

function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, cartItems } = useCart();

  const isValidId =
    typeof id === 'string' && /^\d+$/.test(id.trim()) && Number(id.trim()) > 0;
  const productId = isValidId ? Number(id.trim()) : 0;

  const [fetchState, setFetchState] = useState<FetchState>({
    id: 0,
    product: null,
    error: '',
  });
  const [relatedState, setRelatedState] = useState<{
    forId: number;
    items: Product[];
  }>({ forId: 0, items: [] });
  const [quantityState, setQuantityState] = useState<{
    forId: number;
    value: number;
  }>({ forId: 0, value: 1 });
  const [adding, setAdding] = useState(false);
  const [addedForId, setAddedForId] = useState<number | null>(null);
  const [brokenImageForId, setBrokenImageForId] = useState<number | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isValidId) {
      return;
    }

    let cancelled = false;

    getProductById(productId)
      .then((loadedProduct) => {
        if (cancelled) return;
        setFetchState({ id: productId, product: loadedProduct, error: '' });

        // Fetch related products independently so a failure here never blocks the page.
        getProducts()
          .then((allProducts) => {
            if (cancelled) return;
            setRelatedState({
              forId: productId,
              items: allProducts
                .filter(
                  (item) =>
                    item.id !== loadedProduct.id &&
                    item.category === loadedProduct.category
                )
                .slice(0, 4),
            });
          })
          .catch(() => {
            if (cancelled) return;
            setRelatedState({ forId: productId, items: [] });
          });
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchState({
          id: productId,
          product: null,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to load product details.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [isValidId, productId]);

  const loading = isValidId && fetchState.id !== productId;
  const product =
    isValidId && fetchState.id === productId ? fetchState.product : null;
  const error = !isValidId
    ? 'Invalid product ID.'
    : fetchState.id === productId
      ? fetchState.error
      : '';
  const relatedProducts =
    relatedState.forId === productId ? relatedState.items : [];
  const rawQuantity = quantityState.forId === productId ? quantityState.value : 1;
  const justAdded = addedForId === productId;
  const imageBroken = brokenImageForId === productId;

  if (loading) {
    return (
      <main id="main-content" className="product-details-page">
        <div className="pd-state" role="status">
          <div className="pd-spinner" />
          <p>Loading product details...</p>
        </div>
      </main>
    );
  }

  if (error || !product) {
    return (
      <main id="main-content" className="product-details-page">
        <div className="pd-state pd-error" role="alert">
          <AlertCircle size={32} />
          <h1>Product unavailable</h1>
          <p>{error || 'We could not find the product you requested.'}</p>
          <Link to="/" className="primary-button">
            <ArrowLeft size={16} />
            Back to catalogue
          </Link>
        </div>
      </main>
    );
  }

  const existingInCart =
    cartItems.find((item) => item.id === product.id)?.quantity ?? 0;
  const maxAddable = Math.max(0, product.stock - existingInCart);
  const effectiveQuantity =
    maxAddable > 0 ? Math.min(Math.max(1, rawQuantity), maxAddable) : 0;
  const isOutOfStock = product.stock <= 0;
  const isLowStock = product.stock > 0 && product.stock < 10;

  const hasDiscount =
    Number.isFinite(product.originalPrice) &&
    product.originalPrice > product.price &&
    product.originalPrice > 0;
  const discount = hasDiscount
    ? Math.round(
        ((product.originalPrice - product.price) / product.originalPrice) * 100
      )
    : 0;

  const setQuantity = (nextValue: number) => {
    setQuantityState({ forId: productId, value: nextValue });
  };

  const handleAddToCart = async () => {
    if (isOutOfStock || maxAddable <= 0 || effectiveQuantity <= 0 || adding) {
      return;
    }
    setAdding(true);
    const ok = await addToCart(product, effectiveQuantity);
    setAdding(false);
    if (ok) {
      setAddedForId(productId);
      setQuantity(1);
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
      addedTimerRef.current = window.setTimeout(() => {
        setAddedForId(null);
        addedTimerRef.current = null;
      }, 1800);
    }
  };

  const handleBuyNow = async () => {
    if (isOutOfStock || adding) return;
    if (maxAddable > 0 && effectiveQuantity > 0) {
      setAdding(true);
      const ok = await addToCart(product, effectiveQuantity);
      setAdding(false);
      if (!ok) return;
    }
    navigate('/cart');
  };

  return (
    <main id="main-content" className="product-details-page">
      <div className="pd-breadcrumb">
        <Link to="/" className="pd-back-link">
          <ArrowLeft size={16} />
          Back to shop
        </Link>
        <span>/</span>
        <Link to="/#products" className="pd-crumb-link">
          {product.category}
        </Link>
        <span>/</span>
        <span className="pd-crumb-current">{product.name}</span>
      </div>

      <section className="pd-grid">
        <div className="pd-image-panel">
          {imageBroken || !product.image ? (
            <div className="pd-image-fallback" aria-label={product.name}>
              <Package size={44} />
              <span>Image unavailable</span>
            </div>
          ) : (
            <img
              src={product.image}
              alt={product.name}
              className="pd-image"
              onError={() => setBrokenImageForId(productId)}
            />
          )}
          {discount > 0 && (
            <span className="pd-discount-badge">{discount}% OFF</span>
          )}
        </div>

        <div className="pd-info-panel">
          <span className="pd-category">{product.category}</span>
          <h1>{product.name}</h1>

          <div className="pd-rating-row">
            <div className="pd-stars">
              <Star size={16} fill="#fbbf24" color="#fbbf24" />
              <strong>{product.rating.toFixed(1)}</strong>
              <span>Demo rating</span>
            </div>

            <span
              className={`pd-stock-pill ${
                isOutOfStock ? 'out' : isLowStock ? 'low' : 'in'
              }`}
            >
              <Package size={13} />
              {isOutOfStock
                ? 'Out of stock'
                : isLowStock
                  ? `Only ${product.stock} left`
                  : `In stock (${product.stock} available)`}
            </span>
          </div>

          <div className="pd-price-box">
            <strong>{formatPrice(product.price)}</strong>
            {hasDiscount && (
              <>
                <del>{formatPrice(product.originalPrice)}</del>
                <span className="pd-save-tag">
                  Save {formatPrice(product.originalPrice - product.price)}
                </span>
              </>
            )}
          </div>

          <p className="pd-description">{product.description}</p>

          <div className="pd-controls">
            <div className="pd-qty-group">
              <span className="pd-qty-label">Quantity</span>
              <div className="pd-qty-control">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={isOutOfStock || maxAddable === 0 || effectiveQuantity <= 1}
                  onClick={() => setQuantity(Math.max(1, effectiveQuantity - 1))}
                >
                  <Minus size={15} />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, maxAddable)}
                  value={isOutOfStock || maxAddable === 0 ? 0 : effectiveQuantity}
                  disabled={isOutOfStock || maxAddable === 0}
                  aria-label="Product quantity"
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    if (!Number.isFinite(parsed)) return;
                    const clamped = Math.max(
                      1,
                      Math.min(maxAddable, Math.floor(parsed))
                    );
                    setQuantity(clamped);
                  }}
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={isOutOfStock || maxAddable === 0 || effectiveQuantity >= maxAddable}
                  onClick={() =>
                    setQuantity(Math.min(maxAddable, effectiveQuantity + 1))
                  }
                >
                  <Plus size={15} />
                </button>
              </div>
              {existingInCart > 0 && (
                <small className="pd-cart-hint">
                  {existingInCart} already in your cart
                </small>
              )}
            </div>

            <div className="pd-action-buttons">
              <button
                type="button"
                className={`pd-add-button ${justAdded ? 'added' : ''}`}
                disabled={isOutOfStock || maxAddable <= 0 || adding}
                onClick={handleAddToCart}
              >
                {justAdded ? (
                  <>
                    <Check size={18} />
                    Added to cart
                  </>
                ) : isOutOfStock ? (
                  'Out of stock'
                ) : maxAddable <= 0 ? (
                  'Max stock in cart'
                ) : (
                  <>
                    <ShoppingBag size={18} />
                    {adding ? 'Adding...' : 'Add to cart'}
                  </>
                )}
              </button>

              <button
                type="button"
                className="pd-buy-button"
                disabled={isOutOfStock || adding}
                onClick={handleBuyNow}
              >
                {existingInCart > 0 && maxAddable <= 0
                  ? 'Go to cart'
                  : 'Buy now'}
              </button>
            </div>
          </div>

          <div className="pd-highlights">
            <div>
              <Truck size={18} />
              <div>
                <strong>Free demo delivery over ₹4,999</strong>
                <span>₹99 flat sample fee applies below ₹4,999.</span>
              </div>
            </div>
            <div>
              <ShieldCheck size={18} />
              <div>
                <strong>Razorpay Test Mode checkout</strong>
                <span>Educational demonstration — no real money is charged.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {relatedProducts.length > 0 && (
        <section className="pd-related">
          <div className="pd-related-heading">
            <span className="section-eyebrow">YOU MAY ALSO LIKE</span>
            <h2>More in {product.category}</h2>
          </div>
          <div className="products-grid">
            {relatedProducts.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                onAddToCart={addToCart}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export default ProductDetails;
