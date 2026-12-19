import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, AlertTriangle, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { useCart } from '../context/CartContext';
import {
  createRazorpayOrder,
  getUserOrders,
  syncUserPaymentStatus,
  verifyRazorpayPayment,
  type ApiOrder,
} from '../services/api';
import './Checkout.css';

interface RazorpayCheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  timeout: number;
  handler: (result: RazorpayCheckoutResult) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (result: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function Checkout() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const { refreshOrders } = useOrders();
  const { cartItems, cartTotal, clearCart } = useCart();

  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [serverSummary, setServerSummary] = useState<{
    subtotal: number;
    deliveryFee: number;
    total: number;
    items: Array<{ name: string; quantity: number; price: number }>;
  } | null>(null);
  const [deliveryDetails, setDeliveryDetails] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  });

  const deliveryFee = cartTotal >= 4999 ? 0 : 99;
  const total = cartTotal + deliveryFee;

  const formatPrice = (price: number) =>
    price.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    });

  const finishCheckout = async (order: ApiOrder) => {
    clearCart(true);
    try {
      await refreshOrders();
    } catch (error) {
      console.error('Payment succeeded, but order history refresh failed:', error);
    }
    navigate(`/order-success?order=${encodeURIComponent(order.id)}`, {
      state: { order },
    });
  };

  const handlePlaceOrder = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (cartItems.length === 0) {
      setOrderError('Your cart is empty. Add products before checkout.');
      return;
    }
    if (!token || isPlacingOrder) return;

    setIsPlacingOrder(true);
    setOrderError('');
    let orderNumber = '';
    let completed = false;

    try {
      const session = await createRazorpayOrder(token, deliveryDetails);
      orderNumber = session.orderNumber;
      setServerSummary({
        subtotal: session.subtotal,
        deliveryFee: session.deliveryFee,
        total: session.total,
        items: session.items,
      });
      if (!(await loadRazorpayScript()) || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout. Please try again.');
      }

      const checkout = new window.Razorpay({
        key: session.keyId,
        amount: session.amount,
        currency: session.currency,
        name: 'NovaCart',
        description: `Order ${session.orderNumber}`,
        order_id: session.razorpayOrderId,
        prefill: {
          name: deliveryDetails.name,
          email: deliveryDetails.email,
          contact: deliveryDetails.phone,
        },
        theme: { color: '#8b5cf6' },
        timeout: 1800,
        handler: async (result) => {
          try {
            const order = await verifyRazorpayPayment(token, result);
            completed = true;
            await finishCheckout(order);
          } catch (error) {
            setOrderError(
              error instanceof Error
                ? error.message
                : 'Unable to verify your payment. Check your order status before retrying.'
            );
            setIsPlacingOrder(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (completed) return;
            try {
              const status = await syncUserPaymentStatus(token, orderNumber);
              if (status.paymentStatus === 'CAPTURED') {
                const orders = await getUserOrders(token);
                const paidOrder = orders.find((order) => order.id === orderNumber);
                if (paidOrder) {
                  completed = true;
                  await finishCheckout(paidOrder);
                  return;
                }
              }
            } catch (error) {
              console.error('Unable to refresh payment status after checkout closed:', error);
            }
            setOrderError('Payment was not completed. You can retry checkout while this order is active.');
            setIsPlacingOrder(false);
          },
        },
      });

      checkout.on('payment.failed', (event) => {
        setOrderError(
          event.error?.description ||
          'Payment failed. Your order is still available for a retry.'
        );
      });
      checkout.open();
    } catch (error) {
      setOrderError(
        error instanceof Error
          ? error.message
          : 'Unable to start payment. Please try again.'
      );
      setIsPlacingOrder(false);
    }
  };

  const displayedItems = serverSummary?.items ?? cartItems;
  const displayedSubtotal = serverSummary?.subtotal ?? cartTotal;
  const displayedDeliveryFee = serverSummary?.deliveryFee ?? deliveryFee;
  const displayedTotal = serverSummary?.total ?? total;

  if (cartItems.length === 0 && !serverSummary) {
    return (
      <main id="main-content" className="checkout-page">
        <div className="checkout-empty">
          <div className="checkout-empty-icon">
            <ShoppingBag size={36} />
          </div>
          <h1>Your cart is empty<span>.</span></h1>
          <p>Add items to your cart before proceeding to checkout.</p>
          <Link to="/" className="primary-button">
            <ArrowLeft size={16} />
            Browse products
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="checkout-page">
      <div className="checkout-heading">
        <div>
          <span className="section-eyebrow">SECURE CHECKOUT</span>
          <h1>
            Checkout<span style={{ color: '#8b5cf6' }}>.</span>
          </h1>
          <p>Enter sample delivery details and review your order before continuing.</p>
        </div>
        <Link to="/cart" className="checkout-back-link">
          <ArrowLeft size={16} />
          Back to cart
        </Link>
      </div>

      <div className="checkout-demo-banner" role="note">
        <ShieldCheck size={18} />
        <div>
          <strong>Razorpay Test Mode — Educational Demo</strong>
          <span>
            Payments are simulated. Do not enter real card details, UPI PINs, or banking credentials.
          </span>
        </div>
      </div>

      <div className="checkout-layout">
        <section className="checkout-panel delivery-panel">
          <h2>Delivery Information</h2>
          <form id="delivery-form" onSubmit={handlePlaceOrder}>
            <div className="checkout-form-row">
              <div>
                <label htmlFor="checkout-name">Full Name</label>
                <input
                  id="checkout-name"
                  type="text"
                  maxLength={100}
                  placeholder="Enter your full name"
                  value={deliveryDetails.name}
                  onChange={(e) => setDeliveryDetails({ ...deliveryDetails, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="checkout-email">Email Address</label>
                <input
                  id="checkout-email"
                  type="email"
                  maxLength={191}
                  placeholder="Enter your email"
                  value={deliveryDetails.email}
                  onChange={(e) => setDeliveryDetails({ ...deliveryDetails, email: e.target.value })}
                  required
                />
              </div>
            </div>

            <label htmlFor="checkout-phone">Phone Number (Indian 10-digit)</label>
            <input
              id="checkout-phone"
              type="tel"
              inputMode="numeric"
              placeholder="10-digit mobile number (starts with 6-9)"
              pattern="[6-9][0-9]{9}"
              maxLength={10}
              value={deliveryDetails.phone}
              onChange={(e) =>
                setDeliveryDetails({
                  ...deliveryDetails,
                  phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                })
              }
              required
            />

            <label htmlFor="checkout-address">House / Apartment Address</label>
            <textarea
              id="checkout-address"
              maxLength={500}
              placeholder="Enter sample street address"
              value={deliveryDetails.address}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, address: e.target.value })}
              required
            />

            <div className="checkout-form-row checkout-form-row-three">
              <div>
                <label htmlFor="checkout-city">City</label>
                <input
                  id="checkout-city"
                  type="text"
                  maxLength={100}
                  placeholder="City"
                  value={deliveryDetails.city}
                  onChange={(e) => setDeliveryDetails({ ...deliveryDetails, city: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="checkout-state">State</label>
                <input
                  id="checkout-state"
                  type="text"
                  maxLength={100}
                  placeholder="State"
                  value={deliveryDetails.state}
                  onChange={(e) => setDeliveryDetails({ ...deliveryDetails, state: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="checkout-pincode">PIN Code</label>
                <input
                  id="checkout-pincode"
                  type="text"
                  inputMode="numeric"
                  placeholder="6-digit PIN"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={deliveryDetails.pincode}
                  onChange={(e) =>
                    setDeliveryDetails({
                      ...deliveryDetails,
                      pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                    })
                  }
                  required
                />
              </div>
            </div>
          </form>
        </section>

        <aside className="checkout-sidebar">
          <section className="checkout-panel">
            <h2>Order Summary</h2>
            {displayedItems.length === 0 ? (
              <p className="checkout-muted">Your cart is currently empty.</p>
            ) : displayedItems.map((item, index) => (
              <div className="checkout-product" key={`${item.name}-${index}`}>
                <span>{item.name} × {item.quantity}</span>
                <span>{formatPrice(item.price * item.quantity)}</span>
              </div>
            ))}
          </section>

          <section className="checkout-panel">
            <h2>Payment Summary</h2>
            <div className="checkout-total-row">
              <span>Subtotal</span>
              <span>{formatPrice(displayedSubtotal)}</span>
            </div>
            <div className="checkout-total-row">
              <span>Delivery (Demo)</span>
              <span>{displayedDeliveryFee === 0 ? 'FREE' : formatPrice(displayedDeliveryFee)}</span>
            </div>
            <div className="checkout-grand-total">
              <span>Total</span>
              <strong>{formatPrice(displayedTotal)}</strong>
            </div>
            {orderError && (
              <div className="checkout-error" role="alert">
                <AlertTriangle size={16} />
                <span>{orderError}</span>
              </div>
            )}
            <button
              type="submit"
              form="delivery-form"
              className="place-order-button"
              disabled={isPlacingOrder || cartItems.length === 0}
            >
              {isPlacingOrder ? 'Processing Payment...' : `Pay ${formatPrice(displayedTotal)} (Test Mode)`}
            </button>
            <p className="checkout-note">Simulated payment via Razorpay Test Mode</p>
          </section>
        </aside>
      </div>
    </main>
  );
}

export default Checkout;
