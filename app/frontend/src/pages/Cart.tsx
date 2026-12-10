
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Plus,
  Minus,
  ArrowLeft,
  Truck,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

import { useCart } from '../context/CartContext';
import './Cart.css';

function formatPrice(amount: number) {
  return amount.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
}

function Cart() {
  const {
    cartItems,
    cartCount,
    cartTotal,
    removeFromCart,
    updateQuantity,
  } = useCart();

  const deliveryFee = cartTotal === 0 || cartTotal >= 4999 ? 0 : 99;
  const finalTotal = cartTotal + deliveryFee;

  if (cartItems.length === 0) {
    return (
      <section className="cart-page">
        <div className="empty-cart">
          <div className="empty-cart-icon">
            <ShoppingBag size={38} />
          </div>

          <h1>Your cart is empty<span>.</span></h1>
          <p>Looks like you haven't added anything to your cart yet.</p>

          <Link to="/" className="primary-button">
            <ArrowLeft size={17} />
            Continue shopping
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="cart-page">
      <div className="cart-header">
        <div>
          <span className="section-eyebrow">YOUR SHOPPING BAG</span>
          <h1>Shopping Cart<span>.</span></h1>
          <p>You have {cartCount} item(s) in your cart.</p>
        </div>

        <Link to="/" className="continue-shopping">
          <ArrowLeft size={16} />
          Continue shopping
        </Link>
      </div>

      <div className="cart-layout">
        <div className="cart-items">
          <div className="cart-table-heading">
            <span>PRODUCT</span>
            <span>PRICE</span>
            <span>QUANTITY</span>
            <span>TOTAL</span>
          </div>

          {cartItems.map((item) => (
            <article className="cart-item" key={item.id}>
              <div className="cart-product">
                <img src={item.image} alt={item.name} />

                <div>
                  <span>{item.category}</span>
                  <h3>{item.name}</h3>

                  <button
                    type="button"
                    className="remove-cart-item"
                    onClick={() => removeFromCart(item.id)}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                </div>
              </div>

              <div className="cart-unit-price">
                {formatPrice(item.price)}
              </div>

              <div className="quantity-control">
                <button
                  aria-label={`Decrease ${item.name} quantity`}
                  onClick={() =>
                    updateQuantity(item.id, item.quantity - 1)
                  }
                >
                  <Minus size={13} />
                </button>

                <span>{item.quantity}</span>

                <button
                  aria-label={`Increase ${item.name} quantity`}
                  onClick={() =>
                    updateQuantity(item.id, item.quantity + 1)
                  }
                >
                  <Plus size={13} />
                </button>
              </div>

              <strong className="cart-line-total">
                {formatPrice(item.price * item.quantity)}
              </strong>
            </article>
          ))}
        </div>

        <aside className="order-summary">
          <h2>Order Summary</h2>

          <div className="summary-row">
            <span>Subtotal ({cartCount} items)</span>
            <strong>{formatPrice(cartTotal)}</strong>
          </div>

          <div className="summary-row">
            <span>Delivery</span>
            <strong>
              {deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}
            </strong>
          </div>

          <div className="free-delivery-note">
            <Truck size={17} />
            {deliveryFee === 0
              ? 'You have unlocked free delivery!'
              : `Add ${formatPrice(4999 - cartTotal)} more for free delivery.`}
          </div>

          <div className="summary-divider"></div>

          <div className="summary-total">
            <span>Total amount</span>
            <strong>{formatPrice(finalTotal)}</strong>
          </div>

          <Link to="/checkout" className="checkout-button">
            Proceed to Checkout
          </Link>

          <div className="secure-checkout">
            <ShieldCheck size={16} />
            Secure checkout experience
          </div>
        </aside>
      </div>
    </section>
  );
}

export default Cart;
