
import { Link } from 'react-router-dom';
import { Package, ArrowLeft, ShoppingBag } from 'lucide-react';
import { useOrders } from '../context/OrderContext';
import './OrderHistory.css';

function OrderHistory() {
  const { orders } = useOrders();

  const formatPrice = (price: number) =>
    price.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    });

  const formatDate = (date: string) =>
    new Date(date).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });

  return (
    <main className="orders-page">
      <div className="orders-heading">
        <div>
          <span className="orders-eyebrow">YOUR ACCOUNT</span>
          <h1>My Orders<span>.</span></h1>
          <p>Track and review your previous purchases.</p>
        </div>

        <Link to="/" className="orders-back">
          <ArrowLeft size={16} />
          Continue Shopping
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="orders-empty">
          <div className="orders-empty-icon">
            <ShoppingBag size={35} />
          </div>

          <h2>No orders yet</h2>
          <p>Your shopping journey starts here.</p>

          <Link to="/" className="orders-shop-button">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((order) => (
            <article className="order-card" key={order.id}>
              <div className="order-card-header">
                <div>
                  <span className="order-label">ORDER ID</span>
                  <strong>{order.id}</strong>
                </div>

                <span className="order-status">
                  {order.status}
                </span>
              </div>

              <div className="order-date">
                <Package size={15} />
                {formatDate(order.date)}
              </div>

              <p className="order-payment-status">
                {order.status === 'CANCELLED' && order.paymentStatus === 'CAPTURED'
                  ? 'Payment was captured after this order was cancelled. Contact NovaCart support regarding a refund.'
                  : `Payment: ${order.paymentStatus ?? 'Not available'}${order.paymentProvider ? ` · ${order.paymentProvider}` : ''}`}
              </p>

              <div className="order-items">
                {order.items.map((item) => (
                  <div className="order-item" key={item.id}>
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <strong>
                      {formatPrice(item.price * item.quantity)}
                    </strong>
                  </div>
                ))}
              </div>
              {order.deliveryDetails && (
  <div className="history-delivery-details">
    <h3>Delivery Information</h3>

    <p><strong>Name:</strong> {order.deliveryDetails.name}</p>
    <p><strong>Email:</strong> {order.deliveryDetails.email}</p>
    <p><strong>Phone:</strong> {order.deliveryDetails.phone}</p>
    <p><strong>Address:</strong> {order.deliveryDetails.address}</p>

    <p>
      <strong>Location:</strong>{' '}
      {order.deliveryDetails.city}, {order.deliveryDetails.state} -{' '}
      {order.deliveryDetails.pincode}
    </p>
  </div>
)}

              <div className="order-card-footer">
                <span>Total Amount</span>
                <strong>{formatPrice(order.total)}</strong>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

export default OrderHistory;
