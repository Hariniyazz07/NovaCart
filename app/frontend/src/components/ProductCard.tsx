
import { ShoppingCart, Star } from 'lucide-react';
import type { Product } from '../data/products';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
}

function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const discount = Math.round(
    ((product.originalPrice - product.price) / product.originalPrice) * 100
  );

  return (
    <article className="product-card">
      <div className="product-image-container">
        <img
          src={product.image}
          alt={product.name}
          className="product-image"
        />

        {product.badge && (
          <span className="product-badge">{product.badge}</span>
        )}

        <span className="discount-badge">{discount}% OFF</span>
      </div>

      <div className="product-info">
        <span className="product-category">{product.category}</span>

        <h3>{product.name}</h3>

        <p className="product-description">{product.description}</p>

        <div className="product-rating">
          <Star size={14} fill="#fbbf24" color="#fbbf24" />
          <strong>{product.rating}</strong>
          <span>({product.reviews} reviews)</span>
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

            <del>
              {product.originalPrice.toLocaleString('en-IN', {
                style: 'currency',
                currency: 'INR',
                maximumFractionDigits: 0,
              })}
            </del>
          </div>

          <button
            className="add-cart-button"
            onClick={() => onAddToCart(product)}
            aria-label={`Add ${product.name} to cart`}
          >
            <ShoppingCart size={17} />
          </button>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
