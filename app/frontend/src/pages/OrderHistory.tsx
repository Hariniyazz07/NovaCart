import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CreditCard,
  Mail,
  Package,
  RefreshCw,
  ShoppingBag,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import './OrderHistory.css';

function OrderHistory() {
  const { user } = useAuth();
  const { orders, loading, error, refreshOrders } = useOrders();

  const formatPrice = (price: number) =>
    price.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    });

  const formatDate = (date: string) =>
    new Date(date).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  const handleRetry = () => {
    refreshOrders().catch(() => {
      // Handled by OrderContext error state.
    });
  };

  return (
    <main id="main-content" className="orders-page">
      <div className="orders-heading">
        <div>
          <span className="orders-eyebrow">YOUR ACCOUNT</span>
          <h1>My Account &amp; Orders<span>.</span></h1>
          <p>Review your profile details, simulated payment statuses, and order history.</p>
        </div>

        <Link to="/" className="orders-back">
          <ArrowLeft size={16} />
          Continue Shopping
        </Link>
      </div>

      {user && (
        <section className="account-summary-card" aria-label="Profile information">
          <div className="account-summary-identity">
            <div className="account-summary-avatar">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h2>{user.name}</h2>
              <p>
                <Mail size={14} />
                {user.email}
              </p>
            </div>
          </div>

          <div className="account-summary-meta">
            <div>
              <span>
                <UserRound size={13} />
                Role
              </span>
              <strong>{user.role}</strong>
            </div>
            <div>
              <span>
                <Package size={13} />
                Total Orders
              </span>
              <strong>{orders.length}</strong>
            </div>
            <div>
              <span>
                <CreditCard size={13} />
                Payments
              </span>
              <strong>Test Mode</strong>
            </div>
          </div>
        </section>
      )}

      {loading ? (
        <div className="orders-state" role="status">
          <div className="orders-spinner" />
          <p>Loading your orders...</p>
        </div>
      ) : error ? (
        <div className="orders-error" role="alert">
          <AlertTriangle size={22} />
          <div>
            <strong>Unable to load orders</strong>
            <p>{error}</p>
          </div>
          <button type="button" onClick={handleRetry}>
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="orders-empty">
          <div className="orders-empty-icon">
            <ShoppingBag size={35} />
          </div>

          <h2>No orders yet</h2>
          <p>Your demonstration shopping journey starts here.</p>

          <Link to="/" className="orders-shop-button">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((order) => {
            const paymentBadgeClass = (order.paymentStatus ?? 'unknown').toLowerCase();

            return (
              <article className="order-card" key={order.id}>
                <div className="order-card-header">
                  <div>
                    <span className="order-label">ORDER ID</span>
                    <strong>{order.id}</strong>
                  </div>

                  <div className="order-badges">
                    <span className={`order-payment-badge ${paymentBadgeClass}`}>
                      {order.paymentStatus ?? 'NO RECORD'}
                    </span>
                    <span className={`order-status ${order.status.toLowerCase()}`}>
                      {order.status}
                    </span>
                  </div>
                </div>

                <div className="order-date">
                  <Package size={15} />
                  {formatDate(order.date)}
                </div>

                <p className="order-payment-status">
                  {order.status === 'CANCELLED' && order.paymentStatus === 'CAPTURED'
                    ? 'Test payment was captured after this demo order was cancelled. No real money or real refund is involved.'
                    : `Payment: ${order.paymentStatus ?? 'Not available'}${
                        order.paymentProvider ? ` · ${order.paymentProvider} Test Mode` : ''
                      }${order.paymentId ? ` · ${order.paymentId}` : ''}`}
                </p>

                {order.paymentFailure && (
                  <p className="order-payment-failure">
                    Failure note: {order.paymentFailure}
                  </p>
                )}

                <div className="order-items">
                  {order.items.map((item) => (
                    <div className="order-item" key={item.id}>
                      <div className="order-item-info">
                        {item.image && (
                          <img src={item.image} alt="" className="order-item-thumb" />
                        )}
                        <Link to={`/products/${item.id}`} className="order-item-name">
                          {item.name} × {item.quantity}
                        </Link>
                      </div>
                      <strong>{formatPrice(item.price * item.quantity)}</strong>
                    </div>
                  ))}
                </div>

                {order.deliveryDetails && (
                  <details className="history-delivery-details">
                    <summary>Delivery information (demo)</summary>
                    <p><strong>Name:</strong> {order.deliveryDetails.name}</p>
                    <p><strong>Email:</strong> {order.deliveryDetails.email}</p>
                    <p><strong>Phone:</strong> {order.deliveryDetails.phone}</p>
                    <p><strong>Address:</strong> {order.deliveryDetails.address}</p>
                    <p>
                      <strong>Location:</strong>{' '}
                      {order.deliveryDetails.city}, {order.deliveryDetails.state} -{' '}
                      {order.deliveryDetails.pincode}
                    </p>
                  </details>
                )}

                <div className="order-breakdown">
                  <div>
                    <span>Subtotal</span>
                    <span>{formatPrice(order.subtotal)}</span>
                  </div>
                  <div>
                    <span>Delivery (Demo)</span>
                    <span>
                      {order.deliveryFee === 0 ? 'FREE' : formatPrice(order.deliveryFee)}
                    </span>
                  </div>
                </div>

                <div className="order-card-footer">
                  <span>Total Amount</span>
                  <strong>{formatPrice(order.total)}</strong>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default OrderHistory;
