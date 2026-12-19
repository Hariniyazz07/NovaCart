import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle, Package, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getUserOrders, type ApiOrder } from '../services/api';
import type { Order } from '../context/OrderContext';
import './OrderSuccess.css';

interface VerifiedOrderState {
  key: string;
  order: Order | null;
  failed: boolean;
}

function OrderSuccess() {
  const { token } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryOrderRef = searchParams.get('order')?.trim() || '';
  const stateOrderRef = (
    (location.state as { order?: Partial<ApiOrder> } | null)?.order?.id ?? ''
  ).trim();
  const orderRef = queryOrderRef || stateOrderRef;
  const lookupKey = token && orderRef ? `${token}:${orderRef}` : '';

  const [verifiedState, setVerifiedState] = useState<VerifiedOrderState | null>(null);

  useEffect(() => {
    if (!token || !orderRef || !lookupKey) return;
    let cancelled = false;

    getUserOrders(token)
      .then((orders) => {
        if (cancelled) return;
        const matched = orders.find((item) => item.id === orderRef) ?? null;
        setVerifiedState({ key: lookupKey, order: matched, failed: false });
      })
      .catch(() => {
        if (cancelled) return;
        setVerifiedState({ key: lookupKey, order: null, failed: true });
      });

    return () => {
      cancelled = true;
    };
  }, [token, orderRef, lookupKey]);

  const isVerifying = Boolean(lookupKey && verifiedState?.key !== lookupKey);
  const verificationFailed = Boolean(
    lookupKey && verifiedState?.key === lookupKey && verifiedState.failed
  );
  const order: Order | undefined =
    lookupKey && verifiedState?.key === lookupKey && verifiedState.order
      ? verifiedState.order
      : undefined;

  const formatPrice = (price: number) =>
    price.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    });

  if (isVerifying) {
    return (
      <main id="main-content" className="success-page">
        <div className="success-card" role="status">
          <h1>Verifying your order</h1>
          <p className="success-description">
            Checking Razorpay Test Mode payment status with the server...
          </p>
        </div>
      </main>
    );
  }

  if (verificationFailed) {
    return (
      <main id="main-content" className="success-page">
        <div className="success-card" role="alert">
          <h1>Unable to verify order details</h1>
          <p className="success-description">
            We could not load your verified order status right now. Check My Orders
            to view the latest confirmation from the server.
          </p>
          <div className="success-actions">
            <Link to="/orders" className="success-home-button">
              View My Orders
            </Link>
            <Link to="/" className="success-secondary-button">
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (order?.status === 'CANCELLED' && order.paymentStatus === 'CAPTURED') {
    return (
      <main id="main-content" className="success-page">
        <div className="success-card">
          <h1>Test payment captured, demo order cancelled</h1>
          <p className="success-description">
            Razorpay Test Mode captured this payment after the order was cancelled.
            Because NovaCart is an educational demo, no real money or refund is involved.
            Order reference: <strong>{order.id}</strong>.
          </p>
          <div className="success-actions">
            <Link to="/orders" className="success-home-button">
              View My Orders
            </Link>
            <Link to="/" className="success-secondary-button">
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!order || order.paymentStatus !== 'CAPTURED') {
    return (
      <main id="main-content" className="success-page">
        <div className="success-card">
          <h1>Payment confirmation pending</h1>
          <p className="success-description">
            We only show order confirmation after Razorpay Test Mode verifies the payment.
          </p>
          <div className="success-actions">
            <Link to="/orders" className="success-home-button">
              View My Orders
            </Link>
            <Link to="/" className="success-secondary-button">
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="success-page">
      <div className="success-card">

        <div className="success-icon">
          <CheckCircle size={42} />
        </div>

        <p className="success-eyebrow">ORDER CONFIRMED</p>

        <h1>Thank you for your order!</h1>

        <p className="success-description">
          Your demonstration order has been recorded and verified in Razorpay Test Mode.
          No real money was charged and no physical shipment will be dispatched.
        </p>

        <div className="order-id-box">
          <span>YOUR ORDER ID</span>
          <strong>{order.id}</strong>
        </div>

        {/* Order Details */}
        <div className="success-order-details">
          <h2>
            <Package size={19} />
            Order Details
          </h2>

          {order.items.map((item) => (
            <div className="success-product" key={item.id}>
              <span>
                {item.name} × {item.quantity}
              </span>

              <strong>
                {formatPrice(item.price * item.quantity)}
              </strong>
            </div>
          ))}

          <div className="success-total">
            <span>Total Paid</span>
            <strong>{formatPrice(order.total)}</strong>
          </div>

          <p className="success-status">
            Status: {order.status}
          </p>
        </div>

        {/* Delivery Information */}
        <div className="success-delivery-details">
          <h2>Delivery Information</h2>

          <p>
            <strong>Name:</strong> {order.deliveryDetails.name}
          </p>

          <p>
            <strong>Email:</strong> {order.deliveryDetails.email}
          </p>

          <p>
            <strong>Phone:</strong> {order.deliveryDetails.phone}
          </p>

          <p>
            <strong>Address:</strong> {order.deliveryDetails.address}
          </p>

          <p>
            <strong>Location:</strong>{' '}
            {order.deliveryDetails.city}, {order.deliveryDetails.state} -{' '}
            {order.deliveryDetails.pincode}
          </p>
        </div>

        <div className="success-actions">
          <Link to="/orders" className="success-home-button">
            View My Orders <ArrowRight size={17} />
          </Link>
          <Link to="/" className="success-secondary-button">
            Continue Shopping
          </Link>
        </div>

      </div>
    </main>
  );
}

export default OrderSuccess;
