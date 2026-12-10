import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { useOrders } from '../context/OrderContext';
import { useCart } from '../context/CartContext';
import {
  createRazorpayOrder,
  getUserOrders,
  getUserPaymentStatus,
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
    navigate('/order-success', { state: { order } });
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
              const status = await getUserPaymentStatus(token, orderNumber);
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

  return (
    <main className="checkout-page">
      <div className="checkout-heading">
        <h1>
          Checkout<span style={{ color: '#8b5cf6' }}>.</span>
        </h1>
        <p>Review your order before placing it.</p>
      </div>

      <div className="checkout-layout">
        <section className="checkout-panel delivery-panel">
          <h2>Delivery Information</h2>
          <form id="delivery-form" onSubmit={handlePlaceOrder}>
            <label htmlFor="checkout-name">Full Name</label>
            <input
              id="checkout-name"
              type="text"
              placeholder="Enter your full name"
              value={deliveryDetails.name}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, name: e.target.value })}
              required
            />
            <label htmlFor="checkout-email">Email Address</label>
            <input
              id="checkout-email"
              type="email"
              placeholder="Enter your email"
              value={deliveryDetails.email}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, email: e.target.value })}
              required
            />
            <label htmlFor="checkout-phone">Phone Number</label>
            <input
              id="checkout-phone"
              type="tel"
              placeholder="10-digit mobile number"
              pattern="[0-9]{10}"
              maxLength={10}
              value={deliveryDetails.phone}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, phone: e.target.value })}
              required
            />
            <label htmlFor="checkout-address">House / Apartment Address</label>
            <textarea
              id="checkout-address"
              placeholder="Enter your complete address"
              value={deliveryDetails.address}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, address: e.target.value })}
              required
            />
            <label htmlFor="checkout-city">City</label>
            <input
              id="checkout-city"
              type="text"
              placeholder="Enter city"
              value={deliveryDetails.city}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, city: e.target.value })}
              required
            />
            <label htmlFor="checkout-state">State</label>
            <input
              id="checkout-state"
              type="text"
              placeholder="Enter state"
              value={deliveryDetails.state}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, state: e.target.value })}
              required
            />
            <label htmlFor="checkout-pincode">PIN Code</label>
            <input
              id="checkout-pincode"
              type="text"
              placeholder="6-digit PIN code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={deliveryDetails.pincode}
              onChange={(e) => setDeliveryDetails({ ...deliveryDetails, pincode: e.target.value })}
              required
            />
          </form>
        </section>

        <section className="checkout-panel">
          <h2>Order Summary</h2>
          {displayedItems.length === 0 ? (
            <p>Your cart is currently empty.</p>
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
            <span>Delivery</span>
            <span>{displayedDeliveryFee === 0 ? 'FREE' : formatPrice(displayedDeliveryFee)}</span>
          </div>
          <div className="checkout-grand-total">
            <span>Total</span>
            <strong>{formatPrice(displayedTotal)}</strong>
          </div>
          {orderError && (
            <p role="alert" style={{ color: '#dc2626', marginTop: '12px', fontSize: '14px' }}>
              {orderError}
            </p>
          )}
          <button
            type="submit"
            form="delivery-form"
            className="place-order-button"
            disabled={isPlacingOrder || cartItems.length === 0}
          >
            {isPlacingOrder ? 'Processing Payment...' : 'Pay Now'}
          </button>
          <p className="checkout-note">Secure Razorpay test checkout</p>
        </section>
      </div>
    </main>
  );
}

export default Checkout;
