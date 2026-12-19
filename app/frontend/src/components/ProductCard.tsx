import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Package, ShoppingCart, Star } from 'lucide-react';
import type { Product } from '../data/products';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product, quantity?: number) => Promise<boolean> | void;
}

function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const [added, setAdded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const hasDiscount =
    Number.isFinite(product.originalPrice) &&
    product.originalPrice > product.price &&
    product.originalPrice > 0;

  const discount = hasDiscount
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;

  const isOutOfStock = product.stock <= 0;
  const isLowStock = product.stock > 0 && product.stock < 10;

  const handleAdd = async () => {
    if (isOutOfStock) return;
    const result = await onAddToCart(product, 1);
    if (result !== false) {
      setAdded(true);
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
      addedTimerRef.current = window.setTimeout(() => {
        setAdded(false);
        addedTimerRef.current = null;
      }, 1400);
    }
  };

  return (
    <article className={`product-card ${isOutOfStock ? 'out-of-stock' : ''}`}>
      <Link
        to={`/products/${product.id}`}
        className="product-image-container"
        aria-label={`View details for ${product.name}`}
      >
        {imageError || !product.image ? (
          <div className="product-image-fallback" aria-label={product.name}>
            <Package size={28} />
          </div>
        ) : (
          <img
            src={product.image}
            alt={product.name}
            className="product-image"
            loading="lazy"
            onError={() => setImageError(true)}
          />
        )}

        {isOutOfStock ? (
          <span className="product-badge stock-out-badge">OUT OF STOCK</span>
        ) : product.badge ? (
          <span className="product-badge">{product.badge}</span>
        ) : isLowStock ? (
          <span className="product-badge stock-low-badge">ONLY {product.stock} LEFT</span>
        ) : null}

        {discount > 0 && (
          <span className="discount-badge">{discount}% OFF</span>
        )}
      </Link>

      <div className="product-info">
        <div className="product-meta-row">
          <span className="product-category">{product.category}</span>
          {!isOutOfStock && (
            <span className={`product-stock-dot ${isLowStock ? 'low' : 'in'}`}>
              {isLowStock ? 'Low stock' : 'In stock'}
            </span>
          )}
        </div>

        <Link to={`/products/${product.id}`} className="product-title-link">
          <h3>{product.name}</h3>
        </Link>

        <p className="product-description">{product.description}</p>

        <div className="product-rating">
          <Star size={14} fill="#fbbf24" color="#fbbf24" />
          <strong>{product.rating.toFixed(1)}</strong>
          <span>
            {product.reviews > 0 ? `(${product.reviews} reviews)` : 'Demo rating'}
          </span>
        </div>

        <div className="product-bottom">
          <div className="product-prices">
            <strong>
              {product.price.toLocaleString('en-IN', {
                style: 'currency',
                currency: 'INR',
                maximumFractionDigits: 0,
              })}
            </strong>

            {hasDiscount && (
              <del>
                {product.originalPrice.toLocaleString('en-IN', {
                  style: 'currency',
                  currency: 'INR',
                  maximumFractionDigits: 0,
                })}
              </del>
            )}
          </div>

          <button
            type="button"
            className={`add-cart-button ${added ? 'added' : ''}`}
            onClick={handleAdd}
            disabled={isOutOfStock}
            aria-label={
              isOutOfStock
                ? `${product.name} is out of stock`
                : `Add ${product.name} to cart`
            }
            title={isOutOfStock ? 'Out of stock' : 'Add to cart'}
          >
            {added ? <Check size={17} /> : <ShoppingCart size={17} />}
          </button>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
